import { describe, expect, it } from "vitest";
import { applyWidgetSettings, moveSection, removeSection, selectionAfterRemove, widgetOutline } from "../dashboards/editor";
import { defaultReportLayout, newSection, parseReportLayout, readReportLayout, REPORT_SECTIONS_VERSION } from "../dashboards/report-sections";
import type { DashboardWidget } from "../dashboards/types";

const layout = () => defaultReportLayout(["ads", "callrail", "ga4"]);
const types = (l: ReturnType<typeof layout>) => l.sections.map((s) => s.type);

describe("report editor: section order", () => {
  it("moves a section up and down, and back again to the identical layout", () => {
    const l = layout();
    const id = l.sections[1].id;
    const down = moveSection(l, id, 1);
    expect(types(down)).toEqual(["ads", "ga4", "callrail", "pacing"]);
    const up = moveSection(down, id, -1);
    expect(up).toEqual(l);
    expect(JSON.stringify(up)).toBe(JSON.stringify(l));
  });

  it("leaves the layout untouched when the move would go past either end", () => {
    const l = layout();
    expect(moveSection(l, l.sections[0].id, -1)).toBe(l);
    expect(moveSection(l, l.sections[3].id, 1)).toBe(l);
    expect(moveSection(l, "nope", 1)).toBe(l);
  });

  it("does not mutate the layout it was given", () => {
    const l = layout();
    const before = JSON.stringify(l);
    moveSection(l, l.sections[0].id, 1);
    removeSection(l, l.sections[0].id);
    expect(JSON.stringify(l)).toBe(before);
  });

  it("remembers the last section of a type removed on purpose, and only then", () => {
    const l = layout();
    const extra = newSection("callrail", l.sections, ["callrail"]);
    const two = { ...l, sections: [...l.sections, extra] };
    const one = removeSection(two, extra.id);
    expect(one.removed).toEqual([]);
    const none = removeSection(one, one.sections.find((s) => s.type === "callrail")!.id);
    expect(none.removed).toEqual(["callrail"]);
    expect(types(none)).toEqual(["ads", "ga4", "pacing"]);
  });

  it("selects the next section after removing the selected one", () => {
    expect(selectionAfterRemove(["a", "b", "c"], "b")).toBe("c");
    expect(selectionAfterRemove(["a", "b", "c"], "c")).toBe("b");
    expect(selectionAfterRemove(["a"], "a")).toBeNull();
    expect(selectionAfterRemove(["a", "b"], "x")).toBe("a");
  });
});

describe("report editor: saved layouts", () => {
  it("a reordered and restored layout saves exactly as it was loaded", () => {
    // What the database holds is what the last save wrote: the parsed layout.
    const stored = JSON.parse(JSON.stringify(readReportLayout(JSON.parse(JSON.stringify(layout())), REPORT_SECTIONS_VERSION)));
    const loaded = readReportLayout(stored, REPORT_SECTIONS_VERSION);
    expect(loaded).toEqual(stored);
    const edited = moveSection(moveSection(loaded, loaded.sections[2].id, -1), loaded.sections[2].id, 1);
    const parsed = parseReportLayout(JSON.parse(JSON.stringify(edited)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(JSON.stringify(parsed.layout)).toBe(JSON.stringify(stored));
  });

  it("a moved section is what gets saved", () => {
    const l = layout();
    const parsed = parseReportLayout(JSON.parse(JSON.stringify(moveSection(l, l.sections[0].id, 1))));
    expect(parsed.ok && parsed.layout.sections.map((s) => s.type)).toEqual(["callrail", "ads", "ga4", "pacing"]);
  });
});

describe("widget settings applied from the side panel", () => {
  const ws: DashboardWidget[] = [
    { id: "a", kind: "kpi", metrics: ["ads.spend"], x: 0, y: 0, w: 3, h: 2 },
    { id: "b", kind: "kpi", metrics: ["ads.conversions"], x: 3, y: 0, w: 3, h: 2 },
    { id: "c", kind: "line", metrics: ["ads.spend"], x: 0, y: 2, w: 12, h: 4 },
  ];

  it("a title change keeps positions and needs no new data", () => {
    const r = applyWidgetSettings(ws, { ...ws[0], title: "Spend" });
    expect(r.changed).toBe(false);
    expect(r.widgets.map((w) => [w.id, w.x, w.y, w.w, w.h])).toEqual(ws.map((w) => [w.id, w.x, w.y, w.w, w.h]));
    expect(r.widgets[0].title).toBe("Spend");
  });

  it("a new metric asks for fresh data", () => {
    expect(applyWidgetSettings(ws, { ...ws[0], metrics: ["ads.clicks"] }).changed).toBe(true);
    expect(applyWidgetSettings(ws, { ...ws[2], range: "last_7" }).changed).toBe(true);
  });

  it("a wider widget pushes its neighbour without overlapping", () => {
    const r = applyWidgetSettings(ws, { ...ws[0], w: 6 });
    const a = r.widgets.find((w) => w.id === "a")!;
    const b = r.widgets.find((w) => w.id === "b")!;
    expect(a.w).toBe(6);
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    expect(overlap).toBe(false);
  });

  it("lists widgets in reading order for the outline", () => {
    expect(widgetOutline([ws[2], ws[1], ws[0]]).map((w) => w.id)).toEqual(["a", "b", "c"]);
  });
});
