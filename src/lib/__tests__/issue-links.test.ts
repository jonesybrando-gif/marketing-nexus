import { describe, expect, it } from "vitest";
import { alertDestination, alertIssue, budgetKeyFromDedupe, issueHref, issueKey, type IssueKind } from "../issue-links";

const ALL_KINDS: IssueKind[] = [
  "budget_exceeded", "budget_adjust", "budget_missing", "budget_no_data", "ads_disconnected", "sync_failed", "stale_data", "no_ad_account",
  "waiting_sync", "figures_failed", "tracking", "spend_stopped", "spend_spike", "campaign_no_spend", "cpa_up", "results_down",
  "callrail_missing", "audit_critical", "rankings_down", "alert",
];

describe("issueHref: every issue goes to the client's own record", () => {
  it("maps every kind to a client-scoped destination, never the agency Budgets page", () => {
    for (const kind of ALL_KINDS) {
      const href = issueHref({ kind, clientId: "c1" });
      expect(href.startsWith("/clients/c1") || href === "/clients?view=issues&client=c1").toBe(true);
      expect(href).not.toMatch(/budget-pacing|^\/integrations/);
    }
  });
  it("budgets: the specific budget record, or the Set budget panel when there is none", () => {
    expect(issueHref({ kind: "budget_adjust", clientId: "c1", budgetKey: "b123" })).toBe("/clients/c1?tab=budgets&budget=b123");
    expect(issueHref({ kind: "budget_exceeded", clientId: "c1", budgetKey: "campaigns:acc9" })).toBe("/clients/c1?tab=budgets&budget=campaigns%3Aacc9");
    expect(issueHref({ kind: "budget_adjust", clientId: "c1" })).toBe("/clients/c1?tab=budgets");
    expect(issueHref({ kind: "budget_missing", clientId: "c1" })).toBe("/clients/c1?tab=budgets&setup=budget");
    expect(issueHref({ kind: "budget_no_data", clientId: "c1" })).toBe("/clients/c1?tab=budgets");
  });
  it("connections: the client's ad accounts with that account picked out, returning to Advertising", () => {
    expect(issueHref({ kind: "ads_disconnected", clientId: "c1", accountId: "a1" })).toBe("/clients/c1/accounts?tab=paid&account=a1");
    expect(issueHref({ kind: "sync_failed", clientId: "c1", accountId: "a1" })).toBe("/clients/c1/accounts?tab=paid&account=a1");
    expect(issueHref({ kind: "stale_data", clientId: "c1" })).toBe("/clients/c1/accounts?tab=paid");
  });
  it("performance and tracking: the Advertising view, narrowed to the account and campaign when known", () => {
    expect(issueHref({ kind: "cpa_up", clientId: "c1" })).toBe("/clients/c1?tab=paid");
    expect(issueHref({ kind: "cpa_up", clientId: "c1", accountId: "a2" })).toBe("/clients/c1?tab=paid&accounts=a2");
    expect(issueHref({ kind: "results_down", clientId: "c1" })).toBe("/clients/c1?tab=paid");
    expect(issueHref({ kind: "tracking", clientId: "c1", accountId: "a2" })).toBe("/clients/c1?tab=paid&accounts=a2");
    expect(issueHref({ kind: "spend_stopped", clientId: "c1", accountId: "a2" })).toBe("/clients/c1?tab=paid&accounts=a2");
    expect(issueHref({ kind: "campaign_no_spend", clientId: "c1", accountId: "a2", campaignId: "k7" })).toBe("/clients/c1?tab=paid&accounts=a2&campaign=k7");
  });
  it("calls, website and rankings: their tab with the panel or findings open", () => {
    expect(issueHref({ kind: "callrail_missing", clientId: "c1" })).toBe("/clients/c1?tab=callrail&setup=callrail");
    expect(issueHref({ kind: "audit_critical", clientId: "c1" })).toBe("/clients/c1?tab=audit&findings=critical");
    expect(issueHref({ kind: "rankings_down", clientId: "c1" })).toBe("/clients/c1?tab=rankings");
  });
  it("encodes ids", () => {
    expect(issueHref({ kind: "budget_adjust", clientId: "a b", budgetKey: "x&y" })).toBe("/clients/a%20b?tab=budgets&budget=x%26y");
  });
});

describe("budgetKeyFromDedupe", () => {
  it("reads the pacing line key, including keys with colons", () => {
    expect(budgetKeyFromDedupe("PACING_OVER:b123:2026-11-01")).toBe("b123");
    expect(budgetKeyFromDedupe("PACING_UNDER:campaigns:acc9:2026-11-01")).toBe("campaigns:acc9");
  });
  it("returns null for other alerts and odd keys", () => {
    expect(budgetKeyFromDedupe("SYNC_FAILED:a1")).toBeNull();
    expect(budgetKeyFromDedupe("PACING_OVER:b123")).toBeNull();
    expect(budgetKeyFromDedupe(null)).toBeNull();
  });
});

describe("alertIssue: each stored alert type to its record", () => {
  const base = { clientId: "c1", severity: "critical" };
  it("pacing alerts go to the budget line in their key", () => {
    expect(alertIssue({ ...base, type: "OVERSPENDING", dedupeKey: "PACING_OVER:b1:2026-11-01" })).toMatchObject({ kind: "budget_adjust", budgetKey: "b1", tone: "critical" });
    expect(alertIssue({ ...base, severity: "warning", type: "PROJECTED_OVERRUN", dedupeKey: "PACING_OVER:b2:2026-11-01" })).toMatchObject({ kind: "budget_adjust", budgetKey: "b2", tone: "warning", label: "Budget adjustment needed" });
    expect(alertIssue({ ...base, type: "UNDERSPENDING", dedupeKey: "PACING_UNDER:b3:2026-11-01" })).toMatchObject({ kind: "budget_adjust", budgetKey: "b3" });
  });
  it("connection alerts name the platform and point at the account", () => {
    expect(alertIssue({ ...base, type: "ACCOUNT_DISCONNECTED", accountId: "a1", platform: "GOOGLE_ADS", dedupeKey: "ACCOUNT_DISCONNECTED:a1" })).toMatchObject({ kind: "ads_disconnected", accountId: "a1", label: "Google Ads disconnected" });
    expect(alertIssue({ ...base, type: "SYNC_FAILED", platform: "META_ADS", dedupeKey: "SYNC_FAILED:a9" })).toMatchObject({ kind: "sync_failed", accountId: "a9", label: "Meta Ads sync failing" });
    expect(alertIssue({ ...base, type: "ACCOUNT_DISCONNECTED", accountId: "a1" })!.label).toBe("Ad account disconnected");
  });
  it("performance and tracking alerts", () => {
    expect(alertIssue({ ...base, type: "TRACKING_ZERO", accountId: "a1" })).toMatchObject({ kind: "tracking", accountId: "a1", label: "Conversion tracking issue" });
    expect(alertIssue({ ...base, type: "SPEND_STOPPED", accountId: "a1" })).toMatchObject({ kind: "spend_stopped", accountId: "a1" });
    expect(alertIssue({ ...base, type: "SPEND_SPIKE", dedupeKey: "SPEND_SPIKE:a4:2026-11-28" })).toMatchObject({ kind: "spend_spike", accountId: "a4" });
    expect(alertIssue({ ...base, type: "CAMPAIGN_NO_SPEND", accountId: "a1", dedupeKey: "CAMPAIGN_NO_SPEND:k5" })).toMatchObject({ kind: "campaign_no_spend", accountId: "a1", campaignId: "k5" });
    expect(alertIssue({ ...base, type: "CPA_SPIKE", dedupeKey: "CPA_SPIKE:c1" })).toMatchObject({ kind: "cpa_up", accountId: null });
    expect(alertIssue({ ...base, type: "RESULTS_DROP" })).toMatchObject({ kind: "results_down" });
  });
  it("no client, no issue; unknown types fall back to the client's alerts", () => {
    expect(alertIssue({ type: "SPEND_STOPPED", clientId: null })).toBeNull();
    expect(issueHref(alertIssue({ ...base, type: "SOMETHING_NEW" })!)).toBe("/clients?view=issues&client=c1");
  });
});

describe("alertDestination (Action Center)", () => {
  it("keeps the action words and adds the precise record", () => {
    expect(alertDestination({ clientId: "c1", type: "UNDERSPENDING", dedupeKey: "PACING_UNDER:b1:2026-11-01" })).toEqual({ href: "/clients/c1?tab=budgets&budget=b1", label: "Review budget" });
    expect(alertDestination({ clientId: "c1", type: "ACCOUNT_DISCONNECTED", accountId: "a1" })).toEqual({ href: "/clients/c1/accounts?tab=paid&account=a1", label: "Fix connection" });
    expect(alertDestination({ clientId: "c1", type: "CPA_SPIKE" })).toEqual({ href: "/clients/c1?tab=paid", label: "Review campaigns" });
    expect(alertDestination({ clientId: null, type: "CPA_SPIKE" })).toBeNull();
  });
});

describe("issueKey", () => {
  it("treats a pacing line and its alert as one problem, and two budgets as two", () => {
    expect(issueKey({ kind: "budget_exceeded", budgetKey: "b1" })).toBe(issueKey({ kind: "budget_adjust", budgetKey: "b1" }));
    expect(issueKey({ kind: "budget_adjust", budgetKey: "b1" })).not.toBe(issueKey({ kind: "budget_adjust", budgetKey: "b2" }));
    expect(issueKey({ kind: "sync_failed", accountId: "a1" })).toBe(issueKey({ kind: "ads_disconnected", accountId: "a1" }));
    expect(issueKey({ kind: "ads_disconnected", accountId: "a1" })).not.toBe(issueKey({ kind: "ads_disconnected", accountId: "a2" }));
  });
});
