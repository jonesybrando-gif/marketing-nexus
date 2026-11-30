import { describe, expect, it } from "vitest";
import { classifySimplePacing } from "../simple";
import { PLAIN_BUDGET_LABEL, PLAIN_BUDGET_RANK, PLAIN_BUDGET_TONE, budgetSentence, plainBudgetStatus, type PlainBudgetStatus } from "../plain-status";

const money = (m: number) => `$${Math.round(m / 100)}`;
const row = (o: Partial<{ budgetMinor: number | null; spendMinor: number | null; elapsedFraction: number | null; projectedVarianceMinor: number | null; remainingDays: number | null }>) => ({
  budgetMinor: 300_000,
  spendMinor: 150_000,
  elapsedFraction: 0.5,
  projectedVarianceMinor: 0,
  remainingDays: 15,
  ...o,
});
const status = (o: Parameters<typeof row>[0]) => {
  const r = row(o);
  return plainBudgetStatus(r, classifySimplePacing(r, money), money);
};

describe("plainBudgetStatus", () => {
  it("is On track when the forecast lands on budget", () => {
    expect(status({}).status).toBe("on_track");
    // Within max($100, 5%): still on track.
    expect(status({ projectedVarianceMinor: 14_000 }).status).toBe("on_track");
  });

  it("says Already over budget once spend passes the budget, whatever the forecast", () => {
    const s = status({ spendMinor: 320_000, projectedVarianceMinor: 0 });
    expect(s.status).toBe("over");
    expect(s.label).toBe("Already over budget");
    expect(s.detail).toBe("$200 over the monthly budget.");
  });

  it("uses the month-end forecast for Expected over / under, with the existing threshold", () => {
    expect(status({ projectedVarianceMinor: 35_000 })).toMatchObject({ status: "expected_over", detail: "Forecast $350 over budget by month end." });
    expect(status({ projectedVarianceMinor: -35_000 })).toMatchObject({ status: "expected_under", label: "Expected to finish under budget" });
  });

  it("falls back to pace so far when there is no forecast", () => {
    expect(status({ projectedVarianceMinor: null, spendMinor: 200_000 }).status).toBe("expected_over");
    expect(status({ projectedVarianceMinor: null, spendMinor: 90_000 }).status).toBe("expected_under");
    expect(status({ projectedVarianceMinor: null }).status).toBe("on_track");
  });

  it("never shows missing data or no budget as On track", () => {
    expect(status({ budgetMinor: null }).status).toBe("no_budget");
    expect(status({ spendMinor: null }).status).toBe("unavailable");
    expect(status({ elapsedFraction: null }).status).toBe("unavailable");
    expect(status({ budgetMinor: 0, spendMinor: 0 }).status).toBe("unavailable");
    expect(PLAIN_BUDGET_TONE.no_budget).not.toBe("ok");
    expect(PLAIN_BUDGET_TONE.unavailable).not.toBe("ok");
  });

  it("speaks in the past tense for an ended month", () => {
    expect(status({ remainingDays: null, elapsedFraction: 1, spendMinor: 200_000 }).status).toBe("ended_under");
    expect(status({ remainingDays: null, elapsedFraction: 1, spendMinor: 295_000 }).status).toBe("on_track");
  });

  it("ranks attention first and rows with nothing to judge last", () => {
    const order = (Object.keys(PLAIN_BUDGET_LABEL) as PlainBudgetStatus[]).sort((a, b) => PLAIN_BUDGET_RANK[b] - PLAIN_BUDGET_RANK[a]);
    expect(order.slice(0, 3)).toEqual(["over", "expected_over", "expected_under"]);
    expect(order.at(-1)).toBe("no_budget");
  });
});

describe("budgetSentence", () => {
  it("states the forecast difference and points at the recommendation only when one is shown", () => {
    const s = status({ projectedVarianceMinor: -35_000 });
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: -35_000, hasRecommendation: true }, money)).toBe("Expected to finish $350 under budget. Review the recommended daily spend.");
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: -35_000, hasRecommendation: false }, money)).toBe("Expected to finish $350 under budget.");
  });
  it("never invents a number it wasn't given", () => {
    const s = status({ projectedVarianceMinor: null, spendMinor: 200_000 });
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 200_000, projectedVarianceMinor: null, hasRecommendation: false }, money)).toBe("Spending is ahead of pace.");
    expect(budgetSentence(status({ budgetMinor: null }), { budgetMinor: null, spendMinor: 1, hasRecommendation: false }, money)).toBe("No budget set for this month.");
    expect(budgetSentence(status({ spendMinor: 320_000 }), { budgetMinor: 300_000, spendMinor: 320_000, hasRecommendation: false }, money)).toBe("Already $200 over budget.");
  });
});
