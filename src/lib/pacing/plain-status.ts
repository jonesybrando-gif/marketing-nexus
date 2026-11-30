// Budgets in plain words: one status per budget row ("Already over budget",
// "Expected to go over budget", "Expected to finish under budget", "On track",
// "No budget set", "Data unavailable") and one sentence for a budget's detail.
//
// Presentation only: every input comes from the existing calculations
// (classifySimplePacing for pace so far, the pacing engine's month-end forecast
// for projectedVarianceMinor, forecastOffBudget for "clearly off budget").
// Nothing here forecasts or recalculates. Unit-tested in
// lib/pacing/__tests__/plain-status.test.ts.

import { forecastOffBudget } from "../portfolio";
import type { StatusTone } from "@/components/ui/status-label";
import { classifySimplePacing, type SimpleStatusInfo } from "./simple";

export type PlainBudgetStatus = "over" | "expected_over" | "expected_under" | "ended_under" | "on_track" | "no_budget" | "unavailable";

export const PLAIN_BUDGET_LABEL: Record<PlainBudgetStatus, string> = {
  over: "Already over budget",
  expected_over: "Expected to go over budget",
  expected_under: "Expected to finish under budget",
  ended_under: "Finished under budget",
  on_track: "On track",
  no_budget: "No budget set",
  unavailable: "Data unavailable",
};

export const PLAIN_BUDGET_TONE: Record<PlainBudgetStatus, StatusTone> = {
  over: "attention",
  expected_over: "warning",
  expected_under: "warning",
  ended_under: "warning",
  on_track: "ok",
  no_budget: "setup",
  unavailable: "unavailable",
};

/** Default order on Budgets: what needs attention first, rows with nothing to judge last. */
export const PLAIN_BUDGET_RANK: Record<PlainBudgetStatus, number> = { over: 6, expected_over: 5, expected_under: 4, ended_under: 3, unavailable: 2, on_track: 1, no_budget: 0 };

export interface PlainStatusInput {
  budgetMinor: number | null;
  spendMinor: number | null;
  /** The pacing engine's month-end forecast minus budget (+ over, − under); null when there is none. */
  projectedVarianceMinor?: number | null;
  /** Days left in the month including today; null once the month has ended. */
  remainingDays: number | null;
}

export interface PlainStatus {
  status: PlainBudgetStatus;
  label: string;
  tone: StatusTone;
  /** Why, in one short sentence (tooltip and screen readers). */
  detail: string;
}

/**
 * Already over budget: spent more than the budget.
 * Expected to go over / finish under: the month-end forecast is off budget by more than
 *   max($100, 5%) (the same threshold as Home and alerts); without a forecast, pace so far
 *   is more than 10% ahead of or behind where it should be (classifySimplePacing).
 * Finished under budget: a past month that ended clearly under (pace below expected at the end).
 * No budget set / Data unavailable: nothing to judge. Missing data is never "On track".
 */
export function plainBudgetStatus(row: PlainStatusInput, pace: SimpleStatusInfo, money: (absMinor: number) => string): PlainStatus {
  const make = (status: PlainBudgetStatus, detail: string): PlainStatus => ({ status, label: PLAIN_BUDGET_LABEL[status], tone: PLAIN_BUDGET_TONE[status], detail });
  if (row.budgetMinor === null) return make("no_budget", "No budget set for this month.");
  if (row.spendMinor === null) return make("unavailable", "No spend data yet. Check the account connection.");
  if (row.spendMinor > row.budgetMinor) return make("over", `${money(row.spendMinor - row.budgetMinor)} over the monthly budget.`);
  if (pace.status === "UNKNOWN") return make("unavailable", pace.message);
  const ended = row.remainingDays === null;
  if (ended) return pace.status === "UNDERSPENDING" ? make("ended_under", pace.message) : make("on_track", pace.message);
  const v = row.projectedVarianceMinor;
  if (v != null) {
    if (forecastOffBudget(row.budgetMinor, v)) return v > 0 ? make("expected_over", `Forecast ${money(v)} over budget by month end.`) : make("expected_under", `Forecast ${money(-v)} under budget by month end.`);
    return make("on_track", "Forecast to finish on budget.");
  }
  if (pace.status === "OVERSPENDING") return make("expected_over", pace.message);
  if (pace.status === "UNDERSPENDING") return make("expected_under", pace.message);
  return make("on_track", pace.message);
}

/**
 * One plain-English sentence for a budget's detail, built only from figures
 * already shown beside it: "Expected to finish $751 under budget. Spend about
 * $601 a day to finish closer to your monthly budget." The second sentence
 * appears only when a positive needed-per-day figure is shown beside it
 * (remaining budget ÷ days left, from the existing calculations).
 */
export function budgetSentence(s: PlainStatus, o: { budgetMinor: number | null; spendMinor: number | null; projectedVarianceMinor?: number | null; neededDailyMinor?: number | null }, money: (absMinor: number) => string): string {
  const needed = o.neededDailyMinor != null && o.neededDailyMinor > 0 ? o.neededDailyMinor : null;
  const v = o.projectedVarianceMinor;
  switch (s.status) {
    case "over":
      return `Already ${money(o.spendMinor! - o.budgetMinor!)} over budget.`;
    case "expected_over": {
      const tail = needed !== null ? ` Spend about ${money(needed)} a day to stay within your monthly budget.` : "";
      return v != null && v > 0 ? `Expected to finish ${money(v)} over budget.${tail}` : `Spending is ahead of pace.${tail}`;
    }
    case "expected_under": {
      const tail = needed !== null ? ` Spend about ${money(needed)} a day to finish closer to your monthly budget.` : "";
      return v != null && v < 0 ? `Expected to finish ${money(-v)} under budget.${tail}` : `Spending is behind pace.${tail}`;
    }
    case "ended_under":
      return o.budgetMinor !== null && o.spendMinor !== null ? `Finished ${money(o.budgetMinor - o.spendMinor)} under budget.` : "Finished under budget.";
    case "on_track":
      return "On track to finish on budget.";
    case "no_budget":
      return "No budget set for this month.";
    default:
      return "Not enough data to judge pacing yet.";
  }
}

/** The parts of a pacing engine result (lib/pacing/engine PacingResult) the plain status needs. */
export interface EngineResultForStatus {
  budgetMinor: number;
  actualToDateMinor: number;
  projectedVarianceMinor: number;
  phase: "NOT_STARTED" | "ACTIVE" | "ENDED" | string;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
}

/**
 * The plain status of one engine result, exactly as a client's Budgets page
 * judges it: pace so far from classifySimplePacing, the month-end forecast only
 * while the period is running, no remaining days once it has ended.
 * Shared by the client Budgets page and the Clients list so both say the same.
 */
export function plainStatusOfResult(r: EngineResultForStatus, money: (absMinor: number) => string): PlainStatus {
  const started = r.phase !== "NOT_STARTED";
  const spend = started ? r.actualToDateMinor : null;
  const pace = classifySimplePacing({ budgetMinor: r.budgetMinor, spendMinor: spend, elapsedFraction: r.totalDays ? Math.min(1, r.elapsedDays / r.totalDays) : null }, money);
  const variance = r.phase === "ACTIVE" ? r.projectedVarianceMinor : null;
  return plainBudgetStatus({ budgetMinor: r.budgetMinor, spendMinor: spend, projectedVarianceMinor: variance, remainingDays: r.phase === "ENDED" ? null : r.remainingDays }, pace, money);
}

/** Whether a status asks for a change in daily spend (the Needed per day figure is then shown prominently). */
export function needsAdjustment(s: PlainBudgetStatus): boolean {
  return s === "over" || s === "expected_over" || s === "expected_under";
}

/**
 * A client's budget status for the Clients list, from its combined connected
 * budget (the pacing engine's connectedTotal): the same rule as the client's
 * Budgets page. With no connected budget it is Data unavailable when a budget
 * is set but has no spend data yet, otherwise No budget set.
 */
export function clientBudgetStatus(total: EngineResultForStatus | null, budgetWithoutData: boolean, money: (absMinor: number) => string): PlainStatus {
  if (total) return plainStatusOfResult(total, money);
  const status: PlainBudgetStatus = budgetWithoutData ? "unavailable" : "no_budget";
  return { status, label: PLAIN_BUDGET_LABEL[status], tone: PLAIN_BUDGET_TONE[status], detail: budgetWithoutData ? "No spend data yet. Check the account connection." : "No budget set for this month." };
}
