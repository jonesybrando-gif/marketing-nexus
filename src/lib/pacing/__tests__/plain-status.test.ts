import { describe, expect, it } from "vitest";
import { classifySimplePacing } from "../simple";
import { PLAIN_BUDGET_LABEL, PLAIN_BUDGET_RANK, PLAIN_BUDGET_TONE, budgetSentence, clientBudgetStatus, needsAdjustment, plainBudgetStatus, plainStatusOfResult, type PlainBudgetStatus } from "../plain-status";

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
  it("states the forecast difference and the needed daily spend only when that figure is shown", () => {
    const s = status({ projectedVarianceMinor: -35_000 });
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: -35_000, neededDailyMinor: 10_000 }, money)).toBe("Expected to finish $350 under budget. Spend about $100 a day to finish closer to your monthly budget.");
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: -35_000, neededDailyMinor: null }, money)).toBe("Expected to finish $350 under budget.");
    const over = status({ projectedVarianceMinor: 35_000 });
    expect(budgetSentence(over, { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: 35_000, neededDailyMinor: 5_000 }, money)).toBe("Expected to finish $350 over budget. Spend about $50 a day to stay within your monthly budget.");
  });
  it("never invents a number it wasn't given, and never suggests spending once the budget is used up", () => {
    const s = status({ projectedVarianceMinor: null, spendMinor: 200_000 });
    expect(budgetSentence(s, { budgetMinor: 300_000, spendMinor: 200_000, projectedVarianceMinor: null }, money)).toBe("Spending is ahead of pace.");
    expect(budgetSentence(status({ budgetMinor: null }), { budgetMinor: null, spendMinor: 1 }, money)).toBe("No budget set for this month.");
    expect(budgetSentence(status({ spendMinor: 320_000 }), { budgetMinor: 300_000, spendMinor: 320_000, neededDailyMinor: -1_000 }, money)).toBe("Already $200 over budget.");
    expect(budgetSentence(status({ projectedVarianceMinor: -35_000 }), { budgetMinor: 300_000, spendMinor: 150_000, projectedVarianceMinor: -35_000, neededDailyMinor: 0 }, money)).toBe("Expected to finish $350 under budget.");
  });
  it("reproduces the Summit HVAC example from the brief", () => {
    // Nov 2026, data through Nov 28: budget $7,500, spent $6,298.82, forecast $751.26 under, 2 days left.
    const usd = (m: number) => `$${Math.round(m / 100).toLocaleString("en-US")}`;
    const r = { budgetMinor: 750_000, spendMinor: 629_882, elapsedFraction: 28 / 30, projectedVarianceMinor: -75_126, remainingDays: 2 };
    const s = plainBudgetStatus(r, classifySimplePacing(r, usd), usd);
    expect(s.label).toBe("Expected to finish under budget");
    const needed = Math.round((r.budgetMinor - r.spendMinor) / r.remainingDays);
    expect(needed).toBe(60_059);
    expect(budgetSentence(s, { budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, projectedVarianceMinor: r.projectedVarianceMinor, neededDailyMinor: needed }, usd)).toBe("Expected to finish $751 under budget. Spend about $601 a day to finish closer to your monthly budget.");
  });
});

describe("plainStatusOfResult", () => {
  const res = (o: Partial<Parameters<typeof plainStatusOfResult>[0]> = {}) => ({ budgetMinor: 300_000, actualToDateMinor: 150_000, projectedVarianceMinor: 0, phase: "ACTIVE", totalDays: 30, elapsedDays: 15, remainingDays: 15, ...o });
  it("matches plainBudgetStatus on the same inputs", () => {
    for (const o of [{}, { projectedVarianceMinor: -50_000 }, { projectedVarianceMinor: 50_000 }, { actualToDateMinor: 320_000 }]) {
      const r = res(o);
      const row = { budgetMinor: r.budgetMinor, spendMinor: r.actualToDateMinor, elapsedFraction: 0.5, projectedVarianceMinor: r.projectedVarianceMinor, remainingDays: 15 };
      expect(plainStatusOfResult(r, money)).toEqual(plainBudgetStatus(row, classifySimplePacing(row, money), money));
    }
  });
  it("ignores the forecast once the month has ended and has no spend before it starts", () => {
    expect(plainStatusOfResult(res({ phase: "ENDED", elapsedDays: 30, remainingDays: 0, actualToDateMinor: 200_000, projectedVarianceMinor: -100_000 }), money).status).toBe("ended_under");
    expect(plainStatusOfResult(res({ phase: "NOT_STARTED", elapsedDays: 0 }), money).status).toBe("unavailable");
  });
});

describe("needsAdjustment", () => {
  it("is true only for over, expected over and expected under", () => {
    expect((Object.keys(PLAIN_BUDGET_LABEL) as PlainBudgetStatus[]).filter(needsAdjustment)).toEqual(["over", "expected_over", "expected_under"]);
  });
});

describe("clientBudgetStatus (Clients list)", () => {
  it("uses the client's combined budget exactly as its Budgets page does", () => {
    const t = { budgetMinor: 300_000, actualToDateMinor: 150_000, projectedVarianceMinor: -50_000, phase: "ACTIVE", totalDays: 30, elapsedDays: 15, remainingDays: 15 };
    expect(clientBudgetStatus(t, false, money)).toEqual(plainStatusOfResult(t, money));
    expect(clientBudgetStatus(t, false, money).label).toBe("Expected to finish under budget");
  });
  it("never shows a missing budget or missing data as on track", () => {
    expect(clientBudgetStatus(null, false, money).label).toBe("No budget set");
    expect(clientBudgetStatus(null, true, money).label).toBe("Data unavailable");
  });
});
