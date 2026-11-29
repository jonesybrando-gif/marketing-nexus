import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { SIMPLE_TONE, type SimpleStatus, type SimpleTone } from "@/lib/pacing/simple";
import type { BudgetOverview } from "@/lib/pacing/overview";
import { budgetSentence, plainBudgetStatus } from "@/lib/pacing/plain-status";
import { MetricCard } from "@/components/ui/metric-card";
import { STATUS_TONES, type StatusTone } from "@/components/ui/status-label";
import { cn } from "@/components/ui/cn";

const PILL: Record<SimpleTone, string> = {
  red: "bg-critical-bg text-critical-ink",
  amber: "bg-warning-bg text-warning-ink",
  green: "bg-good-bg text-good-ink",
  gray: "bg-surface-2 text-text-2",
};
const DOT: Record<SimpleTone, string> = { red: "bg-critical", amber: "bg-dot-watch", green: "bg-good", gray: "bg-text-3/60" };

/** "On track" / "Underpacing" / "Overpacing" / "Over budget" / "Not enough data", with its reason on hover. */
export function PacingStatus({ status, label, message, className }: { status: SimpleStatus; label: string; message?: string; className?: string }) {
  const tone = SIMPLE_TONE[status];
  return (
    <span title={message} className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", PILL[tone], className)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", DOT[tone])} />
      {label}
      {message && <span className="sr-only">: {message}</span>}
    </span>
  );
}

/**
 * Actual against projected spend for one budget: a solid fill for what has
 * been spent, a hatched extension to the month-end forecast and a tick where
 * spend should be today. The bar's full width is the budget (or the forecast,
 * when that is higher), so going over is visible, and every part is in words.
 */
export function ForecastBar({ currency, budgetMinor, spentMinor, projectedMinor, elapsedFraction, expectedMinor, className }: { currency: string; budgetMinor: number; spentMinor: number; projectedMinor: number | null; elapsedFraction: number | null; /** Where spend should be by now, when already calculated (shown in the legend). */ expectedMinor?: number | null; className?: string }) {
  if (budgetMinor <= 0) return null;
  const money = (m: number) => formatMoney(m, currency, { whole: true });
  const scale = Math.max(budgetMinor, spentMinor, projectedMinor ?? 0);
  const pct = (m: number) => Math.max(0, Math.min(100, (m / scale) * 100));
  const spent = pct(spentMinor);
  const projected = projectedMinor !== null ? pct(projectedMinor) : null;
  const budget = pct(budgetMinor);
  const expected = elapsedFraction !== null ? pct(budgetMinor * Math.min(1, elapsedFraction)) : null;
  const label = [`Spent ${money(spentMinor)} of ${money(budgetMinor)}`, projectedMinor !== null ? `projected ${money(projectedMinor)} by month end (estimate)` : null, elapsedFraction !== null ? `${Math.round(Math.min(1, elapsedFraction) * 100)}% of the month has passed` : null].filter(Boolean).join("; ");
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div role="img" aria-label={label} className="relative h-3 rounded-full bg-track/60">
        {projected !== null && projected > spent && (
          <div
            className="absolute inset-y-0 rounded-r-full"
            style={{ left: `${spent}%`, width: `${projected - spent}%`, background: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--series-actual) 45%, transparent) 0 4px, color-mix(in srgb, var(--series-actual) 20%, transparent) 4px 8px)" }}
          />
        )}
        <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--series-actual)]" style={{ width: `${spent}%` }} />
        {budget < 100 && <span aria-hidden className="absolute -top-1 -bottom-1 w-0.5 rounded bg-critical" style={{ left: `calc(${budget}% - 1px)` }} />}
        {expected !== null && <span aria-hidden className="absolute -top-1 -bottom-1 w-0.5 rounded bg-text" style={{ left: `calc(${expected}% - 1px)` }} />}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2" aria-hidden>
        <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--series-actual)]" /> Spent {money(spentMinor)}</li>
        {projectedMinor !== null && <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[color-mix(in_srgb,var(--series-actual)_35%,transparent)]" /> Projected {money(projectedMinor)} (estimate)</li>}
        {expected !== null && <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-0.5 bg-text" /> Where spend should be today{expectedMinor != null && `: ${money(expectedMinor)}`}</li>}
        {budget < 100 && <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-0.5 bg-critical" /> Budget {money(budgetMinor)}</li>}
      </ul>
    </div>
  );
}

/**
 * A budget's status as one plain sentence with the status icon, e.g.
 * "Expected to finish $350 under budget. Review the recommended daily spend."
 * The sentence always starts with the status in words, so colour is never the
 * only signal; the precise reason is on hover.
 */
export function StatusSentence({ tone, sentence, detail, className }: { tone: StatusTone; sentence: string; detail?: string; className?: string }) {
  const t = STATUS_TONES[tone];
  const [first, ...rest] = sentence.split(/(?<=\.)\s+/);
  return (
    <p className={cn("flex items-start gap-1.5 type-body", className)} title={detail}>
      <t.icon className={cn("mt-0.5 h-4 w-4 shrink-0", t.ink)} aria-hidden />
      <span>
        <span className={cn("font-medium", t.ink)}>{first}</span>
        {rest.length > 0 && <span className="text-text"> {rest.join(" ")}</span>}
        {detail && <span className="sr-only"> ({detail})</span>}
      </span>
    </p>
  );
}

/**
 * A client's budgets for the month, most important first: monthly budget,
 * spent so far, remaining and expected month-end spend, then the status in
 * plain words with one sentence built from those figures (and the
 * recommended daily spend when there is one budget to give it for), the
 * actual-against-projected bar and any data caveats.
 */
export function BudgetOverviewPanel({
  o,
  monthLabel,
  rangeNote,
  offPace = 0,
  extraNotes = [],
  remainingDays = null,
  recommendedDailyMinor = null,
}: {
  o: BudgetOverview;
  monthLabel: string;
  rangeNote?: string | null;
  offPace?: number;
  extraNotes?: string[];
  /** Days left in the month including today; null for a past month. */
  remainingDays?: number | null;
  /** The daily spend that lands on budget, when the client has a single budget row (daily-budget recommendation). */
  recommendedDailyMinor?: number | null;
}) {
  const money = (m: number) => formatMoney(m, o.currency, { whole: true });
  // The overview's own projection (spent ÷ share of the month elapsed), as shown in the Expected month-end card.
  const projectedVarianceMinor = o.projectedMinor !== null && o.budgetMinor !== null ? o.projectedMinor - o.budgetMinor : null;
  const status = plainBudgetStatus({ budgetMinor: o.budgetMinor, spendMinor: o.spentMinor, projectedVarianceMinor, remainingDays }, { status: o.status, tone: SIMPLE_TONE[o.status], variancePct: null, message: o.message }, money);
  const recommended = recommendedDailyMinor !== null && recommendedDailyMinor > 0 && status.status !== "on_track" && status.status !== "no_budget" && status.status !== "unavailable" ? recommendedDailyMinor : null;
  const sentence = budgetSentence(status, { budgetMinor: o.budgetMinor, spendMinor: o.spentMinor, projectedVarianceMinor, hasRecommendation: recommended !== null }, money);
  const notes = [
    status.status === "on_track" && offPace > 0 ? `Overall spend is on track, but ${offPace === 1 ? "1 account is" : `${offPace} accounts are`} off pace; see the table below.` : null,
    o.incomplete ? "Spend is missing for at least one budgeted account, so Spent so far is partial." : null,
    o.unbudgetedSpendMinor > 0 ? `${money(o.unbudgetedSpendMinor)} was spent on accounts with no budget this month; it isn't counted above.` : null,
    ...extraNotes,
    rangeNote ?? null,
  ].filter((n): n is string => !!n);
  return (
    <section aria-label={`${monthLabel} budget`} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <MetricCard size="md" label="Monthly budget" info={`The total budget set for ${monthLabel} across this client's accounts.`} value={o.budgetMinor === null ? "—" : money(o.budgetMinor)} change={<span className="text-text-3">{o.budgetMinor === null ? "No budget set" : monthLabel}</span>} />
        <MetricCard size="md" label="Spent so far" info="Spend on budgeted accounts this month, as reported by the ad platforms." value={o.spentMinor === null ? "—" : money(o.spentMinor)} change={<span className="text-text-3">{o.spentMinor === null ? "No spend data yet" : o.asOf ? `Through ${formatDate(o.asOf)}${o.incomplete ? " · partial" : ""}` : o.incomplete ? "Partial" : ""}</span>} />
        <MetricCard
          size="md"
          label="Remaining"
          info="Monthly budget minus spent so far."
          value={o.remainingMinor === null ? "—" : o.remainingMinor < 0 ? `-${money(-o.remainingMinor)}` : money(o.remainingMinor)}
          valueTone={o.remainingMinor !== null && o.remainingMinor < 0 ? "critical" : undefined}
          change={<span className="text-text-3">{o.remainingMinor !== null && o.remainingMinor < 0 ? "Over budget" : o.budgetMinor && o.remainingMinor !== null ? `${Math.round((o.remainingMinor / o.budgetMinor) * 100)}% left` : ""}</span>}
        />
        <MetricCard
          size="md"
          label="Expected month-end"
          info="Spent so far divided by the share of the month with complete data: where spend is heading at today's average rate. An estimate, not actual spend."
          value={o.projectedMinor === null ? "—" : money(o.projectedMinor)}
          change={<span className="text-text-3">{o.projectedMinor === null ? "Not enough data yet" : "Estimate"}</span>}
        />
      </div>
      <div className="card-frame flex flex-col gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <StatusSentence tone={status.tone} sentence={sentence} detail={status.detail} />
          {recommended !== null && <p className="type-body text-text-2">Recommended daily spend: <span className="font-semibold text-text tabular">{money(recommended)}/day</span></p>}
        </div>
        {o.budgetMinor !== null && o.budgetMinor > 0 && o.spentMinor !== null && <ForecastBar currency={o.currency} budgetMinor={o.budgetMinor} spentMinor={o.spentMinor} projectedMinor={o.projectedMinor} elapsedFraction={o.elapsedFraction} expectedMinor={o.expectedMinor} />}
        <p className="type-small text-text-3">Marketing Nexus recommends; it doesn&apos;t change your ad accounts.</p>
      </div>
      {notes.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-text-3">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </section>
  );
}
