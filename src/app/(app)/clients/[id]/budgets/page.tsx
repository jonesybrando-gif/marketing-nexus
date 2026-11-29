import Link from "next/link";
import { clientBackHref } from "@/lib/client-nav";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { addDays, dateToIso, isoToDate, maxDate, minDate, monthBounds, todayInTimeZone } from "@/lib/pacing/dates";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Disclosure } from "@/components/ui/disclosure";
import { StatusSentence } from "@/components/budgets/budget-overview";
import { classifySimplePacing } from "@/lib/pacing/simple";
import { budgetSentence, plainBudgetStatus } from "@/lib/pacing/plain-status";
import { DeleteBudgetButton, NewBudgetForm, RepeatToggle, ReviseBudgetForm } from "./forms";
import { loadPacing } from "@/server/pacing-service";
import { isWholeMonth } from "@/lib/budget-rollover";
import { PaceBar } from "@/components/dashboard/pace-bar";
import type { PacingRow } from "@/server/pacing-service";

export const dynamic = "force-dynamic";

const DIST_LABEL = { EVEN: "Even", BUSINESS_DAYS: "Business days", WEEKEND_WEIGHTED: "Weekend-weighted", CUSTOM_WEEKDAY: "Custom weekday", CUSTOM_DAILY: "Custom daily" } as const;

export default async function BudgetsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const back = clientBackHref(id, await searchParams, "settings");
  await requireClientEdit(id);
  const client = await prisma.client.findUniqueOrThrow({
    where: { id },
    include: { accounts: { include: { campaigns: { where: { excludedAt: null } } } } },
  });
  const today = todayInTimeZone(client.timezone);
  const month = monthBounds(today);
  // Pacing for the current period (this also carries repeating budgets into a new month first).
  const [pacing] = await loadPacing({ id }).catch(() => []);
  const resultByBudget = new Map<string, NonNullable<PacingRow["result"]>>();
  for (const r of [...(pacing?.rows ?? []), ...(pacing?.subRows ?? [])]) if (r.result) resultByBudget.set(r.key, r.result);
  const budgets = await prisma.budget.findMany({
    where: { clientId: id, periodEnd: { gte: isoToDate(addDays(month.start, -62)) } },
    include: { revisions: { orderBy: { effectiveDate: "asc" }, include: { createdBy: { select: { name: true } } } }, account: true, campaign: true },
    orderBy: [{ periodStart: "desc" }, { scope: "asc" }],
  });
  // Current and upcoming periods first; earlier ones (still editable: repeat, delete) under Past budgets.
  const current = budgets.filter((b) => dateToIso(b.periodEnd) >= today);
  const past = budgets.filter((b) => dateToIso(b.periodEnd) < today);
  const targetLabel = (b: (typeof budgets)[number]) => (b.scope === "CLIENT" ? "Combined client budget" : b.scope === "ACCOUNT" ? `${PLATFORM_LABEL[b.account!.platform]} · ${b.account!.name}` : `Campaign · ${b.campaign!.name}`);
  const accounts = client.accounts.map((a) => ({ id: a.id, label: `${PLATFORM_LABEL[a.platform]} · ${a.name}` }));
  const campaigns = client.accounts.flatMap((a) => a.campaigns.map((c) => ({ id: c.id, label: `${PLATFORM_LABEL[a.platform]} · ${c.name}` })));

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <PageHeader
        className="mb-0"
        eyebrow={<Link href={back} className="inline-flex min-h-11 items-center gap-1 text-sm text-text-2 hover:text-text md:min-h-0"><ChevronLeft className="h-4 w-4" aria-hidden /> {client.name}</Link>}
        title="Budgets"
        description="Marketing Nexus recommends; it doesn't change your ad accounts."
      />

      <Card>
        <CardHeader>
          <CardTitle>Add a budget</CardTitle>
        </CardHeader>
        <CardContent>
          <NewBudgetForm clientId={id} accounts={accounts} campaigns={campaigns} defaultStart={month.start} defaultEnd={month.end} />
        </CardContent>
      </Card>

      {current.map((b) => {
        const start = dateToIso(b.periodStart);
        const end = dateToIso(b.periodEnd);
        const current = b.revisions.at(-1)!;
        const target = targetLabel(b);
        const active = start <= today && today <= end;
        const whole = isWholeMonth(start, end);
        const result = active ? resultByBudget.get(b.id) : undefined;
        return (
          <Card key={b.id}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle>{target}</CardTitle>
                  <CardDescription>
                    {formatDate(start, { month: "short", day: "numeric", year: "numeric" })} – {formatDate(end, { month: "short", day: "numeric", year: "numeric" })}
                    {active && " · current period"}
                    {whole && b.repeatsMonthly && " · repeats monthly"}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-semibold tabular">{formatMoney(Number(current.amountMinor), b.currency)}</span>
                  <DeleteBudgetButton clientId={id} budgetId={b.id} />
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {result && <BudgetProgress result={result} currency={b.currency} endLabel={whole ? "Expected month-end" : `Expected by ${formatDate(end)}`} />}
              <Disclosure lazy summary="Settings and history" hint={`${b.revisions.length} change${b.revisions.length === 1 ? "" : "s"}`}>
                <div className="flex flex-col gap-3">
                  <p className="text-xs text-text-2">
                    {DIST_LABEL[b.distribution]} distribution{b.weekendWeight && ` (weekend ×${Number(b.weekendWeight)})`} · {b.forecastModel === "STRAIGHT_LINE" ? "straight-line forecast" : "7-day trend forecast"}
                    {Array.isArray(b.pauses) && (b.pauses as { start: string; end: string }[]).map((p) => ` · paused ${formatDate(p.start)}–${formatDate(p.end)}`)}
                  </p>
                  <RepeatToggle clientId={id} budgetId={b.id} repeats={b.repeatsMonthly} wholeMonth={whole} />
                  <ol className="flex flex-col gap-1 text-xs text-text-2">
                    {b.revisions.map((r, i) => (
                      <li key={r.id} className="tabular">
                        <span className="font-medium text-text">{formatMoney(Number(r.amountMinor), b.currency)}</span> effective {formatDate(dateToIso(r.effectiveDate))}
                        {i > 0 && " (mid-period change — the remaining budget is re-spread over the remaining days)"}
                        {r.note && ` · ${r.note}`}
                        {r.createdBy && ` · by ${r.createdBy.name}`}
                      </li>
                    ))}
                  </ol>
                  {end >= today && <ReviseBudgetForm clientId={id} budgetId={b.id} defaultDate={maxDate(start, minDate(today, end))} min={start} max={end} />}
                </div>
              </Disclosure>
            </CardContent>
          </Card>
        );
      })}
      {past.length > 0 && (
        <Disclosure variant="card" headingLevel={2} lazy summary="Past budgets" hint={`${past.length} earlier period${past.length === 1 ? "" : "s"}`}>
          <ul className="flex flex-col divide-y divide-border">
            {past.map((b) => {
              const start = dateToIso(b.periodStart);
              const end = dateToIso(b.periodEnd);
              const current = b.revisions.at(-1)!;
              return (
                <li key={b.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{targetLabel(b)}</p>
                      <p className="text-xs text-text-2">{formatDate(start, { month: "short", day: "numeric", year: "numeric" })} – {formatDate(end, { month: "short", day: "numeric", year: "numeric" })}{isWholeMonth(start, end) && b.repeatsMonthly && " · repeats monthly"}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular">{formatMoney(Number(current.amountMinor), b.currency)}</span>
                      <DeleteBudgetButton clientId={id} budgetId={b.id} />
                    </div>
                  </div>
                  <p className="text-xs text-text-2">
                    {DIST_LABEL[b.distribution]} distribution{b.weekendWeight && ` (weekend ×${Number(b.weekendWeight)})`} · {b.forecastModel === "STRAIGHT_LINE" ? "straight-line forecast" : "7-day trend forecast"}
                    {Array.isArray(b.pauses) && (b.pauses as { start: string; end: string }[]).map((p) => ` · paused ${formatDate(p.start)}–${formatDate(p.end)}`)}
                  </p>
                  <RepeatToggle clientId={id} budgetId={b.id} repeats={b.repeatsMonthly} wholeMonth={isWholeMonth(start, end)} />
                  <ol className="flex flex-col gap-1 text-xs text-text-2">
                    {b.revisions.map((r, i) => (
                      <li key={r.id} className="tabular">
                        <span className="font-medium text-text">{formatMoney(Number(r.amountMinor), b.currency)}</span> effective {formatDate(dateToIso(r.effectiveDate))}
                        {i > 0 && " (mid-period change — the remaining budget is re-spread over the remaining days)"}
                        {r.note && ` · ${r.note}`}
                        {r.createdBy && ` · by ${r.createdBy.name}`}
                      </li>
                    ))}
                  </ol>
                </li>
              );
            })}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

/**
 * The current period, most important first: spent so far, remaining, the
 * month-end estimate and the recommended daily spend, then the status in
 * plain words with one sentence built from those figures, and the pace bar.
 * Every number is the pacing engine's.
 */
function BudgetProgress({ result: r, currency, endLabel }: { result: NonNullable<PacingRow["result"]>; currency: string; endLabel: string }) {
  const money = (m: number) => formatMoney(m, currency, { whole: true });
  const consumed = r.budgetMinor > 0 ? (r.actualToDateMinor / r.budgetMinor) * 100 : 0;
  const expected = r.budgetMinor > 0 ? (r.expectedToDateMinor / r.budgetMinor) * 100 : 0;
  const left = r.budgetMinor - r.actualToDateMinor;
  const started = r.phase !== "NOT_STARTED";
  const spend = started ? r.actualToDateMinor : null;
  const pace = classifySimplePacing({ budgetMinor: r.budgetMinor, spendMinor: spend, elapsedFraction: r.totalDays ? Math.min(1, r.elapsedDays / r.totalDays) : null }, money);
  const variance = r.phase === "ACTIVE" ? r.projectedVarianceMinor : null;
  const status = plainBudgetStatus({ budgetMinor: r.budgetMinor, spendMinor: spend, projectedVarianceMinor: variance, remainingDays: r.phase === "ENDED" ? null : r.remainingDays }, pace, money);
  const recommended = r.phase === "ACTIVE" && r.requiredDailyMinor !== null && status.status !== "on_track" ? r.requiredDailyMinor : null;
  const facts: [string, string, string?][] = [
    ["Spent so far", started ? money(r.actualToDateMinor) : "—"],
    [left < 0 ? "Over budget" : "Remaining", started ? money(Math.abs(left)) : "—", left < 0 ? "text-critical-ink" : undefined],
    [endLabel, r.phase === "ACTIVE" ? money(r.projectedMinor) : "—"],
    ["Recommended daily spend", recommended === null ? "—" : recommended <= 0 ? "Budget used up" : `${money(recommended)}/day`],
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {facts.map(([k, v, tone]) => (
          <div key={k}>
            <dt className="text-xs text-text-3">{k}</dt>
            <dd className={`text-base font-semibold tabular ${tone ?? ""}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <StatusSentence tone={status.tone} detail={status.detail} sentence={started ? budgetSentence(status, { budgetMinor: r.budgetMinor, spendMinor: spend, projectedVarianceMinor: variance, hasRecommendation: recommended !== null && recommended > 0 }, money) : "Data unavailable. No spend data for this period yet."} />
      {started && <div className="max-w-xl"><PaceBar consumed={consumed} elapsed={r.pctPeriodElapsed} expected={expected} status={r.status} /></div>}
    </div>
  );
}
