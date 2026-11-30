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
import { budgetLeft, classifySimplePacing, formatSignedMoney, platformSortLabel, type SimpleRow, type SimpleTone } from "@/lib/pacing/simple";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { saveMonthlyBudget } from "./budget-pacing-actions";
import { recommendAdjustment, type Adjustment } from "@/lib/pacing/daily-budget";
import { budgetOverview } from "@/lib/pacing/overview";
import { budgetSentence, plainBudgetStatus, type PlainStatus } from "@/lib/pacing/plain-status";
import {
  BUDGET_STATUS,
  BUDGET_STATUS_KEYS,
  BUDGET_STATUS_RANK,
  budgetAction,
  budgetStatusKey,
  compareActions,
  compareBudgetPriority,
  statusActionConflict,
  type BudgetAction,
  type BudgetStatusKey,
} from "@/lib/pacing/budget-action";
import { issueHref } from "@/lib/issue-links";
import { BudgetOverviewPanel, ForecastBar, StatusSentence } from "@/components/budgets/budget-overview";
import { BudgetFacts } from "@/components/budgets/budget-facts";
import { StatusLabel } from "@/components/ui/status-label";
import { FilterDrawer } from "@/components/ui/filter-drawer";

const FILTER_LABEL: Record<PlatformKey, string> = { ...PLATFORM_LABEL, GOOGLE_LSA: "Google Local Services Ads" };
const DOT: Record<SimpleTone, string> = { red: "bg-critical", amber: "bg-dot-watch", green: "bg-good", gray: "bg-transparent ring-1 ring-inset ring-text-3/60" };

type SortKey = "client" | "platform" | "budget" | "used" | "left" | "status" | "action";
type Sort = { key: SortKey; dir: 1 | -1 } | null;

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

/** Everything a row shows, from the existing calculations: plain status, short status, daily-budget recommendation and the one recommended action. */
interface Derived {
  ps: PlainStatus;
  sk: BudgetStatusKey;
  adj: Adjustment;
  action: BudgetAction;
  /** Where status and action could look contradictory: why (shown in the expanded record). */
  conflict: string | null;
}
function derive(r: SimpleRow): Derived {
  const ps = plain(r);
  const adj = adjustment(r);
  const input = { status: ps.status, budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, remainingDays: r.remainingDays, adj, accountCount: r.accountIds?.length ?? 1 };
  const action = budgetAction(input, money(r));
  return { ps, sk: budgetStatusKey(ps.status), adj, action, conflict: statusActionConflict({ ...input, recentDailySpendMinor: r.recentDailySpendMinor }, action) };
}

/** Past this change to daily spend, landing on budget may not be realistic: said in the record's calculations. */
const FEASIBLE_PCT = 300;

/** Numbers sort with unknown values last in either direction. */
function byNumber(a: number | null, b: number | null, dir: 1 | -1) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (b - a) * dir;
}

const domId = (key: string) => key.replace(/[^a-zA-Z0-9_-]/g, "-");

export interface MonthOption { key: string; label: string }

/** Spend per ad account under one combined budget (agency Budgets page), for the record's breakdown. */
export type AccountSpend = Record<string, { accountId: string; platform: PlatformKey; spendMinor: number | null }[]>;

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
  accountSpend = {},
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
  /** Account names (client variant: the Account column; both: the record's breakdown). */
  accountNames?: Record<string, string>;
  /** Client variant: the month overview (cards and progress bar) above the table, in this currency. */
  overview?: { currency: string; rangeNote?: string | null; notes?: string[] };
  /** Client variant: spend by platform under a budget shared by several platforms (row key → platforms). */
  platformSpend?: Record<string, { platform: PlatformKey; budgetMinor: number | null; spendMinor: number | null }[]>;
  /** Client variant: campaign budgets, listed under their platform or account row. */
  campaignBudgets?: CampaignBudgetLine[];
  /** Agency variant: spend per account under a combined budget (row key → accounts). */
  accountSpend?: AccountSpend;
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
  const [status, setStatus] = useState<BudgetStatusKey | "">("");
  // The row holding the linked budget (a row can add up several budget lines on one platform).
  const focusRow = focusKey ? initialRows.find((r) => r.key === focusKey || r.lineKeys?.includes(focusKey))?.key ?? null : null;
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set(focusRow ? [focusRow] : []));
  const [marked, setMarked] = useState<string | null>(focusRow);
  useEffect(() => {
    if (!focusRow) return;
    const el = document.getElementById(`budget-row-${domId(focusRow)}`);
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

  const derived = useMemo(() => new Map(rows.map((r) => [r.key, derive(r)])), [rows]);
  const d = (r: SimpleRow) => derived.get(r.key) ?? derive(r);

  const visible = useMemo(() => {
    const dv = (r: SimpleRow) => derived.get(r.key) ?? derive(r);
    const needle = q.trim().toLowerCase();
    const hasLabel = (r: SimpleRow) => {
      if (!label) return true;
      const ids = labelsByClient[r.clientId] ?? [];
      return label === "none" ? ids.length === 0 : ids.includes(label);
    };
    const out = rows.filter((r) => (!needle || r.clientName.toLowerCase().includes(needle)) && (!platform || r.platforms.includes(platform)) && hasLabel(r) && (!status || dv(r).sk === status));
    const pri = (r: SimpleRow) => ({ status: dv(r).ps.status, clientName: r.clientName, platform: platformText(r), budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, projectedVarianceMinor: r.projectedVarianceMinor, elapsedFraction: r.elapsedFraction });
    // Default: what needs attention first (over budget, pacing over, pacing under…), the biggest issue first within each.
    if (!sort) return [...out].sort((a, b) => compareBudgetPriority(pri(a), pri(b)));
    const tie = (a: SimpleRow, b: SimpleRow) => a.clientName.localeCompare(b.clientName) || platformText(a).localeCompare(platformText(b));
    const cmp: Record<SortKey, (a: SimpleRow, b: SimpleRow) => number> = {
      client: (a, b) => a.clientName.localeCompare(b.clientName) * sort.dir || platformText(a).localeCompare(platformText(b)),
      platform: (a, b) => platformText(a).localeCompare(platformText(b)) * sort.dir || a.clientName.localeCompare(b.clientName),
      budget: (a, b) => byNumber(a.budgetMinor, b.budgetMinor, sort.dir) || tie(a, b),
      used: (a, b) => byNumber(a.spendMinor, b.spendMinor, sort.dir) || tie(a, b),
      left: (a, b) => byNumber(budgetLeft(a), budgetLeft(b), sort.dir) || tie(a, b),
      action: (a, b) => compareActions(dv(a).action, dv(b).action) * sort.dir || compareBudgetPriority(pri(a), pri(b)),
      status: (a, b) => (BUDGET_STATUS_RANK[dv(b).sk] - BUDGET_STATUS_RANK[dv(a).sk]) * sort.dir || compareBudgetPriority(pri(a), pri(b)),
    };
    return [...out].sort(cmp[sort.key]);
  }, [rows, derived, q, platform, label, status, labelsByClient, sort]);

  // Click: sort (A–Z for text, highest or most urgent first otherwise); again: reverse; third time: back to most urgent first.
  const nextSort = (key: SortKey) => setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));
  const TEXT_KEYS: SortKey[] = ["client", "platform"];
  const header = (key: SortKey, text: string, cls?: string) => {
    const numeric = !TEXT_KEYS.includes(key) && key !== "status" && key !== "action";
    const active = sort?.key === key;
    const ascending = active && (TEXT_KEYS.includes(key) ? sort.dir === 1 : sort.dir === -1);
    return (
      <th scope="col" aria-sort={active ? (ascending ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 text-xs font-medium text-text-3 whitespace-nowrap", numeric ? "text-right" : "text-left", !single && "lg:sticky lg:top-0 lg:z-10 lg:bg-surface lg:shadow-[inset_0_-1px_0_var(--border)]", cls)}>
        <button
          type="button"
          className={cn("inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-sm hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring", active && "text-text")}
          onClick={() => nextSort(key)}
        >
          {text}
          {active && (ascending ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
        </button>
      </th>
    );
  };

  // Unchanged columns and values (the CSV's "Adjustment Needed" is the daily-budget recommendation, as before).
  const exportCsv = () => {
    const body = visible.map((r) => {
      const adj = d(r).adj;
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
  const isPast = months[0] ? month.key < months[0].key : false;

  /** The recommended action. Agency rows: a button that opens the record; Set monthly budget opens the client's budget setup instead (current month). */
  const actionCell = (r: SimpleRow, dv: Derived, detailId: string, open: boolean) => {
    const a = dv.action;
    const text = <ActionText action={a} />;
    if (single) {
      // Client Budgets tab: the action in words, the existing details on hover or focus (no expandable rows here).
      return (
        <Tip text={<AdjustmentDetails row={r} adj={dv.adj} action={a} />} align="end">
          <span tabIndex={0} className="inline-flex rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">{text}</span>
        </Tip>
      );
    }
    const cls = "inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:min-h-6";
    if (a.kind === "set_budget" && !isPast) {
      return (
        <Link {...loadOnHover} href={issueHref({ kind: "budget_missing", clientId: r.clientId })} className={cls} aria-label={`Set monthly budget for ${r.clientName}`}>
          {text}
        </Link>
      );
    }
    return (
      <button type="button" onClick={() => toggleRow(r.key)} aria-expanded={open} aria-controls={detailId} className={cls}>
        {text}
        <span className="sr-only">, {open ? "hide" : "show"} details for {r.clientName}, {platformText(r)}</span>
      </button>
    );
  };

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
            const a = d(budgeted[0]).adj;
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
        {/* Narrow screens have no column headers: the same sorts from one menu. */}
        <Select
          value={sort ? `${sort.key}:${sort.dir}` : ""}
          onChange={(e) => {
            const [k, dir] = e.target.value.split(":");
            setSort(k ? { key: k as SortKey, dir: Number(dir) as 1 | -1 } : null);
          }}
          className="h-11 min-w-0 flex-1 basis-full max-sm:order-4 sm:h-9 sm:w-48 sm:flex-none sm:basis-auto lg:hidden"
          aria-label="Sort"
        >
          <option value="">Most urgent first</option>
          <option value="client:1">Client A–Z</option>
          <option value="status:1">Status</option>
          <option value="action:1">Recommended action</option>
          <option value="budget:1">Monthly budget, highest</option>
          <option value="used:1">Budget used, highest</option>
          <option value="left:1">Budget left, highest</option>
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv} aria-label="Export CSV" className="h-11 max-sm:order-2 max-sm:w-11 max-sm:px-0 sm:ml-auto sm:h-9">
          <Download className="h-4 w-4" aria-hidden /> <span className="max-sm:hidden">Export CSV</span>
        </Button>
      </div>
      )}

      {!single && (
        <div role="group" aria-label="Filter by status" className="flex gap-2 overflow-x-auto pb-0.5 max-sm:-mx-1 max-sm:px-1 sm:flex-wrap scroll-cue [--cue-bg:var(--background)]">
          {(["", ...BUDGET_STATUS_KEYS] as const).map((key) => {
            const n = key ? rows.filter((r) => d(r).sk === key).length : rows.length;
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
                {key ? BUDGET_STATUS[key].label : "All"}
                <span className={cn("tabular", on ? "text-surface/70" : "text-text-3")}>{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* No inner scroll box, so the header can stick to the top of the page while scrolling (wide screens).
          Below lg, each row is a compact card: client and platform, status, action; the rest in the record. */}
      <div className={cn("rounded-xl border border-border bg-surface transition-opacity", navigating && "opacity-60")}>
        {single ? (
          <ClientTable>
            <thead className="border-b border-border">
              <tr>
                {header("platform", "Account", "pl-3 sm:pl-5")}
                {header("budget", "Monthly budget")}
                {header("used", "Spent so far")}
                {header("left", "Remaining")}
                {header("status", "Status", "hidden pr-3 sm:table-cell sm:pr-5")}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((r) => {
                const dv = d(r);
                const left = budgetLeft(r);
                const parts = platformSpend[r.key] ?? [];
                const open = openKeys.has(r.key);
                const detailId = `budget-detail-${domId(r.key)}`;
                const st = BUDGET_STATUS[dv.sk];
                return (
                  <Fragment key={r.key}>
                    <tr id={`budget-row-${domId(r.key)}`} tabIndex={r.key === focusRow ? -1 : undefined} aria-current={r.key === marked ? "true" : undefined} className={cn("scroll-mt-24 hover:bg-surface-2/60 focus:outline-none", open && "bg-surface-2/40", r.key === marked && "ui-selected")}>
                      <td className="py-2.5 pl-3 pr-1.5 sm:pl-5 sm:pr-3">
                        <div className="min-w-0">
                          {/* Phones: names and statuses wrap instead of being cut off in the narrow first column. */}
                          <span className="block font-medium break-words text-text sm:truncate" title={accountText(r)}>{accountText(r)}</span>
                          {accountText(r) !== platformText(r) && <span className="block text-xs break-words text-text-3 sm:truncate">{platformText(r)}</span>}
                          <span className="block sm:hidden"><StatusLabel tone={st.tone} detail={dv.ps.detail} className="text-xs whitespace-normal [&>span]:whitespace-normal">{st.label}</StatusLabel></span>
                        </div>
                      </td>
                      <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3">
                        <BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} />
                      </td>
                      <td className="px-1.5 py-2.5 text-right whitespace-nowrap sm:px-3"><UsedCell row={r} sk={dv.sk} /></td>
                      <td className={cn("py-2.5 pl-1.5 pr-3 text-right font-semibold whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text")}>
                        {left === null ? <span className="font-normal text-text-3">—</span> : formatSignedMoney(left, money(r))}
                      </td>
                      <td className="hidden py-2.5 pr-5 pl-3 break-words sm:table-cell">
                        <span className="flex flex-col items-start gap-1">
                          <StatusLabel tone={st.tone} detail={dv.ps.detail} className="text-xs">{st.label}</StatusLabel>
                          {/* Recommended actions are for the people who can act on them, not client logins. */}
                          {editable[r.clientId] && dv.action.kind !== "set_budget" && actionCell(r, dv, detailId, open)}
                        </span>
                      </td>
                    </tr>
                    {/* The budget record an issue linked to opens expanded under its row. */}
                    {open && (
                      <tr id={detailId} className="bg-surface-2/40">
                        <td colSpan={5} className="px-3 pt-1 pb-4 sm:px-5">
                          <RowDetails row={r} dv={dv} inClient accountNames={accountNames} onHide={() => { toggleRow(r.key); document.getElementById(`budget-row-${domId(r.key)}`)?.focus(); }} />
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
                      : campaignBudgets.filter((c) => (r.accountIds ?? []).includes(c.accountId)).map((c) => (
                          <SubRow key={c.key} label={c.name} depth={1} budgetMinor={c.budgetMinor} spendMinor={c.spendMinor} elapsedFraction={c.elapsedFraction} remainingDays={r.remainingDays} money={money(r)} campaign />
                        ))}
                  </Fragment>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-text-3">{rows.length === 0 ? `No budgets or ad spend for ${month.label}.` : "No clients match these filters."}</td>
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
          </ClientTable>
        ) : (
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm tabular max-lg:block">
            <colgroup className="max-lg:hidden">
              <col />
              <col className="hidden w-[11%] xl:table-column" />
              <col className="hidden w-[10%] xl:table-column" />
              <col className="w-[15%] xl:w-[11%]" />
              <col className="w-[11%] xl:w-[9%]" />
              <col className="w-[16%] xl:w-[13%]" />
              <col className="w-[20%] xl:w-[17%]" />
              <col className="w-11" />
            </colgroup>
            <thead className="max-lg:hidden">
              <tr>
                {header("client", "Client", "pl-5")}
                {header("platform", "Platform", "hidden xl:table-cell")}
                {header("budget", "Monthly budget", "hidden xl:table-cell")}
                {header("used", "Budget used")}
                {header("left", "Budget left")}
                {header("status", "Status")}
                {header("action", "Recommended action")}
                <th scope="col" className="lg:sticky lg:top-0 lg:z-10 lg:bg-surface lg:shadow-[inset_0_-1px_0_var(--border)]"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="max-lg:block max-lg:divide-y max-lg:divide-border">
              {visible.map((r, i) => {
                const dv = d(r);
                const left = budgetLeft(r);
                const open = openKeys.has(r.key);
                const detailId = `budget-detail-${domId(r.key)}`;
                const st = BUDGET_STATUS[dv.sk];
                // Rows that need attention get a severity edge (red: over budget; amber: pacing over or under).
                const edge = dv.sk === "over" ? "critical" : dv.sk === "pacing_over" || dv.sk === "pacing_under" ? "watch" : null;
                const line = i > 0 && "lg:border-t lg:border-border";
                return (
                  <Fragment key={r.key}>
                    <tr
                      id={`budget-row-${domId(r.key)}`}
                      tabIndex={r.key === focusRow ? -1 : undefined}
                      aria-current={r.key === marked ? "true" : undefined}
                      className={cn("scroll-mt-24 hover:bg-surface-2/60 focus:outline-none", open && "bg-surface-2/40", r.key === marked && "ui-selected", CARD_ROW, edge === "critical" && "max-lg:edge-critical", edge === "watch" && "max-lg:edge-watch")}
                    >
                      <td className={cn("py-2.5 pr-3 pl-3 align-middle lg:pl-5", line, CARD.client, edge === "critical" && "lg:edge-critical", edge === "watch" && "lg:edge-watch")}>
                        <Link {...loadOnHover} href={`/clients/${r.clientId}?tab=budgets`} className="block truncate font-semibold text-text hover:underline max-lg:text-[15px]" title={r.clientName}>{r.clientName}</Link>
                        {/* Narrower screens have no Platform column. */}
                        <span className="block truncate text-xs text-text-3 xl:hidden">{platformText(r)}</span>
                      </td>
                      <td className={cn("hidden px-3 py-2.5 break-words text-text-2 xl:table-cell", line)}>{platformText(r)}</td>
                      <td className={cn("hidden px-3 py-2.5 text-right whitespace-nowrap xl:table-cell", line)}>
                        <BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} />
                      </td>
                      <td className={cn("px-3 py-2.5 text-right whitespace-nowrap max-lg:hidden", line)}>
                        <UsedCell row={r} sk={dv.sk} />
                        {/* lg: no Monthly budget column; the budget (still editable) under what has been spent. */}
                        <span className="mt-1 block text-xs text-text-3 xl:hidden">{r.budgetMinor !== null && "of "}<BudgetCell row={r} month={month.key} canEdit={!!editable[r.clientId]} onSaved={onSaved} /></span>
                      </td>
                      <td className={cn("px-3 py-2.5 text-right font-semibold whitespace-nowrap max-lg:hidden", line, left !== null && left < 0 ? "text-critical-ink" : "text-text")}>
                        {left === null ? <span className="font-normal text-text-3">—</span> : formatSignedMoney(left, money(r))}
                      </td>
                      <td className={cn("px-3 py-2.5 align-middle", line, CARD.status)}>
                        <StatusLabel tone={st.tone} detail={dv.ps.detail} className="text-[13px] whitespace-normal [&>span]:whitespace-normal">{st.label}</StatusLabel>
                      </td>
                      <td className={cn("px-3 py-2.5 align-middle", line, CARD.action)}>{actionCell(r, dv, detailId, open)}</td>
                      <td className={cn("py-1 pr-1 text-right align-middle", line, CARD.toggle)}>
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
                    </tr>
                    <tr id={detailId} hidden={!open} className="bg-surface-2/40 max-lg:[&:not([hidden])]:block">
                      <td colSpan={8} className="px-3 pt-1 pb-4 max-lg:block lg:px-5">
                        {open && <RowDetails row={r} dv={dv} accountNames={accountNames} accountSpend={accountSpend[r.key]} canEdit={!!editable[r.clientId]} month={month.key} onSaved={onSaved} onHide={() => { toggleRow(r.key); document.getElementById(`${detailId}-toggle`)?.focus(); }} />}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
              {visible.length === 0 && (
                <tr className="max-lg:block">
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-text-3 max-lg:block">{rows.length === 0 ? `No budgets or ad spend for ${month.label}.` : "No clients match these filters."}</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      {/* Said once for the page, not in every row's details. */}
      {!single && <p className="type-small text-text-3">Guidance only: Marketing Nexus doesn&apos;t change your ad accounts. Daily targets are total spend across each budget&apos;s accounts, not a platform daily budget.</p>}
    </div>
  );
}

/** The client Budgets tab's table (unchanged layout). */
function ClientTable({ children }: { children: ReactNode }) {
  return (
    <table className="w-full table-fixed text-[13px] tabular sm:text-sm">
      <colgroup>
        <col />
        <col className="w-[22%] sm:w-[13%]" />
        <col className="w-[20%] sm:w-[13%]" />
        <col className="w-[20%] sm:w-[12%]" />
        <col className="hidden w-[24%] sm:table-column" />
      </colgroup>
      {children}
    </table>
  );
}

/**
 * Below lg, each agency row is a card: phones (two lines) client and platform, then status and action;
 * small tablets (one line) client and platform, status, action. The details button sits at the side.
 */
const CARD_ROW = "max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_2.75rem] max-lg:items-center sm:max-lg:grid-cols-[minmax(0,1fr)_9.5rem_minmax(0,13rem)_2.75rem]";
const CARD = {
  client: "max-lg:col-span-2 max-lg:pb-0.5 sm:max-lg:col-span-1 sm:max-lg:pb-2.5",
  status: "max-lg:flex max-lg:min-h-11 max-lg:items-center max-lg:col-start-1 max-lg:row-start-2 max-lg:py-0 max-lg:pl-3 sm:max-lg:col-start-2 sm:max-lg:row-start-1 sm:max-lg:py-2.5",
  action: "max-lg:flex max-lg:min-h-11 max-lg:items-center max-lg:col-start-2 max-lg:row-start-2 max-lg:py-0 max-lg:pl-1 sm:max-lg:col-start-3 sm:max-lg:row-start-1",
  toggle: "max-lg:col-start-3 max-lg:row-span-2 max-lg:row-start-1 sm:max-lg:col-start-4 sm:max-lg:row-span-1",
};

/** Spent so far, the data warning if any, and the progress bar (spend against budget, with a tick where spend should be today). */
function UsedCell({ row: r, sk }: { row: SimpleRow; sk: BudgetStatusKey }) {
  return (
    <>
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
      <MiniPace budgetMinor={r.budgetMinor} spendMinor={r.spendMinor} elapsedFraction={r.elapsedFraction} tone={TONE_OF[sk]} />
    </>
  );
}

/** Bar colour for a status (status words always sit beside it). */
const TONE_OF: Record<BudgetStatusKey, SimpleTone> = { over: "red", pacing_over: "amber", pacing_under: "amber", on_track: "green", no_budget: "gray", unavailable: "gray" };

/** The action in words: "Target $302/day" with "in total spending" after it (wrapping under on narrow columns). Never truncated. */
function ActionText({ action: a }: { action: BudgetAction }) {
  const ink = a.kind === "pause" ? "text-critical-ink" : a.kind === "set_budget" ? "text-brand-text" : a.kind === "no_change" ? "text-text-2" : "text-text";
  if (a.kind === "target") {
    const [lead, rest] = a.label.split(/(?<=\/day) /);
    return (
      <span className="text-[13px] leading-snug">
        <span className="font-semibold text-text">{lead}</span> <span className="block text-text-2">{rest}</span>
      </span>
    );
  }
  return <span className={cn("text-[13px] leading-snug", a.kind === "no_change" ? "font-normal" : "font-semibold", ink)}>{a.label}</span>;
}

/**
 * A budget record's details: the recommended action and why, the six key
 * figures (actual, then forecast, with the target per day prominent when
 * spending should change), a bar of actual against projected spend, daily
 * spend and days left, the account breakdown, how the target is calculated,
 * and the budget controls. Every figure comes from the pacing engine and the
 * daily-budget recommendation.
 */
function RowDetails({
  row: r,
  dv,
  onHide,
  inClient = false,
  accountNames = {},
  accountSpend,
  canEdit = false,
  month,
  onSaved,
}: {
  row: SimpleRow;
  dv: Derived;
  onHide: () => void;
  /** On the client's own Budgets tab: no link back to it, no budget control (it is in the row). */
  inClient?: boolean;
  accountNames?: Record<string, string>;
  accountSpend?: AccountSpend[string];
  canEdit?: boolean;
  month?: string;
  onSaved?: (key: string, amountMinor: number, created: boolean) => void;
}) {
  const m = money(r);
  const { ps, adj, action } = dv;
  const st = BUDGET_STATUS[dv.sk];
  const v = r.projectedVarianceMinor ?? null;
  // Forecast = budget + forecast difference (the engine's projected spend, restated).
  const forecast = r.budgetMinor !== null && v !== null ? r.budgetMinor + v : null;
  const ended = adj.kind.startsWith("ENDED");
  // The per-day figure is shown as the target only when it is the recommendation (or the budget is used up).
  const target = action.kind === "target" ? action.targetDailyMinor : action.kind === "pause" && adj.neededDailyMinor === 0 ? 0 : null;
  const accounts = r.accountIds?.length ?? 0;
  const facts: [string, ReactNode][] = [
    ["Actual daily spend", r.recentDailySpendMinor === null ? "—" : <>{m(r.recentDailySpendMinor)}/day <span className="text-xs font-normal text-text-3">last 7 days</span></>],
  ];
  if (!ended && r.remainingDays !== null) facts.push(["Days left", `${r.remainingDays} incl. today`]);
  if (!ended && r.daily?.minor != null) facts.push(["Current daily budget", m(r.daily.minor)]);
  // Shown only when the recommendation engine itself recommends a daily budget setting.
  if (!ended && adj.recommendedDailyMinor !== null && action.kind !== "pause") facts.push(["Recommended daily budget", m(adj.recommendedDailyMinor)]);

  const recent = r.spendToDateMinor !== null && r.spendMinor !== null ? r.spendToDateMinor - r.spendMinor : 0;
  const calc: ReactNode[] = [];
  if (!ended && adj.remainingMinor !== null && r.budgetMinor !== null && r.spendToDateMinor !== null) {
    calc.push(<>{recent > 0 ? "Left after today's spend so far" : "Remaining budget"}: {m(r.budgetMinor)} − {m(r.spendToDateMinor)} = {formatSignedMoney(adj.remainingMinor, m)}</>);
  }
  if (action.kind === "target" && adj.remainingMinor !== null && r.remainingDays) {
    calc.push(<>Target per day: {m(adj.remainingMinor)} ÷ {r.remainingDays} days left = {m(action.targetDailyMinor!)}/day{accounts > 1 ? `, across ${accounts === 2 ? "both" : `all ${accounts}`} accounts` : ""}</>);
    if (r.recentDailySpendMinor) {
      const pct = Math.round(((action.targetDailyMinor! - r.recentDailySpendMinor) / r.recentDailySpendMinor) * 100);
      calc.push(<>Compared with actual daily spend: {pct > 0 ? "+" : ""}{pct}%{Math.abs(pct) > FEASIBLE_PCT ? ". That's a very large change; check the budget is still right before changing spend." : ""}</>);
    }
  }
  if (forecast !== null && !ended) calc.push(<>Expected month-end spend is the pacing forecast ({m(forecast)}, an estimate).</>);
  if (!ended && r.daily && r.daily.minor === null && r.daily.note) calc.push(<>Current daily budget: unavailable. {r.daily.note}</>);
  for (const n of [adj.note, r.warning]) if (n && n !== r.daily?.note) calc.push(<>{n}</>);

  const breakdown = r.parts?.length ? (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface type-small">
      {r.parts.map((p) => {
        const pl = p.budgetMinor !== null && p.spendMinor !== null ? p.budgetMinor - p.spendMinor : null;
        return (
          <li key={p.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-1.5">
            <span className="min-w-0 break-words text-text">{p.label}<span className="text-text-3"> · {p.level === "CAMPAIGNS" ? "Campaign budget" : p.level === "UNBUDGETED" ? "No budget" : platformSortLabel(p.platforms, PLATFORM_LABEL)}</span></span>
            <span className="tabular text-text-2">
              {p.spendMinor === null ? "—" : m(p.spendMinor)} spent{p.budgetMinor !== null && <> of {m(p.budgetMinor)} · {pl === null ? "—" : <span className={cn(pl < 0 && "text-critical-ink")}>{formatSignedMoney(pl, m)} left</span>}</>}
            </span>
          </li>
        );
      })}
    </ul>
  ) : accountSpend && accountSpend.length > 1 ? (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface type-small">
      {accountSpend.map((a) => (
        <li key={a.accountId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-1.5">
          <span className="min-w-0 break-words text-text">{accountNames[a.accountId] ?? "Account"}<span className="text-text-3"> · {PLATFORM_LABEL[a.platform]}</span></span>
          <span className="tabular text-text-2">{a.spendMinor === null ? "—" : m(a.spendMinor)} spent</span>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <div className="flex flex-col gap-3 pt-2">
      <StatusSentence tone={st.tone} detail={ps.detail} sentence={budgetSentence(ps, { budgetMinor: r.budgetMinor, spendMinor: r.spendMinor, projectedVarianceMinor: ended ? null : v, neededDailyMinor: null }, m)} />
      <p className="type-body text-text">
        <span className="font-semibold">{action.label}.</span> <span className="text-text-2">{action.reason}</span>
        {dv.conflict && <span className="mt-0.5 block type-small text-text-3">{dv.conflict}</span>}
      </p>
      <BudgetFacts
        size="compact"
        money={m}
        budgetMinor={r.budgetMinor}
        spentMinor={r.spendMinor}
        projectedMinor={ended ? null : forecast}
        varianceMinor={ended ? null : v}
        neededDailyMinor={target}
        neededLabel="Target per day"
        neededInfo="Remaining budget divided by the days left: total spend per day across every account in this budget. Not a platform daily budget setting."
        status={ps}
        spentNote={r.asOf ? `Through ${formatDate(r.asOf, { month: "short", day: "numeric" })}` : undefined}
      />
      {r.budgetMinor !== null && r.budgetMinor > 0 && r.spendMinor !== null && (
        <ForecastBar currency={r.currency} budgetMinor={r.budgetMinor} spentMinor={r.spendMinor} projectedMinor={ended ? null : forecast} elapsedFraction={r.elapsedFraction} />
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 type-small">
        {facts.map(([k, val]) => (
          <div key={k} className="flex min-w-0 gap-1.5">
            <dt className="text-text-2">{k}:</dt>
            <dd className="font-medium text-text tabular">{val}</dd>
          </div>
        ))}
      </dl>
      {breakdown && (
        <section aria-label="Account breakdown" className="flex flex-col gap-1.5">
          <h4 className="type-th">{r.parts?.length ? "Budgets in this total" : "Accounts in this budget"}</h4>
          {breakdown}
          {!r.parts?.length && <p className="text-xs text-text-3">One combined budget: the target per day is the total across these accounts.</p>}
        </section>
      )}
      {calc.length > 0 && (
        <section aria-label="How this is calculated" className="flex flex-col gap-1">
          <h4 className="type-th">How this is calculated</h4>
          <ul className="flex list-disc flex-col gap-0.5 pl-5 text-xs text-text-2 tabular">
            {calc.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-small">
        {!inClient && month && onSaved && (
          <span className="inline-flex min-h-11 items-center gap-1.5 md:min-h-0">
            <span className="text-text-2">Monthly budget:</span>
            <BudgetCell row={r} month={month} canEdit={canEdit} onSaved={onSaved} />
          </span>
        )}
        <Link href={`/clients/${r.clientId}/budgets`} className="inline-flex min-h-11 items-center font-medium text-brand-text hover:underline md:min-h-6">Budget details</Link>
        {!inClient && <Link href={`/clients/${r.clientId}?tab=budgets`} className="inline-flex min-h-11 items-center font-medium text-brand-text hover:underline md:min-h-6">Budget history</Link>}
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
  const st = BUDGET_STATUS[budgetStatusKey(ps.status)];
  const left = budgetMinor !== null && spendMinor !== null ? budgetMinor - spendMinor : null;
  return (
    <tr className={cn(campaign && "text-[13px]")}>
      <td className="py-2 pl-3 pr-1.5 sm:pl-5 sm:pr-3">
        <span className={cn("flex min-w-0 items-center gap-2", depth === 1 ? "pl-1 sm:pl-6" : "pl-3 sm:pl-12")}>
          <span aria-hidden className="text-text-3">↳</span>
          <span className="min-w-0">
            <span className={cn("block break-words sm:truncate", campaign ? "text-text-2" : "text-text")} title={label}>{campaign && <span className="text-text-3">Campaign · </span>}{label}</span>
            {budgetMinor !== null && <span className="block sm:hidden"><StatusLabel tone={st.tone} detail={ps.detail} className="text-xs whitespace-normal [&>span]:whitespace-normal">{st.label}</StatusLabel></span>}
          </span>
        </span>
      </td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{budgetMinor === null ? <span className="text-xs text-text-3" title="No budget set for this platform; it's paced only as part of the combined budget.">Not set</span> : m(budgetMinor)}</td>
      <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-3">{spendMinor === null ? <span className="text-text-3" title="No spend data">—</span> : m(spendMinor)}</td>
      <td className={cn("py-2 pl-1.5 pr-3 text-right whitespace-nowrap sm:px-3", left !== null && left < 0 ? "text-critical-ink" : "text-text-2")}>{left === null ? <span className="text-text-3">—</span> : formatSignedMoney(left, m)}</td>
      <td className="hidden py-2 pr-5 pl-3 whitespace-nowrap sm:table-cell">{budgetMinor !== null && <StatusLabel tone={st.tone} detail={ps.detail} className="text-xs">{st.label}</StatusLabel>}</td>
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

/** The client Budgets tab's action details on hover or keyboard focus (as before): the recommendation and the figures behind it. */
function AdjustmentDetails({ row, adj, action }: { row: SimpleRow; adj: Adjustment; action: BudgetAction }) {
  const m = money(row);
  const recent = row.spendToDateMinor !== null && row.spendMinor !== null ? row.spendToDateMinor - row.spendMinor : 0;
  const ended = adj.kind.startsWith("ENDED");
  return (
    <span className="flex flex-col gap-0.5">
      <strong className="font-semibold">{action.label}</strong>
      <span>{action.reason}</span>
      {!ended && <span>Current daily budget: {row.daily?.minor != null ? m(row.daily.minor) : "unavailable"}</span>}
      {!ended && adj.recommendedDailyMinor !== null && action.kind !== "pause" && <span>Recommended daily budget: {m(adj.recommendedDailyMinor)}</span>}
      {!ended && row.recentDailySpendMinor !== null && <span>Actual daily spend (last 7 days): {m(row.recentDailySpendMinor)}</span>}
      {action.kind === "target" && <span>Target per day (total): {m(action.targetDailyMinor!)}</span>}
      {!ended && adj.pct !== null && Math.abs(adj.pct) > FEASIBLE_PCT && <span className="font-medium">That&apos;s a very large change from recent spend. Check the budget is still right before changing spend.</span>}
      {adj.remainingMinor !== null && <span>Remaining monthly budget: {formatSignedMoney(adj.remainingMinor, m)}</span>}
      {!ended && row.remainingDays !== null && <span>Days remaining: {row.remainingDays} (incl. today)</span>}
      {!ended && recent > 0 && <span className="opacity-80">Includes {m(recent)} spent since the last complete day.</span>}
      {adj.note && <span className="opacity-80">{adj.note}</span>}
      {row.warning && <span className="opacity-80">{row.warning}</span>}
    </span>
  );
}
