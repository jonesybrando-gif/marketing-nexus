import { describe, expect, it } from "vitest";
import { classifySimplePacing } from "../simple";
import { plainBudgetStatus } from "../plain-status";
import { recommendAdjustment } from "../daily-budget";
import {
  BUDGET_STATUS,
  BUDGET_STATUS_KEYS,
  budgetAction,
  budgetStatusKey,
  compareActions,
  compareBudgetPriority,
  issueSize,
  statusActionConflict,
  type BudgetActionInput,
} from "../budget-action";
import { STATUS_TONES } from "@/components/ui/status-label";

const money = (m: number) => `$${Math.round(m / 100).toLocaleString("en-US")}`;

/** A budget record run through the existing status and adjustment logic, as the Budgets page does. */
function record(o: Partial<{ budgetMinor: number | null; spendMinor: number | null; spendToDateMinor: number | null; elapsedFraction: number | null; projectedVarianceMinor: number | null; remainingDays: number | null; currentDailyMinor: number | null; recentDailySpendMinor: number | null; accountCount: number }> = {}) {
  const r = { budgetMinor: 300_000, spendMinor: 150_000, spendToDateMinor: 155_000, elapsedFraction: 0.5, projectedVarianceMinor: 0, remainingDays: 15, currentDailyMinor: 10_000, recentDailySpendMinor: 10_000, accountCount: 1, ...o };
  const status = plainBudgetStatus(r, classifySimplePacing(r, money), money).status;
  const adj = recommendAdjustment({ budgetMinor: r.budgetMinor, spendToDateMinor: r.spendToDateMinor, remainingDays: r.remainingDays, currentDailyMinor: r.currentDailyMinor, currentDailyNote: null, recentDailySpendMinor: r.recentDailySpendMinor });
  const input: BudgetActionInput & { recentDailySpendMinor: number | null } = { status, budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, remainingDays: r.remainingDays, adj, accountCount: r.accountCount, recentDailySpendMinor: r.recentDailySpendMinor };
  const action = budgetAction(input, money);
  return { status, key: budgetStatusKey(status), label: BUDGET_STATUS[budgetStatusKey(status)].label, adj, action, conflict: statusActionConflict(input, action) };
}

describe("status labels", () => {
  it("maps every existing status to one of the six short labels", () => {
    expect(budgetStatusKey("over")).toBe("over");
    expect(budgetStatusKey("expected_over")).toBe("pacing_over");
    expect(budgetStatusKey("expected_under")).toBe("pacing_under");
    expect(budgetStatusKey("ended_under")).toBe("pacing_under");
    expect(budgetStatusKey("on_track")).toBe("on_track");
    expect(budgetStatusKey("no_budget")).toBe("no_budget");
    expect(budgetStatusKey("unavailable")).toBe("unavailable");
    expect(BUDGET_STATUS_KEYS.map((k) => BUDGET_STATUS[k].label)).toEqual(["Over budget", "Pacing over", "Pacing under", "On track", "No budget set", "Data unavailable"]);
  });

  it("uses red, amber, green and grey, always with an icon", () => {
    expect(BUDGET_STATUS.over.tone).toBe("attention");
    expect(BUDGET_STATUS.pacing_over.tone).toBe("warning");
    expect(BUDGET_STATUS.pacing_under.tone).toBe("warning");
    expect(BUDGET_STATUS.on_track.tone).toBe("ok");
    expect(["setup", "unavailable"]).toContain(BUDGET_STATUS.no_budget.tone);
    expect(BUDGET_STATUS.unavailable.tone).toBe("unavailable");
    for (const k of BUDGET_STATUS_KEYS) expect(STATUS_TONES[BUDGET_STATUS[k].tone].icon).toBeTruthy();
  });
});

describe("budgetAction: every scenario", () => {
  it("already over budget → Pause spending", () => {
    const r = record({ spendMinor: 320_000, spendToDateMinor: 330_000, projectedVarianceMinor: 150_000 });
    expect(r.label).toBe("Over budget");
    expect(r.action).toMatchObject({ kind: "pause", label: "Pause spending", targetDailyMinor: null });
    expect(r.conflict).toBeNull();
  });

  it("over budget even without today's spend → still Pause spending, never an increase", () => {
    const r = record({ spendMinor: 320_000, spendToDateMinor: null, projectedVarianceMinor: null });
    expect(r.label).toBe("Over budget");
    expect(r.action.kind).toBe("pause");
  });

  it("forecast over budget → Target $X/day in total spending (remaining ÷ days left)", () => {
    const r = record({ spendMinor: 200_000, spendToDateMinor: 210_000, projectedVarianceMinor: 60_000, recentDailySpendMinor: 13_000 });
    expect(r.label).toBe("Pacing over");
    // (300,000 − 210,000) ÷ 15 = 6,000 → $60/day.
    expect(r.adj.neededDailyMinor).toBe(6_000);
    expect(r.action).toMatchObject({ kind: "target", label: "Target $60/day in total spending", shortLabel: "Target $60/day total", targetDailyMinor: 6_000 });
    expect(r.action.label).not.toMatch(/daily budget/i);
  });

  it("forecast under budget → Target $X/day in total spending", () => {
    const r = record({ spendMinor: 90_000, spendToDateMinor: 95_000, projectedVarianceMinor: -100_000, recentDailySpendMinor: 6_000 });
    expect(r.label).toBe("Pacing under");
    // (300,000 − 95,000) ÷ 15 = 13,667 → $137/day.
    expect(r.action).toMatchObject({ kind: "target", label: "Target $137/day in total spending", targetDailyMinor: 13_667 });
    expect(r.conflict).toBeNull();
  });

  it("on track → No change needed", () => {
    const r = record({});
    expect(r.label).toBe("On track");
    expect(r.action).toMatchObject({ kind: "no_change", label: "No change needed" });
    expect(r.conflict).toBeNull();
  });

  it("no monthly budget → Set monthly budget", () => {
    const r = record({ budgetMinor: null, projectedVarianceMinor: null });
    expect(r.label).toBe("No budget set");
    expect(r.action).toMatchObject({ kind: "set_budget", label: "Set monthly budget" });
  });

  it("insufficient data → Review account data, no figure", () => {
    const noSpend = record({ spendMinor: null, spendToDateMinor: null, projectedVarianceMinor: null });
    expect(noSpend.label).toBe("Data unavailable");
    expect(noSpend.action).toMatchObject({ kind: "review_data", label: "Review account data", targetDailyMinor: null });
    const firstDay = record({ elapsedFraction: 0, spendMinor: 0, spendToDateMinor: 0, projectedVarianceMinor: null });
    expect(firstDay.label).toBe("Data unavailable");
    expect(firstDay.action.kind).toBe("review_data");
  });

  it("pacing off budget but no needed-per-day figure → Review account data", () => {
    const a = budgetAction({ status: "expected_under", budgetMinor: 300_000, spendMinor: 90_000, remainingDays: 10, adj: { kind: "NEEDS_REVIEW", neededDailyMinor: null } }, money);
    expect(a.kind).toBe("review_data");
  });

  it("final day of the month → Review final spending (not the whole remainder in one day)", () => {
    const under = record({ remainingDays: 1, spendMinor: 250_000, spendToDateMinor: 255_000, projectedVarianceMinor: -40_000 });
    expect(under.label).toBe("Pacing under");
    expect(under.action).toMatchObject({ kind: "final", label: "Review final spending", targetDailyMinor: null });
    const onTrack = record({ remainingDays: 1, spendMinor: 290_000, spendToDateMinor: 295_000, projectedVarianceMinor: 0 });
    expect(onTrack.action.kind).toBe("final");
  });

  it("final day but the budget is already used up → Pause spending", () => {
    const r = record({ remainingDays: 1, spendMinor: 310_000, spendToDateMinor: 320_000, projectedVarianceMinor: 20_000 });
    expect(r.action.kind).toBe("pause");
  });

  it("historical month → Review final spending, never Pause or a target", () => {
    const over = record({ remainingDays: null, spendMinor: 320_000, spendToDateMinor: 320_000, projectedVarianceMinor: null, elapsedFraction: 1 });
    expect(over.label).toBe("Over budget");
    expect(over.action).toMatchObject({ kind: "final", label: "Review final spending" });
    const under = record({ remainingDays: null, spendMinor: 200_000, spendToDateMinor: 200_000, projectedVarianceMinor: null, elapsedFraction: 1 });
    expect(under.status).toBe("ended_under");
    expect(under.label).toBe("Pacing under");
    expect(under.action.kind).toBe("final");
    const onTarget = record({ remainingDays: null, spendMinor: 298_000, spendToDateMinor: 298_000, projectedVarianceMinor: null, elapsedFraction: 1 });
    expect(onTarget.label).toBe("On track");
    expect(onTarget.action.kind).toBe("final");
  });

  it("combined budget across several accounts: one total target, said to be across all accounts", () => {
    const r = record({ budgetMinor: 1_200_000, spendMinor: 825_000, spendToDateMinor: 868_000, projectedVarianceMinor: 103_000, remainingDays: 11, recentDailySpendMinor: 42_000, accountCount: 2 });
    expect(r.label).toBe("Pacing over");
    expect(r.action.label).toBe("Target $302/day in total spending");
    expect(r.action.reason).toContain("across both accounts");
  });

  it("never recommends more spending once the budget is used up", () => {
    for (const status of ["over", "expected_over", "expected_under", "on_track"] as const) {
      const a = budgetAction({ status, budgetMinor: 300_000, spendMinor: 290_000, remainingDays: 5, adj: { kind: "PAUSE", neededDailyMinor: 0 } }, money);
      expect(a.kind).toBe("pause");
      expect(a.targetDailyMinor).toBeNull();
    }
  });
});

describe("statusActionConflict", () => {
  it("flags Pause spending on a record whose status isn't Over budget (used up by today's spend), and says why", () => {
    const r = record({ budgetMinor: 400_000, spendMinor: 391_700, spendToDateMinor: 419_290, projectedVarianceMinor: 187_550, remainingDays: 11, elapsedFraction: 0.63 });
    expect(r.label).toBe("Pacing over");
    expect(r.action.kind).toBe("pause");
    expect(r.action.reason).toMatch(/Today's spend/);
    expect(r.conflict).toMatch(/today's spend/);
  });

  it("flags On track while the target per day is well away from recent spend", () => {
    const r = record({ recentDailySpendMinor: 5_000 });
    expect(r.action.kind).toBe("no_change");
    expect(r.conflict).toMatch(/above recent daily spend/);
  });

  it("flags a direction mismatch between forecast and recent spend", () => {
    const r = record({ spendMinor: 90_000, spendToDateMinor: 95_000, projectedVarianceMinor: -100_000, recentDailySpendMinor: 20_000 });
    expect(r.label).toBe("Pacing under");
    expect(r.conflict).toMatch(/below recent daily spend/);
  });

  it("is null when status and action agree", () => {
    expect(record({}).conflict).toBeNull();
    expect(record({ budgetMinor: null, projectedVarianceMinor: null }).conflict).toBeNull();
  });
});

describe("compareBudgetPriority", () => {
  const p = (status: Parameters<typeof budgetStatusKey>[0], clientName: string, o: Partial<{ budgetMinor: number | null; spendMinor: number | null; projectedVarianceMinor: number | null; elapsedFraction: number | null }> = {}) => ({
    status,
    clientName,
    platform: "Google Ads",
    budgetMinor: 100_000,
    spendMinor: 50_000,
    projectedVarianceMinor: null,
    elapsedFraction: 0.5,
    ...o,
  });

  it("orders over → pacing over → pacing under → data unavailable → on track → no budget", () => {
    const rows = [p("no_budget", "A"), p("on_track", "B"), p("unavailable", "C"), p("expected_under", "D"), p("expected_over", "E"), p("over", "F", { spendMinor: 120_000 })];
    expect([...rows].sort(compareBudgetPriority).map((r) => r.clientName)).toEqual(["F", "E", "D", "C", "B", "A"]);
  });

  it("puts the biggest issue first within a status, by existing amounts", () => {
    const over = [p("over", "Small", { spendMinor: 101_000 }), p("over", "Big", { spendMinor: 150_000 })];
    expect(over.sort(compareBudgetPriority).map((r) => r.clientName)).toEqual(["Big", "Small"]);
    const under = [p("expected_under", "Near", { projectedVarianceMinor: -20_000 }), p("expected_under", "Far", { projectedVarianceMinor: -90_000 })];
    expect(under.sort(compareBudgetPriority).map((r) => r.clientName)).toEqual(["Far", "Near"]);
    const nobudget = [p("no_budget", "Low", { budgetMinor: null, spendMinor: 1_000 }), p("no_budget", "High", { budgetMinor: null, spendMinor: 9_000 })];
    expect(nobudget.sort(compareBudgetPriority).map((r) => r.clientName)).toEqual(["High", "Low"]);
  });

  it("sizes issues from existing figures", () => {
    expect(issueSize(p("over", "x", { spendMinor: 130_000 }))).toBe(30_000);
    expect(issueSize(p("expected_over", "x", { projectedVarianceMinor: 40_000 }))).toBe(40_000);
    // No forecast: distance from expected spend so far (100,000 × 0.5 = 50,000; spent 70,000).
    expect(issueSize(p("expected_over", "x", { spendMinor: 70_000 }))).toBe(20_000);
    expect(issueSize(p("ended_under", "x", { spendMinor: 60_000 }))).toBe(40_000);
  });

  it("sorts the action column by urgency, then the larger target", () => {
    const a = (kind: "pause" | "target" | "no_change", t: number | null = null) => ({ kind, label: "", shortLabel: "", targetDailyMinor: t, reason: "" });
    const sorted = [a("no_change"), a("target", 100), a("pause"), a("target", 500)].sort(compareActions);
    expect(sorted.map((x) => `${x.kind}${x.targetDailyMinor ?? ""}`)).toEqual(["pause", "target500", "target100", "no_change"]);
  });
});
