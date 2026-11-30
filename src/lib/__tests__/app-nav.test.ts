import { describe, expect, it } from "vitest";
import { BOTTOM_NAV_HREFS, CLIENT_TAB_ALIASES, currentNavHref, mobileNav, overviewRedirect, RENAMED_PAGE_ALIASES, staffNavSections } from "../app-nav";

describe("staff navigation (Nov 30 nav brief)", () => {
  it("has exactly five destinations: Client Overview, Budgets, Reports; Tools: Site Audits; Administration: Settings", () => {
    const s = staffNavSections("AGENCY_ADMIN", 3);
    expect(s.map((x) => x.label ?? null)).toEqual([null, "Tools", "Administration"]);
    expect(s.map((x) => x.items.map((i) => i.label))).toEqual([["Client Overview", "Budgets", "Reports"], ["Site Audits"], ["Settings"]]);
    expect(s.flatMap((x) => x.items)).toHaveLength(5);
  });

  it("has no separate Home, Clients or Action Center item for any role", () => {
    for (const role of ["AGENCY_ADMIN", "ACCOUNT_MANAGER"] as const) {
      const labels = staffNavSections(role, 1).flatMap((x) => x.items.map((i) => [i.label, i.shortLabel]).flat());
      for (const gone of ["Home", "Clients", "Action Center", "Actions"]) expect(labels).not.toContain(gone);
    }
  });

  it("keeps every existing route (Client Overview is /clients)", () => {
    const hrefs = staffNavSections("AGENCY_ADMIN", 0).flatMap((x) => x.items.map((i) => i.href));
    expect(hrefs).toEqual(["/clients", "/budget-pacing", "/reports", "/site-audits", "/settings"]);
    // Account managers manage connections but not agency settings.
    expect(staffNavSections("ACCOUNT_MANAGER", 0).at(-1)!.items[0].href).toBe("/integrations");
  });

  it("puts the unresolved issue count on Client Overview only", () => {
    const items = staffNavSections("ACCOUNT_MANAGER", 7).flatMap((x) => x.items);
    expect(items.filter((i) => i.count).map((i) => [i.label, i.count])).toEqual([["Client Overview", 7]]);
  });

  it("highlights Client Overview for the old Home, Action Center and Alerts URLs", () => {
    const items = staffNavSections("AGENCY_ADMIN", 0).flatMap((x) => x.items);
    for (const old of ["/dashboard", "/home", "/insights", "/action-center", "/alerts"]) expect(currentNavHref(old, items)).toBe("/clients");
    expect(currentNavHref("/clients/abc/budgets", items)).toBe("/clients");
    expect(currentNavHref("/integrations/google-ads/x", items)).toBe("/settings");
    expect(currentNavHref("/budget-pacing", items)).toBe("/budget-pacing");
    expect(currentNavHref("/account", items)).toBeUndefined();
  });
});

describe("phone and tablet navigation", () => {
  it("shows Overview, Budgets, Reports in the bar (then More) and the rest under More", () => {
    for (const role of ["AGENCY_ADMIN", "ACCOUNT_MANAGER"] as const) {
      const sections = staffNavSections(role, 2);
      const { bar, more } = mobileNav(sections);
      expect(bar.map((i) => i.shortLabel ?? i.label)).toEqual(["Overview", "Budgets", "Reports"]);
      expect(bar.map((i) => i.href)).toEqual([...BOTTOM_NAV_HREFS]);
      expect(bar[0].count).toBe(2);
      expect(more.map((i) => i.label)).toEqual(["Site Audits", "Settings"]);
      // Nothing becomes unreachable on a phone.
      expect([...bar, ...more].length).toBe(sections.flatMap((x) => x.items).length);
    }
  });
});

describe("redirects from the former pages", () => {
  it("sends Home to Client Overview", () => {
    expect(overviewRedirect("/dashboard", {})).toBe("/clients");
  });

  it("sends the Action Center, /insights and /alerts to Issues with every filter kept", () => {
    expect(overviewRedirect("/insights", {})).toBe("/clients?view=issues");
    expect(overviewRedirect("/action-center", {})).toBe("/clients?view=issues");
    expect(overviewRedirect("/alerts", {})).toBe("/clients?view=issues");
    expect(overviewRedirect("/insights", { tab: "progress", type: "OVERSPEND", client: "c1", label: "l1", owner: "me", due: "overdue" })).toBe(
      "/clients?view=issues&tab=progress&type=OVERSPEND&client=c1&label=l1&owner=me&due=overdue",
    );
    expect(overviewRedirect("/alerts", { tab: "resolved", status: undefined })).toBe("/clients?view=issues&tab=resolved");
  });

  it("sends Opportunities (?view=opportunities) to Suggestions with its status and filters", () => {
    expect(overviewRedirect("/insights", { view: "opportunities" })).toBe("/clients?view=suggestions");
    expect(overviewRedirect("/action-center", { view: "opportunities", status: "planned", owner: "me" })).toBe("/clients?view=suggestions&status=planned&owner=me");
    expect(overviewRedirect("/insights", { view: "suggestions" })).toBe("/clients?view=suggestions");
  });

  it("encodes values safely", () => {
    expect(overviewRedirect("/insights", { client: "a&b" })).toBe("/clients?view=issues&client=a%26b");
  });
});

describe("search aliases for renamed pages", () => {
  it("still finds pages by their former names, pointing at their new place", () => {
    const to = (label: string) => RENAMED_PAGE_ALIASES.find((a) => a.label === label)?.href;
    expect(to("Home")).toBe("/clients");
    expect(to("Clients")).toBe("/clients");
    expect(to("Action Center")).toBe("/clients?view=issues");
    expect(to("Alerts")).toBe("/clients?view=issues");
    expect(to("Opportunities")).toBe("/clients?view=suggestions");
    expect(to("Budget Pacing")).toBe("/budget-pacing");
    expect(to("Data Sources")).toBe("/integrations");
    // Nothing points at a retired address.
    for (const a of RENAMED_PAGE_ALIASES) expect(a.href).not.toMatch(/^\/(dashboard|insights|action-center|alerts|home)\b/);
  });

  it("maps former client tab names to the same tab keys", () => {
    const byOld = Object.fromEntries(CLIENT_TAB_ALIASES.filter((t) => t.old).map((t) => [t.old, t.tab]));
    expect(byOld).toMatchObject({ "Paid Media": "paid", Analytics: "analytics", "AI Insights": "insights" });
  });
});
