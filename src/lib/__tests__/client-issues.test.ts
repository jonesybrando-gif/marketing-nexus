import { describe, expect, it } from "vitest";
import { buildClientIssues, rankingsDeclined, type ClientIssueInput } from "../client-issues";
import { attentionReasons } from "../portfolio";
import { clientStatus } from "../client-status";
import { issueHref } from "../issue-links";

const active = (budgetMinor: number, projectedVarianceMinor: number, extra: Partial<NonNullable<ClientIssueInput["lines"][number]["result"]>> = {}) => ({
  phase: "ACTIVE" as const, budgetMinor, projectedVarianceMinor, status: "ON_TRACK", forecastStatus: "ON_TRACK", actualToDateMinor: budgetMinor / 2, ...extra,
});

/** Builds the input the way the Clients page does: reasons from attentionReasons(), status from clientStatus(). */
function input(o: Partial<ClientIssueInput> & { lines?: ClientIssueInput["lines"]; disconnected?: boolean; criticalAlerts?: string[]; otherAlerts?: number; results?: Parameters<typeof attentionReasons>[0]["results"]; hasBudget?: boolean }): ClientIssueInput {
  const lines = o.lines ?? [];
  const reasons = o.reasons ?? attentionReasons({
    currency: "USD",
    openCriticalAlerts: o.criticalAlerts?.length ?? 0,
    criticalAlertTypes: o.criticalAlerts ?? [],
    openOtherAlerts: o.otherAlerts ?? 0,
    lines: lines.filter((l) => l.result && !l.notConnected).map((l) => ({ ...l.result!, currency: "USD" })),
    results: o.results ?? null,
    oldestSyncHours: 2,
    disconnected: o.disconnected ?? false,
  });
  const accounts = o.accounts ?? [{ id: "g1", platform: "GOOGLE_ADS" as const, disconnected: false, lastSuccessfulSyncAt: "2026-11-30T00:00:00Z" }];
  const status = o.status ?? clientStatus({ reasons, accounts: accounts.map((a) => ({ isDemo: false, lastSuccessfulSyncAt: a.lastSuccessfulSyncAt ?? null })), hasBudget: o.hasBudget ?? lines.length > 0 });
  return { clientId: "c1", reasons, status, lines, alerts: o.alerts ?? [], accounts, unit: o.unit, extras: o.extras };
}

describe("buildClientIssues: budgets", () => {
  it("Google Ads + Meta, two budgets, only one over: one issue, on that budget, naming its platform", () => {
    const i = input({
      lines: [
        { key: "bG", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(600000, 1000) },
        { key: "bM", platforms: ["META_ADS"], notConnected: false, result: active(200000, 90000, { status: "OVERSPENDING" }) },
      ],
      accounts: [
        { id: "g1", platform: "GOOGLE_ADS", disconnected: false, lastSuccessfulSyncAt: "2026-11-30T00:00:00Z" },
        { id: "m1", platform: "META_ADS", disconnected: false, lastSuccessfulSyncAt: "2026-11-30T00:00:00Z" },
      ],
    });
    const out = buildClientIssues(i);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "budget_adjust", budgetKey: "bM", label: "Budget adjustment needed · Meta Ads", tone: "critical" });
    expect(issueHref(out[0])).toBe("/clients/c1?tab=budgets&budget=bM");
  });
  it("a budget already used up is 'exceeded'; its overspending alert merges into it", () => {
    const i = input({
      lines: [{ key: "b1", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(300000, 80000, { actualToDateMinor: 310000, status: "OVERSPENDING" }) }],
      criticalAlerts: ["OVERSPENDING"],
      alerts: [{ type: "OVERSPENDING", severity: "critical", clientId: "c1", dedupeKey: "PACING_OVER:b1:2026-11-01" }],
    });
    const out = buildClientIssues(i);
    expect(out).toEqual([{ kind: "budget_exceeded", label: "Advertising budget exceeded", tone: "critical", clientId: "c1", budgetKey: "b1" }]);
  });
  it("two budgets both off: one issue each, each on its own record", () => {
    const i = input({
      lines: [
        { key: "bG", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(600000, -200000) },
        { key: "bM", platforms: ["META_ADS"], notConnected: false, result: active(200000, 90000) },
      ],
    });
    const out = buildClientIssues(i);
    expect(out.map((x) => [x.budgetKey, x.label])).toEqual([
      ["bG", "Budget adjustment needed · Google Ads"],
      ["bM", "Budget adjustment needed · Meta Ads"],
    ]);
    expect(out.map(issueHref)).toEqual(["/clients/c1?tab=budgets&budget=bG", "/clients/c1?tab=budgets&budget=bM"]);
  });
  it("no budget: the client's Set budget panel", () => {
    const out = buildClientIssues(input({ lines: [], hasBudget: false }));
    expect(out).toEqual([{ kind: "budget_missing", label: "Monthly budget not configured", tone: "info", clientId: "c1" }]);
    expect(issueHref(out[0])).toBe("/clients/c1?tab=budgets&setup=budget");
  });
  it("never shows spend, forecasts or daily amounts", () => {
    const out = buildClientIssues(input({ lines: [{ key: "b1", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(300000, -150000) }] }));
    for (const x of out) expect(x.label).not.toMatch(/\$|\d/);
  });
});

describe("buildClientIssues: several issues at once", () => {
  it("lists each problem once, most serious first, each with its own destination", () => {
    const i = input({
      lines: [{ key: "b1", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(300000, 100000, { actualToDateMinor: 320000 }) }],
      criticalAlerts: ["ACCOUNT_DISCONNECTED", "TRACKING_ZERO"],
      alerts: [
        { type: "ACCOUNT_DISCONNECTED", severity: "critical", clientId: "c1", accountId: "g1", platform: "GOOGLE_ADS", dedupeKey: "ACCOUNT_DISCONNECTED:g1" },
        { type: "SYNC_FAILED", severity: "critical", clientId: "c1", accountId: "g1", platform: "GOOGLE_ADS", dedupeKey: "SYNC_FAILED:g1" },
        { type: "TRACKING_ZERO", severity: "critical", clientId: "c1", accountId: "g1", dedupeKey: "TRACKING_ZERO:g1" },
        { type: "CPA_SPIKE", severity: "warning", clientId: "c1", dedupeKey: "CPA_SPIKE:c1" },
      ],
      results: { clientId: "c1", currency: "USD", unit: "lead", current: { spendMinor: 300000, results: 20 }, previous: { spendMinor: 200000, results: 20 } } as never,
      unit: "lead",
      disconnected: true,
      accounts: [{ id: "g1", platform: "GOOGLE_ADS", disconnected: true, lastSuccessfulSyncAt: "2026-11-29T00:00:00Z" }],
      extras: { callrailMissing: true, auditCritical: true, rankingsDown: true },
    });
    const out = buildClientIssues(i);
    expect(out.map((x) => x.label)).toEqual([
      "Google Ads disconnected",
      "Conversion tracking issue",
      "Advertising budget exceeded",
      "Cost per lead increased",
      "CallRail not connected",
      "Critical website issues",
      "Keyword rankings declined",
    ]);
    expect(out.map(issueHref)).toEqual([
      "/clients/c1/accounts?tab=paid&account=g1",
      "/clients/c1?tab=paid&accounts=g1",
      "/clients/c1?tab=budgets&budget=b1",
      "/clients/c1?tab=paid",
      "/clients/c1?tab=callrail&setup=callrail",
      "/clients/c1?tab=audit&findings=critical",
      "/clients/c1?tab=rankings",
    ]);
  });
  it("two disconnected accounts on two platforms: one issue each, on its account", () => {
    const out = buildClientIssues(input({
      disconnected: true,
      accounts: [
        { id: "g1", platform: "GOOGLE_ADS", disconnected: true },
        { id: "m1", platform: "META_ADS", disconnected: true },
      ],
      hasBudget: true,
    }));
    expect(out.map((x) => [x.label, issueHref(x)])).toEqual([
      ["Google Ads disconnected", "/clients/c1/accounts?tab=paid&account=g1"],
      ["Meta Ads disconnected", "/clients/c1/accounts?tab=paid&account=m1"],
    ]);
  });
  it("other open alerts count only when nothing else explains the client (same as the status)", () => {
    const alerts = [{ type: "UNDERSPENDING", severity: "critical", clientId: "c1", dedupeKey: "PACING_UNDER:b9:2026-11-01" }];
    const out = buildClientIssues(input({ otherAlerts: 1, alerts, hasBudget: true }));
    expect(out).toMatchObject([{ kind: "budget_adjust", budgetKey: "b9" }]);
  });
  it("an attention status always has something to click", () => {
    const out = buildClientIssues(input({ reasons: [{ kind: "alerts", label: "2 critical alerts", tone: "critical" }], hasBudget: true }));
    expect(out).toHaveLength(1);
    expect(issueHref(out[0])).toBe("/clients?view=issues&client=c1");
  });
});

describe("buildClientIssues: setup and data", () => {
  it("no ad account and waiting for the first sync go to Advertising", () => {
    const none = buildClientIssues(input({ accounts: [], hasBudget: false }));
    expect(none.map((x) => [x.label, issueHref(x)])).toEqual([["No ad account linked", "/clients/c1?tab=paid"]]);
    const waiting = buildClientIssues(input({ accounts: [{ id: "g1", platform: "GOOGLE_ADS", disconnected: false, lastSuccessfulSyncAt: null }], hasBudget: true }));
    expect(waiting.map((x) => [x.label, issueHref(x)])).toEqual([["Waiting for first sync", "/clients/c1?tab=paid"]]);
  });
  it("on track with nothing else: no issues", () => {
    expect(buildClientIssues(input({ lines: [{ key: "b1", platforms: ["GOOGLE_ADS"], notConnected: false, result: active(300000, 0) }] }))).toEqual([]);
  });
});

describe("rankingsDeclined", () => {
  it("needs two keywords down 3+ places (or out of the top 100) and more down than up", () => {
    expect(rankingsDeclined([{ change7: 3 }, { change7: 5 }, { change7: -1 }])).toBe(true);
    expect(rankingsDeclined([{ change7: null, droppedOut: true }, { change7: 4 }])).toBe(true);
    expect(rankingsDeclined([{ change7: 3 }, { change7: 1 }])).toBe(false);
    expect(rankingsDeclined([{ change7: 3 }, { change7: 4 }, { change7: -3 }, { change7: -6 }])).toBe(false);
    expect(rankingsDeclined([])).toBe(false);
  });
});
