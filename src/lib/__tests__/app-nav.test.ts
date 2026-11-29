import { describe, expect, it } from "vitest";
import { BOTTOM_NAV_HREFS, CLIENT_TAB_ALIASES, currentNavHref, mobileNav, RENAMED_PAGE_ALIASES, staffNavSections } from "../app-nav";

describe("staff navigation (brief section 6)", () => {
  it("groups Home, Clients, Action Center, Budgets, Reports; Tools: Site Audits; Administration: Settings", () => {
    const s = staffNavSections("AGENCY_ADMIN", 3);
    expect(s.map((x) => x.label ?? null)).toEqual([null, "Tools", "Administration"]);
    expect(s.map((x) => x.items.map((i) => i.label))).toEqual([["Home", "Clients", "Action Center", "Budgets", "Reports"], ["Site Audits"], ["Settings"]]);
  });

  it("keeps every existing route (labels only)", () => {
    const hrefs = staffNavSections("AGENCY_ADMIN", 0).flatMap((x) => x.items.map((i) => i.href));
    expect(hrefs).toEqual(["/dashboard", "/clients", "/insights", "/budget-pacing", "/reports", "/site-audits", "/settings"]);
    // Account managers manage connections but not agency settings.
    expect(staffNavSections("ACCOUNT_MANAGER", 0).at(-1)!.items[0].href).toBe("/integrations");
  });

  it("puts the unresolved issue count on Action Center only", () => {
    const items = staffNavSections("ACCOUNT_MANAGER", 7).flatMap((x) => x.items);
    expect(items.filter((i) => i.count).map((i) => [i.label, i.count])).toEqual([["Action Center", 7]]);
  });

  it("highlights the right section for old and nested URLs", () => {
    const items = staffNavSections("AGENCY_ADMIN", 0).flatMap((x) => x.items);
    expect(currentNavHref("/action-center", items)).toBe("/insights");
    expect(currentNavHref("/alerts", items)).toBe("/insights");
    expect(currentNavHref("/home", items)).toBe("/dashboard");
    expect(currentNavHref("/clients/abc/budgets", items)).toBe("/clients");
    expect(currentNavHref("/integrations/google-ads/x", items)).toBe("/settings");
    expect(currentNavHref("/budget-pacing", items)).toBe("/budget-pacing");
    expect(currentNavHref("/account", items)).toBeUndefined();
  });
});

describe("phone navigation (brief section 26)", () => {
  it("shows Home, Clients, Actions, Budgets in the bar and everything else under More", () => {
    for (const role of ["AGENCY_ADMIN", "ACCOUNT_MANAGER"] as const) {
      const sections = staffNavSections(role, 2);
      const { bar, more } = mobileNav(sections);
      expect(bar.map((i) => i.shortLabel ?? i.label)).toEqual(["Home", "Clients", "Actions", "Budgets"]);
      expect(bar.map((i) => i.href)).toEqual([...BOTTOM_NAV_HREFS]);
      expect(more.map((i) => i.label)).toEqual(["Reports", "Site Audits", "Settings"]);
      // Nothing becomes unreachable on a phone.
      expect([...bar, ...more].length).toBe(sections.flatMap((x) => x.items).length);
    }
  });
});

describe("search aliases for renamed pages", () => {
  it("still finds pages by their former names", () => {
    const labels = RENAMED_PAGE_ALIASES.map((a) => a.label);
    for (const old of ["Budget Pacing", "AI Insights", "Opportunities", "Data Sources"]) expect(labels).toContain(old);
    expect(RENAMED_PAGE_ALIASES.find((a) => a.label === "Budget Pacing")!.href).toBe("/budget-pacing");
  });

  it("maps former client tab names to the same tab keys", () => {
    const byOld = Object.fromEntries(CLIENT_TAB_ALIASES.filter((t) => t.old).map((t) => [t.old, t.tab]));
    expect(byOld).toMatchObject({ "Paid Media": "paid", Analytics: "analytics", "AI Insights": "insights" });
  });
});
