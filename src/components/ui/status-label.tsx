import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, CircleDashed, Info, MinusCircle, type LucideIcon } from "lucide-react";
import { cn } from "./cn";

export type StatusTone = "attention" | "warning" | "ok" | "setup" | "unavailable" | "info";

/** Each tone's icon and colours. Exported for tests: every tone has an icon, so status never relies on colour alone. */
export const STATUS_TONES: Record<StatusTone, { icon: LucideIcon; ink: string; bg: string }> = {
  // Needs attention now (critical or overspending).
  attention: { icon: AlertCircle, ink: "text-critical-ink", bg: "bg-critical-bg" },
  // Worth watching.
  warning: { icon: AlertTriangle, ink: "text-warning-ink", bg: "bg-warning-bg" },
  // Healthy, with live data.
  ok: { icon: CheckCircle2, ink: "text-good-ink", bg: "bg-good-bg" },
  // Not set up yet (missing account, budget, report). Never shown as healthy.
  setup: { icon: CircleDashed, ink: "text-text-2", bg: "bg-surface-2" },
  // No data or the feature is off. Grey, never a performance colour.
  unavailable: { icon: MinusCircle, ink: "text-text-3", bg: "bg-surface-2" },
  info: { icon: Info, ink: "text-info-ink", bg: "bg-info-bg" },
};

/**
 * A status as an icon plus words ("Needs attention", "On track", "Needs setup").
 *
 * Props
 * - tone: attention | warning | ok | setup | unavailable | info. Picks the icon and colour.
 * - children: the words (1 to 3). Required: the words carry the meaning, the colour only supports it.
 * - detail: optional precise state, shown on hover and read by screen readers.
 * - variant: "plain" (icon + coloured text, default, for tables and lists) or "soft" (a light
 *   tinted pill, for headers where the status must stand out). Use "soft" sparingly.
 */
export function StatusLabel({ tone, children, detail, variant = "plain", className }: { tone: StatusTone; children: ReactNode; detail?: string; variant?: "plain" | "soft"; className?: string }) {
  const t = STATUS_TONES[tone];
  const Icon = t.icon;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap text-sm font-medium",
        t.ink,
        variant === "soft" && cn("rounded-full px-2 py-0.5 text-xs", t.bg),
        className,
      )}
      title={detail}
    >
      <Icon className={cn("shrink-0", variant === "soft" ? "h-3.5 w-3.5" : "h-4 w-4")} aria-hidden />
      <span className="truncate">{children}</span>
      {detail && <span className="sr-only">({detail})</span>}
    </span>
  );
}
