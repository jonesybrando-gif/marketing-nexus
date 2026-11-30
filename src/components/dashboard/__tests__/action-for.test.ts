import { describe, expect, it } from "vitest";
import { actionFor } from "../needs-attention";

describe("Today's priorities: one action per issue", () => {
  it("follows what the issue says, to the client's own record (lib/issue-links)", () => {
    expect(actionFor("disconnected", "c1")).toEqual({ href: "/clients/c1/accounts?tab=paid", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Ad account disconnected")).toEqual({ href: "/clients/c1/accounts?tab=paid", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Data sync failing")).toEqual({ href: "/clients/c1/accounts?tab=paid", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Spend stopped + 1 more critical alert")).toEqual({ href: "/clients/c1?tab=paid", label: "Review campaigns" });
    expect(actionFor("alerts", "c1", "Overspending")).toEqual({ href: "/clients/c1?tab=budgets", label: "Review budget" });
    expect(actionFor("over", "c1", "Forecast $1,018 over budget")).toEqual({ href: "/clients/c1?tab=budgets", label: "Review budget" });
    expect(actionFor("under", "c1", "Forecast $500 under budget")).toEqual({ href: "/clients/c1?tab=budgets", label: "Review budget" });
    expect(actionFor("alerts", "c1", "No conversions recorded")).toEqual({ href: "/clients/c1?tab=paid", label: "Check tracking" });
    expect(actionFor("stale", "c1", "Data 40 hours old")).toEqual({ href: "/clients/c1/accounts?tab=paid", label: "Check data" });
    expect(actionFor("cpr_up", "c1", "Cost per lead up 35%")).toEqual({ href: "/clients/c1?tab=paid", label: "Investigate" });
    expect(actionFor("results_down", "c1", "Leads down 40%")).toEqual({ href: "/clients/c1?tab=paid", label: "Investigate" });
  });
  it("falls back to the alert when the label says nothing more", () => {
    expect(actionFor("alerts", "c1", "Spend spike")).toEqual({ href: "/clients?view=issues&client=c1", label: "View alert" });
    expect(actionFor("alerts", "c1")).toEqual({ href: "/clients?view=issues&client=c1", label: "View alert" });
  });
  it("never sends a client issue to the agency-wide Budgets page", () => {
    for (const k of ["over", "under"] as const) expect(actionFor(k, "c1").href).not.toMatch(/^\/budget-pacing/);
  });
});
