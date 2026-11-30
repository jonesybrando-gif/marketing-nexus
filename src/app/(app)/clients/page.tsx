import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAgencyStaff, visibleClientsWhere } from "@/server/access";
import { withRememberedRange } from "@/server/remembered-range";
import { comparisonRange, resolveRange, type CompareMode, type RangePreset } from "@/lib/date-ranges";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { formatDate } from "@/lib/time";
import { RangeControls } from "@/components/range-controls";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/components/ui/cn";
import { DialogButton } from "./client-dialogs";
import { NewClientForm } from "./new-client-form";
import { ManageView, type ManageSp } from "./manage-view";
import { PerformanceView } from "./performance-view";
import { CombinedView } from "./combined-view";
import { ClientDirectory, type DirectoryClient } from "./client-directory";
import { CLIENTS_VIEW_COOKIE, parseLayout } from "@/lib/client-directory";
import type { SessionUser } from "@/lib/access";
import { loadPacing } from "@/server/pacing-service";
import { openAlertsByClient } from "@/server/alerts";
import { clientAttention, portfolioResults } from "@/server/portfolio";
import { attentionTier, type AttentionReason } from "@/lib/portfolio";
import { clientStatusFromPacing } from "@/lib/client-status";
import { buildClientIssues } from "@/lib/client-issues";
import { issueHref, type AlertLike } from "@/lib/issue-links";
import { isAccountDisconnected } from "@/lib/account-health";
import { openAlertsForIssues, sourceSignals, type SourceSignals } from "@/server/client-issues";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clients" };

const PRESETS: RangePreset[] = ["mtd", "last_month", "last_7", "last_30", "last_90", "custom"];
type View = "performance" | "combined" | "manage" | "removed";

const VIEWS: { key: Exclude<View, "removed" | "combined">; label: string }[] = [
  { key: "performance", label: "Performance" },
  { key: "manage", label: "Manage" },
];

/**
 * /clients is the client directory: find a client and open its dashboard.
 * The agency-wide Performance table and Manage (labels, adding and removing
 * clients) stay at ?view=performance and ?view=manage (search / Cmd-K).
 * Budget Pacing moved to /budget-pacing; old ?view=budgets links redirect.
 */
export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAgencyStaff();
  const raw = await searchParams;
  const admin = user.role === "AGENCY_ADMIN";
  if (raw.view === "budgets") redirect(raw.month ? `/budget-pacing?month=${encodeURIComponent(raw.month)}` : "/budget-pacing");
  if (!raw.view) return <Directory user={user} openNew={raw.new === "1"} query={{ q: raw.q, filter: raw.filter, sort: raw.sort }} />;
  const view: View = raw.view === "removed" && admin ? "removed" : raw.view === "manage" || raw.view === "combined" ? raw.view : "performance";
  const dated = view === "performance" || view === "combined";
  // Only the Performance views use a date range; the others keep their own query untouched.
  const sp = dated ? await withRememberedRange(raw) : raw;

  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } });
  const today = todayInTimeZone(agency.defaultTimezone);
  const preset: RangePreset = PRESETS.includes(sp.range as RangePreset) ? (sp.range as RangePreset) : "last_30";
  const compareMode: CompareMode = (["previous_period", "previous_month", "none"] as const).includes(sp.compare as CompareMode) ? (sp.compare as CompareMode) : "previous_period";
  let range;
  try {
    range = resolveRange(preset, today, { from: sp.from, to: sp.to });
  } catch {
    range = resolveRange("last_30", today);
  }
  const cmpRange = comparisonRange(range, compareMode);
  const rangeQuery = `range=${preset}&compare=${compareMode}${preset === "custom" ? `&from=${range.from}&to=${range.to}` : ""}`;
  const managers = admin ? await prisma.user.findMany({ where: { agencyId: user.agencyId, role: "ACCOUNT_MANAGER" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h1 className="type-page-title">{view === "removed" ? "Removed clients" : view === "combined" ? "All clients combined" : view === "manage" ? "Manage clients" : "Client performance"}</h1>
          {view !== "removed" && view !== "combined" && (
            <nav aria-label="Client views" className="inline-flex rounded-lg bg-track/50 p-0.5">
              {VIEWS.map((v) => (
                <Link
                  key={v.key}
                  href={`/clients?view=${v.key}`}
                  aria-current={view === v.key ? "page" : undefined}
                  className={cn(
                    "inline-flex h-8 items-center rounded-md px-3.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    view === v.key ? "bg-surface font-semibold text-text shadow-sm" : "font-medium text-text-2 hover:text-text",
                  )}
                >
                  {v.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dated && <RangeControls preset={preset} compare={compareMode} from={range.from} to={range.to} />}
          {admin && view === "manage" && (
            <DialogButton label="New client" title="New client" description="Link its ad accounts afterwards from the client's Ad accounts page." defaultOpen={sp.new === "1"} icon={<Plus className="h-4 w-4" aria-hidden />}>
              <NewClientForm managers={managers} />
            </DialogButton>
          )}
        </div>
      </header>
      {dated && (
        <p className="-mt-3 text-sm text-text-2">
          {formatDate(range.from)} – {formatDate(range.to, { month: "short", day: "numeric", year: "numeric" })}
          {cmpRange && <> · compared with {formatDate(cmpRange.from)} – {formatDate(cmpRange.to)}</>}
        </p>
      )}

      <Suspense key={view} fallback={<PageSkeleton tiles={0} cards={2} />}>
        {view === "performance" ? (
          <PerformanceView user={user} today={today} range={range} cmpRange={cmpRange} preset={preset} compareMode={compareMode} initialFilter={sp.filter} />
        ) : view === "combined" ? (
          <CombinedView user={user} range={range} cmpRange={cmpRange} rangeQuery={rangeQuery} />
        ) : (
          <ManageView user={user} sp={sp as ManageSp} />
        )}
      </Suspense>
    </div>
  );
}

/** The directory: every client the user can see, A–Z, with its status and what needs fixing. */
async function Directory({ user, openNew, query }: { user: SessionUser; openNew: boolean; query: Record<string, string | undefined> }) {
  const admin = user.role === "AGENCY_ADMIN";
  const visible = visibleClientsWhere(user);
  const [clients, managers, jar, pacing, alerts] = await Promise.all([
    prisma.client.findMany({ where: visible, select: { id: true, name: true, goal: true }, orderBy: { name: "asc" } }),
    admin ? prisma.user.findMany({ where: { agencyId: user.agencyId, role: "ACCOUNT_MANAGER" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    cookies(),
    // Each client's budget lines and accounts. A failure only drops the issues they explain, never the list.
    loadPacing(visible).catch(() => null),
    openAlertsByClient(user.agencyId, user.id).catch(() => new Map<string, { total: number; critical: number }>()),
  ]);
  const pacingBy = new Map((pacing ?? []).map((p) => [p.client.id, p]));
  // "Needs attention" uses the same rule as Home (alerts, budget forecasts, cost per result, results, stale data),
  // so the two pages always agree.
  const agencyTz = (await prisma.agency.findUnique({ where: { id: user.agencyId }, select: { defaultTimezone: true } }))?.defaultTimezone ?? "UTC";
  const ids = clients.map((c) => c.id);
  const [results, issueAlerts, signals] = await Promise.all([
    portfolioResults(visible, todayInTimeZone(agencyTz)).catch(() => null),
    openAlertsForIssues(ids).catch(() => new Map<string, AlertLike[]>()),
    sourceSignals(user.agencyId, clients).catch(() => new Map<string, SourceSignals>()),
  ]);
  const attention = results ? await clientAttention(pacing ?? [], results).catch(() => new Map<string, AttentionReason[]>()) : new Map<string, AttentionReason[]>();
  // Only a fingerprint of each logo: the images load from /api/clients/[id]/logo, cached by version.
  const versions = clients.length
    ? await prisma.$queryRaw<{ id: string; v: string }[]>`SELECT id, md5("logoUrl") AS v FROM "Client" WHERE id IN (${Prisma.join(clients.map((c) => c.id))}) AND "logoUrl" IS NOT NULL AND "logoUrl" <> ''`
    : [];
  const version = new Map(versions.map((r) => [r.id, r.v.slice(0, 12)]));
  const rows: DirectoryClient[] = clients
    .map((c) => {
      const p = pacingBy.get(c.id);
      const a = alerts.get(c.id);
      const why = attention.get(c.id) ?? [];
      // Overall status (same rule as Home's cards); when the figures failed to load it is Data unavailable.
      const overall = clientStatusFromPacing(p, why);
      // Each issue tied to its budget line, account or campaign, and linked to where it is fixed.
      const issues = buildClientIssues({
        clientId: c.id,
        reasons: why,
        status: overall,
        lines: (p?.rows ?? []).map((r) => ({ key: r.key, platforms: r.platforms, notConnected: r.notConnected, result: r.result })),
        alerts: issueAlerts.get(c.id) ?? [],
        accounts: (p?.accounts ?? []).map((x) => ({ id: x.id, platform: x.platform, isDemo: x.isDemo, status: x.status, lastSuccessfulSyncAt: x.lastSuccessfulSyncAt, disconnected: !x.isDemo && isAccountDisconnected(x) })),
        unit: results?.byClient.get(c.id)?.unit ?? null,
        extras: signals.get(c.id),
      });
      return {
        id: c.id,
        name: c.name,
        logo: version.has(c.id) ? `/api/clients/${c.id}/logo?v=${version.get(c.id)}` : null,
        platforms: [...new Set(p?.accounts.map((x) => x.platform) ?? [])],
        manager: p?.client.managerName ?? null,
        alerts: a?.total ?? 0,
        criticalAlerts: a?.critical ?? 0,
        attentionTier: attentionTier(why),
        status: overall.status,
        issues: issues.map((i) => ({ label: i.label, href: issueHref(i), tone: i.tone })),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <PageHeader
        className="mb-0"
        title="Clients"
        meta={<span>{clients.length} client{clients.length === 1 ? "" : "s"}</span>}
        actions={<Link href="/clients?view=performance" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text hover:underline md:min-h-9">Compare performance</Link>}
      />
      <ClientDirectory
        clients={rows}
        initialLayout={parseLayout(jar.get(CLIENTS_VIEW_COOKIE)?.value)}
        initialQuery={query}
        actions={
          admin ? (
            <DialogButton label="New client" title="New client" description="Link its ad accounts afterwards from the client's Ad accounts page." defaultOpen={openNew} icon={<Plus className="h-4 w-4" aria-hidden />}>
              <NewClientForm managers={managers} />
            </DialogButton>
          ) : undefined
        }
      />
    </div>
  );
}
