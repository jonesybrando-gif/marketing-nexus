import type { ReactNode } from "react";
import { needsAdjustment, type PlainStatus } from "@/lib/pacing/plain-status";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/components/ui/cn";

export interface BudgetFactsProps {
  money: (minor: number) => string;
  budgetMinor: number | null;
  /** Actual spend so far (ad platforms). */
  spentMinor: number | null;
  /** Expected month-end spend (forecast); null when there is none. */
  projectedMinor: number | null;
  /** Expected over (+) or under (−) budget at month end (forecast); null when there is none. */
  varianceMinor: number | null;
  /** What it takes per day to reach the budget (remaining ÷ days left); null when not shown. */
  neededDailyMinor: number | null;
  status: PlainStatus;
  /** Label for the forecast spend ("Expected month-end spend", or "Expected by Dec 15" for a custom period). */
  projectedLabel?: string;
  /** Small note under Spent so far ("Through Nov 29"). */
  spentNote?: ReactNode;
  /** Label and explanation for the per-day figure (default "Needed per day"). */
  neededLabel?: string;
  neededInfo?: string;
  /** "panel" (the budget's own page: larger figures) or "compact" (inside an expanded table row). */
  size?: "panel" | "compact";
  className?: string;
}

/**
 * A budget's six key figures in two groups, so actual spend is never confused
 * with the forecast: Actual (monthly budget, spent so far, remaining) and
 * Forecast (expected month-end spend, expected over or under, needed per day).
 * Needed per day is the largest figure when the budget needs adjusting.
 * Every figure comes from the existing pacing calculations; nothing is computed here
 * except Remaining (budget − spent), as shown elsewhere.
 */
export function BudgetFacts({ money, budgetMinor, spentMinor, projectedMinor, varianceMinor, neededDailyMinor, status, projectedLabel = "Expected month-end spend", spentNote, neededLabel = "Needed per day", neededInfo, size = "panel", className }: BudgetFactsProps) {
  const left = budgetMinor !== null && spentMinor !== null ? budgetMinor - spentMinor : null;
  const adjust = needsAdjustment(status.status);
  const big = size === "panel" ? "text-xl leading-7" : "text-base leading-6";
  const actual: Fact[] = [
    { k: "Monthly budget", v: budgetMinor === null ? "—" : money(budgetMinor) },
    { k: "Spent so far", v: spentMinor === null ? "—" : money(spentMinor), note: spentNote },
    { k: left !== null && left < 0 ? "Over budget" : "Remaining", v: left === null ? "—" : money(Math.abs(left)), tone: left !== null && left < 0 ? "text-critical-ink" : undefined },
  ];
  const forecast: Fact[] = [
    { k: projectedLabel, v: projectedMinor === null ? "—" : money(projectedMinor) },
    {
      k: varianceMinor !== null && varianceMinor > 0 ? "Expected over budget" : "Expected under budget",
      v: varianceMinor === null ? "—" : varianceMinor === 0 ? "On budget" : money(Math.abs(varianceMinor)),
      tone: varianceMinor !== null && varianceMinor > 0 ? "text-critical-ink" : undefined,
    },
    {
      k: neededLabel,
      v: neededDailyMinor === null ? "—" : neededDailyMinor <= 0 ? "Budget used up" : <>{money(neededDailyMinor)}<span className="text-sm font-normal text-text-3">/day</span></>,
      tone: neededDailyMinor !== null && neededDailyMinor <= 0 ? "text-critical-ink" : undefined,
      info: neededInfo ?? "Remaining budget divided by the days left: what it takes per day to reach the monthly budget. Guidance only; Marketing Nexus doesn't change your ad accounts.",
      lead: adjust && neededDailyMinor !== null && neededDailyMinor > 0,
    },
  ];
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
      <Group title="Actual" facts={actual} big={big} />
      <Group title="Forecast" hint="Estimate" facts={forecast} big={big} dashed />
    </div>
  );
}

interface Fact { k: string; v: ReactNode; note?: ReactNode; tone?: string; info?: string; lead?: boolean }

function Group({ title, hint, facts, big, dashed = false }: { title: string; hint?: string; facts: Fact[]; big: string; dashed?: boolean }) {
  return (
    <section aria-label={hint ? `${title} (${hint.toLowerCase()})` : title} className={cn("@container min-w-0 rounded-lg border px-3 py-2.5", dashed ? "border-dashed border-border-strong" : "border-border bg-surface")}>
      <h4 className="type-th">{title}{hint && <span className="font-normal text-text-3"> · {hint}</span>}</h4>
      {/* Two figures per row in narrow boxes (phones), three when there is room. */}
      <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-2 @[22rem]:grid-cols-3">
        {facts.map((f) => (
          <div key={f.k} className={cn("min-w-0", f.lead && "rounded-md bg-warning-bg px-2 py-1 -mx-1 -my-0.5")}>
            <dt className="flex items-start gap-1 text-xs leading-tight text-text-2">
              <span>{f.k}</span>
              {f.info && <InfoTip label={f.k} text={f.info} />}
            </dt>
            <dd className={cn("font-semibold tabular text-text", f.lead ? "text-2xl leading-8" : big, f.tone)}>{f.v}</dd>
            {f.note && <dd className="text-xs text-text-3">{f.note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
