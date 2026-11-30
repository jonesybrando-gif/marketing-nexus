import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { MetricCard } from "./metric-card";

export type KpiChangeTone = "good" | "bad" | "neutral";

const TONE: Record<KpiChangeTone, string> = { good: "text-good-ink", bad: "text-critical-ink", neutral: "text-text-2" };

/** "Up 12%" / "Down 3%" / "No change": the change in words, so colour is never the only signal. */
export function kpiChangeLabel(pct: number): string {
  const r = Math.round(pct * 10) / 10;
  if (r === 0) return "No change";
  const abs = Math.abs(r);
  return `${r > 0 ? "Up" : "Down"} ${abs >= 10 ? Math.round(abs) : abs}%`;
}

/**
 * A headline figure without a sparkline by default (brief: 3 to 4 primary
 * metrics, little chart clutter). Built on MetricCard so it matches every
 * other figure in the app.
 *
 * Props
 * - name: the metric's name ("Spend", "Calls").
 * - value: the formatted value. Pass "Not available" (or similar) rather than 0 when data is missing.
 * - change: optional { pct, tone }: pct is the % change (null = nothing to compare); tone says whether
 *   the move is good, bad or neutral for this metric (the caller decides; e.g. lower cost per lead is good).
 * - comparison: optional comparison period in words ("vs Oct 1 to 31"); shown after the change.
 * - note: optional line used instead of the change when there is nothing to compare.
 * - info: optional plain-English definition, shown from an ⓘ button.
 * - sparkline: optional small trend (e.g. <Sparkline/>); off unless passed.
 * - href: optional, makes the card a link.
 * - size: "lg" for the 3 to 4 headline cards (default), "md" for denser grids.
 */
export function Kpi({
  name,
  value,
  change,
  comparison,
  note,
  info,
  sparkline,
  href,
  size = "lg",
  className,
}: {
  name: string;
  value: ReactNode;
  change?: { pct: number | null; tone?: KpiChangeTone };
  comparison?: string;
  note?: string;
  info?: string;
  sparkline?: ReactNode;
  href?: string;
  size?: "lg" | "md";
  className?: string;
}) {
  const pct = change?.pct ?? null;
  const tone: KpiChangeTone = change?.tone ?? "neutral";
  let line: ReactNode = null;
  if (pct !== null && Number.isFinite(pct)) {
    const label = kpiChangeLabel(pct);
    const Icon = label === "No change" ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
    const verdict = tone === "good" ? ", better" : tone === "bad" ? ", worse" : "";
    line = (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1">
        <Icon className={`h-3.5 w-3.5 shrink-0 ${TONE[tone]}`} aria-hidden />
        <span className={`shrink-0 ${TONE[tone]}`}>{label}</span>
        {comparison && <span className="min-w-0 text-text-3 max-md:line-clamp-2 md:truncate">{comparison}</span>}
        {verdict && <span className="sr-only">{verdict}</span>}
      </span>
    );
  } else if (note || comparison) {
    line = <span className="text-text-3">{note ?? "No comparison data"}</span>;
  }
  return <MetricCard label={name} info={info} value={value} change={line ?? undefined} aside={sparkline} href={href} size={size} className={className} />;
}
