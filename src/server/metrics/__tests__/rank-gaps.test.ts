import { describe, expect, it } from "vitest";
import { fillRankGaps } from "../query";
import { summaryMetrics } from "../../data-sources/dataforseo/core";

describe("rank figures from keyword checks (the report's ranking tiles)", () => {
  const days = new Map([
    ["2026-10-01", summaryMetrics("2026-10-01", [{ position: 2 }, { position: 8 }, { position: 40 }, { position: null }], 4)],
    ["2026-10-02", summaryMetrics("2026-10-02", [{ position: 1 }, { position: 9 }], 2)],
  ]);
  const wanted = new Set(["rank.top3", "rank.top10", "rank.tracked", "rank.positionSum", "rank.rankedCount"]);

  it("fills days with checks but no stored summary, with the sync's own formula", () => {
    const out: Record<string, { date: string; value: number }[]> = {};
    fillRankGaps(out, days, wanted);
    expect(out["rank.top10"]).toEqual([{ date: "2026-10-01", value: 2 }, { date: "2026-10-02", value: 2 }]);
    expect(out["rank.top3"]).toEqual([{ date: "2026-10-01", value: 1 }, { date: "2026-10-02", value: 1 }]);
    expect(out["rank.tracked"]?.[0]).toEqual({ date: "2026-10-01", value: 4 });
    expect(out["rank.avgPosition"]).toBeUndefined(); // only what was asked for
  });

  it("never overrides a day the sync already summarised", () => {
    const out = { "rank.top10": [{ date: "2026-10-01", value: 7 }] };
    fillRankGaps(out, days, wanted);
    expect(out["rank.top10"]).toEqual([{ date: "2026-10-01", value: 7 }, { date: "2026-10-02", value: 2 }]);
    expect((out as Record<string, unknown>)["rank.top3"]).toEqual([{ date: "2026-10-02", value: 1 }]);
  });
});
