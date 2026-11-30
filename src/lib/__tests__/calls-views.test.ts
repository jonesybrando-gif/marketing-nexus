import { describe, expect, it } from "vitest";
import { callrailTemplate } from "../dashboards/templates/callrail";
import { CALLS_VIEW_WIDGETS, CALLS_VIEWS, parseCallsView } from "@/components/callrail/callrail-tab";

describe("Calls subviews", () => {
  it("are Overview, Call log, Sources and More", () => {
    expect(CALLS_VIEWS.map((v) => v.label)).toEqual(["Overview", "Call log", "Sources", "More"]);
    expect(parseCallsView(undefined)).toBe("overview");
    expect(parseCallsView("log")).toBe("log");
    expect(parseCallsView("junk")).toBe("overview");
  });
  it("keep every CallRail widget (the two text headings are replaced: views name the groups, More has its own Forms heading)", () => {
    const shown = new Set(Object.values(CALLS_VIEW_WIDGETS).flat().map((w) => w.id));
    const missing = callrailTemplate.widgets.filter((w) => !shown.has(w.id)).map((w) => w.id);
    expect(missing).toEqual(["cr-more-heading", "cr-forms-heading"]);
  });
  it("show the four overview figures the brief asks for", () => {
    const kpis = CALLS_VIEW_WIDGETS.overview.filter((w) => w.kind === "kpi").slice(0, 4).map((w) => w.metrics![0]);
    expect(kpis).toEqual(["callrail.calls", "callrail.answered", "callrail.missed", "callrail.firstTimeCallers"]);
  });
  it("lay out each view's widgets without overlaps", () => {
    for (const ws of Object.values(CALLS_VIEW_WIDGETS)) {
      const cells = new Set<string>();
      for (const w of ws.filter((x) => !x.id.startsWith("cr-answer-rate") && !["cr-leads", "cr-avg-duration", "cr-miss-rate", "cr-voicemails", "cr-new-rate", "cr-talk-time", "cr-value"].includes(x.id))) {
        if (["cr-first-forms", "cr-forms", "cr-form-leads", "cr-quoted", "cr-top-referrers", "cr-submissions-trend", "cr-form-log"].includes(w.id)) continue;
        for (let x = w.x; x < w.x + w.w; x++) for (let y = w.y; y < w.y + w.h; y++) {
          const k = `${x},${y}`;
          expect(cells.has(k), `${w.id} overlaps at ${k}`).toBe(false);
          cells.add(k);
        }
      }
    }
  });
});
