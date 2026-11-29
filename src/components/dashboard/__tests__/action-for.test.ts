import { describe, expect, it } from "vitest";
import { actionFor } from "../needs-attention";

describe("Today's priorities: one action per issue", () => {
  it("follows what the issue says", () => {
    expect(actionFor("disconnected", "c1")).toEqual({ href: "/clients/c1/accounts", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Ad account disconnected")).toEqual({ href: "/clients/c1/accounts", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Data sync failing")).toEqual({ href: "/clients/c1/accounts", label: "Reconnect" });
    expect(actionFor("alerts", "c1", "Spend stopped + 1 more critical alert")).toEqual({ href: "/clients/c1?tab=paid", label: "Review campaigns" });
    expect(actionFor("alerts", "c1", "Overspending")).toEqual({ href: "/clients/c1/budgets", label: "Review budget" });
    expect(actionFor("over", "c1", "Forecast $1,018 over budget")).toEqual({ href: "/clients/c1/budgets", label: "Review budget" });
  });
  it("falls back to the alert when the label says nothing more", () => {
    expect(actionFor("alerts", "c1", "No conversions recorded")).toEqual({ href: "/insights?client=c1", label: "View alert" });
    expect(actionFor("alerts", "c1")).toEqual({ href: "/insights?client=c1", label: "View alert" });
  });
});
