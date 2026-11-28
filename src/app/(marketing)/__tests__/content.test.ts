import { describe, expect, it } from "vitest";
import { QUESTIONS } from "../ai-demo";
import { COMPARISON, FAQ, INTEGRATIONS, PRODUCT_LINKS } from "../content";
import {
  DAYS_LEFT,
  DRAFT_SUMMARY,
  EXCEPTIONS,
  HARBOR,
  HARBOR_CPL,
  HARBOR_DAILY_CUMULATIVE,
  HARBOR_PACE,
  HARBOR_RESULTS,
  HERO_ISSUES,
  KEYWORDS,
  OFF_PACE,
  PACED,
  PORTFOLIO,
  QUEUE,
  currentDaily,
  forecast,
  paceOf,
  pctChange,
  requiredDaily,
} from "../sample-data";
import { CTA_LABEL, NEXT_STEP, REASSURANCE, START_REASSURANCE } from "../signup-copy";

describe("homepage sample data", () => {
  it("uses the pacing arithmetic the page promises", () => {
    // projected = spent so far + remaining forecast; required daily = (budget − spent) ÷ days left
    expect(HARBOR_PACE.forecast).toBe(13_264);
    expect(HARBOR_PACE.variance).toBe(1_264);
    expect(HARBOR_PACE.required).toBe(354);
    expect(currentDaily(HARBOR.spent)).toBe(428);
    expect(HARBOR_DAILY_CUMULATIVE.at(-1)).toBe(HARBOR.spent);
    for (const c of PACED) {
      expect(forecast(c.spent)).toBe(paceOf(c).forecast);
      expect(requiredDaily(c.budget, c.spent)).toBe(Math.round((c.budget - c.spent) / DAYS_LEFT));
    }
  });

  it("keeps the counts consistent across the hero, the queue and the pacing table", () => {
    expect(PORTFOLIO.attention + PORTFOLIO.onTrack).toBe(PORTFOLIO.monitored);
    expect(QUEUE).toHaveLength(PORTFOLIO.attention);
    expect(QUEUE.filter((r) => r.tier === "critical")).toHaveLength(EXCEPTIONS.critical);
    // Every client the queue flags for budget is off pace in the pacing table, and vice versa.
    const offPace = PACED.filter((c) => paceOf(c).tone !== "ok").map((c) => c.name);
    const budgetRows = QUEUE.filter((r) => r.next === "Review budget").map((r) => r.client);
    expect(budgetRows.sort()).toEqual(offPace.sort());
    // The hero's "Budgets off pace" is that same set.
    expect(OFF_PACE).toBe(offPace.length);
    // Critical rows come before watch rows, as in the app; the hero shows the top three.
    const tiers = QUEUE.map((r) => r.tier);
    expect(tiers.lastIndexOf("critical")).toBeLessThan(tiers.indexOf("watch"));
    expect(HERO_ISSUES).toEqual(QUEUE.slice(0, 3));
  });

  it("agrees on Harbor Dental's results in the demo, the SEO view and the report", () => {
    expect(HARBOR_CPL.now.toFixed(2)).toBe("50.76"); // $5,990 ÷ 118 leads
    expect(HARBOR_CPL.before.toFixed(2)).toBe("44.20");
    expect(pctChange(HARBOR_CPL.now, HARBOR_CPL.before)).toBe(15);
    expect(pctChange(HARBOR_RESULTS.leads.now, HARBOR_RESULTS.leads.before)).toBe(-10);
    expect(pctChange(HARBOR_RESULTS.searchClicks.now, HARBOR_RESULTS.searchClicks.before)).toBe(-26);
    expect(pctChange(HARBOR_RESULTS.organicGoals.now, HARBOR_RESULTS.organicGoals.before)).toBe(-33);
    expect(pctChange(HARBOR_RESULTS.websiteGoals.now, HARBOR_RESULTS.websiteGoals.before)).toBe(-19);
    expect(QUEUE[0].also).toBe("Cost per lead up 15%");
    // The demo's ranking line matches the rank table (2 → 6, 3 → 9). A negative change is places lost.
    const kw = Object.fromEntries(KEYWORDS.map((k) => [k.kw, k]));
    expect(kw["emergency dentist"].pos + kw["emergency dentist"].change).toBe(2);
    expect(kw["dentist near me"].pos + kw["dentist near me"].change).toBe(3);
    // The demo's draft is the summary the client report shows once approved.
    expect(QUESTIONS.find((q) => q.id === "client")?.answer.happened).toContain(DRAFT_SUMMARY);
    const budget = QUESTIONS.find((q) => q.id === "budget")!.answer;
    expect(budget.happened).toContain("$1,264");
    expect(budget.actions.map((a) => a.text).join(" ")).toContain("$354");
  });
});

describe("homepage claims", () => {
  it("marks unavailable integrations as coming soon", () => {
    const soon = INTEGRATIONS.filter((i) => i.status).map((i) => i.name);
    expect(soon).toEqual(["Meta Ads", "Microsoft Advertising"]);
  });

  it("answers the twelve FAQ questions in plain text, without pricing or unsupported promises", () => {
    expect(FAQ).toHaveLength(12);
    const all = FAQ.map((f) => f.a).join(" ");
    expect(all).not.toMatch(/\$\d/);
    expect(all).not.toMatch(/guarantee|never miss|catch every|scheduled briefing|automatically brief/i);
    expect(all).toMatch(/Brief me/);
  });

  it("compares with traditional workflows, not named products, and never promises read-only access", () => {
    expect(COMPARISON).toHaveLength(4);
    const copy = [REASSURANCE, START_REASSURANCE, NEXT_STEP, ...COMPARISON.flatMap((c) => [c.before, c.after]), ...FAQ.map((f) => f.a)].join(" ");
    expect(copy).not.toMatch(/read-only (access|integration)/i);
    expect(copy).not.toMatch(/AgencyAnalytics|DashThis|Whatagraph|Looker|Swydo|NinjaCat/i);
    expect(CTA_LABEL).toBe("Get early access");
  });

  it("keeps each demo answer short", () => {
    for (const q of QUESTIONS) {
      expect(q.answer.observations.length).toBeLessThanOrEqual(4);
      expect(q.answer.actions.length).toBeLessThanOrEqual(3);
    }
  });

  it("links product menu items to sections on the page", () => {
    expect(PRODUCT_LINKS.map((l) => l.href)).toEqual(["#command-center", "#budget-pacing", "#intelligence", "#seo", "#reporting"]);
  });
});
