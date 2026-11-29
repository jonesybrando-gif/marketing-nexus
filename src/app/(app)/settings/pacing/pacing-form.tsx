"use client";

import { useActionState, useState } from "react";
import { savePacingRules } from "../actions";
import { SaveStatus } from "../settings-form";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { DEFAULT_THRESHOLDS, type PacingThresholds } from "@/lib/pacing/status";

type Key = keyof PacingThresholds;

const FIELDS: { name: Key; label: string; hint: string }[] = [
  { name: "under", label: "Underspending below (%)", hint: "Below this is “Under”." },
  { name: "slightlyUnder", label: "Slightly under below (%)", hint: "At most 100." },
  { name: "slightlyOver", label: "On target up to (%)", hint: "At least 100." },
  { name: "over", label: "Slightly over up to (%)", hint: "Above this is “Over”." },
];

const fmt = (s: string) => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? `${+n.toFixed(2)}%` : "?";
};

/** A horizontal band of the five pacing statuses with the current boundaries. */
export function ThresholdBand({ v }: { v: Record<Key, string> }) {
  const segments = [
    { label: "Under", range: `below ${fmt(v.under)}`, cls: "bg-warning-bg text-warning-ink", bar: "var(--warning)" },
    { label: "Slightly under", range: `${fmt(v.under)} to ${fmt(v.slightlyUnder)}`, cls: "bg-warning-bg/60 text-warning-ink", bar: "var(--warning)" },
    { label: "On target", range: `${fmt(v.slightlyUnder)} to ${fmt(v.slightlyOver)}`, cls: "bg-good-bg text-good-ink", bar: "var(--good)" },
    { label: "Slightly over", range: `${fmt(v.slightlyOver)} to ${fmt(v.over)}`, cls: "bg-serious-bg text-serious-ink", bar: "var(--serious)" },
    { label: "Over", range: `above ${fmt(v.over)}`, cls: "bg-critical-bg text-critical-ink", bar: "var(--critical)" },
  ];
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-xs font-medium text-text-3">How a pacing % is labeled</figcaption>
      <ol className="grid grid-cols-5 overflow-hidden rounded-lg border border-border" aria-label="Pacing bands">
        {segments.map((s) => (
          <li key={s.label} className={`flex flex-col gap-0.5 border-l border-border px-2 pt-0 pb-2 first:border-l-0 ${s.cls}`}>
            <span className="-mx-2 mb-1.5 h-1.5" style={{ background: s.bar }} aria-hidden />
            <span className="text-xs font-semibold">{s.label}</span>
            <span className="text-xs tabular">{s.range}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-text-3">Only “Under” and “Over” can raise overspending and underspending alerts.</p>
    </figure>
  );
}

/** Settings › Pacing rules: the agency-wide pacing thresholds. */
export function PacingForm({ values }: { values: PacingThresholds }) {
  const [state, action, pending] = useActionState(savePacingRules, undefined);
  const form = useFormSubmit(action);
  const [v, setV] = useState<Record<Key, string>>({
    under: String(values.under),
    slightlyUnder: String(values.slightlyUnder),
    slightlyOver: String(values.slightlyOver),
    over: String(values.over),
  });
  const isDefault = (Object.keys(DEFAULT_THRESHOLDS) as Key[]).every((k) => Number(v[k]) === DEFAULT_THRESHOLDS[k]);
  return (
    <form {...form} className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">Budget rules <InfoTip label="Pacing %" text="Pacing % = actual spend ÷ expected spend to date × 100." /></CardTitle>
          <CardDescription>Apply to every client without its own.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <ThresholdBand v={v} />
          <div className="grid gap-3 sm:grid-cols-4">
            {FIELDS.map((f) => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <Label htmlFor={f.name}>{f.label}</Label>
                <Input id={f.name} name={f.name} inputMode="decimal" required value={v[f.name]} onChange={(e) => setV((p) => ({ ...p, [f.name]: e.target.value }))} aria-describedby={`${f.name}-hint`} />
                <p id={`${f.name}-hint`} className="text-xs text-text-3">{f.hint}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-3">
            <span>Defaults: 85, 95, 105 and 115.</span>
            {!isDefault && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setV({ under: String(DEFAULT_THRESHOLDS.under), slightlyUnder: String(DEFAULT_THRESHOLDS.slightlyUnder), slightlyOver: String(DEFAULT_THRESHOLDS.slightlyOver), over: String(DEFAULT_THRESHOLDS.over) })}
              >
                Use defaults
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save rules"}</Button>
        <SaveStatus state={state} />
      </div>
    </form>
  );
}
