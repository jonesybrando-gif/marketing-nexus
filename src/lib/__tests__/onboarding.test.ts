import { describe, expect, it } from "vitest";
import { clientNameFromAccount, combinedAccountState, deriveOnboarding, shouldPoll, suggestedBudgetMinor, type OnboardingFacts } from "../onboarding";

const empty: OnboardingFacts = { activeLogins: 0, loginsNeedingAttention: 0, client: null };
const client = (over: Partial<NonNullable<OnboardingFacts["client"]>> = {}): OnboardingFacts["client"] => ({ id: "c1", hasBudget: false, budgetSkipped: false, syncState: "connecting", ...over });
const statuses = (f: OnboardingFacts) => Object.fromEntries(deriveOnboarding(f).steps.map((s) => [s.key, s.status]));

describe("deriveOnboarding", () => {
  it("starts at connect for a brand-new agency", () => {
    const p = deriveOnboarding(empty);
    expect(p.current).toBe("connect");
    expect(p.finished).toBe(false);
    expect(statuses(empty)).toEqual({ connect: "current", account: "todo", budget: "todo", sync: "todo", insight: "todo", report: "todo" });
  });

  it("stays on connect when the only login needs reconnecting", () => {
    expect(deriveOnboarding({ ...empty, loginsNeedingAttention: 1 }).current).toBe("connect");
  });

  it("skips connect when a login is already active", () => {
    const f = { ...empty, activeLogins: 1 };
    expect(deriveOnboarding(f).current).toBe("account");
    expect(statuses(f).connect).toBe("done");
  });

  it("goes to budget once a client has a linked account", () => {
    const f = { ...empty, activeLogins: 1, client: client() };
    expect(deriveOnboarding(f).current).toBe("budget");
    expect(statuses(f)).toMatchObject({ connect: "done", account: "done", budget: "current" });
  });

  it("counts connect and account as done when the client's login later needs reconnecting", () => {
    const f = { ...empty, activeLogins: 0, loginsNeedingAttention: 1, client: client({ hasBudget: true, syncState: "needs_attention" }) };
    expect(deriveOnboarding(f).current).toBe("sync");
    expect(statuses(f)).toMatchObject({ connect: "done", account: "done", budget: "done", sync: "current" });
  });

  it("moves to sync after a budget is set or skipped", () => {
    expect(deriveOnboarding({ ...empty, activeLogins: 1, client: client({ hasBudget: true, syncState: "syncing" }) }).current).toBe("sync");
    const skipped = { ...empty, activeLogins: 1, client: client({ budgetSkipped: true, syncState: "syncing" }) };
    expect(deriveOnboarding(skipped).current).toBe("sync");
    expect(statuses(skipped).budget).toBe("skipped");
  });

  it("a real budget wins over an earlier skip", () => {
    expect(statuses({ ...empty, activeLogins: 1, client: client({ hasBudget: true, budgetSkipped: true }) }).budget).toBe("done");
  });

  it("asks for the budget even when the sync already finished", () => {
    const f = { ...empty, activeLogins: 1, client: client({ syncState: "connected_with_data" }) };
    expect(deriveOnboarding(f).current).toBe("budget");
    expect(statuses(f).sync).toBe("done");
  });

  it("finishes once the sync settles, with or without data", () => {
    for (const syncState of ["connected_with_data", "connected_without_data"] as const) {
      const f = { ...empty, activeLogins: 1, client: client({ hasBudget: true, syncState }) };
      const p = deriveOnboarding(f);
      expect(p.current).toBe("insight");
      expect(p.finished).toBe(true);
      expect(statuses(f)).toEqual({ connect: "done", account: "done", budget: "done", sync: "done", insight: "current", report: "current" });
    }
  });

  it("is not finished while the sync is connecting, syncing or failing", () => {
    for (const syncState of ["connecting", "syncing", "needs_attention"] as const) {
      expect(deriveOnboarding({ ...empty, activeLogins: 1, client: client({ hasBudget: true, syncState }) }).finished).toBe(false);
    }
  });
});

describe("combinedAccountState", () => {
  it("lets a problem win, then work in progress, then data", () => {
    expect(combinedAccountState([])).toBe("not_connected");
    expect(combinedAccountState(["connected_with_data", "needs_attention"])).toBe("needs_attention");
    expect(combinedAccountState(["connected_with_data", "syncing"])).toBe("syncing");
    expect(combinedAccountState(["connected_without_data", "connected_with_data"])).toBe("connected_with_data");
    expect(combinedAccountState(["connected_without_data"])).toBe("connected_without_data");
  });
});

describe("helpers", () => {
  it("polls only while something is still moving", () => {
    expect(shouldPoll("connecting")).toBe(true);
    expect(shouldPoll("syncing")).toBe(true);
    expect(shouldPoll("connected_with_data")).toBe(false);
    expect(shouldPoll("needs_attention")).toBe(false);
  });

  it("suggests a budget only from real spend, rounded up to the next 50", () => {
    expect(suggestedBudgetMinor(null)).toBeNull();
    expect(suggestedBudgetMinor(0)).toBeNull();
    expect(suggestedBudgetMinor(123_456)).toBe(125_000);
    expect(suggestedBudgetMinor(500_000)).toBe(500_000);
    expect(suggestedBudgetMinor(1)).toBe(5_000);
  });

  it("prefills the client name from the account name", () => {
    expect(clientNameFromAccount("  Acme   Plumbing  ")).toBe("Acme Plumbing");
    expect(clientNameFromAccount("x".repeat(200))).toHaveLength(120);
  });
});
