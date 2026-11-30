import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAgencyStaff, visibleClientsWhere } from "@/server/access";
import { prisma } from "@/server/db";
import { loadPacing, summarize } from "@/server/pacing-service";
import { clientAttention, portfolioResults, portfolioResultsFor } from "@/server/portfolio";
import { setupChecklist } from "@/server/first-run";
import { attentionTier, attentionWeight, forecastOffBudget } from "@/lib/portfolio";
import { homeInsights } from "@/lib/home-insights";
import { comparisonRange, resolveRange } from "@/lib/date-ranges";
import { displayPacingStatus } from "@/lib/pacing/display-status";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { formatDate } from "@/lib/time";
import { DemoBadge } from "@/components/status-badge";
import { exportHref } from "@/components/export-buttons";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Disclosure } from "@/components/ui/disclosure";
import { HomeStatusCards } from "@/components/dashboard/home-status-cards";
import { clientStatusFromPacing, countStatuses } from "@/lib/client-status";
import { Download, FileText } from "lucide-react";
import { SetupChecklist } from "@/components/setup-checklist";
import { BudgetRolloverBanner } from "@/components/dashboard/budget-rollover-banner";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Banner } from "@/components/ui/banner";
import { buttonVariants } from "@/components/ui/button";
import { InsightCard } from "@/components/insight-card";
import { HomeSummary } from "@/components/dashboard/home-summary";
import { stillCounting } from "@/lib/results";
import type { AttentionClient } from "@/components/dashboard/needs-attention";
import { ExceptionChips, TodaysPriorities } from "@/components/dashboard/action-queue";
import { BriefingCard } from "@/components/dashboard/briefing-card";
import { latestBriefing, rankAttention } from "@/server/briefing";
import { aiConfigured } from "@/server/ai/assistant";
import { BudgetHealth } from "@/components/dashboard/budget-health";

export const dynamic = "force-dynamic";
export const metadata = { title: "Home" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireAgencyStaff();
  const { status } = await searchParams;
  // The full pacing table is Budget Pacing; old links with a status filter still land on it.
  if (status) redirect("/budget-pacing");
  // The shell streams at once; the figures load inside an in-page boundary (not a
  // route loading.tsx, which made value-returning server actions hang).
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1400px]"><PageSkeleton tiles={4} cards={2} /></div>}>
      <Home user={user} />
    </Suspense>
  );
}

/**
 * Home is a daily command center, not a report: how many clients need you,
 * today's top five priorities, an on-request briefing, then four figures for
 * the month with budget health, exceptions and insights one click away.
 * Account managers see only their clients (visibleClientsWhere).
 */
async function Home({ user }: { user: Awaited<ReturnType<typeof requireAgencyStaff>> }) {
  const visible = visibleClientsWhere(user);
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } });
  const today = todayInTimeZone(agency.defaultTimezone);
  // One window for the page: this month so far, against the same days last month.
  const month = resolveRange("mtd", today);
  const lastMonth = comparisonRange(month, "previous_month")!;
  const [clients, mtd, last30] = await Promise.all([loadPacing(visible), portfolioResultsFor(visible, month, lastMonth), portfolioResults(visible, today)]);

  const checklist = user.role === "AGENCY_ADMIN" ? await setupChecklist(user.agencyId) : null;
  if (clients.length === 0) {
    return (
      <div className="mx-auto flex max-w-[1000px] flex-col gap-6">
        <PageHeader className="mb-0" title={`Welcome${user.name.trim() ? `, ${user.name.trim().split(/\s+/)[0]}` : ""}`} description="Add your first client and this page fills in." />
        {checklist ? (
          <>
            {/* Guided first client: connect, pick the account, budget, first sync, first report. */}
            <section aria-labelledby="first-client" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-border bg-surface px-5 py-4">
              <div className="min-w-0 flex-1 basis-72">
                <h2 id="first-client" className="text-[15px] font-semibold">Set up your first client</h2>
                <p className="text-sm text-text-2">About five minutes.</p>
              </div>
              <Link href="/onboarding" className={buttonVariants()}>Start guided setup</Link>
            </section>
            <SetupChecklist steps={checklist.steps} dismissible={false} />
          </>
        ) : (
          <EmptyState kind="not-configured" title="No clients yet" message="Ask an administrator to assign you a client." />
        )}
      </div>
    );
  }

  // Who needs attention (the same rules as Clients), Critical first.
  const reasons = await clientAttention(clients, last30);
  const attention: (AttentionClient & { weight: number; spend: number })[] = clients
    .map((c) => {
      const why = reasons.get(c.client.id) ?? [];
      return { id: c.client.id, name: c.client.name, reasons: why, tier: attentionTier(why) ?? "watch", weight: attentionWeight(why), spend: last30.byClient.get(c.client.id)?.current.spendMinor ?? 0 };
    })
    .filter((c) => c.reasons.length > 0)
    .sort((a, b) => (a.tier === b.tier ? 0 : a.tier === "critical" ? -1 : 1) || b.weight - a.weight || b.spend - a.spend);
  const critical = attention.filter((c) => c.tier === "critical").length;
  // The action queue: same clients and order rule, with manager and budget impact.
  const queue = rankAttention(clients, reasons);
  const [briefing, agencyName] = await Promise.all([
    latestBriefing(user).catch(() => null),
    prisma.agency.findUnique({ where: { id: user.agencyId }, select: { name: true } }).then((a) => a?.name ?? ""),
  ]);

  // Budget health in the most common currency; amounts are never added across currencies.
  const main = mtd.currency;
  const inMain = clients.filter((c) => c.client.currency === main);
  const s = summarize(inMain);
  const counts = { onTrack: 0, over: 0, under: 0, none: 0 };
  for (const c of inMain) {
    const st = c.connectedTotal ? displayPacingStatus(c.connectedTotal).status : null;
    if (st === "ON_TARGET") counts.onTrack++;
    else if (st === "SLIGHTLY_OVER" || st === "OVERSPENDING") counts.over++;
    else if (st === "SLIGHTLY_UNDER" || st === "UNDERSPENDING") counts.under++;
    else counts.none++;
  }
  const combined = s.combined;
  const elapsedPct = combined ? combined.pctPeriodElapsed : null;

  const vs = `${formatDate(lastMonth.from, { month: "short", day: "numeric" })}–${formatDate(lastMonth.to, { day: "numeric" })}`;
  const insights = homeInsights({
    currency: main,
    totals: mtd.totals,
    clients: inMain.map((c) => ({ id: c.client.id, name: c.client.name, goal: mtd.byClient.get(c.client.id)?.goal, current: mtd.byClient.get(c.client.id)?.current ?? { spendMinor: 0, results: 0 }, previous: mtd.byClient.get(c.client.id)?.previous ?? { spendMinor: 0, results: 0 } })),
    budgets: inMain
      .filter((c) => c.connectedTotal && c.connectedTotal.phase === "ACTIVE")
      .map((c) => ({ id: c.client.id, name: c.client.name, varianceMinor: c.connectedTotal!.projectedVarianceMinor, off: forecastOffBudget(c.connectedTotal!.budgetMinor, c.connectedTotal!.projectedVarianceMinor) })),
    previousLabel: "last month",
  });

  const isDemo = clients.some((c) => c.accounts.some((a) => a.isDemo));
  const showChecklist = checklist && !checklist.dismissed;
  // One overall status per client (same rule as Clients): missing data or setup is never On track.
  const statusCounts = countStatuses(clients.map((c) => clientStatusFromPacing(c, reasons.get(c.client.id) ?? []).status));
  const firstName = user.name.trim().split(/\s+/)[0] ?? "";
  const pdf = exportHref("/api/reports/agency", undefined, "pdf");
  const csv = exportHref("/api/reports/agency", undefined, "csv");

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 md:gap-6">
      {/* Daily command center: who needs you, what to do today, then the month. */}
      <PageHeader
        className="mb-0"
        title={`Good ${greeting(agency.defaultTimezone)}${firstName ? `, ${firstName}` : ""}`}
        description={<span className="max-sm:sr-only">Here&apos;s what needs your attention today.</span>}
        meta={<span>{agencyName && <span className="max-sm:hidden">{agencyName} · </span>}{formatDate(today, { weekday: "long", month: "long", day: "numeric" })}{s.typicalAsOf && <> · data through {formatDate(s.typicalAsOf, { month: "short", day: "numeric" })}</>}</span>}
        actions={isDemo ? <DemoBadge /> : undefined}
        secondaryActions={[{ heading: "Export this month", items: [{ href: pdf, label: "Download PDF", download: true, icon: <FileText className="h-4 w-4" aria-hidden /> }, { href: csv, label: "Download CSV", download: true, icon: <Download className="h-4 w-4" aria-hidden /> }] }]}
      />

      <HomeStatusCards counts={statusCounts} critical={critical} mine={user.role === "ACCOUNT_MANAGER"} />

      <TodaysPriorities rows={queue} total={clients.length} />

      {/* Reminders, only when they apply: next month's budgets and unfinished setup. */}
      <div className="flex flex-col gap-3 empty:hidden">
        <BudgetRolloverBanner user={user} />
        {showChecklist && <SetupChecklist steps={checklist.steps} compact />}
      </div>

      <BriefingCard initial={briefing} today={today} aiReady={aiConfigured()} admin={user.role === "AGENCY_ADMIN"} clientLinks={Object.fromEntries(clients.map((c) => [c.client.name, `/clients/${c.client.id}`]))} />

      <section aria-labelledby="month-figures" className="flex flex-col gap-2.5 md:mt-2">
        <h2 id="month-figures" className="type-card-title text-text-2">This month <span className="font-normal text-text-3">· {formatDate(month.from, { month: "long" })} so far</span></h2>
        {mtd.otherCurrencyClients > 0 && (
          <Banner tone="warning">Clients report in more than one currency ({mtd.currencies.join(", ")}). These figures cover {main} clients only; {mtd.otherCurrencyClients} {mtd.otherCurrencyClients === 1 ? "is" : "are"} left out rather than added without conversion.</Banner>
        )}
        <HomeSummary r={mtd} vs={vs} counting={stillCounting(month.to, today)} budget={s.totalBudgetMinor > 0 ? { currency: s.currency, budgetMinor: s.totalBudgetMinor, spentMinor: s.actualToDateMinor, projectedMinor: s.projectedMinor } : null} />
        <Disclosure summary="More details" hint={<span className="max-sm:hidden">Budget health, exceptions and insights</span>} lazy>
          <div className="flex flex-col gap-4">
            <ExceptionChips rows={queue} counts={{ over: counts.over, under: counts.under }} />
            <div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <BudgetHealth
                d={{
                  currency: s.currency,
                  periodName: combined ? formatDate(combined.periodStart, { month: "long" }) : "",
                  budgetMinor: s.totalBudgetMinor,
                  spentMinor: s.actualToDateMinor,
                  projectedMinor: s.projectedMinor,
                  elapsedPct,
                  counts,
                }}
              />
              {insights.length > 0 && (
                <section aria-labelledby="home-insights" className="flex flex-col gap-3">
                  <h3 id="home-insights" className="type-section-title font-semibold">Insights</h3>
                  <div className="grid gap-3">
                    {insights.map((x) => <InsightCard key={x.eyebrow} kind="observation" eyebrow={x.eyebrow} headline={x.headline} detail={x.detail} action={x.action} />)}
                  </div>
                </section>
              )}
            </div>
          </div>
        </Disclosure>
      </section>
    </div>
  );
}


/** "morning" / "afternoon" / "evening" in the agency's time zone. */
function greeting(timeZone: string): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}
