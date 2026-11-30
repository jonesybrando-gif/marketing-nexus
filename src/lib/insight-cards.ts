import { insightFingerprint } from "./next-steps";

/**
 * AI suggestions as evidence cards. Stored suggestions come in two shapes:
 * older ones (title, detail, evidence, maybe impact) and newer ones that also
 * separate the observation, why it matters, possible explanations, sources and
 * data limitations. `toInsightCard` turns either into one shape for the UI,
 * falling back to the older fields, and never invents an impact.
 */

export type Priority = "high" | "medium" | "low";
export type Category = "budget" | "performance" | "tracking" | "data";

/** Any stored suggestion: the old fields are required, the newer ones optional. */
export interface StoredSuggestionLike {
  title: string;
  priority: Priority;
  category: Category;
  detail: string;
  evidence: string;
  impact?: string | null;
  observation?: string;
  whyItMatters?: string;
  explanations?: string[];
  sources?: string[];
  limitations?: string[];
}

export interface InsightCard {
  title: string;
  priority: Priority;
  category: Category;
  /** What the data shows. Null on older suggestions, which didn't separate it. */
  observation: string | null;
  whyItMatters: string | null;
  /** Supporting figures, one per item. */
  figures: string[];
  /** Possible explanations: never confirmed. */
  explanations: string[];
  /** The recommended next action (older suggestions: what to do and why, mixed). */
  action: string;
  /** Only when the stored suggestion has one. */
  impact: string | null;
  sources: string[];
  limitations: string[];
  /** Saved before the evidence-card fields existed. */
  legacy: boolean;
}

const clean = (s: unknown): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const list = (xs: unknown, max: number): string[] => {
  if (!Array.isArray(xs)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    const c = clean(x).replace(/^(?:[-•*]|\d+[.)])\s*/, "");
    const k = c.toLowerCase();
    if (c && !seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  }
  return out.slice(0, max);
};

/** Splits "figure; figure; figure" (or one per line) into separate figures; a single sentence stays whole. */
export function splitFigures(evidence: string): string[] {
  const parts = evidence
    .split(/\s*(?:;|\n)\s*/)
    .map((p) => clean(p).replace(/^(?:[-•*]|\d+[.)])\s*/, "").replace(/[.;]\s*$/, ""))
    .filter(Boolean);
  if (parts.length <= 1) return clean(evidence) ? [clean(evidence)] : [];
  return parts.slice(0, 8);
}

/** "no", "none", "n/a" and empty mean the AI had no estimate: show nothing rather than a non-answer. */
function realImpact(impact: unknown): string | null {
  const c = clean(impact);
  if (!c || /^(?:none|null|n\/?a|no estimate|unknown|not estimable|-+)\.?$/i.test(c)) return null;
  return c;
}

export function toInsightCard(s: StoredSuggestionLike): InsightCard {
  const observation = clean(s.observation) || null;
  const whyItMatters = clean(s.whyItMatters) || null;
  const legacy = s.observation === undefined && s.whyItMatters === undefined && s.explanations === undefined && s.sources === undefined && s.limitations === undefined;
  return {
    title: clean(s.title),
    priority: s.priority,
    category: s.category,
    observation,
    whyItMatters,
    figures: splitFigures(s.evidence ?? ""),
    explanations: list(s.explanations, 3),
    action: clean(s.detail),
    impact: realImpact(s.impact),
    sources: list(s.sources, 6),
    limitations: list(s.limitations, 4),
    legacy,
  };
}

/**
 * Titles in the newest review that weren't in the review before it, matched
 * the same way statuses are (by title fingerprint). With no earlier review
 * nothing is "new": everything is, and a badge on every card says nothing.
 */
export function newSinceLastReview(latest: { title: string }[], previous: { title: string }[] | null): Set<string> {
  if (!previous) return new Set();
  const before = new Set(previous.map((p) => insightFingerprint(p.title)));
  return new Set(latest.map((l) => insightFingerprint(l.title)).filter((f) => f && !before.has(f)));
}

/** Titles from the previous review that the newest one no longer lists. */
export function droppedSinceLastReview(latest: { title: string }[], previous: { title: string }[] | null): string[] {
  if (!previous) return [];
  const now = new Set(latest.map((l) => insightFingerprint(l.title)));
  return previous.filter((p) => !now.has(insightFingerprint(p.title))).map((p) => clean(p.title));
}

/** Where a recommendation's one next action goes: a client tab (old tab keys, which keep working) or a client sub-page. */
export interface RecommendationLink {
  /** A `?tab=` key on the client page, or a client sub-page path ("rankings"). */
  target: { tab: "budgets" | "paid" | "analytics" | "seo" | "callrail" | "settings" } | { page: "rankings" };
  label: string;
}

/**
 * The one action shown with a recommendation (brief s.5): the reporting
 * section it concerns, e.g. a budget card links to Budgets ("Review budget").
 * Chosen from the card's category and the data sources it rests on; the
 * evidence and controls stay in the card's details.
 */
export function recommendationLink(c: { category: Category; sources: string[] }): RecommendationLink {
  const src = c.sources.map((s) => s.toLowerCase());
  const has = (re: RegExp) => src.some((s) => re.test(s));
  const ads = has(/ads|advertising|campaign/);
  if (c.category === "budget" || (!ads && has(/budget|pacing/))) return { target: { tab: "budgets" }, label: "Review budget" };
  if (c.category === "data") return { target: { tab: "settings" }, label: "Check connections" };
  if (has(/callrail|calls?\b/)) return { target: { tab: "callrail" }, label: "Review calls" };
  if (!ads && has(/ranking/)) return { target: { page: "rankings" }, label: "Review rankings" };
  if (!ads && has(/search console/)) return { target: { tab: "seo" }, label: "Review Search Console" };
  if (!ads && has(/analytics|ga4|website/)) return { target: { tab: "analytics" }, label: "Review Google Analytics" };
  return { target: { tab: "paid" }, label: c.category === "tracking" ? "Review conversions" : "Review campaigns" };
}

/** The first sentence of a card's explanation: what the data shows, or why it matters. */
export function oneLine(c: Pick<InsightCard, "observation" | "whyItMatters" | "action">): string {
  const t = c.observation ?? c.whyItMatters ?? "";
  const m = /^(.+?[.!?])(\s|$)/.exec(t.trim());
  return (m ? m[1] : t).trim();
}
