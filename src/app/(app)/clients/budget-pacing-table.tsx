"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Download } from "lucide-react";
import { loadOnHover } from "@/lib/link-hover";
import { formatMoney, parseMoneyToMinor } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { toCsv, minorToDecimal } from "@/lib/csv";
import { PLATFORMS, PLATFORM_LABEL, type PlatformKey } from "@/lib/platforms";
import { budgetLeft, classifySimplePacing, formatSignedMoney, platformSortLabel, prioritySort, type SimpleRow, type SimpleTone } from "@/lib/pacing/simple";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { saveMonthlyBudget } from "./budget-pacing-actions";
import { compareAdjustments, recommendAdjustment, type Adjustment } from "@/lib/pacing/daily-budget";
import { budgetOverview, PACING_LABEL } from "@/lib/pacing/overview";
import { BudgetOverviewPanel, PacingStatus } from "@/components/budgets/budget-overview";

const FILTER_LABEL: Record<PlatformKey, string> = { ...PLATFORM_LABEL, GOOGLE_LSA: "Google Local Services Ads" };
const DOT: Record<SimpleTone, string> = { red: "bg-critical", amber: "bg-dot-watch", green: "bg-good", gray: "bg-transparent ring-1 ring-inset ring-text-3/60" };

type SimpleStatusKey = "OVER_BUDGET" | "OVERSPENDING" | "UNDERSPENDING" | "ON_PACE" | "UNKNOWN";
type SortKey = "client" | "platform" | "budget" | "used" | "left" | "adjust" | "status";
const STATUS_ORDER = { OVER_BUDGET: 4, OVERSPENDING: 3, UNDERSPENDING: 2, ON_PACE: 1, UNKNOWN: 0 } as const;
type Sort = { key: SortKey; dir: 1 | -1 } | null;

const money = (r: SimpleRow) => (m: number) => formatMoney(m, r.currency, { whole: true });
const platformText = (r: SimpleRow) => platformSortLabel(r.platforms, PLATFORM_LABEL) || "—";
const info = (r: SimpleRow) => classifySimplePacing(r, money(r));
const adjustment = (r: SimpleRow) =>
  recommendAdjustment({
    budgetMinor: r.budgetMinor,
    spendToDateMinor: r.spendToDateMinor,
    remainingDays: r.remainingDays,
    currentDailyMinor: r.daily?.minor ?? null,
    currentDailyNote: r.daily?.note ?? null,
    recentDailySpendMinor: r.recentDailySpendMinor,
    budgetTracksSpend: !(r.platforms.length > 0 && r.platforms.every((p) => p === "GOOGLE_LSA")),
  });
const ADJ_TEXT: Record<Adjustment["tone"], string> = { red: "text-critical-ink", amber: "text-warning-ink", green: "text-good-ink", gray: "text-text-3" };
const ADJ_DOT: Record<Adjustment["tone"], string> = { red: "bg-critical", amber: "bg-dot-watch", green: "bg-good", gray: "bg-transparent ring-1 ring-inset ring-text-3/60" };

const TONE_RANK = { red: 3, amber: 2, green: 1, gray: 0 } as const;
/** Past this change to daily spend, landing on budget may not be realistic: shown as "Review", not as advice to spend. */
const FEASIBLE_PCT = 300;
/** One status per row: the row dot shows the worse of pacing so far and the daily spend change needed, so they never disagree. */
function worseTone(a: SimpleTone, b: SimpleTone): SimpleTone {
  return TONE_RANK[b] > TONE_RANK[a] ? b : a;
}

/** Numbers sort with unknown values last in either direction. */
function byNumber(a: number | null, b: number | null, dir: 1 | -1) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (b - a) * dir;
}

export interface MonthOption { key: string; label: string }

export function BudgetPacingTable({
  rows: initialRows,
  month,
  months,
  editable,
  labels = [],
  labelsByClient = {},
  variant = "agency",
  accountNames = {},
  overview,
  platformSpend = {},
  campaignBudgets = [],
}: {
  rows: SimpleRow[];
  month: MonthOption;
  months: MonthOption[];
  editable: Record<string, boolean>;
  labels?: { id: string; name: string }[];
  labelsByClient?: Record<string, string[]>;
  /** "client": one client's rows on its Budgets tab — no toolbar, platform first, no client column. */
  variant?: "agency" | "client";
  /** Client variant: account names for the Account column. */
  accountNames?: Record<string, string>;
  /** Client variant: the month overview (cards and progress bar) above the table, in this currency. */
  overview?: { currency: string; rangeNote?: string | null; notes?: string[] };
  /** Client variant: spend by platform under a budget shared by several platforms (row key → platforms). */
  platformSpend?: Record<string, { platform: PlatformKey; budgetMinor: number | null; spendMinor: number | null }[]>;
  /** Client variant: campaign budgets, listed under their platform or account row. */
  campaignBudgets?: CampaignBudgetLine[];
}) {
  const single = variant === "client";
  /** Client variant: the accounts behind a row by name (platform underneath). */
  const accountText = (r: SimpleRow) => (r.platforms.length > 1 && (platformSpend[r.key]?.length ?? 0) > 1 ? "Combined budget" : (r.accountIds ?? []).map((id) => accountNames[id]).filter(Boolean).join(", ") || platformText(r));
  const router = useRouter();
  const [navigating, startNav] = useTransition();
  const [rows, setRows] = useState(initialRows);
  useEffect(() => setRows(initialRows), [initialRows]);
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState<PlatformKey | "">("");
  const [label, setLabel] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [status, setStatus] = useState<SimpleStatusKey | "">("");

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hasLabel = (r: SimpleRow) => {
      if (!label) return true;
      const ids = labelsByClient[r.clientId] ?? [];
      return label === "none" ? ids.length === 0 : ids.includes(label);
    };
    const out = rows.filter((r) => (!needle || r.clientName.toLowerCase().includes(needle)) && (!platform || r.platforms.includes(platform)) && hasLabel(r) && (!status || info(r).status === status));
    // Default: who needs a daily budget change first (Pause / Review, biggest decreases, biggest increases…), then pacing.
    if (!sort) return prioritySort(out, info, platformText).sort((a, b) => compareAdjustments(adjustment(a), adjustment(b)));
    const tie = (a: SimpleRow, b: SimpleRow) => a.clientName.localeCompare(b.clientName) || platformText(a).localeCompare(platformText(b));
    const cmp: Record<SortKey, (a: SimpleRow, b: SimpleRow) => number> = {
      client: (a, b) => a.clientName.localeCompare(b.clientName) * sort.dir || platformText(a).localeCompare(platformText(b)),
      platform: (a, b) => platformText(a).localeCompare(platformText(b)) * sort.dir || a.clientName.localeCompare(b.clientName),
      budget: (a, b) => byNumber(a.budgetMinor, b.budgetMinor, sort.dir) || tie(a, b),
      used: (a, b) => byNumber(a.spendMinor, b.spendMinor, sort.dir) || tie(a, b),
      left: (a, b) => byNumber(budgetLeft(a), budgetLeft(b), sort.dir) || tie(a, b),
      adjust: (a, b) => compareAdjustments(adjustment(a), adjustment(b)) * sort.dir || tie(a, b),
      status: (a, b) => (STATUS_ORDER[info(b).status] - STATUS_ORDER[info(a).status]) * sort.dir || tie(a, b),
    };
    return [...out].sort(cmp[sort.key]);
  }, [rows, q, platform, label, status, labelsByClient, sort]);

  // Click: sort (A–Z for text, highest first for amounts); again: reverse; third time: back to most urgent first.
  const header = (key: SortKey, label: string, numeric = false, short?: string) => {
    const active = sort?.key === key;
    const ascending = active && (numeric ? sort.dir === -1 : sort.dir === 1);
    return (
      <th scope="col" aria-sort={active ? (ascending ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 text-xs font-medium text-text-3 whitespace-nowrap", numeric ? "text-right" : "text-left", key === "client" && "pl-3 sm:pl-5", key === "platform" && "hidden sm:table-cell", (key === "adjust" || key === "status") && "hidden pr-3 sm:table-cell sm:pr-5", "max-sm:px-1.5")}>
        <button
          type="button"
          className={cn("inline-flex cursor-pointer items-center gap-1 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-sm", active && "text-text")}
          onClick={() => setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null))}
        >
          {short ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></> : label}
          {active && (ascending ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
        </button>
      </th>
    );
  };

  const exportCsv = () => {
    const body = visible.map((r) => {
      const adj = adjustment(r);
      return [r.clientName, platformText(r), minorToDecimal(r.budgetMinor), minorToDecimal(r.spendMinor), minorToDecimal(budgetLeft(r)), adj.kind === "NONE" ? "" : adj.label];
    });
    const blob = new Blob([toCsv(["Client", "Platform", "Monthly Budget", "Budget Used", "Budget Left", "Adjustment Needed"], body)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `budget-pacing-${month.key}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onSaved = (key: string, amountMinor: number, created: boolean) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, budgetMinor: amountMinor, ...(created ? { edit: null, editNote: "Saving…" } : {}) } : r)));
    router.refresh();
  };

  const ov = single && overview ? budgetOverview(rows, overview.currency, (m) => formatMoney(m, overview.currency, { whole: true })) : null;
  const totalRow = single && visible.length > 1 ? (() => {
    const budgeted = visible.filter((r) => r.budgetMinor !== null);
    const b = budgeted.length ? budgeted.reduce((x, r) => x + r.budgetMinor!, 0) : null;
    const known = visible.filter((r) => r.spendMinor !== null);
    const spent = known.length ? known.reduce((x, r) => x + r.spendMinor!, 0) : null;
    const left = budgeted.length && budgeted.every((r) => r.spendMinor !== null) ? budgeted.reduce((x, r) => x + r.budgetMinor! - r.spendMinor!, 0) : null;
    return { b, spent, left, partial: known.length < visible.length };
  })() : null;
  const cur = (m: number) => formatMoney(m, visible[0]?.currency ?? "USD", { whole: true });

  return (
    <div className="flex flex-col gap-3">
      {ov && <BudgetOverviewPanel o={ov} monthLabel={month.label} rangeNote={overview?.rangeNote} extraNotes={overview?.notes} offPace={rows.filter((r) => r.budgetMinor !== null && ["OVERSPENDING", "UNDERSPENDING", "OVER_BUDGET"].includes(info(r).status)).length} />}
      {!single && (
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} className="w-full sm:w-56" aria-label="Search clients" />
        <Select value={platform} onChange={(e) => setPlatform(e.target.value as PlatformKey | "")} className="w-full sm:w-56" aria-label="Platform">
          <option value="">All Platforms</option>
          {PLATFORMS.map((p) => <option key={p} value={p}>{FILTER_LABEL[p]}</option>)}
        </Select>
        {labels.length > 0 && (
          <Select value={label} onChange={(e) => setLabel(e.target.value)} className="w-full sm:w-44" aria-label="Label">
            <option value="">All Labels</option>
            {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value="none">No label</option>
          </Select>
        )}
        <Select
          value={month.key}
          onChange={(e) => startNav(() => router.push(`/budget-pacing?month=${e.target.value}`))}
          className="w-full sm:w-44"
          aria-label="Month"
          disabled={navigating}
        >
          {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv} className="ml-auto h-9 max-sm:w-full">
          <Download className="h-4 w-4" aria-hidden /> Export CSV
        </Button>
      </div>
      )}

      {!single && (
        <div role="group" aria-label="Filter by pacing" className="flex flex-wrap gap-2">
          {([["", "All"], ["OVER_BUDGET", PACING_LABEL.OVER_BUDGET], ["OVERSPENDING", PACING_LABEL.OVERSPENDING], ["UNDERSPENDING", PACING_LABEL.UNDERSPENDING], ["ON_PACE", PACING_LABEL.ON_PACE]] as const).map(([key, text]) => {
            const n = key ? rows.filter((r) => info(r).status === key).length : rows.length;
            const on = status === key;
            return (
              <button
                key={key || "all"}
                type="button"
                aria-pressed={on}
                disabled={!!key && n === 0}
                onClick={() => setStatus(key)}
                className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium disabled:cursor-default disabled:opacity-40", on ? "border-text bg-text text-surface" : "border-border bg-surface text-text-2 hover:text-text")}
              >
                {text}
                <span className={cn("tabular", on ? "text-surface/70" : "text-text-3")}>{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Wide screens: no inner scroll box (it clipped tooltips and added a second scrollbar). */}
      <div className={cn("rounded-xl border border-border bg-surface transition-opacity", single ? "overflow-visible" : "overflow-x-auto lg:overflow-visible", navigating && "opacity-60")}>
        <table className={cn("w-full table-fixed text-[13px] tabular sm:text-sm", !single && "sm:min-w-[760px]")}>
          <colgroup>
            <col />
            {!single && <col className="hidden w-[17%] sm:table-column" />}
            <col className="w-[21%] sm:w-[14%]" />
            <col className="w-[19%] sm:w-[13%]" />
            <col className="w-[19%] sm:w-[13%]" />
            {!single && <col className="hidden w-[12%] lg:table-column" />}
            <col className="hidden w-[17%] sm:table-column" />
          </colgroup>
          <thead className="border-b border-border">
            <tr>
              {single ? header("platform", "Account") : header("client", "Client")}
              {!single && header("platform", "Platform")}
              {header("budget", "Monthly Budget", true, "Budget")}
              {header("used", single ? "Spent" : "Budget Used", true, single ? "Spent" : "Used")}
              {header("left", single ? "Remaining" : "Budget Left", true, "Left")}
              {!single && (
                <th scope="col" className="hidden px-3 py-2.5 text-right text-xs font-medium whitespace-nowrap text-text-3 lg:table-cell" title="Month-end forecast minus budget, from the pacing engine (same figure as Home and alerts)">Projected</th>
              )}
              {single ? header("status", "Pacing Status") : header("adjust", "Required daily spend")}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.map((r) => {
              const s = info(r);
              const left = budgetLeft(r);
              const adj = adjustment(r);
              // A month-end forecast clearly off budget (same threshold as Home and alerts) is never shown as green.
              const forecastTone: SimpleTone = r.budgetMinor && r.projectedVarianceMinor != null && Math.abs(r.projectedVarianceMinor) > Math.max(10000, r.budgetMinor * 0.05) ? "amber" : "gray";
              const parts = single ? platformSpend[r.key] ?? [] : [];
              return (
                <Fragment key={r.key}>
                <tr className="hover:bg-surface-2/60">
                  <td className="py-2.5 pl-3 pr-1.5 sm:pl-5 sm:pr-3">
                    <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                      <Tip text={s.message}>
                        <span role="img" aria-label={s.message} tabIndex={0} className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
                          <span aria-hidden className={cn("h-2 w-2 rounded-full", DOT[worseTone(worseTone(s.tone, single ? s.tone : adj.tone), forecastTone)])} />
                        </span>
                      </Tip>
                      <div className="min-w-0">
                        {single ? (
                          <>
                            <span className="block truncate font-medium text-text" title={accountText(r)}>{accountText(r)}</span>
                            {accountText(r) !== platformText(r) && <span className="block truncate text-xs text-text-3">{platformText(r)}</span>}
                            <span className={cn("block truncate text-xs font-medium sm:hidden", s.tone === "red" ? "text-critical-ink" : s.tone === "amber" ? "text-warning-ink" : s.tone === "green" ? "text-good-ink" : "text-text-3")}>{PACING_LABEL[s.status]}</span>
                          </>
                        ) : (
                          <>
                            <Link {...loadOnHover} href={`/clients/${r.clientId}?tab=budgets`} className="block truncate font-medium text-text hover:underline" title={r.clientName}>{r.clientName}</Link>
                            <span className="block truncate text-xs text-text-3 sm:hidden">{platformText(r)}</span>
                          </>
                        )}
                        {!single && adj.kind !== "NONE" && <span className={cn("block truncate text-xs font-medium sm:hidden", ADJ_TEXT[adj.tone])}>{adj.label}</span>}
                      </div>
                    </div>
                  </td>
                  {!single && <td className="hidden truncate px-3 py-2.5 whitespace-nowrap text-text-2 sm:table-cell" title={platformText(r)}>{platformText(r)}</td>}
                  <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3">
                    <BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} />
                  </td>
                  <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      {r.warning && (
                        <Tip text={r.warning} align="end">
                          <span role="img" tabIndex={0} aria-label={r.warning} className="inline-flex rounded-sm text-warning-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                          </span>
                        </Tip>
                      )}
                      {r.spendMinor === null ? <span className="text-text-3" title="No spend data">—</span> : <span title={r.asOf ? `Through ${formatDate(r.asOf)}` : undefined}>{money(r)(r.spendMinor)}</span>}
                    </span>
                    <MiniPace budgetMinor={r.budgetMinor} spendMinor={r.spendMinor} elapsedFraction={r.elapsedFraction} tone={worseTone(worseTone(s.tone, single ? s.tone : adj.tone), forecastTone)} />
                  </td>
                  <td className={cn("py-2.5 pl-1.5 pr-3 text-right font-semibold whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text")}>
                    {left === null ? <span className="font-normal text-text-3">—</span> : formatSignedMoney(left, money(r))}
                  </td>
                  {!single && (
                    <td className={cn("hidden px-3 py-2.5 text-right whitespace-nowrap lg:table-cell", r.projectedVarianceMinor == null ? "text-text-3" : r.projectedVarianceMinor > 0 ? "text-critical-ink" : r.projectedVarianceMinor < 0 ? "text-warning-ink" : "text-text-2")}>
                      {r.projectedVarianceMinor == null ? "—" : r.projectedVarianceMinor === 0 ? "On budget" : <>{formatSignedMoney(r.projectedVarianceMinor, money(r))}<span className="block text-[11px] font-normal text-text-3">{r.projectedVarianceMinor > 0 ? "over" : "under"}</span></>}
                    </td>
                  )}
                  <td className="hidden py-2.5 pr-5 pl-3 whitespace-nowrap sm:table-cell">
                    {single ? (
                      <span className="flex flex-col items-start gap-1">
                        <PacingStatus status={s.status} label={PACING_LABEL[s.status]} message={s.message} />
                        {/* Daily budget guidance is for the people who can act on it, not client logins. */}
                        {adj.kind !== "NONE" && editable[r.clientId] && <AdjustmentCell row={r} adj={adj} />}
                      </span>
                    ) : (
                      <AdjustmentCell row={r} adj={adj} />
                    )}
                  </td>
                </tr>
                {parts.length > 0
                  ? parts.map((p) => (
                      <Fragment key={p.platform}>
                        <SubRow label={PLATFORM_LABEL[p.platform]} depth={1} budgetMinor={p.budgetMinor} spendMinor={p.spendMinor} elapsedFraction={r.elapsedFraction} money={money(r)} />
                        {campaignBudgets.filter((c) => c.platform === p.platform && (r.accountIds ?? []).includes(c.accountId)).map((c) => (
                          <SubRow key={c.key} label={c.name} depth={2} budgetMinor={c.budgetMinor} spendMinor={c.spendMinor} elapsedFraction={c.elapsedFraction} money={money(r)} campaign />
                        ))}
                      </Fragment>
                    ))
                  : single &&
                    campaignBudgets.filter((c) => (r.accountIds ?? []).includes(c.accountId)).map((c) => (
                      <SubRow key={c.key} label={c.name} depth={1} budgetMinor={c.budgetMinor} spendMinor={c.spendMinor} elapsedFraction={c.elapsedFraction} money={money(r)} campaign />
                    ))}
                </Fragment>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={single ? 5 : 7} className="px-5 py-10 text-center text-sm text-text-3">
                  {rows.length === 0 ? `No budgets or ad spend for ${month.label}.` : "No clients match these filters."}
                </td>
              </tr>
            )}
          </tbody>
          {totalRow && (
            <tfoot className="border-t-2 border-border font-semibold">
              <tr>
                <td className="py-2.5 pl-3 pr-1.5 sm:pl-5 sm:pr-3">Total</td>
                <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3">{totalRow.b === null ? "—" : cur(totalRow.b)}</td>
                <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3" title={totalRow.partial ? "Some accounts have no spend data yet" : undefined}>{totalRow.spent === null ? "—" : cur(totalRow.spent)}{totalRow.partial && totalRow.spent !== null && <span className="text-text-3">*</span>}</td>
                <td className={cn("py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap sm:px-3", totalRow.left !== null && totalRow.left < 0 && "text-critical-ink")}>{totalRow.left === null ? "—" : formatSignedMoney(totalRow.left, cur)}</td>
                <td className="hidden sm:table-cell" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export interface CampaignBudgetLine {
  key: string;
  name: string;
  platform: PlatformKey;
  accountId: string;
  budgetMinor: number;
  spendMinor: number | null;
  elapsedFraction: number | null;
}

/** A platform or campaign line under a client's budget row: budget, spent, remaining and pacing. */
function SubRow({ label, depth, budgetMinor, spendMinor, elapsedFraction, money: m, campaign = false }: { label: string; depth: 1 | 2; budgetMinor: number | null; spendMinor: number | null; elapsedFraction: number | null; money: (minor: number) => string; campaign?: boolean }) {
  const ps = classifySimplePacing({ budgetMinor, spendMinor, elapsedFraction }, m);
  const left = budgetMinor !== null && spendMinor !== null ? budgetMinor - spendMinor : null;
  const tone = ps.tone === "red" ? "text-critical-ink" : ps.tone === "amber" ? "text-warning-ink" : ps.tone === "green" ? "text-good-ink" : "text-text-3";
  return (
    <tr className={cn(campaign && "text-[13px]")}>
      <td className="py-2 pl-3 pr-1.5 sm:pl-5 sm:pr-3">
        <span className={cn("flex min-w-0 items-center gap-2", depth === 1 ? "pl-6" : "pl-12")}>
          <span aria-hidden className="text-text-3">↳</span>
          <span className="min-w-0">
            <span className={cn("block truncate", campaign ? "text-text-2" : "text-text")} title={label}>{campaign && <span className="text-text-3">Campaign · </span>}{label}</span>
            {budgetMinor !== null && <span className={cn("block truncate text-xs font-medium sm:hidden", tone)}>{PACING_LABEL[ps.status]}</span>}
          </span>
        </span>
      </td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{budgetMinor === null ? <span className="text-xs text-text-3" title="No budget set for this platform; it's paced only as part of the combined budget.">Not set</span> : m(budgetMinor)}</td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{spendMinor === null ? <span className="text-text-3" title="No spend data">—</span> : m(spendMinor)}</td>
      <td className={cn("py-2 pl-1.5 pr-3 text-right whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text-2")}>{left === null ? <span className="text-text-3">—</span> : formatSignedMoney(left, m)}</td>
      <td className="hidden py-2 pr-5 pl-3 whitespace-nowrap sm:table-cell">{budgetMinor !== null && <PacingStatus status={ps.status} label={PACING_LABEL[ps.status]} message={ps.message} />}</td>
    </tr>
  );
}

/** Hover or keyboard-focus tooltip: short text, never shown permanently. */
function Tip({ text, children, align = "start" }: { text: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-full z-20 mt-1.5 w-max max-w-64 rounded-md bg-text px-2.5 py-1.5 text-left text-xs font-normal whitespace-normal text-surface opacity-0 shadow-md transition-opacity",
          "group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
          align === "end" ? "right-0" : "-left-1",
        )}
      >
        {text}
      </span>
    </span>
  );
}

function BudgetCell({ row, month, canEdit, onSaved }: { row: SimpleRow; month: string; canEdit: boolean; onSaved: (key: string, amountMinor: number, created: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const errId = useId();
  const shown = row.budgetMinor === null ? null : formatMoney(row.budgetMinor, row.currency, { whole: true });

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  if (!canEdit || !row.edit) {
    const note = canEdit ? row.editNote : null;
    return (
      <span title={note ?? undefined} className={cn(row.budgetMinor === null && "text-text-3")}>
        {shown ?? "—"}
        {note && <span className="sr-only"> ({note})</span>}
      </span>
    );
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(row.budgetMinor === null ? "" : (row.budgetMinor / 100).toFixed(row.budgetMinor % 100 ? 2 : 0));
          setError(null);
          setEditing(true);
        }}
        className={cn("cursor-text rounded-sm border-b border-dashed border-transparent hover:border-text-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring", row.budgetMinor === null && "text-text-3")}
        aria-label={`Edit ${month} budget for ${row.clientName}, ${platformText(row)}${shown ? `, currently ${shown}` : ""}`}
      >
        {shown ?? "Set budget"}
      </button>
    );
  }

  const save = () => {
    const raw = value.trim();
    if (!raw) return setError("Enter an amount.");
    if (raw.startsWith("-")) return setError("Budgets can't be negative.");
    let amountMinor: number;
    try {
      amountMinor = parseMoneyToMinor(raw);
    } catch {
      return setError("Enter a number like 4000 or 4000.50.");
    }
    setError(null);
    startSave(async () => {
      try {
        const res = await saveMonthlyBudget({ clientId: row.clientId, month, amount: raw, target: row.edit });
        if (!res.ok) return setError(res.error);
        setEditing(false);
        onSaved(row.key, amountMinor, row.edit!.kind === "create");
      } catch {
        setError("Couldn't save. Try again.");
      }
    });
  };

  return (
    <form
      className="inline-flex flex-col items-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <span className="inline-flex items-center gap-1">
        <span className="relative">
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-text-3">$</span>
          <input
            ref={input}
            inputMode="decimal"
            value={value}
            disabled={saving}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                setError(null);
              }
            }}
            aria-label={`Monthly budget for ${row.clientName}, ${platformText(row)}`}
            aria-invalid={!!error}
            aria-describedby={error ? errId : undefined}
            className="h-8 w-24 rounded-md border border-border bg-surface pr-2 pl-5 text-right text-sm tabular text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          />
        </span>
        <button type="submit" disabled={saving} className="h-8 cursor-pointer rounded-md px-2 text-xs font-semibold text-brand-text hover:bg-surface-2 disabled:opacity-60">
          {saving ? "Saving" : "Save"}
        </button>
      </span>
      {error && <span id={errId} role="alert" className="text-xs text-critical-ink">{error}</span>}
    </form>
  );
}

/** Spend so far vs budget as a thin bar, with a tick where spend should be today. */
function MiniPace({ budgetMinor, spendMinor, elapsedFraction, tone }: { budgetMinor: number | null; spendMinor: number | null; elapsedFraction: number | null; tone: SimpleTone }) {
  if (!budgetMinor || spendMinor === null) return null;
  const used = Math.min(100, (spendMinor / budgetMinor) * 100);
  return (
    <span aria-hidden className="relative mt-1.5 ml-auto block h-1 w-full max-w-28 rounded-full bg-track">
      <span className={cn("block h-full rounded-full", DOT[tone] === DOT.gray ? "bg-text-3" : DOT[tone])} style={{ width: `${used}%` }} />
      {elapsedFraction !== null && <span className="absolute -top-0.5 -bottom-0.5 w-px bg-text" style={{ left: `${Math.min(100, elapsedFraction * 100)}%` }} />}
    </span>
  );
}

/** "$96/day" (what lands on budget) with the % change underneath; details on hover, keyboard focus or click. */
function AdjustmentCell({ row, adj }: { row: SimpleRow; adj: Adjustment }) {
  if (adj.kind === "NONE") return <span className="text-text-3" title={adj.note ?? undefined}>—</span>;
  const m = money(row);
  const recent = row.spendToDateMinor !== null && row.spendMinor !== null ? row.spendToDateMinor - row.spendMinor : 0;
  const ended = adj.kind.startsWith("ENDED");
  const details = (
    <span className="flex flex-col gap-0.5">
      <strong className="font-semibold">{adj.label}</strong>
      {!ended && <span>Current daily budget: {row.daily?.minor != null ? m(row.daily.minor) : "unavailable"}</span>}
      {!ended && adj.recommendedDailyMinor !== null && <span>Recommended daily budget: {m(adj.recommendedDailyMinor)}</span>}
      {!ended && row.recentDailySpendMinor !== null && <span>Actual daily spend (last 7 days): {m(row.recentDailySpendMinor)}</span>}
      {!ended && adj.neededDailyMinor !== null && <span>Required daily spend to finish on budget: {m(adj.neededDailyMinor)}</span>}
      {!ended && adj.pct !== null && Math.abs(adj.pct) > FEASIBLE_PCT && <span className="font-medium">That&apos;s a very large change from recent spend. Check the budget is still right before changing spend.</span>}
      {adj.remainingMinor !== null && <span>Remaining monthly budget: {formatSignedMoney(adj.remainingMinor, m)}</span>}
      {!ended && row.remainingDays !== null && <span>Days remaining: {row.remainingDays} (incl. today)</span>}
      {adj.pct !== null && <span>Change to daily spend: {adj.pct > 0 ? "+" : ""}{adj.pct}%</span>}
      {!ended && recent > 0 && <span className="opacity-80">Includes {m(recent)} spent since the last complete day.</span>}
      {adj.note && <span className="opacity-80">{adj.note}</span>}
      {row.warning && <span className="opacity-80">{row.warning}</span>}
      {!ended && <span className="opacity-60">Guidance only; platforms can spend above the daily budget on some days.</span>}
    </span>
  );
  return (
    <Tip text={details} align="end">
      <button type="button" className={cn("inline-flex cursor-default flex-col items-start rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring")}>
        {/* Lead with the action: the daily spend that lands on budget. The % change is secondary. */}
        {!ended && adj.neededDailyMinor !== null && adj.neededDailyMinor > 0 ? (
          <>
            <span className="text-[13px] font-semibold text-text">{m(adj.neededDailyMinor)}<span className="font-normal text-text-3">/day</span></span>
            <span className={cn("inline-flex items-center gap-1 text-xs font-medium", ADJ_TEXT[adj.tone])}>
              <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", ADJ_DOT[adj.tone])} />
              {adj.pct !== null && Math.abs(adj.pct) > FEASIBLE_PCT
                ? `Review: ${adj.pct > 0 ? "▲" : "▼"} ${Math.abs(adj.pct) > 999 ? "999+" : Math.abs(adj.pct)}% vs recent`
                : adj.pct !== null ? `${adj.pct > 0 ? "▲" : adj.pct < 0 ? "▼" : ""} ${Math.abs(adj.pct)}% vs recent` : adj.label}
            </span>
          </>
        ) : (
          <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium", ADJ_TEXT[adj.tone])}>
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", ADJ_DOT[adj.tone])} />
            {adj.label}
          </span>
        )}
        <span className="sr-only">. {[adj.recommendedDailyMinor !== null ? `Recommended daily budget ${m(adj.recommendedDailyMinor)}` : "", row.daily?.minor != null ? `current ${m(row.daily.minor)}` : "", adj.neededDailyMinor !== null ? `needed per day ${m(adj.neededDailyMinor)}` : "", adj.note ?? ""].filter(Boolean).join(", ")}</span>
      </button>
    </Tip>
  );
}
