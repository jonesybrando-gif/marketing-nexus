import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_SETTINGS, validateAlertSettings } from "@/lib/alerts";
import { ALERT_PRESETS, matchingPreset } from "./presets";

describe("alert presets", () => {
  it("Recommended matches the defaults in code", () => {
    const rec = ALERT_PRESETS.find((p) => p.id === "recommended")!;
    expect(matchingPreset(DEFAULT_ALERT_SETTINGS)).toBe("recommended");
    for (const [k, v] of Object.entries(rec.values)) expect(DEFAULT_ALERT_SETTINGS[k as keyof typeof DEFAULT_ALERT_SETTINGS]).toBe(v);
  });

  it("every preset passes validation", () => {
    for (const p of ALERT_PRESETS) expect(validateAlertSettings({ ...DEFAULT_ALERT_SETTINGS, ...p.values })).toEqual([]);
  });

  it("custom values match no preset", () => {
    expect(matchingPreset({ ...DEFAULT_ALERT_SETTINGS, overrunPct: 7 })).toBeNull();
  });
});
