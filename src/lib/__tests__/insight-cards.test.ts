import { describe, expect, it } from "vitest";
import { droppedSinceLastReview, newSinceLastReview, splitFigures, toInsightCard } from "../insight-cards";
import { StoredSuggestionsSchema } from "@/server/ai/assistant";
import { insightFingerprint } from "../next-steps";

const oldShape = { title: "Cut daily spend on Search", priority: "high", category: "budget", detail: "Lower the daily budget to $120. Spend may be running ahead because of a holiday push.", evidence: "Pacing 125% of expected; projected $6,250 vs $5,000 budget" };
const newShape = {
  ...oldShape,
  observation: "Spend is 125% of what's expected by today.",
  whyItMatters: "The budget will run out about six days early.",
  explanations: ["Bids may have been raised for the holiday.", "  ", "Bids may have been raised for the holiday."],
  detail: "Lower the daily budget from $210 to about $160.",
  impact: null,
  sources: ["Google Ads", "Budget pacing"],
  limitations: ["Conversions are reported by Google Ads, not verified sales or qualified leads."],
};

describe("toInsightCard", () => {
  it("renders suggestions saved before the evidence-card fields existed", () => {
    const parsed = StoredSuggestionsSchema.parse({ suggestions: [oldShape] });
    const card = toInsightCard(parsed.suggestions[0]);
    expect(card.legacy).toBe(true);
    expect(card.observation).toBeNull();
    expect(card.whyItMatters).toBeNull();
    expect(card.action).toBe(oldShape.detail);
    expect(card.figures).toEqual(["Pacing 125% of expected", "projected $6,250 vs $5,000 budget"]);
    expect(card.impact).toBeNull();
    expect(card).toMatchObject({ explanations: [], sources: [], limitations: [] });
  });

  it("keeps the new fields apart and tidies lists", () => {
    const parsed = StoredSuggestionsSchema.parse({ suggestions: [newShape] });
    const card = toInsightCard(parsed.suggestions[0]);
    expect(card.legacy).toBe(false);
    expect(card.observation).toBe(newShape.observation);
    expect(card.whyItMatters).toBe(newShape.whyItMatters);
    expect(card.explanations).toEqual(["Bids may have been raised for the holiday."]);
    expect(card.sources).toEqual(["Google Ads", "Budget pacing"]);
    expect(card.limitations).toHaveLength(1);
    expect(card.action).toBe("Lower the daily budget from $210 to about $160.");
  });

  it("shows impact only when one was stored", () => {
    expect(toInsightCard({ ...oldShape, priority: "high", category: "budget", impact: "About 3–5 more leads this month" } as never).impact).toBe("About 3–5 more leads this month");
    for (const none of [null, undefined, "", "  ", "None", "n/a", "N/A."]) {
      expect(toInsightCard({ ...oldShape, impact: none } as never).impact).toBeNull();
    }
  });

  it("still rejects stored rows missing the original fields", () => {
    expect(StoredSuggestionsSchema.safeParse({ suggestions: [{ title: "x", priority: "high", category: "budget" }] }).success).toBe(false);
  });
});

describe("splitFigures", () => {
  it("splits on semicolons and lines, keeps one sentence whole", () => {
    expect(splitFigures("Clicks 1,204 (Google Ads); Goals 31 (Google Analytics).")).toEqual(["Clicks 1,204 (Google Ads)", "Goals 31 (Google Analytics)"]);
    expect(splitFigures("- a\n- b")).toEqual(["a", "b"]);
    expect(splitFigures("Cost per lead rose from $42 to $58, a 38% rise.")).toEqual(["Cost per lead rose from $42 to $58, a 38% rise."]);
    expect(splitFigures("")).toEqual([]);
  });
});

describe("new since last review", () => {
  const prev = [{ title: "Cut daily spend on Search" }, { title: "Fix call tracking" }];
  const latest = [{ title: "Cut daily spend on search!" }, { title: "Add negative keywords" }];
  it("flags titles that weren't in the previous review, matching like statuses do", () => {
    expect([...newSinceLastReview(latest, prev)]).toEqual([insightFingerprint("Add negative keywords")]);
    expect(droppedSinceLastReview(latest, prev)).toEqual(["Fix call tracking"]);
  });
  it("flags nothing on a first review", () => {
    expect(newSinceLastReview(latest, null).size).toBe(0);
    expect(droppedSinceLastReview(latest, null)).toEqual([]);
  });
});

describe("recommendation links (Insights: one next action each)", () => {
  it("links each recommendation to the reporting section it concerns", async () => {
    const { recommendationLink } = await import("../insight-cards");
    expect(recommendationLink({ category: "budget", sources: ["Google Ads", "Budgets"] })).toEqual({ target: { tab: "budgets" }, label: "Review budget" });
    expect(recommendationLink({ category: "performance", sources: ["Google Ads"] })).toEqual({ target: { tab: "paid" }, label: "Review campaigns" });
    expect(recommendationLink({ category: "tracking", sources: ["Google Ads"] })).toEqual({ target: { tab: "paid" }, label: "Review conversions" });
    expect(recommendationLink({ category: "tracking", sources: ["Google Analytics"] })).toEqual({ target: { tab: "analytics" }, label: "Review Google Analytics" });
    expect(recommendationLink({ category: "performance", sources: ["Keyword rankings"] })).toEqual({ target: { page: "rankings" }, label: "Review rankings" });
    expect(recommendationLink({ category: "performance", sources: ["Search Console"] })).toEqual({ target: { tab: "seo" }, label: "Review Search Console" });
    expect(recommendationLink({ category: "tracking", sources: ["CallRail", "Google Ads"] })).toEqual({ target: { tab: "callrail" }, label: "Review calls" });
    expect(recommendationLink({ category: "data", sources: ["Microsoft Ads"] })).toEqual({ target: { tab: "settings" }, label: "Check connections" });
    // Older suggestions without sources still get an action.
    expect(recommendationLink({ category: "performance", sources: [] }).target).toEqual({ tab: "paid" });
  });

  it("explains a recommendation in one sentence", async () => {
    const { oneLine } = await import("../insight-cards");
    expect(oneLine({ observation: "Weekend leads cost $96. Weekdays cost $66.", whyItMatters: "x", action: "a" })).toBe("Weekend leads cost $96.");
    expect(oneLine({ observation: null, whyItMatters: "It is the cheapest source of leads", action: "a" })).toBe("It is the cheapest source of leads");
    expect(oneLine({ observation: null, whyItMatters: null, action: "a" })).toBe("");
  });
});
