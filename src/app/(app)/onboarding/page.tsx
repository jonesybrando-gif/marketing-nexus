import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, CheckCircle2, ChevronLeft } from "lucide-react";
import { requireAdmin } from "@/server/access";
import { BUDGET_SKIP_COOKIE, listPickableAccounts, loadOnboarding, type OnboardingClient, type OnboardingPlatform, type OnboardingState } from "@/server/onboarding";
import { setupChecklist } from "@/server/first-run";
import { loadClientReport } from "@/server/client-report";
import { automaticSummary } from "@/server/exec-summary";
import { aiConfigured } from "@/server/ai/assistant";
import { CONNECTION_STATE, type ConnectionState } from "@/lib/connection-state";
import { milestoneOf, onboardingMilestones, shouldPoll, type OnboardingStepKey } from "@/lib/onboarding";
import { formatMoney } from "@/lib/money";
import { relativeTime } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { buttonVariants } from "@/components/ui/button";
import { PlatformIcon } from "@/components/platform-badge";
import { RefreshAccountButton } from "@/components/refresh-account-button";
import { cn } from "@/components/ui/cn";
import { StatusLabel } from "@/components/ui/status-label";
import { EmptyState } from "@/components/ui/empty-state";
import { AccountPicker, AutoRefresh, BudgetForm } from "./forms";
import { skipFirstBudgetAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up your first client" };

function StateBadge({ state }: { state: ConnectionState }) {
  const s = CONNECTION_STATE[state];
  return <Badge variant={s.tone}>{s.label}</Badge>;
}

const connectHref = (slug: string) => `/api/integrations/${slug}/connect?return=onboarding`;

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireAdmin();
  const { error } = await searchParams;
  const skipped = (await cookies()).get(BUDGET_SKIP_COOKIE)?.value ?? null;
  const state = await loadOnboarding(user.agencyId, skipped);
  const { progress, client } = state;
  const current = progress.current;

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6">
      <div>
        <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" aria-hidden /> Home</Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{progress.finished ? `${client!.name} is set up` : "Set up your first client"}</h1>
        <p className="text-sm text-text-2">
          {progress.finished ? "Your first report is ready." : "Three milestones to a live client report. Progress saves as you go."}
        </p>
      </div>

      {error && (
        <Banner tone="critical" role="alert">
          {error.endsWith("_not_configured") ? "That platform can't be connected yet: its API credentials aren't set up on the server." : error}
        </Banner>
      )}

      <Stepper progress={progress} />

      {current === "connect" && <ConnectStep state={state} />}
      {current === "account" && <AccountStep agencyId={user.agencyId} state={state} />}
      {current === "budget" && client && <BudgetStep client={client} />}
      {current === "sync" && client && <SyncStep client={client} />}
      {progress.finished && client && (
        <>
          <SyncStep client={client} compact />
          <InsightStep client={client} />
          <ReportStep client={client} />
          <NextSteps agencyId={user.agencyId} client={client} />
        </>
      )}
    </div>
  );
}

/** Connect, Configure, Discover: the same six steps, grouped (brief section 18). */
function Stepper({ progress }: { progress: OnboardingState["progress"] }) {
  const milestones = onboardingMilestones(progress);
  return (
    <nav aria-label="Setup progress">
      <ol className="grid gap-2 sm:grid-cols-3">
        {milestones.map((m, i) => (
          <li
            key={m.key}
            aria-current={m.status === "current" ? "step" : undefined}
            className={cn("flex items-start gap-2.5 rounded-lg border bg-surface px-3 py-2.5", m.status === "current" ? "border-brand" : "border-border")}
          >
            {m.status === "done" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-good-ink" aria-hidden />
            ) : (
              <span aria-hidden className={cn("mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold", m.status === "current" ? "bg-brand text-brand-ink" : "bg-surface-2 text-text-3")}>{i + 1}</span>
            )}
            <span className="min-w-0">
              <span className={cn("block text-sm font-semibold", m.status === "todo" ? "text-text-3" : "text-text")}>
                {m.title} <span className="sr-only">({m.status === "done" ? "done" : m.status === "current" ? "in progress" : "to do"})</span>
              </span>
              <span className="block type-small text-text-3">
                {m.steps.map((st) => (st.status === "skipped" ? `${st.title} (skipped)` : st.title)).join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function StepCard({ step, title, description, children }: { step: OnboardingStepKey; title: string; description?: string; children: React.ReactNode }) {
  const m = milestoneOf(step);
  return (
    <Card>
      <CardHeader>
        <p className="text-xs font-medium text-text-3">{m.title}{m.count > 1 && ` · step ${m.index} of ${m.count}`}</p>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description && <CardDescription className="text-sm text-text-2">{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// --- 1. Connect ---------------------------------------------------------------

function PlatformRow({ p, primary }: { p: OnboardingPlatform; primary: boolean }) {
  let action: React.ReactNode = null;
  let note: string | null = null;
  if (p.connectVia) {
    note = "Uses your Google Ads login: tick Local Services Ads when you pick the account.";
  } else if (p.slug && p.canConnect && (p.state === "not_connected" || p.state === "needs_attention")) {
    action = (
      <a href={connectHref(p.slug)} className={buttonVariants({ variant: primary ? "default" : "outline", size: primary ? "default" : "sm" })}>
        {p.state === "needs_attention" ? "Reconnect" : `Connect ${p.label}`}
      </a>
    );
    if (p.state === "not_connected" && primary) note = "Use your manager (MCC) login or any login that can see the client's account.";
  }
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <PlatformIcon platform={p.platform} size="md" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{p.label} {p.awaitingApproval ? <StatusLabel tone="warning">Awaiting approval</StatusLabel> : <StateBadge state={p.state} />}</p>
        {note && <p className="text-xs text-text-3">{note}</p>}
      </div>
      {action}
    </li>
  );
}

/** Platforms offered now, and the ones that can't be connected yet (listed apart, clearly labelled). */
function splitPlatforms(platforms: OnboardingPlatform[]) {
  const unavailable = (p: OnboardingPlatform) => p.state === "coming_soon";
  return { offered: platforms.filter((p) => !unavailable(p)), later: platforms.filter(unavailable) };
}

function ConnectStep({ state }: { state: OnboardingState }) {
  const meta = state.platforms.find((p) => p.platform === "META_ADS");
  const { offered, later } = splitPlatforms(state.platforms);
  return (
    <StepCard step="connect" title="Connect an ad account" description="Read-only: we never change campaigns or budgets.">
      {state.demoClients > 0 && (
        <Banner tone="info" className="mb-4">
          Your {state.demoClients} demo client{state.demoClients === 1 ? "" : "s"} use sample data. Connect a real account to set up a real client.
        </Banner>
      )}
      {offered.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {offered.map((p) => <PlatformRow key={p.platform} p={p} primary={p.platform === "GOOGLE_ADS"} />)}
        </ul>
      ) : (
        <EmptyState kind="unavailable" size="sm" message="No ad platform can be connected yet." action={{ href: "/integrations", label: "Connections" }} />
      )}
      {later.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-2">
          <StatusLabel tone="unavailable">Coming soon</StatusLabel>
          <span>{later.map((p) => p.label).join(", ")}</span>
        </p>
      )}
      {meta?.canConnect && (
        <p className="mt-3 text-xs text-text-3">
          Using a Meta system-user token? Paste it on <Link href="/integrations/meta-ads" className="text-brand-text hover:underline">Connections</Link>, then come back.
        </p>
      )}
    </StepCard>
  );
}

// --- 2. Account ---------------------------------------------------------------

async function AccountStep({ agencyId, state }: { agencyId: string; state: OnboardingState }) {
  const logins = await listPickableAccounts(agencyId, state.logins);
  const connectable = state.platforms.filter((p) => p.slug && p.canConnect);
  return (
    <StepCard step="account" title="Pick the client's ad account" description="We'll create the client from it; you can rename it.">
      <AccountPicker logins={logins} unlinkedClients={state.unlinkedClients} />
      {connectable.length > 0 && (
        <p className="mt-4 text-xs text-text-3">
          Account not listed? Connect a login that can see it:{" "}
          {connectable.map((p, i) => (
            <span key={p.platform}>
              {i > 0 && " · "}
              <a href={connectHref(p.slug!)} className="text-brand-text hover:underline">{p.label}</a>
            </span>
          ))}
        </p>
      )}
    </StepCard>
  );
}

// --- 3. Budget ----------------------------------------------------------------

function BudgetStep({ client }: { client: OnboardingClient }) {
  const suggestion = client.suggestedBudgetMinor
    ? {
        amount: String(client.suggestedBudgetMinor / 100),
        note: `${client.lastMonthLabel} spend was ${formatMoney(client.lastMonthSpendMinor!, client.currency)}, so we filled in ${formatMoney(client.suggestedBudgetMinor, client.currency, { whole: true })}.`,
      }
    : null;
  const importing = shouldPoll(client.syncState);
  return (
    <StepCard step="budget" title={`Set ${client.name}'s monthly budget`} description="Budgets and alerts compare spend against this. Change it anytime.">
      <BudgetForm clientId={client.id} currency={client.currency} monthLabel={client.month.label} suggestion={suggestion} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="flex items-center gap-2 text-xs text-text-3">
          History import: <StateBadge state={client.syncState} />
          {importing && !suggestion && " A suggestion appears here if last month had spend."}
        </p>
        <form action={skipFirstBudgetAction.bind(null, client.id)}>
          <button type="submit" className={buttonVariants({ variant: "ghost", size: "sm" })}>Skip for now</button>
        </form>
      </div>
      {importing && !suggestion && <AutoRefresh everyMs={6000} />}
    </StepCard>
  );
}

// --- 4. Sync ------------------------------------------------------------------

const STAGES = ["Connecting", "Syncing", "Connected"] as const;
const stageIndex = (s: ConnectionState) => (s === "connecting" ? 0 : s === "syncing" ? 1 : s === "connected_with_data" || s === "connected_without_data" ? 2 : -1);

function SyncStep({ client, compact = false }: { client: OnboardingClient; compact?: boolean }) {
  const at = stageIndex(client.syncState);
  const failing = client.syncState === "needs_attention";
  const body = (
    <div className="flex flex-col gap-4">
      {!compact && (
        <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label="Sync progress">
          {STAGES.map((label, i) => {
            const done = at > i || (at === 2 && i === 2);
            const now = at === i && i < 2;
            return (
              <li key={label} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
                {i > 0 && <span aria-hidden className={cn("h-px w-6", done || now ? "bg-brand" : "bg-border")} />}
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium", done ? "bg-good-bg text-good-ink" : now ? "bg-info-bg text-info-ink" : "bg-surface-2 text-text-3")}>
                  {now && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {client.accounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
            <span className="flex min-w-0 flex-1 basis-60 items-start gap-3">
              <PlatformIcon platform={a.platform} className="mt-0.5" />
              <span className="min-w-0">
                <span className="block font-medium">{a.name}</span>
                <span className="block text-xs text-text-3">
                  {PLATFORM_LABEL[a.platform]} · {CONNECTION_STATE[a.state].description}
                  {a.days > 0 && ` ${a.days.toLocaleString("en-US")} day rows imported.`}
                  {a.lastSuccessfulSyncAt && ` Last synced ${relativeTime(a.lastSuccessfulSyncAt.toISOString()).toLowerCase()}.`}
                </span>
                {a.error && <span className="mt-1 block text-xs text-critical-ink">{a.error}</span>}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <StateBadge state={a.state} />
              {a.state === "needs_attention" && a.connectionStatus === "NEEDS_REAUTH" && a.connectSlug ? (
                <a href={connectHref(a.connectSlug)} className="text-xs font-medium text-brand-text hover:underline">Reconnect</a>
              ) : (a.state === "needs_attention" || a.state === "connecting") && (
                // The existing per-account refresh: starts the import now if it hasn't started on its own.
                <RefreshAccountButton accountId={a.id} />
              )}
            </span>
          </li>
        ))}
      </ul>
      {!compact && shouldPoll(client.syncState) && (
        <p className="text-xs text-text-3" role="status" aria-live="polite">
          This page updates on its own. You can leave it; the import keeps going.
        </p>
      )}
      {!compact && shouldPoll(client.syncState) && <AutoRefresh />}
      {!compact && failing && (
        <p className="text-xs text-text-2">
          If it keeps failing, check the login on <Link href="/integrations" className="text-brand-text hover:underline">Connections</Link>.
        </p>
      )}
    </div>
  );
  if (compact) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">Data <StateBadge state={client.syncState} /></CardTitle>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    );
  }
  return (
    <StepCard step="sync" title="First sync" description="Importing about 13 months of history. Usually a few minutes.">
      {body}
    </StepCard>
  );
}

// --- 5. Insight ---------------------------------------------------------------

async function firstInsight(clientId: string): Promise<string | null> {
  try {
    const rep = await loadClientReport(clientId, {});
    // The headline only: the same sentence the Report opens with.
    return automaticSummary(rep).takeaway || null;
  } catch {
    return null;
  }
}

async function InsightStep({ client }: { client: OnboardingClient }) {
  const insight = client.hasData ? await firstInsight(client.id) : null;
  const ai = aiConfigured();
  return (
    <StepCard step="insight" title="First insight">
      {insight ? (
        <figure className="rounded-lg border border-border bg-surface-2/50 px-4 py-3">
          <figcaption className="mb-1 text-xs font-medium text-text-3">Automatic summary for the report&apos;s default date range</figcaption>
          <blockquote className="text-sm text-text">{insight}</blockquote>
        </figure>
      ) : (
        <p className="text-sm text-text-2">
          {client.hasData ? "The summary is ready on the Report." : "No spend or activity yet, so there's nothing to summarize."}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link href={`/clients/${client.id}`} className={buttonVariants()}>Open the report <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        {!ai && <span className="text-xs text-text-3">AI insights are currently unavailable, so the report uses this automatic summary.</span>}
      </div>
    </StepCard>
  );
}

// --- 6. Report ----------------------------------------------------------------

function ReportStep({ client }: { client: OnboardingClient }) {
  return (
    <StepCard step="report" title="Preview the client report" description="What your client sees when you share it.">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/clients/${client.id}`} className={buttonVariants({ variant: "outline" })}>Preview {client.name}&apos;s report</Link>
        <Link href={`/clients/${client.id}/share`} className={buttonVariants({ variant: "outline" })}>Share with the client</Link>
      </div>
    </StepCard>
  );
}

// --- Optional next steps --------------------------------------------------------

async function NextSteps({ agencyId, client }: { agencyId: string; client: OnboardingClient }) {
  const { steps } = await setupChecklist(agencyId);
  const done = (key: string) => steps.find((s) => s.key === key)?.done ?? false;
  const clientId = client.id;
  const items = [
    // Skipped earlier: offered again here, never required.
    ...(client.hasBudget ? [] : [{ title: "Set a monthly budget", body: `Turns on pacing and alerts for ${client.name}.`, href: `/clients/${clientId}/budgets`, done: false }]),
    { title: "Add your branding", body: "Your logo and color on the app and report emails.", href: "/settings", done: done("branding") },
    { title: "Invite your team", body: "Account managers and client logins.", href: "/settings/team", done: done("team") },
    { title: "Connect more sources", body: "Meta, Microsoft, Analytics, Search Console and calls.", href: "/integrations", done: false },
    { title: "Schedule a monthly report", body: "Email the report to the client every month.", href: `/clients/${clientId}/share`, done: done("share") },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Next steps (optional)</CardTitle>
        <CardDescription>Not needed for your first report.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-px sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.title}>
              <Link href={i.href} className="flex h-full gap-2.5 rounded-lg px-3 py-2.5 hover:bg-surface-2">
                {i.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-good-ink" aria-label="Done" /> : <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-text-3" aria-hidden />}
                <span className="min-w-0">
                  <span className={cn("block text-sm font-medium", i.done && "text-text-3")}>{i.title}</span>
                  <span className="block text-xs text-text-3">{i.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
