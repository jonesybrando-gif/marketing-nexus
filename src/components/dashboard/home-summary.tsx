import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { MetricCard } from "../ui/metric-card";
import { formatMoney, formatNumber } from "@/lib/money";
import { costPerResult, describeChange, type ChangeWords } from "@/lib/portfolio";
import type { PortfolioResults } from "@/server/portfolio";

function ChangeLine({ c, short }: { c: ChangeWords; short: string }) {
  const tone = c.verdict === "better" ? "text-good-ink" : c.verdict === "worse" ? "text-critical-ink" : "text-text-2";
  const Icon = c.pct === null || c.verdict === "same" || c.verdict === "none" || c.verdict === "too_few" ? Minus : c.pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={`flex items-center gap-1 ${tone}`} title={c.text}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span aria-hidden>{short}</span>
      <span className="sr-only">{c.text}</span>
    </p>
  );
}

/** "Down 24% vs Sep 1–25", "About the same as Sep 1–25", "Too few to compare", "Up 8% vs Sep 1–25 · still counting". */
function shortChange(c: ChangeWords, vs: string): string {
  if (c.verdict === "too_few") return "Too few to compare";
  if (c.verdict === "none" || c.pct === null) return "No earlier data";
  if (c.verdict === "same") return `About the same as ${vs}`;
  const base = `${c.pct > 0 ? "Up" : "Down"} ${Math.round(Math.abs(c.pct))}% vs ${vs}`;
  return c.verdict === "counting" ? `${base} · still counting` : base;
}

/** The budget figure on Home: spent so far against the month's budgets, and where it is heading (pacing engine). */
export interface HomeBudget {
  currency: string;
  budgetMinor: number;
  spentMinor: number;
  projectedMinor: number;
}

/**
 * Home's This Month: four headline figures for the month so far — spend,
 * results and cost per result (compared with the same days last month) and
 * budget used. Budget health, insights and exceptions sit under "More
 * details"; who needs attention is in the cards and priorities above.
 */
export function HomeSummary({ r, vs, budget, counting = false }: { r: PortfolioResults; vs: string; budget: HomeBudget | null; counting?: boolean }) {
  const c = r.currency;
  const { current: cur, previous: prev } = r.totals;
  const money = (m: number) => formatMoney(m, c, { whole: true });
  const counts = { current: cur.results, previous: prev.results };
  const cpr = costPerResult(cur);
  const prevCpr = costPerResult(prev);
  const spend = describeChange({ current: cur.spendMinor, previous: prev.spendMinor, better: "neutral", format: money });
  const results = describeChange({ current: cur.results, previous: prev.results, better: "up", format: (n) => formatNumber(n, 0), counts, stillCounting: counting });
  const cost = describeChange({ current: cpr, previous: prevCpr, better: "down", format: (n) => formatMoney(n, c), counts, stillCounting: counting });
  const bm = (m: number) => formatMoney(m, budget?.currency ?? c, { whole: true });
  const variance = budget ? budget.projectedMinor - budget.budgetMinor : 0;
  return (
    <section aria-label="Agency performance this month" className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
      <MetricCard size="md" label="Ad spend" info="Total ad spend across your clients this month so far. More or less spend is neither good nor bad on its own." value={money(cur.spendMinor)} change={<ChangeLine c={spend} short={shortChange(spend, vs)} />} />
      <MetricCard size="md" label="Results" info="Each client's main result, as set by its goal: leads, calls, sales or bookings reported by the ad platforms, each counted once. Clicks for awareness clients aren't added in when other goals are present." value={formatNumber(cur.results, 0)} change={<ChangeLine c={results} short={shortChange(results, vs)} />} />
      <MetricCard size="md" label="Cost per result" info="Ad spend divided by results: what one result cost on average. Lower is better." value={cpr === null ? "—" : formatMoney(cpr, c)} change={<ChangeLine c={cost} short={shortChange(cost, vs)} />} />
      <MetricCard
        size="md"
        label="Budget used"
        info="Spent so far against this month's budgets, for clients with a connected budget. The projection is the pacing forecast: an estimate, not actual spend."
        href="/budget-pacing"
        value={budget && budget.budgetMinor > 0 ? `${Math.round((budget.spentMinor / budget.budgetMinor) * 100)}%` : "No budgets"}
        change={
          budget && budget.budgetMinor > 0 ? (
            <span className="text-text-2">
              {bm(budget.spentMinor)} of {bm(budget.budgetMinor)}
              {Math.abs(variance) > budget.budgetMinor * 0.05 && <span className="block">Projected {bm(Math.abs(variance))} {variance > 0 ? "over" : "under"}</span>}
            </span>
          ) : <span className="text-text-3">Set budgets on Budgets</span>
        }
      />
    </section>
  );
}
