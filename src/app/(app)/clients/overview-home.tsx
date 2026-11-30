import Link from "next/link";
import { visibleClientsWhere } from "@/server/access";
import { prisma } from "@/server/db";
import { loadPacing, summarize } from "@/server/pacing-service";
import { clientAttention, portfolioResults, portfolioResultsFor } from "@/server/portfolio";
import { setupChecklist } from "@/server/first-run";
import { forecastOffBudget } from "@/lib/portfolio";
import { homeInsights } from "@/lib/home-insights";
import { comparisonRange, resolveRange } from "@/lib/date-ranges";
import { displayPacingStatus } from "@/lib/pacing/display-status";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { formatDate } from "@/lib/time";
import type { SessionUser } from "@/lib/access";
import { DemoBadge } from "@/components/status-badge";
import { exportHref } from "@/components/export-buttons";
import { Download, FileText } from "lucide-react";
import { SetupChecklist } from "@/components/setup-checklist";
import { BudgetRolloverBanner } from "@/components/dashboard/budget-rollover-banner";
import { Banner } from "@/components/ui/banner";
import { buttonVariants } from "@/components/ui/button";
import { InsightCard } from "@/components/insight-card";
import { HomeSummary } from "@/components/dashboard/home-summary";
import { stillCounting } from "@/lib/results";
import { ExceptionChips } from "@/components/dashboard/action-queue";
import { BriefingDrawer } from "@/components/dashboard/briefing-drawer";
import { latestBriefing, rankAttention } from "@/server/briefing";
import { aiConfigured } from "@/server/ai/assistant";
import { BudgetHealth } from "@/components/dashboard/budget-health";

// Home's features inside Client Overview (Nov 30 nav brief), moved from the former Home page
// (/dashboard): the month's figures with budget health, exceptions, insights and exports under
// "This month"; the setup checklist and next month's budget reminder as one contextual banner;
// the daily briefing behind a "Daily briefing" button. Today's priorities is the Clients view's
// Needs attention tab, so it isn't repeated. Account managers see only their clients
// (visibleClientsWhere), as on Home.

/**
 * Reminders, only when they apply (the same logic as Home): next month's
 * budgets (from the 25th) and the unfinished setup checklist (admins). With no
 * clients yet, admins get the guided first-client setup here.
 */
export async function OverviewReminders({ user, clientCount }: { user: SessionUser; clientCount: number }) {
  const checklist = user.role === "AGENCY_ADMIN" ? await setupChecklist(user.agencyId).catch(() => null) : null;
  if (clientCount === 0) {
    return checklist ? (
      <section aria-label="Getting started" className="flex flex-col gap-3">
        {/* Guided first client: connect, pick the account, budget, first sync, first report. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-border bg-surface px-5 py-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-[15px] font-semibold">Set up your first client</h2>
            <p className="text-sm text-text-2">About five minutes.</p>
          </div>
          <Link href="/onboarding" className={buttonVariants()}>Start guided setup</Link>
        </div>
        <SetupChecklist steps={checklist.steps} dismissible={false} />
      </section>
    ) : null;
  }
  // The setup checklist isn't shown here once there are clients (Brandon, Nov 30); it stays in guided setup (/onboarding).
  return (
    // One banner: each reminder that applies is a row inside it (their own frames are dropped).
    <div role="region" aria-label="Reminders" className="card-frame flex flex-col gap-px overflow-hidden bg-border empty:hidden [&>*]:rounded-none! [&>*]:border-0! [&>*]:shadow-none!">
      <BudgetRolloverBanner user={user} />
    </div>
  );
}

/** "Daily briefing": the saved briefing in a drawer; AI writes a new one only when asked (same as Home). */
export async function OverviewBriefing({ user }: { user: SessionUser }) {
  const visible = visibleClientsWhere(user);
  const [agency, briefing, clients] = await Promise.all([
    prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } }),
    latestBriefing(user).catch(() => null),
    prisma.client.findMany({ where: visible, select: { id: true, name: true } }),
  ]);
  return (
    <BriefingDrawer
      initial={briefing}
      defaultOpen
      hideButton
      today={todayInTimeZone(agency.defaultTimezone)}
      aiReady={aiConfigured()}
      admin={user.role === "AGENCY_ADMIN"}
      clientLinks={Object.fromEntries(clients.map((c) => [c.name, `/clients/${c.id}`]))}
    />
  );
}

/**
 * Home's month figures (inside the "This month" disclosure): this month so
 * far against the same days last month, budget health, exceptions, insights
 * and the agency export.
 */
export async function ThisMonth({ user }: { user: SessionUser }) {
  const visible = visibleClientsWhere(user);
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } });
  const today = todayInTimeZone(agency.defaultTimezone);
  // One window for the page: this month so far, against the same days last month.
  const month = resolveRange("mtd", today);
  const lastMonth = comparisonRange(month, "previous_month")!;
  const [clients, mtd, last30] = await Promise.all([loadPacing(visible), portfolioResultsFor(visible, month, lastMonth), portfolioResults(visible, today)]);
  if (clients.length === 0) return <p className="type-body text-text-2">Add a client and this month&apos;s figures appear here.</p>;

  // Who needs attention (the same rules as Clients), for the exception counts.
  const reasons = await clientAttention(clients, last30);
  const queue = rankAttention(clients, reasons);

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
  const pdf = exportHref("/api/reports/agency", undefined, "pdf");
  const csv = exportHref("/api/reports/agency", undefined, "csv");
  const exportLink = "inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-brand-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-8";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-small text-text-3">
        <span>
          {formatDate(month.from, { month: "long" })} so far
          {s.typicalAsOf && <> · data through {formatDate(s.typicalAsOf, { month: "short", day: "numeric" })}</>}
        </span>
        {isDemo && <DemoBadge />}
        <span className="flex flex-wrap items-center gap-x-4 sm:ml-auto">
          <a href={pdf} download className={exportLink}><FileText className="h-4 w-4" aria-hidden /> Download PDF</a>
          <a href={csv} download className={exportLink}><Download className="h-4 w-4" aria-hidden /> Download CSV</a>
        </span>
      </div>
      {mtd.otherCurrencyClients > 0 && (
        <Banner tone="warning">Clients report in more than one currency ({mtd.currencies.join(", ")}). These figures cover {main} clients only; {mtd.otherCurrencyClients} {mtd.otherCurrencyClients === 1 ? "is" : "are"} left out rather than added without conversion.</Banner>
      )}
      <HomeSummary r={mtd} vs={vs} counting={stillCounting(month.to, today)} budget={s.totalBudgetMinor > 0 ? { currency: s.currency, budgetMinor: s.totalBudgetMinor, spentMinor: s.actualToDateMinor, projectedMinor: s.projectedMinor } : null} />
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
  );
}
