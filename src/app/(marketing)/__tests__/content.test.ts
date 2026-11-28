import { describe, expect, it } from "vitest";
import { FAQ, INTEGRATIONS, PRODUCT_LINKS } from "../content";
import { DAYS_LEFT, EXCEPTIONS, HARBOR, HARBOR_DAILY_CUMULATIVE, HARBOR_PACE, PACED, PORTFOLIO, QUEUE, currentDaily, forecast, paceOf, requiredDaily } from "../sample-data";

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
    // Critical rows come before watch rows, as in the app.
    const tiers = QUEUE.map((r) => r.tier);
    expect(tiers.lastIndexOf("critical")).toBeLessThan(tiers.indexOf("watch"));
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

  it("links product menu items to sections on the page", () => {
    expect(PRODUCT_LINKS.map((l) => l.href)).toEqual(["#command-center", "#budget-pacing", "#intelligence", "#seo", "#reporting"]);
  });
});
