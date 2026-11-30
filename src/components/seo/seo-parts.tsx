import { formatNumber } from "@/lib/money";

// Small pieces shared by the Google Search Console and Keyword Rankings tabs.

export function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + (u.search || "") || "/";
  } catch {
    return url;
  }
}

/** Position change: lower is better, so a negative change is an improvement. */
export function PositionChange({ change, out = false }: { change: number | null; out?: boolean }) {
  if (out) return <span className="text-[13px] font-medium text-critical-ink">dropped out of the top 100</span>;
  if (change === null) return <span className="text-[13px] text-text-3">—</span>;
  if (change === 0) return <span className="text-[13px] text-text-2">no change</span>;
  const up = change < 0;
  return (
    <span className={`text-[13px] font-medium ${up ? "text-good-ink" : "text-critical-ink"}`}>
      <span aria-hidden>{up ? "▲" : "▼"} </span>
      {up ? "up" : "down"} {Math.abs(change)}
    </span>
  );
}

export function DeltaCount({ now, before }: { now: number | null; before: number }) {
  const d = (now ?? 0) - before;
  if (d === 0) return <span className="text-[13px] text-text-2">same</span>;
  return <span className={`text-[13px] ${d > 0 ? "text-good-ink" : "text-critical-ink"}`}>{d > 0 ? "+" : "−"}{formatNumber(Math.abs(d), 0)} <span className="text-text-3">from {formatNumber(before, 0)}</span></span>;
}
