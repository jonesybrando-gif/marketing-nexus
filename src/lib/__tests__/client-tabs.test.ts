import { describe, expect, it } from "vitest";
import { CLIENT_TABS, primaryActionFor, requestedView, resolveLegacySeo, safeClientReturn, tabOfView, withParam } from "../client-tabs";

const none = { gsc: false, rank: false };

describe("client tabs", () => {
  it("lists the nine sections in the agreed order", () => {
    expect(CLIENT_TABS.map((t) => t.label)).toEqual(["Report", "Advertising", "Google Analytics", "Google Search Console", "Keyword Rankings", "Site Audits", "Calls", "Budgets", "Insights", "Dashboards"]);
  });

  it("keeps every old ?tab= value working", () => {
    const old: Record<string, string> = {
      analytics: "analytics",
      traffic: "analytics",
      audit: "audit",
      paid: "paid",
      callrail: "callrail",
      dashboards: "dashboards",
      settings: "settings",
      insights: "insights",
      overview: "report",
      campaigns: "paid",
      trends: "paid",
      reports: "dashboards",
      setup: "settings",
    };
    for (const [tab, view] of Object.entries(old)) expect(requestedView(tab, none)).toBe(view);
  });

  it("maps the old SEO tab to what the client has", () => {
    expect(requestedView("seo", { gsc: true, rank: true })).toBe("gsc");
    expect(requestedView("seo", { gsc: false, rank: true })).toBe("rankings");
    expect(requestedView("seo", { gsc: false, rank: false, audit: true })).toBe("audit");
    expect(resolveLegacySeo(none)).toBe("gsc");
  });

  it("falls back to the Report for missing or unknown tabs", () => {
    expect(requestedView(undefined, none)).toBe("report");
    expect(requestedView("nope", none)).toBe("report");
    expect(requestedView("__proto__", none)).toBe("report");
  });

  it("highlights the owning tab for inner views", () => {
    expect(tabOfView("dashboards")).toBe("dashboards");
    expect(tabOfView("settings")).toBeNull();
    expect(tabOfView("rankings")).toBe("rankings");
  });
});

describe("safeClientReturn", () => {
  const id = "cmx3g71gl01577dojck2g79hq";
  it("accepts a client's own tab and setup panel, rebuilt from known parts", () => {
    expect(safeClientReturn(`/clients/${id}?tab=callrail&setup=callrail`, id)).toBe(`/clients/${id}?tab=callrail&setup=callrail`);
    expect(safeClientReturn(`/clients/${id}?tab=paid&evil=1`, id)).toBe(`/clients/${id}?tab=paid`);
    expect(safeClientReturn(`/clients/${id}`)).toBe(`/clients/${id}`);
    expect(safeClientReturn(`/clients/${id}?tab=report`)).toBe(`/clients/${id}`);
  });

  it("rejects other clients, other pages, external and malformed paths", () => {
    for (const bad of [
      `/clients/other00000001?tab=paid`,
      `https://evil.example/clients/${id}`,
      `//evil.example/clients/${id}`,
      `/clients/${id}/share`,
      `/integrations`,
      `/clients/${id}?tab=nope`,
      `/clients/${id}?setup=../x`,
      `/clients/..%2Fx`,
      `/clients/${id}\\@evil`,
      "",
      null,
      42,
    ]) {
      expect(safeClientReturn(bad, id)).toBeNull();
    }
  });

  it("adds a parameter to a path with or without a query", () => {
    expect(withParam("/clients/a", "linked", "1")).toBe("/clients/a?linked=1");
    expect(withParam("/clients/a?tab=paid", "linked", "1")).toBe("/clients/a?tab=paid&linked=1");
  });
});

describe("primaryActionFor", () => {
  const base = { admin: true, canEdit: true, callsLinked: true, ga4Linked: true, gscLinked: true, budget: "full" as const, auditConfigured: true, rankingsAvailable: true, insightsEmpty: false, reviewPending: false };
  it("follows the section's most relevant action", () => {
    expect(primaryActionFor("report", base)).toBe("share");
    expect(primaryActionFor("report", { ...base, reviewPending: true })).toBe("review");
    expect(primaryActionFor("callrail", { ...base, callsLinked: false })).toBe("connect-callrail");
    expect(primaryActionFor("budgets", { ...base, budget: "none" })).toBe("set-budget");
    expect(primaryActionFor("budgets", { ...base, budget: "partial" })).toBe("set-budget");
    expect(primaryActionFor("audit", { ...base, auditConfigured: false })).toBe("setup-audit");
    expect(primaryActionFor("rankings", base)).toBe("add-keywords");
    expect(primaryActionFor("insights", { ...base, insightsEmpty: true })).toBe("generate-insights");
  });
  it("keeps Share once a section is set up", () => {
    for (const v of ["paid", "callrail", "analytics", "gsc", "budgets", "audit", "insights", "dashboards", "settings"] as const) expect(primaryActionFor(v, base)).toBe("share");
  });
  it("never offers a setup action the user can't take", () => {
    const manager = { ...base, admin: false, callsLinked: false, ga4Linked: false, gscLinked: false };
    expect(primaryActionFor("callrail", manager)).toBe("share");
    expect(primaryActionFor("analytics", manager)).toBe("share");
    expect(primaryActionFor("gsc", manager)).toBe("share");
    const readOnly = { ...base, canEdit: false, budget: "none" as const, auditConfigured: false, insightsEmpty: true, reviewPending: true };
    for (const v of ["budgets", "audit", "rankings", "insights", "report"] as const) expect(primaryActionFor(v, readOnly)).toBe("share");
    expect(primaryActionFor("rankings", { ...base, rankingsAvailable: false })).toBe("share");
  });
});
