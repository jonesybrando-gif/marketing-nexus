// Budgets page: a short status label and one plain recommended action per
// budget record ("Target $50/day in total spending", "Pause spending"...).
//
// Presentation only. Every input comes from the existing calculations:
// plainBudgetStatus (status), recommendAdjustment (needed per day, budget used
// up), the pacing engine's forecast (projectedVarianceMinor). Nothing here
// forecasts or recalculates. Unit-tested in __tests__/budget-action.test.ts.
//
// Wording: the per-day figure is the total spend per day needed across the
// whole budget record (remaining budget ÷ days left), not a platform's daily
// budget setting, so it reads "Target $X/day in total spending", never
// "Set daily budget to".

import type { StatusTone } from "@/components/ui/status-label";
import type { Adjustment } from "./daily-budget";
import type { PlainBudgetStatus } from "./plain-status";

export type BudgetStatusKey = "over" | "pacing_over" | "pacing_under" | "on_track" | "no_budget" | "unavailable";

/** Short labels and colours: red (over), amber (pacing over or under), green (on track), grey (nothing to judge). Always shown with an icon. */
export const BUDGET_STATUS: Record<BudgetStatusKey, { label: string; tone: StatusTone }> = {
  over: { label: "Over budget", tone: "attention" },
  pacing_over: { label: "Pacing over", tone: "warning" },
  pacing_under: { label: "Pacing under", tone: "warning" },
  on_track: { label: "On track", tone: "ok" },
  no_budget: { label: "No budget set", tone: "setup" },
  unavailable: { label: "Data unavailable", tone: "unavailable" },
};

/** Status filter chips, in this order. */
export const BUDGET_STATUS_KEYS: BudgetStatusKey[] = ["over", "pacing_over", "pacing_under", "on_track", "no_budget", "unavailable"];

/**
 * Default order: over, pacing over, pacing under, then Data unavailable (it still
 * asks for an action), on track, no budget set.
 */
export const BUDGET_STATUS_RANK: Record<BudgetStatusKey, number> = { over: 5, pacing_over: 4, pacing_under: 3, unavailable: 2, on_track: 1, no_budget: 0 };

/** The short status for an existing plain status. A past month that finished under budget is "Pacing under". */
export function budgetStatusKey(s: PlainBudgetStatus): BudgetStatusKey {
  switch (s) {
    case "over":
      return "over";
    case "expected_over":
      return "pacing_over";
    case "expected_under":
    case "ended_under":
      return "pacing_under";
    case "on_track":
      return "on_track";
    case "no_budget":
      return "no_budget";
    default:
      return "unavailable";
  }
}

export type BudgetActionKind = "pause" | "target" | "final" | "set_budget" | "review_data" | "no_change";

export interface BudgetAction {
  kind: BudgetActionKind;
  /** What the column says: "Target $50/day in total spending". */
  label: string;
  /** Narrow screens: "Target $50/day total". */
  shortLabel: string;
  /** The total spend per day the action asks for (kind "target" only). */
  targetDailyMinor: number | null;
  /** One short sentence for the expanded record: why this action. */
  reason: string;
}

export interface BudgetActionInput {
  status: PlainBudgetStatus;
  budgetMinor: number | null;
  spendMinor: number | null;
  /** Days left in the month including today; null once the month has ended. */
  remainingDays: number | null;
  /** The existing daily-budget recommendation (recommendAdjustment). */
  adj: Pick<Adjustment, "kind" | "neededDailyMinor">;
  /** Ad accounts behind the budget record (the target is their combined total). */
  accountCount?: number;
}

const make = (kind: BudgetActionKind, label: string, reason: string, targetDailyMinor: number | null = null, shortLabel = label): BudgetAction => ({ kind, label, shortLabel, targetDailyMinor, reason });

/**
 * One recommended action per budget record, in this order:
 * 1. No budget set → Set monthly budget.
 * 2. Data unavailable → Review account data.
 * 3. Budget used up (spend has passed the budget, or today's spend has used the rest:
 *    recommendAdjustment's PAUSE) → Pause spending; for a month that has ended → Review final spending.
 * 4. Last day of the month or the month has ended → Review final spending.
 * 5. On track → No change needed.
 * 6. Pacing over or under with a needed-per-day figure → Target $X/day in total spending.
 * 7. Otherwise (no figure to give) → Review account data.
 * Never recommends more spending once the budget is used up.
 */
export function budgetAction(i: BudgetActionInput, money: (absMinor: number) => string): BudgetAction {
  if (i.status === "no_budget") return make("set_budget", "Set monthly budget", "No monthly budget is set, so pacing can't be judged.");
  if (i.status === "unavailable") return make("review_data", "Review account data", "There isn't enough spend data to recommend a figure. Check the account connection and sync.");
  const ended = i.remainingDays === null || i.remainingDays <= 0;
  const usedUp = i.status === "over" || i.adj.kind === "PAUSE" || i.adj.kind === "ENDED_OVER";
  if (usedUp) {
    if (ended) return make("final", "Review final spending", "The month has ended over budget. Nothing is left to adjust.");
    return i.status === "over"
      ? make("pause", "Pause spending", "Spend has passed the monthly budget.")
      : make("pause", "Pause spending", "Today's spend has used the rest of the monthly budget.");
  }
  if (ended) return make("final", "Review final spending", "The month has ended. Nothing is left to adjust.");
  if (i.remainingDays === 1) return make("final", "Review final spending", "Last day of the month: too little time left for a daily target to change the result.");
  if (i.status === "on_track") return make("no_change", "No change needed", "Forecast to finish on budget.");
  const needed = i.adj.neededDailyMinor;
  if ((i.status === "expected_over" || i.status === "expected_under") && needed !== null && needed > 0) {
    const n = i.accountCount ?? 1;
    const across = n === 2 ? " across both accounts" : n > 2 ? ` across all ${n} accounts` : "";
    return make(
      "target",
      `Target ${money(needed)}/day in total spending`,
      `About ${money(needed)} a day${across} spends the rest of the budget by month end.`,
      needed,
      `Target ${money(needed)}/day total`,
    );
  }
  return make("review_data", "Review account data", "There isn't enough spend data to recommend a figure.");
}

export interface ConsistencyInput extends BudgetActionInput {
  /** Average daily spend over the last up-to-7 complete days. */
  recentDailySpendMinor: number | null;
}

/** Within ±this percent of recent daily spend, a needed-per-day figure is "about the same" (same as recommendAdjustment). */
const SAME_PCT = 10;

/**
 * Where a record's status and its recommended action could look contradictory,
 * a short explanation (for review and the expanded record); null when they agree.
 */
export function statusActionConflict(i: ConsistencyInput, a: BudgetAction): string | null {
  if (a.kind === "pause" && i.status !== "over") {
    return "Status is judged on spend through the last complete day; today's spend has already used the rest of the budget.";
  }
  const needed = i.adj.neededDailyMinor;
  const recent = i.recentDailySpendMinor;
  if (needed === null || recent === null || recent <= 0 || (a.kind !== "target" && a.kind !== "no_change")) return null;
  const pct = ((needed - recent) / recent) * 100;
  if (a.kind === "no_change" && Math.abs(pct) > SAME_PCT) {
    return `Forecast to finish on budget, but the target per day is ${Math.round(Math.abs(pct))}% ${pct > 0 ? "above" : "below"} recent daily spend.`;
  }
  if (a.kind === "target" && i.status === "expected_under" && pct < -SAME_PCT) {
    return "Forecast to finish under budget, but the target per day is below recent daily spend (spending picked up recently).";
  }
  if (a.kind === "target" && i.status === "expected_over" && pct > SAME_PCT) {
    return "Forecast to finish over budget, but the target per day is above recent daily spend (spending slowed recently).";
  }
  return null;
}

export interface PriorityInput {
  status: PlainBudgetStatus;
  clientName: string;
  platform: string;
  budgetMinor: number | null;
  spendMinor: number | null;
  /** The pacing engine's month-end forecast minus budget (+ over, − under). */
  projectedVarianceMinor?: number | null;
  /** Share of the month elapsed with complete data. */
  elapsedFraction: number | null;
}

/**
 * How big the issue is, in money, from existing figures: over → amount over;
 * pacing over or under → the forecast's distance from budget (or, without a
 * forecast, distance from expected spend so far; for a finished month, the
 * amount left unspent); no budget → spend so far; otherwise the budget.
 */
export function issueSize(r: PriorityInput): number {
  const { budgetMinor: b, spendMinor: s } = r;
  switch (budgetStatusKey(r.status)) {
    case "over":
      return b !== null && s !== null ? s - b : 0;
    case "pacing_over":
    case "pacing_under":
      if (r.projectedVarianceMinor != null) return Math.abs(r.projectedVarianceMinor);
      if (b === null || s === null) return 0;
      if (r.status === "ended_under") return b - s;
      return r.elapsedFraction !== null ? Math.abs(s - b * Math.min(1, r.elapsedFraction)) : 0;
    case "no_budget":
      return s ?? 0;
    default:
      return b ?? 0;
  }
}

/** Default sort: over, pacing over, pacing under, data unavailable, on track, no budget; the biggest issue first within each; then client and platform. */
export function compareBudgetPriority(a: PriorityInput, b: PriorityInput): number {
  return (
    BUDGET_STATUS_RANK[budgetStatusKey(b.status)] - BUDGET_STATUS_RANK[budgetStatusKey(a.status)] ||
    issueSize(b) - issueSize(a) ||
    a.clientName.localeCompare(b.clientName) ||
    a.platform.localeCompare(b.platform)
  );
}

const ACTION_RANK: Record<BudgetActionKind, number> = { pause: 5, target: 4, review_data: 3, final: 2, set_budget: 1, no_change: 0 };

/** Sorting by the Recommended action column: most urgent action first, then the larger daily target. */
export function compareActions(a: BudgetAction, b: BudgetAction): number {
  return ACTION_RANK[b.kind] - ACTION_RANK[a.kind] || (b.targetDailyMinor ?? 0) - (a.targetDailyMinor ?? 0);
}
