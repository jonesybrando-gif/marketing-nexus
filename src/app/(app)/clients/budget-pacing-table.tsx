"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronUp, Download } from "lucide-react";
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
import { budgetOverview } from "@/lib/pacing/overview";
import { PLAIN_BUDGET_LABEL, PLAIN_BUDGET_RANK, budgetSentence, needsAdjustment, plainBudgetStatus, type PlainBudgetStatus, type PlainStatus } from "@/lib/pacing/plain-status";
import { BudgetOverviewPanel, ForecastBar, StatusSentence } from "@/components/budgets/budget-overview";
import { BudgetFacts } from "@/components/budgets/budget-facts";
import { StatusLabel } from "@/components/ui/status-label";
import { FilterDrawer } from "@/components/ui/filter-drawer";

const FILTER_LABEL: Record<PlatformKey, string> = { ...PLATFORM_LABEL, GOOGLE_LSA: "Google Local Services Ads" };
const DOT: Record<SimpleTone, string> = { red: "bg-critical", amber: "bg-dot-watch", green: "bg-good", gray: "bg-transparent ring-1 ring-inset ring-text-3/60" };

type SortKey = "client" | "platform" | "budget" | "used" | "left" | "adjust" | "status";
type Sort = { key: SortKey; dir: 1 | -1 } | null;
/** Filter chips, in this order; a chip shows only when a row has that status. */
const STATUS_CHIPS: PlainBudgetStatus[] = ["over", "expected_over", "expected_under", "ended_under", "on_track", "no_budget", "unavailable"];

const money = (r: SimpleRow) => (m: number) => formatMoney(m, r.currency, { whole: true });
const platformText = (r: SimpleRow) => platformSortLabel(r.platforms, PLATFORM_LABEL) || "—";
const info = (r: SimpleRow) => classifySimplePacing(r, money(r));
/** The row's status in plain words, from pace so far and the pacing engine's month-end forecast. */
const plain = (r: SimpleRow) => plainBudgetStatus(r, info(r), money(r));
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

/** Past this change to daily spend, landing on budget may not be realistic: shown as "Review", not as advice to spend. */
const FEASIBLE_PCT = 300;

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
  focusKey,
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
  /** A budget to open on arrival (?budget=: a Budget id or pacing line key, from an issue link): its row is expanded, marked and scrolled to. */
  focusKey?: string | null;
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
  const [status, setStatus] = useState<PlainBudgetStatus | "">("");
  // The row holding the linked budget (a row can add up several budget lines on one platform).
  const focusRow = focusKey ? initialRows.find((r) => r.key === focusKey || r.lineKeys?.includes(focusKey))?.key ?? null : null;
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set(focusRow ? [focusRow] : []));
  const [marked, setMarked] = useState<string | null>(focusRow);
  useEffect(() => {
    if (!focusRow) return;
    const el = document.getElementById(`budget-row-${focusRow.replace(/[^a-zA-Z0-9_-]/g, "-")}`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggleRow = (key: string) => {
    if (key === marked) setMarked(null);
    setOpenKeys((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hasLabel = (r: SimpleRow) => {
      if (!label) return true;
      const ids = labelsByClient[r.clientId] ?? [];
      return label === "none" ? ids.length === 0 : ids.includes(label);
    };
    const out = rows.filter((r) => (!needle || r.clientName.toLowerCase().includes(needle)) && (!platform || r.platforms.includes(platform)) && hasLabel(r) && (!status || plain(r).status === status));
    // Default: what needs attention first (over budget, expected over, expected under…); within a status,
    // who needs a daily budget change first (Pause / Review, biggest decreases, biggest increases…), then pacing.
    if (!sort) {
      const byAdjustment = prioritySort(out, info, platformText).sort((a, b) => compareAdjustments(adjustment(a), adjustment(b)));
      return byAdjustment.sort((a, b) => PLAIN_BUDGET_RANK[plain(b).status] - PLAIN_BUDGET_RANK[plain(a).status]);
    }
    const tie = (a: SimpleRow, b: SimpleRow) => a.clientName.localeCompare(b.clientName) || platformText(a).localeCompare(platformText(b));
    const cmp: Record<SortKey, (a: SimpleRow, b: SimpleRow) => number> = {
      client: (a, b) => a.clientName.localeCompare(b.clientName) * sort.dir || platformText(a).localeCompare(platformText(b)),
      platform: (a, b) => platformText(a).localeCompare(platformText(b)) * sort.dir || a.clientName.localeCompare(b.clientName),
      budget: (a, b) => byNumber(a.budgetMinor, b.budgetMinor, sort.dir) || tie(a, b),
      used: (a, b) => byNumber(a.spendMinor, b.spendMinor, sort.dir) || tie(a, b),
      left: (a, b) => byNumber(budgetLeft(a), budgetLeft(b), sort.dir) || tie(a, b),
      adjust: (a, b) => compareAdjustments(adjustment(a), adjustment(b)) * sort.dir || tie(a, b),
      status: (a, b) => (PLAIN_BUDGET_RANK[plain(b).status] - PLAIN_BUDGET_RANK[plain(a).status]) * sort.dir || tie(a, b),
    };
    return [...out].sort(cmp[sort.key]);
  }, [rows, q, platform, label, status, labelsByClient, sort]);

  // Click: sort (A–Z for text, highest first for amounts); again: reverse; third time: back to most urgent first.
  const header = (key: SortKey, label: string, numeric = false, short?: string) => {
    const active = sort?.key === key;
    const ascending = active && (numeric ? sort.dir === -1 : sort.dir === 1);
    return (
      <th scope="col" aria-sort={active ? (ascending ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 text-xs font-medium text-text-3 whitespace-nowrap", numeric ? "text-right" : "text-left", key === "client" && "pl-3 sm:pl-5", key === "platform" && (single ? "pl-3 sm:pl-5" : "hidden md:table-cell"), (key === "adjust" || key === "status") && "hidden pr-3 sm:table-cell sm:pr-5", "max-sm:px-1.5", !single && MOBILE_HEAD[key])}>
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
      {ov && (
        <BudgetOverviewPanel
          o={ov}
          monthLabel={month.label}
          rangeNote={overview?.rangeNote}
          extraNotes={overview?.notes}
          offPace={rows.filter((r) => r.budgetMinor !== null && ["OVERSPENDING", "UNDERSPENDING", "OVER_BUDGET"].includes(info(r).status)).length}
          remainingDays={rows.find((r) => r.budgetMinor !== null)?.remainingDays ?? null}
          // One budget: what it takes per day to reach it, for the people who can act on it (never client logins).
          neededDailyMinor={(() => {
            const budgeted = rows.filter((r) => r.budgetMinor !== null);
            if (budgeted.length !== 1 || !editable[budgeted[0].clientId]) return null;
            const a = adjustment(budgeted[0]);
            return a.kind.startsWith("ENDED") || a.kind === "NONE" ? null : a.neededDailyMinor;
          })()}
        />
      )}
      {!single && (
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 min-w-0 flex-1 max-sm:order-1 max-sm:basis-[calc(100%-3.25rem)] sm:h-9 sm:w-56 sm:flex-none" aria-label="Search clients" />
        {/* Secondary filters in the shared drawer; search, month and export stay in view. */}
        <FilterDrawer activeCount={(platform ? 1 : 0) + (label ? 1 : 0)} onReset={() => { setPlatform(""); setLabel(""); }} className="max-sm:order-3 max-sm:flex-1">
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="type-small font-medium text-text">Platform</span>
              <Select value={platform} onChange={(e) => setPlatform(e.target.value as PlatformKey | "")} className="h-11 md:h-9">
                <option value="">All platforms</option>
                {PLATFORMS.map((p) => <option key={p} value={p}>{FILTER_LABEL[p]}</option>)}
              </Select>
            </label>
            {labels.length > 0 && (
              <label className="flex flex-col gap-1.5">
                <span className="type-small font-medium text-text">Label</span>
                <Select value={label} onChange={(e) => setLabel(e.target.value)} className="h-11 md:h-9">
                  <option value="">All labels</option>
                  {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  <option value="none">No label</option>
                </Select>
              </label>
            )}
          </div>
        </FilterDrawer>
        <Select
          value={month.key}
          onChange={(e) => startNav(() => router.push(`/budget-pacing?month=${e.target.value}`))}
          className="h-11 min-w-0 flex-1 basis-[40%] max-sm:order-3 sm:h-9 sm:w-44 sm:flex-none sm:basis-auto"
          aria-label="Month"
          disabled={navigating}
        >
          {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv} aria-label="Export CSV" className="h-11 max-sm:order-2 max-sm:w-11 max-sm:px-0 sm:ml-auto sm:h-9">
          <Download className="h-4 w-4" aria-hidden /> <span className="max-sm:hidden">Export CSV</span>
        </Button>
      </div>
      )}

      {!single && (
        <div role="group" aria-label="Filter by status" className="flex gap-2 overflow-x-auto pb-0.5 max-sm:-mx-1 max-sm:px-1 sm:flex-wrap scroll-cue [--cue-bg:var(--background)]">
          {(["", ...STATUS_CHIPS] as const).map((key) => {
            const n = key ? rows.filter((r) => plain(r).status === key).length : rows.length;
            if (key && n === 0 && status !== key) return null;
            const on = status === key;
            return (
              <button
                key={key || "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setStatus(key)}
                className={cn("inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap", on ? "border-text bg-text text-surface" : "border-border bg-surface text-text-2 hover:text-text")}
              >
                {key ? PLAIN_BUDGET_LABEL[key] : "All"}
                <span className={cn("tabular", on ? "text-surface/70" : "text-text-3")}>{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Wide screens: no inner scroll box (it clipped tooltips and added a second scrollbar). Phones: four columns, the rest in the row's details. */}
      <div className={cn("rounded-xl border border-border bg-surface transition-opacity", single ? "overflow-visible" : "overflow-x-auto md:overflow-visible", navigating && "opacity-60")}>
        <table className={cn("w-full table-fixed text-[13px] tabular sm:text-sm", !single && "max-sm:block")}>
          <colgroup>
            <col />
            {!single && <col className="hidden w-[15%] md:table-column" />}
            <col className="w-[22%] sm:w-[13%]" />
            <col className="w-[20%] sm:w-[13%]" />
            <col className="w-[20%] sm:w-[12%]" />
            <col className="hidden w-[17%] sm:table-column" />
            {!single && <col className="w-11" />}
          </colgroup>
          <thead className={cn("border-b border-border", !single && "max-sm:block")}>
            <tr className={cn(!single && GRID_ROW)}>
              {single ? header("platform", "Account") : header("client", "Client")}
              {!single && header("platform", "Platform")}
              {header("budget", "Monthly budget", true, "Budget")}
              {header("used", single ? "Spent so far" : "Budget used", true, "Spent")}
              {header("left", single ? "Remaining" : "Budget left", true, "Left")}
              {single ? header("status", "Status") : header("adjust", "Needs adjustment", false, "Per day")}
              {!single && <th scope="col" className="w-11 max-sm:hidden"><span className="sr-only">Details</span></th>}
            </tr>
          </thead>
          <tbody className={cn("divide-y divide-border", !single && "max-sm:block")}>
            {visible.map((r) => {
              const ps = plain(r);
              const left = budgetLeft(r);
              const adj = adjustment(r);
              const parts = single ? platformSpend[r.key] ?? [] : [];
              const open = openKeys.has(r.key);
              const detailId = `budget-detail-${r.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
              // Rows that need attention get a severity edge (red: already over; amber: expected off budget).
              const edge = single ? null : ps.status === "over" ? "critical" : ps.status === "expected_over" || ps.status === "expected_under" ? "watch" : null;
              return (
                <Fragment key={r.key}>
                <tr
                  id={`budget-row-${r.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`}
                  tabIndex={r.key === focusRow ? -1 : undefined}
                  aria-current={r.key === marked ? "true" : undefined}
                  className={cn("scroll-mt-24 hover:bg-surface-2/60 focus:outline-none", open && "bg-surface-2/40", r.key === marked && "ui-selected", !single && GRID_ROW, edge === "critical" && "max-sm:edge-critical", edge === "watch" && "max-sm:edge-watch")}>
                  <td className={cn("py-2.5 pl-3 pr-1.5 sm:pl-5 sm:pr-3", !single && "max-sm:col-span-3 max-sm:col-start-1 max-sm:row-start-1 max-sm:pb-1", edge === "critical" && "sm:edge-critical", edge === "watch" && "sm:edge-watch")}>
                    <div className="min-w-0">
                      {single ? (
                        <>
                          {/* Phones: names and statuses wrap instead of being cut off in the narrow first column. */}
                          <span className="block font-medium break-words text-text sm:truncate" title={accountText(r)}>{accountText(r)}</span>
                          {accountText(r) !== platformText(r) && <span className="block text-xs break-words text-text-3 sm:truncate">{platformText(r)}</span>}
                          <span className="block sm:hidden"><StatusLabel tone={ps.tone} detail={ps.detail} className="text-xs whitespace-normal [&>span]:whitespace-normal">{ps.label}</StatusLabel></span>
                        </>
                      ) : (
                        <>
                          <Link {...loadOnHover} href={`/clients/${r.clientId}?tab=budgets`} className="block truncate font-semibold text-text hover:underline max-sm:text-[15px]" title={r.clientName}>{r.clientName}<span className="font-normal text-text-3 md:hidden"> · {platformText(r)}</span></Link>
                          <StatusLabel tone={ps.tone} detail={ps.detail} className="text-xs">{ps.label}</StatusLabel>
                        </>
                      )}
                    </div>
                  </td>
                  {!single && <td className="hidden truncate px-3 py-2.5 whitespace-nowrap text-text-2 md:table-cell" title={platformText(r)}>{platformText(r)}</td>}
                  <td className={cn("px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3", !single && CELL(0))}>
                    <BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} />
                  </td>
                  <td className={cn("px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3", !single && CELL(1))}>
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
                    <MiniPace budgetMinor={r.budgetMinor} spendMinor={r.spendMinor} elapsedFraction={r.elapsedFraction} tone={toneOf(ps.status)} />
                    {/* Phones: the monthly budget (still editable) under what has been spent. */}
                    {!single && <span className="mt-1 block text-xs text-text-3 sm:hidden">{r.budgetMinor !== null && "of "}<BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} /></span>}
                  </td>
                  <td className={cn("py-2.5 pl-1.5 pr-3 text-right font-semibold whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text", !single && CELL(2))}>
                    {left === null ? <span className="font-normal text-text-3">—</span> : formatSignedMoney(left, money(r))}
                  </td>
                  <td className={cn("hidden py-2.5 pr-5 pl-3 sm:table-cell", single ? "break-words" : "whitespace-nowrap max-sm:col-start-3 max-sm:row-start-2 max-sm:block max-sm:px-1.5 max-sm:pt-0")}>
                    {single ? (
                      <span className="flex flex-col items-start gap-1">
                        <StatusLabel tone={ps.tone} detail={ps.detail} className="text-xs">{ps.label}</StatusLabel>
                        {/* Daily budget guidance is for the people who can act on it, not client logins. */}
                        {adj.kind !== "NONE" && editable[r.clientId] && <AdjustmentCell row={r} adj={adj} />}
                      </span>
                    ) : (
                      <AdjustmentCell row={r} adj={adj} quiet={!needsAdjustment(ps.status)} />
                    )}
                  </td>
                  {!single && (
                    <td className="py-1 pr-1 text-right max-sm:col-start-4 max-sm:row-span-2 max-sm:row-start-1 max-sm:self-center">
                      <button
                        type="button"
                        id={`${detailId}-toggle`}
                        onClick={() => toggleRow(r.key)}
                        aria-expanded={open}
                        aria-controls={detailId}
                        aria-label={`${open ? "Hide" : "Show"} details for ${r.clientName}, ${platformText(r)}`}
                        className="inline-flex h-11 w-10 cursor-pointer items-center justify-center rounded-md text-text-3 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                      >
                        <ChevronDown className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
                      </button>
                    </td>
                  )}
                </tr>
                {!single && (
                  <tr id={detailId} hidden={!open} className="bg-surface-2/40 max-sm:[&:not([hidden])]:block">
                    <td colSpan={7} className="px-3 pt-1 pb-4 max-sm:block sm:px-5">
                      {open && <RowDetails row={r} adj={adj} status={ps} onHide={() => { toggleRow(r.key); document.getElementById(`${detailId}-toggle`)?.focus(); }} />}
                    </td>
                  </tr>
                )}
                {/* Client variant: the budget record an issue linked to opens expanded under its row. */}
                {single && open && (
                  <tr id={detailId} className="bg-surface-2/40">
                    <td colSpan={5} className="px-3 pt-1 pb-4 sm:px-5">
                      <RowDetails row={r} adj={adj} status={ps} inClient onHide={() => { toggleRow(r.key); document.getElementById(`budget-row-${r.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`)?.focus(); }} />
                    </td>
                  </tr>
                )}
                {parts.length > 0
                  ? parts.map((p) => (
                      <Fragment key={p.platform}>
                        <SubRow label={PLATFORM_LABEL[p.platform]} depth={1} budgetMinor={p.budgetMinor} spendMinor={p.spendMinor} elapsedFraction={r.elapsedFraction} remainingDays={r.remainingDays} money={money(r)} />
                        {campaignBudgets.filter((c) => c.platform === p.platform && (r.accountIds ?? []).includes(c.accountId)).map((c) => (
                          <SubRow key={c.key} label={c.name} depth={2} budgetMinor={c.budgetMinor} spendMinor={c.spendMinor} elapsedFraction={c.elapsedFraction} remainingDays={r.remainingDays} money={money(r)} campaign />
                        ))}
                      </Fragment>
                    ))
                  : single &&
                    campaignBudgets.filter((c) => (r.accountIds ?? []).includes(c.accountId)).map((c) => (
                      <SubRow key={c.key} label={c.name} depth={1} budgetMinor={c.budgetMinor} spendMinor={c.spendMinor} elapsedFraction={c.elapsedFraction} remainingDays={r.remainingDays} money={money(r)} campaign />
                    ))}
                </Fragment>
              );
            })}
            {visible.length === 0 && (
              <tr className={cn(!single && "max-sm:block")}>
                <td colSpan={single ? 5 : 7} className={cn("px-5 py-10 text-center text-sm text-text-3", !single && "max-sm:block")}>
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
      {/* Said once for the page, not in every row's details. */}
      {!single && <p className="type-small text-text-3">Guidance only: Marketing Nexus doesn&apos;t change your ad accounts, and platforms can spend above the daily budget on some days.</p>}
    </div>
  );
}

/** Phones: each agency row becomes a small grid (name, platform and status on top; spent (of budget) / left / needed per day below; details button at the side). */
const GRID_ROW = "max-sm:grid max-sm:grid-cols-[1fr_1fr_1fr_2.75rem] max-sm:items-start";
const CELL = (col: 0 | 1 | 2) => (col === 0 ? "max-sm:hidden" : cn("max-sm:row-start-2 max-sm:pt-0 max-sm:text-left", col === 1 ? "max-sm:col-start-1 max-sm:pl-3" : "max-sm:col-start-2"));
/** Phones: the header keeps only Spent / Left / Per day, over the second line of each row (sorting still works). */
const MOBILE_HEAD: Partial<Record<SortKey, string>> = {
  client: "max-sm:hidden",
  budget: "max-sm:hidden",
  used: "max-sm:col-start-1 max-sm:row-start-1 max-sm:py-1.5 max-sm:pl-3 max-sm:text-left",
  left: "max-sm:col-start-2 max-sm:row-start-1 max-sm:py-1.5 max-sm:text-left",
  adjust: "max-sm:col-start-3 max-sm:row-start-1 max-sm:block max-sm:py-1.5 max-sm:text-left",
};

/** Bar and dot colour for a plain status (status words always sit beside it). */
function toneOf(st: PlainBudgetStatus): SimpleTone {
  return st === "over" ? "red" : st === "expected_over" || st === "expected_under" || st === "ended_under" ? "amber" : st === "on_track" ? "green" : "gray";
}

/**
 * A budget row's details: the six key figures (actual, then forecast, with
 * Needed per day prominent when the budget needs adjusting), one plain
 * sentence from those figures, a bar of actual against projected spend, the
 * daily-budget facts and links. Every figure comes from the pacing engine and
 * the daily-budget recommendation.
 */
function RowDetails({ row: r, adj, status, onHide, inClient = false }: { row: SimpleRow; adj: Adjustment; status: PlainStatus; onHide: () => void; /** On the client's own Budgets tab: no link back to it. */ inClient?: boolean }) {
  const m = money(r);
  const v = r.projectedVarianceMinor ?? null;
  // Forecast = budget + forecast difference (the engine's projected spend, restated).
  const forecast = r.budgetMinor !== null && v !== null ? r.budgetMinor + v : null;
  const ended = adj.kind.startsWith("ENDED");
  const needed = ended ? null : adj.neededDailyMinor;
  const more: [string, ReactNode][] = [
    ["Actual daily spend", r.recentDailySpendMinor === null ? "—" : <>{m(r.recentDailySpendMinor)}/day <span className="text-xs font-normal text-text-3">last 7 days</span></>],
  ];
  // Shown only when the recommendation engine itself recommends a daily budget.
  if (!ended && adj.recommendedDailyMinor !== null) more.push(["Recommended daily budget", m(adj.recommendedDailyMinor)]);
  if (!ended && r.daily?.minor != null) more.push(["Current daily budget", m(r.daily.minor)]);
  if (!ended && r.remainingDays !== null) more.push(["Days remaining", `${r.remainingDays} incl. today`]);
  return (
    <div className="flex flex-col gap-3 pt-2">
      <StatusSentence tone={status.tone} detail={status.detail} sentence={budgetSentence(status, { budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, projectedVarianceMinor: ended ? null : v, neededDailyMinor: needsAdjustment(status.status) ? needed : null }, m)} />
      <BudgetFacts size="compact" money={m} budgetMinor={r.budgetMinor} spentMinor={r.spendMinor} projectedMinor={ended ? null : forecast} varianceMinor={ended ? null : v} neededDailyMinor={needed} status={status} spentNote={r.asOf ? `Through ${formatDate(r.asOf, { month: "short", day: "numeric" })}` : undefined} />
      {r.budgetMinor !== null && r.budgetMinor > 0 && r.spendMinor !== null && (
        <ForecastBar currency={r.currency} budgetMinor={r.budgetMinor} spentMinor={r.spendMinor} projectedMinor={forecast} elapsedFraction={r.elapsedFraction} />
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 type-small">
        {more.map(([k, val]) => (
          <div key={k} className="flex min-w-0 gap-1.5">
            <dt className="text-text-2">{k}:</dt>
            <dd className="font-medium text-text tabular">{val}</dd>
          </div>
        ))}
      </dl>
      {(adj.note || r.warning) && <p className="text-xs text-text-3">{[adj.note, r.warning].filter(Boolean).join(" ")}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-small">
        <Link href={`/clients/${r.clientId}/budgets`} className="inline-flex min-h-11 items-center font-medium text-brand-text hover:underline md:min-h-0">Budget details</Link>
        {!inClient && <Link href={`/clients/${r.clientId}?tab=budgets`} className="inline-flex min-h-11 items-center font-medium text-brand-text hover:underline md:min-h-0">Budget history</Link>}
      </div>
      {/* Same as the Action Center: close long details from the bottom, focus goes back to the row's toggle. */}
      <Button type="button" variant="ghost" size="sm" className="-ml-2 min-h-11 self-start text-text-2 md:min-h-8" onClick={onHide}>
        <ChevronUp className="h-4 w-4" aria-hidden /> Hide details
      </Button>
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
function SubRow({ label, depth, budgetMinor, spendMinor, elapsedFraction, remainingDays, money: m, campaign = false }: { label: string; depth: 1 | 2; budgetMinor: number | null; spendMinor: number | null; elapsedFraction: number | null; remainingDays: number | null; money: (minor: number) => string; campaign?: boolean }) {
  // No month-end forecast exists for a platform or campaign line, so its status is judged on pace so far.
  const ps = plainBudgetStatus({ budgetMinor, spendMinor, remainingDays, projectedVarianceMinor: null }, classifySimplePacing({ budgetMinor, spendMinor, elapsedFraction }, m), m);
  const left = budgetMinor !== null && spendMinor !== null ? budgetMinor - spendMinor : null;
  return (
    <tr className={cn(campaign && "text-[13px]")}>
      <td className="py-2 pl-3 pr-1.5 sm:pl-5 sm:pr-3">
        <span className={cn("flex min-w-0 items-center gap-2", depth === 1 ? "pl-1 sm:pl-6" : "pl-3 sm:pl-12")}>
          <span aria-hidden className="text-text-3">↳</span>
          <span className="min-w-0">
            <span className={cn("block break-words sm:truncate", campaign ? "text-text-2" : "text-text")} title={label}>{campaign && <span className="text-text-3">Campaign · </span>}{label}</span>
            {budgetMinor !== null && <span className="block sm:hidden"><StatusLabel tone={ps.tone} detail={ps.detail} className="text-xs whitespace-normal [&>span]:whitespace-normal">{ps.label}</StatusLabel></span>}
          </span>
        </span>
      </td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{budgetMinor === null ? <span className="text-xs text-text-3" title="No budget set for this platform; it's paced only as part of the combined budget.">Not set</span> : m(budgetMinor)}</td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{spendMinor === null ? <span className="text-text-3" title="No spend data">—</span> : m(spendMinor)}</td>
      <td className={cn("py-2 pl-1.5 pr-3 text-right whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text-2")}>{left === null ? <span className="text-text-3">—</span> : formatSignedMoney(left, m)}</td>
      <td className="hidden py-2 pr-5 pl-3 whitespace-nowrap sm:table-cell">{budgetMinor !== null && <StatusLabel tone={ps.tone} detail={ps.detail} className="text-xs">{ps.label}</StatusLabel>}</td>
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
        aria-label={shown ? `Edit ${month} budget for ${row.clientName}, ${platformText(row)}, currently ${shown}` : `Set budget for ${row.clientName}, ${platformText(row)}, ${month}`}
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
function AdjustmentCell({ row, adj, quiet = false }: { row: SimpleRow; adj: Adjustment; /** On track or nothing to judge: the figure is shown, but quietly. */ quiet?: boolean }) {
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
      {!ended && adj.neededDailyMinor !== null && <span>Needed per day to reach the budget: {m(adj.neededDailyMinor)}</span>}
      {!ended && adj.pct !== null && Math.abs(adj.pct) > FEASIBLE_PCT && <span className="font-medium">That&apos;s a very large change from recent spend. Check the budget is still right before changing spend.</span>}
      {adj.remainingMinor !== null && <span>Remaining monthly budget: {formatSignedMoney(adj.remainingMinor, m)}</span>}
      {!ended && row.remainingDays !== null && <span>Days remaining: {row.remainingDays} (incl. today)</span>}
      {adj.pct !== null && <span>Change to daily spend: {adj.pct > 0 ? "+" : ""}{adj.pct}%</span>}
      {!ended && recent > 0 && <span className="opacity-80">Includes {m(recent)} spent since the last complete day.</span>}
      {adj.note && <span className="opacity-80">{adj.note}</span>}
      {row.warning && <span className="opacity-80">{row.warning}</span>}
    </span>
  );
  return (
    <Tip text={details} align="end">
      <button type="button" className={cn("inline-flex cursor-default flex-col items-start rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring")}>
        {/* Lead with the action: the daily spend that lands on budget. The % change is secondary. */}
        {!ended && adj.neededDailyMinor !== null && adj.neededDailyMinor > 0 ? (
          <>
            <span className={cn("text-[13px] font-semibold", quiet ? "text-text-2" : "text-text")}>{m(adj.neededDailyMinor)}<span className="font-normal text-text-3">/day</span></span>
            {adj.pct !== null ? (
              <span className={cn("inline-flex items-center gap-1 text-xs font-medium", quiet ? "text-text-3" : ADJ_TEXT[adj.tone])}>
                <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", quiet ? ADJ_DOT.gray : ADJ_DOT[adj.tone])} />
                {Math.abs(adj.pct) > FEASIBLE_PCT
                  ? `Review: ${adj.pct > 0 ? "▲" : "▼"} ${Math.abs(adj.pct) > 999 ? "999+" : Math.abs(adj.pct)}% vs recent`
                  : `${adj.pct > 0 ? "▲" : adj.pct < 0 ? "▼" : ""} ${Math.abs(adj.pct)}% vs recent`}
              </span>
            ) : (
              // No daily budget to compare with (the engine's "Needs Review"): say what the figure is; the reason is in the tooltip.
              <span className="text-xs text-text-3">to reach budget</span>
            )}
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
