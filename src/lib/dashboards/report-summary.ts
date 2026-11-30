// The Summary presentation of a client report, worked out from the same
// widget data as the full report (nothing new is calculated): the 3 or 4
// headline figures, and a one-line summary for each section. Pure.

import type { DashboardWidget } from "./types";
import type { DashboardData, WidgetData } from "./widget-data";
import { formatMetric } from "./metrics";

export const MAX_HEADLINE = 4;
const MAX_AD_HEADLINE = 3;

/**
 * Candidate headline figures, most relevant first: the report's own ad KPIs
 * (the agency's chosen order, so a lead-gen client leads with leads), then one
 * figure from each other connected source. Never a source the client doesn't have.
 */
export function headlineCandidates(adKpis: string[], linked: string[], hasAds: boolean): DashboardWidget[] {
  const has = (s: string) => linked.includes(s);
  const ads = hasAds ? adKpis.filter((k) => k !== "impressions" && k !== "ctr").map((k) => `ads.${k}`) : [];
  const other = [
    has("callrail") ? "callrail.calls" : null,
    has("ga4") ? (hasAds ? "ga4.keyEvents" : "ga4.sessions") : null,
    has("ga4") && !hasAds ? "ga4.keyEvents" : null,
    has("gsc") ? "gsc.clicks" : null,
    has("rank") ? "rank.top10" : null,
  ].filter((k): k is string => !!k);
  return [...ads, ...other].map((m, i) => ({ id: `headline-${i}`, kind: "kpi" as const, metrics: [m], x: 0, y: 0, w: 3, h: 2 }));
}

const usable = (d: WidgetData | undefined) => d?.kind === "kpi" && !d.notTracked && d.value !== null;

/** The headline figures to show: at most 3 ad figures, then others, 4 in all, skipping anything with no value. */
export function pickHeadline(cands: DashboardWidget[], data: DashboardData): DashboardWidget[] {
  const ok = cands.filter((w) => usable(data[w.id]));
  const ads = ok.filter((w) => w.metrics?.[0]?.startsWith("ads.")).slice(0, MAX_AD_HEADLINE);
  const rest = ok.filter((w) => !w.metrics?.[0]?.startsWith("ads."));
  return [...ads, ...rest].slice(0, MAX_HEADLINE).map((w, i) => ({ ...w, x: i * 3 }));
}

export interface SectionSummary {
  /** One line, e.g. "Ad spend $8,224 · Conversions 117 · Cost per conversion $70.19". Empty when there's nothing to sum up. */
  line: string;
  /** Every widget in the section has nothing to show (not connected, no data). */
  empty: boolean;
  /** For an empty section: why, in a few words. */
  reason?: string;
}

/**
 * A section in one line: its first three figures with values, else the site
 * health score, else what it holds. `extra` is used for sections whose content
 * is server-rendered (the budget block).
 */
export function summarizeSection(widgets: DashboardWidget[], data: DashboardData, currency: string, extra?: string): SectionSummary {
  const content = widgets.filter((w) => w.kind !== "text");
  const empties = content.filter((w) => data[w.id]?.kind === "empty");
  if (content.length > 0 && empties.length === content.length && !extra) {
    const notConnected = empties.some((w) => (data[w.id] as Extract<WidgetData, { kind: "empty" }>).reason === "not_connected");
    return { line: "", empty: true, reason: notConnected ? "Not connected" : "No data for this period" };
  }
  const figures: string[] = [];
  for (const w of content) {
    const d = data[w.id];
    if (d?.kind !== "kpi" || d.notTracked || d.value === null) continue;
    figures.push(`${d.metric.short || d.metric.label} ${formatMetric(d.metric, d.value, currency)}`);
    if (figures.length === 3) break;
  }
  if (extra) figures.unshift(extra);
  if (!figures.length) {
    const score = content.map((w) => data[w.id]).find((d): d is Extract<WidgetData, { kind: "audit_score" }> => d?.kind === "audit_score");
    if (score && score.score !== null) figures.push(`Health score ${Math.round(score.score)}`);
    const issues = content.map((w) => data[w.id]).find((d): d is Extract<WidgetData, { kind: "audit_issues" }> => d?.kind === "audit_issues");
    if (issues) figures.push(`${issues.total} issue${issues.total === 1 ? "" : "s"} found`);
  }
  return { line: figures.slice(0, 3).join(" · "), empty: false };
}

/** Widgets with nothing to show (each would be a large empty card), for one line instead. */
export function emptyWidgets(widgets: DashboardWidget[], data: DashboardData): DashboardWidget[] {
  return widgets.filter((w) => w.kind !== "text" && data[w.id]?.kind === "empty");
}
