import { describe, expect, it } from "vitest";
import { briefingChanges, rankAttention, type BriefingSnapshot } from "../briefing";
import type { ClientPacing } from "../pacing-service";
import type { AttentionReason } from "@/lib/portfolio";

const snap = (clients: BriefingSnapshot["clients"]): BriefingSnapshot => ({ at: "2026-11-28T12:00:00Z", clients });

describe("briefing changes since the last briefing", () => {
  it("reports nothing when there is no earlier briefing", () => {
    expect(briefingChanges(null, snap([{ id: "a", name: "A", tier: "critical", reasons: ["Spend stopped"] }]))).toEqual({ newly: [], worse: [], cleared: [] });
  });

  it("finds clients newly needing attention, getting worse, and now clear", () => {
    const before = snap([
      { id: "a", name: "Alpha", tier: null, reasons: [] },
      { id: "b", name: "Bravo", tier: "watch", reasons: ["Forecast $500 under budget"] },
      { id: "c", name: "Charlie", tier: "watch", reasons: ["Data 40 hours old"] },
    ]);
    const now = snap([
      { id: "a", name: "Alpha", tier: "critical", reasons: ["1 critical alert"] },
      { id: "b", name: "Bravo", tier: "critical", reasons: ["Ad account disconnected"] },
      { id: "c", name: "Charlie", tier: null, reasons: [] },
    ]);
    expect(briefingChanges(before, now)).toEqual({ newly: ["Alpha: 1 critical alert"], worse: ["Bravo: Ad account disconnected"], cleared: ["Charlie"] });
  });
});

describe("action queue order", () => {
  const client = (id: string, variance: number | null): ClientPacing =>
    ({
      client: { id, name: id.toUpperCase(), timezone: "UTC", currency: "USD", managerName: id === "b" ? "Morgan" : null },
      connectedTotal: variance === null ? null : { phase: "ACTIVE", projectedVarianceMinor: variance, budgetMinor: 100000 },
    }) as unknown as ClientPacing;
  const r = (kind: AttentionReason["kind"], tone: AttentionReason["tone"], label = kind): AttentionReason => ({ kind, tone, label });

  it("puts Critical first, then by importance, and leaves clear clients out", () => {
    const reasons = new Map<string, AttentionReason[]>([
      ["a", [r("under", "warning")]],
      ["b", [r("over", "critical")]],
      ["c", []],
      ["d", [r("disconnected", "critical")]],
    ]);
    const rows = rankAttention([client("a", -20000), client("b", 30000), client("c", 0), client("d", null)], reasons);
    expect(rows.map((x) => x.id)).toEqual(["d", "b", "a"]);
    expect(rows.find((x) => x.id === "b")).toMatchObject({ tier: "critical", manager: "Morgan", varianceMinor: 30000 });
    expect(rows.find((x) => x.id === "d")?.varianceMinor).toBeNull();
  });
});
