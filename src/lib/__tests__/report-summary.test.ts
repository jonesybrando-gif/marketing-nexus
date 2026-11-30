import { describe, expect, it } from "vitest";
import { emptyWidgets, headlineCandidates, pickHeadline, summarizeSection } from "../dashboards/report-summary";
import type { DashboardWidget } from "../dashboards/types";
import type { DashboardData, WidgetData } from "../dashboards/widget-data";
import { metricInfo } from "../dashboards/metrics";

const kpi = (key: string, value: number | null, o: Partial<Extract<WidgetData, { kind: "kpi" }>> = {}): WidgetData => ({ kind: "kpi", metric: metricInfo(key)!, value, previous: null, changePct: null, tone: null, spark: [], hasComparison: false, ...o });
const w = (id: string, kind: DashboardWidget["kind"] = "kpi"): DashboardWidget => ({ id, kind, x: 0, y: 0, w: 3, h: 2 });
const empty = (reason: "not_connected" | "no_data" = "no_data"): WidgetData => ({ kind: "empty", reason, source: null, message: "No data for this period yet." });

describe("headline figures", () => {
  it("leads with the report's own ad KPIs, then one figure per other connected source", () => {
    const c = headlineCandidates(["spend", "conversions", "costPerConversion", "clicks"], ["ads", "callrail", "ga4"], true).map((x) => x.metrics![0]);
    expect(c).toEqual(["ads.spend", "ads.conversions", "ads.costPerConversion", "ads.clicks", "callrail.calls", "ga4.keyEvents"]);
  });
  it("never offers a source the client doesn't have", () => {
    const c = headlineCandidates(["spend"], ["gsc"], false).map((x) => x.metrics![0]);
    expect(c).toEqual(["gsc.clicks"]);
  });
  it("picks at most 3 ad figures and 4 in all, skipping figures with no value or not tracked", () => {
    const cands = headlineCandidates(["spend", "roas", "conversions", "costPerConversion", "clicks"], ["ads", "callrail"], true);
    const data: DashboardData = Object.fromEntries(cands.map((c) => [c.id, kpi(c.metrics![0], 10)]));
    data[cands[1].id] = kpi("ads.roas", null, { notTracked: true });
    const picked = pickHeadline(cands, data).map((x) => x.metrics![0]);
    expect(picked).toEqual(["ads.spend", "ads.conversions", "ads.costPerConversion", "callrail.calls"]);
  });
});

describe("one-line section summaries", () => {
  it("names the first three figures with values", () => {
    const ws = [w("a"), w("b"), w("c"), w("d")];
    const data: DashboardData = { a: kpi("callrail.calls", 204), b: kpi("callrail.answered", null), c: kpi("callrail.missed", 38), d: kpi("callrail.firstTimeCallers", 119) };
    const s = summarizeSection(ws, data, "USD");
    expect(s.empty).toBe(false);
    expect(s.line.split(" · ")).toHaveLength(3);
    expect(s.line).toContain("204");
    expect(s.line).not.toContain("—");
  });
  it("folds a section where nothing has data into one line, saying why", () => {
    expect(summarizeSection([w("a"), w("b", "line")], { a: empty(), b: empty() }, "USD")).toEqual({ line: "", empty: true, reason: "No data for this period" });
    expect(summarizeSection([w("a")], { a: empty("not_connected") }, "USD").reason).toBe("Not connected");
  });
  it("never calls missing data zero", () => {
    const s = summarizeSection([w("a")], { a: kpi("callrail.calls", null) }, "USD");
    expect(s.line).toBe("");
    expect(s.empty).toBe(false);
  });
  it("uses the budget line for the budget section", () => {
    expect(summarizeSection([w("p", "pacing")], { p: { kind: "pacing" } }, "USD", "Spent $10 of $20").line).toBe("Spent $10 of $20");
  });
  it("lists empty widgets, ignoring text", () => {
    expect(emptyWidgets([w("a"), w("t", "text"), w("b")], { a: empty(), t: { kind: "text" }, b: kpi("callrail.calls", 1) }).map((x) => x.id)).toEqual(["a"]);
  });
});
