import "server-only";
import type { Platform } from "@prisma/client";
import { prisma } from "./db";
import { connectPath, getAdapter, integrationStatus, SLUG_FOR_PLATFORM, type IntegrationInfo } from "./integrations/registry";
import { withAccessToken } from "./integrations/tokens";
import { IntegrationError } from "./integrations/errors";
import { accountConnectionState, platformConnectionState, type ConnectionState } from "@/lib/connection-state";
import { combinedAccountState, deriveOnboarding, suggestedBudgetMinor, type OnboardingProgress } from "@/lib/onboarding";
import { addDays, isoToDate, monthBounds, todayInTimeZone } from "@/lib/pacing/dates";
import { PLATFORM_LABEL } from "@/lib/platforms";

// Loads the facts behind the guided first-client setup (/onboarding) and
// derives the step from them (src/lib/onboarding.ts). Nothing here is stored
// for the flow itself, apart from the "Skip for now" budget cookie.

export const BUDGET_SKIP_COOKIE = "mn_onboarding_budget_skip";

/** Platforms in the order the flow offers them: Google Ads first. */
const ORDER: Platform[] = ["GOOGLE_ADS", "META_ADS", "MICROSOFT_ADS", "GOOGLE_LSA"];

export interface OnboardingPlatform {
  platform: Platform;
  label: string;
  /** Connect-flow slug; null when it uses another platform's login (LSA). */
  slug: string | null;
  connectVia: Platform | null;
  state: ConnectionState;
  /** The server can start this platform's sign-in. */
  canConnect: boolean;
  /** Its only logins are still waiting on the platform's approval, so it doesn't work yet. */
  awaitingApproval: boolean;
}

export interface OnboardingAccount {
  id: string;
  name: string;
  platform: Platform;
  state: ConnectionState;
  error: string | null;
  connectionStatus: string | null;
  /** Connect-flow slug of its login, for "Reconnect". */
  connectSlug: string | null;
  lastSuccessfulSyncAt: Date | null;
  /** Days stored so far (shows the import moving). */
  days: number;
}

export interface OnboardingClient {
  id: string;
  name: string;
  currency: string;
  hasBudget: boolean;
  budgetSkipped: boolean;
  syncState: ConnectionState;
  hasData: boolean;
  accounts: OnboardingAccount[];
  /** Spend last calendar month in the client's currency (minor units), null if none. */
  lastMonthSpendMinor: number | null;
  suggestedBudgetMinor: number | null;
  /** "July 2026" */
  lastMonthLabel: string;
  /** This month, for the budget it creates. */
  month: { start: string; end: string; label: string };
}

export interface OnboardingState {
  progress: OnboardingProgress;
  platforms: OnboardingPlatform[];
  logins: { id: string; platform: Platform; label: string; status: string; lastError: string | null; identityProvider?: string }[];
  client: OnboardingClient | null;
  /** Clients with no live real ad account: an account can be linked to one of these instead of a new client. */
  unlinkedClients: { id: string; name: string }[];
  demoClients: number;
  defaultTimezone: string;
}

const monthLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export async function loadOnboarding(agencyId: string, skippedClientId: string | null, now: Date = new Date()): Promise<OnboardingState> {
  const [agency, logins, clients] = await Promise.all([
    prisma.agency.findUniqueOrThrow({ where: { id: agencyId }, select: { defaultTimezone: true } }),
    prisma.platformConnection.findMany({
      where: { agencyId, status: { not: "DISCONNECTED" }, credential: { isNot: null } },
      select: { id: true, platform: true, label: true, status: true, lastError: true, identityProvider: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.client.findMany({
      where: { agencyId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        currency: true,
        timezone: true,
        budgets: { select: { id: true }, take: 1 },
        accounts: {
          where: { status: { not: "DISCONNECTED" } },
          select: {
            id: true,
            name: true,
            platform: true,
            isDemo: true,
            status: true,
            currency: true,
            connectionId: true,
            lastSuccessfulSyncAt: true,
            connection: { select: { status: true, lastError: true, platform: true } },
            syncRuns: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true, startedAt: true, error: true } },
          },
        },
      },
    }),
  ]);

  const realLinked = (c: (typeof clients)[number]) => c.accounts.filter((a) => !a.isDemo && a.connectionId);
  const target = clients.find((c) => realLinked(c).length > 0) ?? null;
  const unlinkedClients = clients.filter((c) => c.accounts.length === 0).map((c) => ({ id: c.id, name: c.name }));
  const demoClients = clients.filter((c) => c.accounts.some((a) => a.isDemo)).length;

  // Every real linked account in the agency, for the platform states.
  const allReal = clients.flatMap((c) => realLinked(c));
  const dataIds = new Set(
    (
      await prisma.dailyPerformance.groupBy({
        by: ["accountId"],
        where: { accountId: { in: allReal.map((a) => a.id) }, isDemo: false, OR: [{ costMinor: { gt: 0 } }, { impressions: { gt: 0 } }, { clicks: { gt: 0 } }] },
      })
    ).map((r) => r.accountId),
  );
  const stateOf = (a: (typeof allReal)[number]) =>
    accountConnectionState({
      status: a.status,
      connectionStatus: a.connection?.status ?? null,
      latestRun: a.syncRuns[0] ?? null,
      lastSuccessfulSyncAt: a.lastSuccessfulSyncAt,
      hasData: dataIds.has(a.id),
      now,
    });

  const info = new Map<Platform, IntegrationInfo>(integrationStatus().map((i) => [i.platform, i]));
  const platforms: OnboardingPlatform[] = ORDER.map((p) => {
    const i = info.get(p)!;
    const via = i.connectVia ?? p;
    const viaInfo = info.get(via)!;
    const state = platformConnectionState({
      availability: viaInfo.state,
      logins: logins.filter((l) => l.platform === via),
      accounts: allReal.filter((a) => a.platform === p).map(stateOf),
    });
    // LSA has no login of its own: until an LSA account is linked it isn't connected, whatever Google's state.
    const lsaUnlinked = p === "GOOGLE_LSA" && !allReal.some((a) => a.platform === p) && state !== "coming_soon";
    return {
      platform: p,
      label: PLATFORM_LABEL[p],
      slug: i.slug,
      connectVia: i.connectVia ?? null,
      state: lsaUnlinked ? "not_connected" : state,
      canConnect: !!i.slug && i.state !== "awaiting_credentials" && i.state !== "not_implemented",
      awaitingApproval: (() => {
        const mine = logins.filter((l) => l.platform === via && l.status !== "DISCONNECTED");
        return mine.length > 0 && mine.every((l) => l.status === "PENDING_APPROVAL");
      })(),
    };
  });

  let client: OnboardingClient | null = null;
  if (target) {
    const accounts = realLinked(target);
    const days = await prisma.dailyPerformance.groupBy({ by: ["accountId"], where: { accountId: { in: accounts.map((a) => a.id) }, isDemo: false }, _count: { _all: true } });
    const today = todayInTimeZone(target.timezone, now);
    const month = monthBounds(today);
    const last = monthBounds(addDays(month.start, -1));
    const sameCurrency = accounts.filter((a) => a.currency === target.currency).map((a) => a.id);
    const spent = sameCurrency.length
      ? await prisma.dailyPerformance.aggregate({ where: { accountId: { in: sameCurrency }, isDemo: false, date: { gte: isoToDate(last.start), lte: isoToDate(last.end) } }, _sum: { costMinor: true } })
      : null;
    const lastMonthSpendMinor = spent?._sum.costMinor ? Number(spent._sum.costMinor) : null;
    const rows: OnboardingAccount[] = accounts.map((a) => ({
      id: a.id,
      name: a.name,
      platform: a.platform,
      state: stateOf(a),
      error: a.syncRuns[0]?.status === "FAILED" ? a.syncRuns[0].error : a.connection?.status === "NEEDS_REAUTH" ? a.connection.lastError : null,
      connectionStatus: a.connection?.status ?? null,
      connectSlug: a.connection ? SLUG_FOR_PLATFORM[a.connection.platform] ?? null : null,
      lastSuccessfulSyncAt: a.lastSuccessfulSyncAt,
      days: days.find((d) => d.accountId === a.id)?._count._all ?? 0,
    }));
    const syncState = combinedAccountState(rows.map((r) => r.state));
    client = {
      id: target.id,
      name: target.name,
      currency: target.currency,
      hasBudget: target.budgets.length > 0,
      budgetSkipped: skippedClientId === target.id,
      syncState,
      hasData: rows.some((r) => r.state === "connected_with_data"),
      accounts: rows,
      lastMonthSpendMinor,
      suggestedBudgetMinor: suggestedBudgetMinor(lastMonthSpendMinor),
      lastMonthLabel: monthLabel(last.start),
      month: { start: month.start, end: month.end, label: monthLabel(month.start) },
    };
  }

  const progress = deriveOnboarding({
    activeLogins: logins.filter((l) => l.status === "ACTIVE").length,
    loginsNeedingAttention: logins.filter((l) => l.status === "NEEDS_REAUTH").length,
    client: client && { id: client.id, hasBudget: client.hasBudget, budgetSkipped: client.budgetSkipped, syncState: client.syncState },
  });
  return { progress, platforms, logins, client, unlinkedClients, demoClients, defaultTimezone: agency.defaultTimezone };
}

export interface PickableAccount {
  externalId: string;
  name: string;
  display: string;
  currency: string;
  timezone: string;
  isTestAccount: boolean;
  statusNote: string | null;
  /** Clients already tracking it. */
  trackedBy: string[];
}

export interface PickableLogin {
  id: string;
  platform: Platform;
  label: string;
  slug: string;
  /** Where Reconnect goes: the same sign-in the login was made with. */
  reconnectHref: string;
  accounts: PickableAccount[];
  error: string | null;
}

/** The advertising accounts each active login can reach (live from the platform), Google Ads logins first. */
export async function listPickableAccounts(agencyId: string, logins: OnboardingState["logins"]): Promise<PickableLogin[]> {
  const active = logins.filter((l) => l.status === "ACTIVE").sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform));
  const tracked = await prisma.adAccount.findMany({
    where: { isDemo: false, status: { not: "DISCONNECTED" }, client: { agencyId, archivedAt: null } },
    select: { externalId: true, platform: true, client: { select: { name: true } } },
  });
  return Promise.all(
    active.map(async (l): Promise<PickableLogin> => {
      const adapter = getAdapter(l.platform, l.identityProvider);
      const slug = SLUG_FOR_PLATFORM[l.platform] ?? "";
      const base = { id: l.id, platform: l.platform, label: l.label, slug, reconnectHref: connectPath(slug, l.identityProvider) };
      try {
        const remote = (await withAccessToken(l.id, adapter, (t) => adapter.listAccounts(t))).filter((a) => !a.isManager);
        return {
          ...base,
          error: null,
          accounts: remote.map((a) => ({
            externalId: a.externalId,
            name: a.name,
            display: a.displayId ?? a.externalId,
            currency: a.currency,
            timezone: a.timezone || "",
            isTestAccount: !!a.isTestAccount,
            statusNote: a.statusNote ?? null,
            trackedBy: [...new Set(tracked.filter((t) => t.externalId === a.externalId && adapter.linkablePlatforms.includes(t.platform)).map((t) => t.client.name))],
          })),
        };
      } catch (e) {
        return { ...base, accounts: [], error: e instanceof IntegrationError ? e.message : `Couldn't load accounts from ${PLATFORM_LABEL[l.platform]}.` };
      }
    }),
  );
}
