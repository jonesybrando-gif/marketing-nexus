import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, CheckCircle2, ChevronLeft, Lock } from "lucide-react";
import { requireAdmin } from "@/server/access";
import { BUDGET_SKIP_COOKIE, listPickableAccounts, loadOnboarding, type OnboardingClient, type OnboardingPlatform, type OnboardingState } from "@/server/onboarding";
import { setupChecklist } from "@/server/first-run";
import { loadClientReport } from "@/server/client-report";
import { automaticSummary } from "@/server/exec-summary";
import { aiConfigured } from "@/server/ai/assistant";
import { loadPacing } from "@/server/pacing-service";
import { clientAttention, portfolioResults } from "@/server/portfolio";
import { CONNECTION_STATE, type ConnectionState } from "@/lib/connection-state";
import { onboardingMilestones, shouldPoll } from "@/lib/onboarding";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_TONE, clientStatusFromPacing } from "@/lib/client-status";
import { budgetSentence, clientBudgetStatus, needsAdjustment } from "@/lib/pacing/plain-status";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { formatMoney } from "@/lib/money";
import { relativeTime } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { PlatformIcon } from "@/components/platform-badge";
import { RefreshAccountButton } from "@/components/refresh-account-button";
import { cn } from "@/components/ui/cn";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusSentence } from "@/components/budgets/budget-overview";
import { AccountPicker, AutoRefresh, BudgetForm } from "./forms";
import { skipFirstBudgetAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get started" };

function StateBadge({ state }: { state: ConnectionState }) {
  const s = CONNECTION_STATE[state];
  return <Badge variant={s.tone}>{s.label}</Badge>;
}

const connectHref = (slug: string) => `/api/integrations/${slug}/connect?return=onboarding`;

/**
 * Guided first-client setup: Connect, Configure, Discover. The step is worked
 * out from real records each time (src/lib/onboarding.ts), so leaving and coming
 * back resumes where the agency is. One focused step per screen.
 */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireAdmin();
  const { error } = await searchParams;
  const skipped = (await cookies()).get(BUDGET_SKIP_COOKIE)?.value ?? null;
  const state = await loadOnboarding(user.agencyId, skipped);
  const { progress, client } = state;
  const current = progress.current;
  const heading =
    progress.finished && client ? `${client.name} is ready`
    : current === "connect" ? "Connect your first account"
    : current === "account" ? "Choose your first client"
    : current === "budget" && client ? `Set ${client.name}'s monthly budget`
    : client ? `Importing ${client.name}'s data`
    : "Get started";

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5 md:gap-6">
      <div className="flex flex-col gap-4">
        <Link href="/dashboard" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-text-2 hover:text-text md:min-h-0"><ChevronLeft className="h-4 w-4" aria-hidden /> Home</Link>
        <Progress progress={progress} />
        <h1 className="type-page-title">{heading}</h1>
      </div>

      {error && (
        <Banner tone="critical" role="alert">
          {error.endsWith("_not_configured") ? "That platform can't be connected yet: its API credentials aren't set up on the server." : error}
        </Banner>
      )}

      {current === "connect" && <ConnectStep state={state} />}
      {current === "account" && <AccountStep agencyId={user.agencyId} state={state} />}
      {current === "budget" && client && <BudgetStep client={client} />}
      {current === "sync" && client && <SyncStep client={client} />}
      {progress.finished && client && (
        <>
          <DiscoverStep client={client} />
          <SyncStep client={client} compact />
          <NextSteps agencyId={user.agencyId} client={client} />
        </>
      )}
    </div>
  );
}

/** Connect, Configure, Discover as one progress bar: number, name and state of each, the current one marked. */
function Progress({ progress }: { progress: OnboardingState["progress"] }) {
  const milestones = onboardingMilestones(progress);
  const budgetSkipped = progress.steps.some((s) => s.key === "budget" && s.status === "skipped");
  return (
    <nav aria-label="Setup progress">
      <ol className="flex items-start">
        {milestones.map((m, i) => (
          <li key={m.key} aria-current={m.status === "current" ? "step" : undefined} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={cn("h-1.5 rounded-full", m.status === "todo" ? "bg-surface-2 ring-1 ring-border ring-inset" : "bg-brand", i > 0 && "ml-1", i < milestones.length - 1 && "mr-1")} aria-hidden />
            <span className="flex min-w-0 items-center gap-1.5 text-sm">
              {m.status === "done" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-good-ink" aria-hidden />
              ) : (
                <span aria-hidden className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold", m.status === "current" ? "bg-text text-surface" : "bg-surface-2 text-text-2 ring-1 ring-border")}>{i + 1}</span>
              )}
              <span className={cn("truncate", m.status === "current" ? "font-semibold text-text" : "text-text-2")}>{m.title}</span>
              <span className="sr-only">({m.status === "done" ? "done" : m.status === "current" ? "current step" : "to do"}{m.key === "configure" && budgetSkipped ? ", budget skipped" : ""})</span>
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// --- 1. Connect ---------------------------------------------------------------

/**
 * One tile per platform: its tile, name and one action. Platforms the server
 * can't connect yet are listed after, muted and without a button.
 */
function PlatformTile({ p, google, primary }: { p: OnboardingPlatform; google: OnboardingPlatform | undefined; primary: boolean }) {
  const unavailable = p.state === "coming_soon";
  let action: React.ReactNode = null;
  let note: string | null = null;
  if (p.connectVia) {
    // LSA signs in through Google Ads; its accounts are picked in the next step.
    note = "Uses your Google Ads login";
    if (google?.slug && google.canConnect && google.state === "not_connected") {
      action = <a href={connectHref(google.slug)} className={cn(buttonVariants({ variant: "outline" }), "w-full min-h-11 md:min-h-9")} aria-label={`Connect ${p.label} with Google Ads`}>Connect with Google</a>;
    }
  } else if (p.slug && p.canConnect && (p.state === "not_connected" || p.state === "needs_attention")) {
    action = (
      <a href={connectHref(p.slug)} className={cn(buttonVariants({ variant: primary ? "default" : "outline" }), "w-full min-h-11 md:min-h-9")}>
        {p.state === "needs_attention" ? `Reconnect ${p.label}` : `Connect ${p.label}`}
      </a>
    );
  }
  const status = p.awaitingApproval ? <StatusLabel tone="warning">Awaiting approval</StatusLabel>
    : unavailable ? <StatusLabel tone="unavailable">Coming soon</StatusLabel>
    : p.state !== "not_connected" ? <StateBadge state={p.state} />
    : null;
  return (
    <li className={cn("flex flex-col gap-3 rounded-xl border p-4", unavailable ? "border-dashed border-border bg-surface-2/60" : "card-frame")}>
      <div className="flex items-center gap-3">
        <PlatformIcon platform={p.platform} size="lg" className={unavailable ? "opacity-50 grayscale" : undefined} />
        <div className="min-w-0">
          <p className={cn("type-card-title", unavailable && "text-text-2")}>{p.label}</p>
          {(status || note) && <p className="flex flex-wrap items-center gap-x-2 type-small text-text-2">{status}{note}</p>}
        </div>
      </div>
      {action && <div className="mt-auto">{action}</div>}
    </li>
  );
}

function ConnectStep({ state }: { state: OnboardingState }) {
  const meta = state.platforms.find((p) => p.platform === "META_ADS");
  const google = state.platforms.find((p) => p.platform === "GOOGLE_ADS");
  const offered = state.platforms.filter((p) => p.state !== "coming_soon");
  const later = state.platforms.filter((p) => p.state === "coming_soon");
  return (
    <section aria-label="Platforms" className="flex flex-col gap-4">
      <p className="flex items-center gap-2 type-body text-text-2"><Lock className="h-4 w-4 shrink-0" aria-hidden /> Read-only. We never change campaigns or budgets.</p>
      {state.demoClients > 0 && (
        <Banner tone="info">Your {state.demoClients} demo client{state.demoClients === 1 ? "" : "s"} use sample data. Connect a real account to set up a real client.</Banner>
      )}
      {offered.length === 0 && (
        <Card><EmptyState kind="unavailable" size="sm" message="No ad platform can be connected yet." action={{ href: "/integrations", label: "Connections" }} className="px-4" /></Card>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {offered.map((p) => <PlatformTile key={p.platform} p={p} google={google} primary={p.platform === "GOOGLE_ADS"} />)}
        {later.map((p) => <PlatformTile key={p.platform} p={p} google={google} primary={false} />)}
      </ul>
      {meta?.canConnect && (
        <p className="type-small text-text-2">
          Using a Meta system-user token? Paste it on <Link href="/integrations/meta-ads" className="text-brand-text hover:underline">Connections</Link>, then come back.
        </p>
      )}
    </section>
  );
}

// --- 2. Configure: the client's ad account, then its budget ---------------------

async function AccountStep({ agencyId, state }: { agencyId: string; state: OnboardingState }) {
  const logins = await listPickableAccounts(agencyId, state.logins);
  const connectable = state.platforms.filter((p) => p.slug && p.canConnect);
  return (
    <Card>
      <CardContent className="pt-5">
        <AccountPicker logins={logins} unlinkedClients={state.unlinkedClients} />
        {connectable.length > 0 && (
          <p className="mt-4 type-small text-text-2">
            Account not listed? Connect a login that can see it:{" "}
            {connectable.map((p, i) => (
              <span key={p.platform}>
                {i > 0 && " · "}
                <a href={connectHref(p.slug!)} className="text-brand-text hover:underline">{p.label}</a>
              </span>
            ))}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function BudgetStep({ client }: { client: OnboardingClient }) {
  const suggestion = client.suggestedBudgetMinor
    ? {
        amount: String(client.suggestedBudgetMinor / 100),
        note: `${client.lastMonthLabel} spend was ${formatMoney(client.lastMonthSpendMinor!, client.currency)}, so we filled in ${formatMoney(client.suggestedBudgetMinor, client.currency, { whole: true })}.`,
      }
    : null;
  const importing = shouldPoll(client.syncState);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5">
        <BudgetForm clientId={client.id} currency={client.currency} monthLabel={client.month.label} suggestion={suggestion} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="flex items-center gap-2 type-small text-text-2">
            History import: <StateBadge state={client.syncState} />
          </p>
          <form action={skipFirstBudgetAction.bind(null, client.id)}>
            <button type="submit" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 md:min-h-9")}>Skip for now</button>
          </form>
        </div>
        {importing && !suggestion && <AutoRefresh everyMs={6000} />}
      </CardContent>
    </Card>
  );
}

// --- 3. Discover: first sync, then the first look ------------------------------

const STAGES = ["Connecting", "Importing", "Ready"] as const;
const stageIndex = (s: ConnectionState) => (s === "connecting" ? 0 : s === "syncing" ? 1 : s === "connected_with_data" || s === "connected_without_data" ? 2 : -1);

function AccountRows({ client }: { client: OnboardingClient }) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
      {client.accounts.map((a) => (
        <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
          <span className="flex min-w-0 flex-1 basis-56 items-start gap-3">
            <PlatformIcon platform={a.platform} className="mt-0.5" />
            <span className="min-w-0">
              <span className="block font-medium">{a.name}</span>
              <span className="block type-small text-text-2">
                {PLATFORM_LABEL[a.platform]}
                {a.days > 0 && ` · ${a.days.toLocaleString("en-US")} day rows`}
                {a.lastSuccessfulSyncAt && ` · synced ${relativeTime(a.lastSuccessfulSyncAt.toISOString()).toLowerCase()}`}
              </span>
              {a.error && <span className="mt-1 block type-small text-critical-ink">{a.error}</span>}
            </span>
          </span>
          <span className="flex flex-col items-end gap-1">
            <StateBadge state={a.state} />
            {a.state === "needs_attention" && a.connectionStatus === "NEEDS_REAUTH" && a.connectSlug ? (
              <a href={connectHref(a.connectSlug)} className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text hover:underline md:min-h-0">Reconnect</a>
            ) : (a.state === "needs_attention" || a.state === "connecting") && (
              // The existing per-account refresh: starts the import now if it hasn't started on its own.
              <RefreshAccountButton accountId={a.id} />
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SyncStep({ client, compact = false }: { client: OnboardingClient; compact?: boolean }) {
  if (compact) {
    return (
      <Disclosure variant="card" headingLevel={2} summary={<span className="flex items-center gap-2">Data import <StateBadge state={client.syncState} /></span>}>
        <AccountRows client={client} />
      </Disclosure>
    );
  }
  const at = stageIndex(client.syncState);
  const failing = client.syncState === "needs_attention";
  const polling = shouldPoll(client.syncState);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5">
        <ol className="grid grid-cols-3 gap-1" aria-label="Import progress">
          {STAGES.map((label, i) => {
            const done = at > i || at === 2;
            const now = at === i && i < 2;
            return (
              <li key={label} className="flex flex-col gap-1.5" aria-current={now ? "step" : undefined}>
                <span aria-hidden className={cn("h-1.5 rounded-full", done ? "bg-good-ink" : now ? "animate-pulse bg-info-ink motion-reduce:animate-none" : failing && i === Math.max(at, 0) ? "bg-critical" : "bg-surface-2 ring-1 ring-border ring-inset")} />
                <span className={cn("text-sm", now ? "font-semibold text-text" : done ? "text-text" : "text-text-2")}>
                  {label}<span className="sr-only"> ({done ? "done" : now ? "in progress" : "to do"})</span>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="type-body text-text-2">About 13 months of history. Usually a few minutes.</p>
        <AccountRows client={client} />
        {polling && (
          <p className="type-small text-text-2" role="status" aria-live="polite">This page updates on its own. You can leave it; the import keeps going.</p>
        )}
        {polling && <AutoRefresh />}
        {failing && (
          <p className="type-small text-text-2">If it keeps failing, check the login on <Link href="/integrations" className="text-brand-text hover:underline">Connections</Link>.</p>
        )}
      </CardContent>
    </Card>
  );
}

interface FirstLook {
  insight: string | null;
  status: { tone: StatusTone; label: string; issue: string | null } | null;
  budget: { tone: StatusTone; sentence: string; detail: string } | null;
}

/** The first performance headline, the client's status and its budget status: the same rules as the Report, Home and Budgets. */
async function firstLook(client: OnboardingClient): Promise<FirstLook> {
  const money = (m: number) => formatMoney(m, client.currency, { whole: true });
  const [insight, pacing] = await Promise.all([
    client.hasData
      ? loadClientReport(client.id, {}).then((rep) => automaticSummary(rep).takeaway || null).catch(() => null)
      : Promise.resolve(null),
    loadPacing({ id: client.id }).then((p) => p[0] ?? null).catch(() => null),
  ]);
  if (!pacing) return { insight, status: null, budget: null };
  const reasons = await portfolioResults({ id: client.id }, todayInTimeZone(pacing.client.timezone))
    .then((r) => clientAttention([pacing], r))
    .then((m) => m.get(client.id) ?? [])
    .catch(() => null);
  const s = reasons ? clientStatusFromPacing(pacing, reasons) : null;
  const t = pacing.connectedTotal;
  let budget: FirstLook["budget"] = null;
  if (t) {
    const b = clientBudgetStatus(t, false, money);
    const sentence = budgetSentence(b, { budgetMinor: t.budgetMinor, spendMinor: t.actualToDateMinor, projectedVarianceMinor: t.phase === "ACTIVE" ? t.projectedVarianceMinor : null, neededDailyMinor: needsAdjustment(b.status) ? t.requiredDailyMinor : null }, money);
    budget = { tone: b.tone, sentence, detail: b.detail };
  }
  return { insight, status: s && { tone: CLIENT_STATUS_TONE[s.status], label: CLIENT_STATUS_LABEL[s.status], issue: s.issue }, budget };
}

async function DiscoverStep({ client }: { client: OnboardingClient }) {
  const { insight, status, budget } = await firstLook(client);
  const ai = aiConfigured();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          First look
          {status && <StatusLabel tone={status.tone} variant="soft">{status.label}{status.issue ? `: ${status.issue}` : ""}</StatusLabel>}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {insight ? (
          <figure className="rounded-lg border border-border bg-surface-2/50 px-4 py-3">
            <figcaption className="mb-1 type-small font-medium text-text-2">Automatic summary{!ai && " (AI summaries are off)"}</figcaption>
            <blockquote className="type-body text-text">{insight}</blockquote>
          </figure>
        ) : (
          <p className="type-body text-text-2">{client.hasData ? "The summary is ready on the Report." : "No spend or activity yet, so there's nothing to summarize."}</p>
        )}
        {budget && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusSentence tone={budget.tone} sentence={budget.sentence} detail={budget.detail} />
            <Link href={`/clients/${client.id}/budgets`} className="text-sm font-medium text-brand-text hover:underline">Budgets</Link>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/clients/${client.id}`} className={cn(buttonVariants(), "min-h-11 md:min-h-9")}>Open the report <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          <Link href={`/clients/${client.id}/share`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9")}>Share with the client</Link>
        </div>
      </CardContent>
    </Card>
  );
}

// --- Optional next steps: the rest of the setup checklist ------------------------

async function NextSteps({ agencyId, client }: { agencyId: string; client: OnboardingClient }) {
  const { steps } = await setupChecklist(agencyId);
  const done = (key: string) => steps.find((s) => s.key === key)?.done ?? false;
  const clientId = client.id;
  const items = [
    // Skipped earlier: offered again here, never required.
    ...(client.hasBudget ? [] : [{ title: "Set a monthly budget", body: `Turns on pacing and alerts for ${client.name}.`, href: `/clients/${clientId}/budgets`, done: false }]),
    { title: "Add your branding", body: "Your logo and color on client reports and emails.", href: "/settings", done: done("branding") },
    { title: "Invite your team", body: "Account managers and client logins.", href: "/settings/team", done: done("team") },
    { title: "Connect more sources", body: "Meta, Microsoft, Analytics, Search Console and calls.", href: "/integrations", done: false },
    { title: "Schedule a monthly report", body: "Email the report to the client every month.", href: `/clients/${clientId}/share`, done: done("share") },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Next steps (optional)</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-px sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.title}>
              <Link href={i.href} className="row-link flex h-full min-h-11 gap-2.5 rounded-lg px-3 py-2.5">
                {i.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-good-ink" aria-label="Done" /> : <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-text-2" aria-hidden />}
                <span className="min-w-0">
                  <span className={cn("block text-sm font-medium", i.done && "text-text-2")}>{i.title}</span>
                  <span className="block type-small text-text-2">{i.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
