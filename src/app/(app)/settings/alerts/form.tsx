"use client";

import { useActionState, useState } from "react";
import { saveAlertSettings, saveSlackWebhook } from "./actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { Disclosure } from "@/components/ui/disclosure";
import { PERFORMANCE_ALERT_RULES, type AlertSettings } from "@/lib/alerts";
import { ALERT_PRESETS, matchingPreset, type AlertThresholds, type ThresholdKey } from "./presets";

type FieldName = "overrunPct" | "staleHours" | "spikeMultiplier" | "spikeMinDaily" | "stoppedDays" | "stoppedMinDaily" | "campaignNoSpendDays";

/** Form field ↔ stored setting. Money fields are shown in dollars and stored in cents. */
const FIELD_KEY: Record<FieldName, ThresholdKey> = {
  overrunPct: "overrunPct",
  staleHours: "staleHours",
  spikeMultiplier: "spikeMultiplier",
  spikeMinDaily: "spikeMinDailyMinor",
  stoppedDays: "stoppedDays",
  stoppedMinDaily: "stoppedMinDailyMinor",
  campaignNoSpendDays: "campaignNoSpendDays",
};
const isMoney = (f: FieldName) => f === "spikeMinDaily" || f === "stoppedMinDaily";

function toFields(t: AlertThresholds): Record<FieldName, string> {
  return Object.fromEntries((Object.keys(FIELD_KEY) as FieldName[]).map((f) => [f, isMoney(f) ? (t[FIELD_KEY[f]] / 100).toFixed(2) : String(t[FIELD_KEY[f]])])) as Record<FieldName, string>;
}

function fromFields(v: Record<FieldName, string>): AlertThresholds | null {
  const out: Partial<AlertThresholds> = {};
  for (const f of Object.keys(FIELD_KEY) as FieldName[]) {
    const n = Number(v[f].replace(/[$,\s]/g, ""));
    if (!v[f].trim() || !Number.isFinite(n)) return null;
    out[FIELD_KEY[f]] = isMoney(f) ? Math.round(n * 100) : n;
  }
  return out as AlertThresholds;
}

export function AlertSettingsForm({ s }: { s: AlertSettings }) {
  const [state, action, pending] = useActionState(saveAlertSettings, undefined);
  const form = useFormSubmit(action);
  const [v, setV] = useState<Record<FieldName, string>>(() => toFields(s));
  const parsed = fromFields(v);
  const current = parsed ? matchingPreset(parsed) : null;
  const field = (name: FieldName, label: string, hint: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} value={v[name]} onChange={(e) => setV((p) => ({ ...p, [name]: e.target.value }))} inputMode="decimal" aria-describedby={`${name}-hint`} />
      <p id={`${name}-hint`} className="text-xs text-text-3">{hint}</p>
    </div>
  );
  return (
    <form {...form} className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Sensitivity</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ALERT_PRESETS.map((p) => {
            const on = current === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => setV(toFields(p.values))}
                className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${on ? "border-brand bg-surface-2 ring-1 ring-brand" : "border-border bg-surface hover:bg-surface-2"}`}
              >
                <span className="text-sm font-medium">{p.label}{on && <span className="sr-only"> (selected)</span>}</span>
                <span className="text-xs text-text-3">{p.description}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-text-3" aria-live="polite">
          {current ? "Save to apply." : "Custom thresholds."}
        </p>
      </fieldset>
      <details className="group rounded-lg border border-border" open={state?.errors?.length ? true : undefined}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium">
          Advanced thresholds
          <span className="text-xs font-normal text-text-3"><span className="group-open:hidden">Show ▸</span><span className="hidden group-open:inline">Hide ▾</span></span>
        </summary>
        <div className="grid gap-4 border-t border-border px-4 py-4 sm:grid-cols-2">
          {field("overrunPct", "Projected overrun (%)", "Alert when projected month-end spend exceeds budget by more than this.")}
          {field("staleHours", "Stale data after (hours)", "Alert when an account hasn't synced successfully for this long.")}
          {field("spikeMultiplier", "Spend spike multiplier (×)", "Alert when a day's spend is this many times the previous 7-day average.")}
          {field("spikeMinDaily", "…only for accounts averaging at least ($/day)", "Avoids noise on very small accounts.")}
          {field("stoppedDays", "Spend stopped after (days at $0)", "Consecutive complete days with no spend.")}
          {field("stoppedMinDaily", "…for accounts that averaged at least ($/day)", "Accounts that normally spend less are ignored.")}
          {field("campaignNoSpendDays", "Enabled campaign not spending (days)", "For enabled campaigns that spent in the two weeks before.")}
        </div>
      </details>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 flex items-center gap-1.5 text-sm font-medium">Performance alerts <InfoTip label="Results" text="Results are conversions as each ad platform reports them, counted once. A single client can mute any alert type from its own page." /></legend>
        {PERFORMANCE_ALERT_RULES.map((r) => (
          <label key={r.setting} className="flex items-start gap-3 text-sm">
            <input type="checkbox" name={r.setting} defaultChecked={!!s[r.setting]} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]" />
            <span>
              <span className="block font-medium">{r.title}</span>
              <span className="block text-xs text-text-3">{r.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Disclosure summary="How spending alerts work">
        <p className="text-xs text-text-3">Overspending and underspending alerts follow Budget rules: only the outer bands (not “slightly”) raise alerts, and only after 3 complete days in the month and when the forecast is off by more than $100 or 5% of the budget, whichever is larger.</p>
      </Disclosure>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save alert settings"}</Button>
        {state?.ok && <p className="text-sm text-good-ink" role="status">{state.ok}</p>}
        {state?.errors?.map((e) => <p key={e} className="text-sm text-critical-ink" role="alert">{e}</p>)}
      </div>
    </form>
  );
}

export function SlackForm({ replacing = false }: { replacing?: boolean }) {
  const [state, action, pending] = useActionState(saveSlackWebhook, undefined);
  const form = useFormSubmit(action, state?.ok);
  return (
    <form {...form} className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5">
        <Label htmlFor="webhook">{replacing ? "Use a different channel" : "Slack incoming-webhook URL"}</Label>
        <InfoTip label="Slack webhook" text="In Slack, add the “Incoming WebHooks” app to the channel and paste its URL. A new URL replaces the current one." />
      </span>
      <div className="flex flex-wrap gap-2">
        <Input id="webhook" name="webhook" type="url" required placeholder="https://hooks.slack.com/services/…" className="min-w-0 flex-1" autoComplete="off" />
        <Button type="submit" disabled={pending}>{pending ? "Testing…" : "Connect"}</Button>
      </div>
      <p className="text-xs text-text-3">We post a test message before saving. Stored encrypted.</p>
      {state?.ok && <p className="text-sm text-good-ink" role="status">{state.ok}</p>}
      {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
    </form>
  );
}
