import { describe, expect, it } from "vitest";
import { budgetSetupState, type BudgetRowLite, type PacingRowLite } from "../budget-setup";

const row = (o: Partial<BudgetRowLite>): BudgetRowLite => ({ budgetMinor: null, spendMinor: null, asOf: null, ...o });
const pr = (key: string, level: PacingRowLite["level"], ids: string[], result: unknown = null): PacingRowLite => ({ key, level, accounts: ids.map((id) => ({ id })), result });

describe("budgetSetupState", () => {
  it("none: no budget this month; spend is the real synced spend", () => {
    const s = budgetSetupState([row({ spendMinor: 86_900, asOf: "2026-11-29" })], [pr("unbudgeted:a", "UNBUDGETED", ["a"])]);
    expect(s).toEqual({ state: "none", unbudgetedAccountIds: ["a"], spendMinor: 86_900, asOf: "2026-11-29" });
  });

  it("none with no spend data is null, never $0", () => {
    expect(budgetSetupState([row({})], []).spendMinor).toBeNull();
    expect(budgetSetupState([], []).state).toBe("none");
  });

  it("partial: some accounts have no budget", () => {
    const s = budgetSetupState(
      [row({ budgetMinor: 100_000, spendMinor: 50_000 }), row({ spendMinor: 20_000 })],
      [pr("b1", "ACCOUNT", ["a"], {}), pr("unbudgeted:b", "UNBUDGETED", ["b"]), pr("unbudgeted:c", "UNBUDGETED", ["c"])],
    );
    expect(s.state).toBe("partial");
    expect(s.unbudgetedAccountIds).toEqual(["b", "c"]);
  });

  it("full: every account is under a budget (campaign-only spend doesn't count as missing)", () => {
    const s = budgetSetupState([row({ budgetMinor: 100_000 })], [pr("b1", "CLIENT", ["a", "b"], {}), pr("unbudgeted-campaigns:a", "UNBUDGETED", ["a"])]);
    expect(s.state).toBe("full");
    expect(s.unbudgetedAccountIds).toEqual([]);
  });
});
