import { DEFAULT_ALERT_SETTINGS, type AlertSettings } from "@/lib/alerts";

/** The numeric alert thresholds a preset fills in (performance toggles are left alone). */
export type ThresholdKey = "overrunPct" | "staleHours" | "spikeMultiplier" | "spikeMinDailyMinor" | "stoppedDays" | "stoppedMinDailyMinor" | "campaignNoSpendDays";
export type AlertThresholds = Pick<AlertSettings, ThresholdKey>;

export const THRESHOLD_KEYS: ThresholdKey[] = ["overrunPct", "staleHours", "spikeMultiplier", "spikeMinDailyMinor", "stoppedDays", "stoppedMinDailyMinor", "campaignNoSpendDays"];

const pick = (s: AlertSettings): AlertThresholds => Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, s[k]])) as AlertThresholds;

export const ALERT_PRESETS: { id: "recommended" | "sensitive" | "low-noise"; label: string; description: string; values: AlertThresholds }[] = [
  { id: "recommended", label: "Recommended", description: "Balanced defaults for most agencies.", values: pick(DEFAULT_ALERT_SETTINGS) },
  {
    id: "sensitive",
    label: "Sensitive",
    description: "Flags problems sooner, including on smaller accounts. Expect more alerts.",
    values: { overrunPct: 2, staleHours: 12, spikeMultiplier: 1.5, spikeMinDailyMinor: 1000, stoppedDays: 1, stoppedMinDailyMinor: 500, campaignNoSpendDays: 2 },
  },
  {
    id: "low-noise",
    label: "Low-noise",
    description: "Only bigger, longer problems on larger accounts. Fewer alerts.",
    values: { overrunPct: 10, staleHours: 48, spikeMultiplier: 3, spikeMinDailyMinor: 5000, stoppedDays: 3, stoppedMinDailyMinor: 2500, campaignNoSpendDays: 5 },
  },
];

/** The preset whose thresholds all match, or null for custom values. */
export function matchingPreset(t: AlertThresholds): (typeof ALERT_PRESETS)[number]["id"] | null {
  return ALERT_PRESETS.find((p) => THRESHOLD_KEYS.every((k) => p.values[k] === t[k]))?.id ?? null;
}
