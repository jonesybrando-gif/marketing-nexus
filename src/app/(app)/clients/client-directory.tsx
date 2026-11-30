"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, LayoutGrid, List, Search } from "lucide-react";
import { loadOnHover } from "@/lib/link-hover";
import { cn } from "@/components/ui/cn";
import { CLIENTS_VIEW_COOKIE, type DirectoryLayout } from "@/lib/client-directory";
import { formatMoney } from "@/lib/money";
import type { BudgetState } from "@/lib/budget-status";
import type { PlatformKey } from "@/lib/platforms";
import { StatusLabel } from "@/components/ui/status-label";
import { Select } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { FilterDrawer } from "@/components/ui/filter-drawer";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_RANK, CLIENT_STATUS_TONE, type ClientStatus } from "@/lib/client-status";
import { parseDirectoryFilter, type BudgetFilter, type StatusFilter } from "@/lib/client-directory";
import { PlatformIcons } from "@/components/platform-badge";
import { RowChevron } from "@/components/ui/table";
import { needsAdjustment, type PlainStatus } from "@/lib/pacing/plain-status";

export interface DirectoryClient {
  id: string;
  name: string;
  /** Logo URL (cached image route), or null when the client has no logo. */
  logo: string | null;
  platforms: PlatformKey[];
  currency: string;
  manager: string | null;
  /** Month to date, from the budget lines that have data. Null when the client has no budget. */
  spendMinor: number | null;
  budgetMinor: number | null;
  expectedMinor: number | null;
  projectedVarianceMinor: number | null;
  requiredDailyMinor: number | null;
  state: BudgetState;
  alerts: number;
  criticalAlerts: number;
  /** Why the client needs attention (same rule as Home), most important first. Empty = all clear. */
  attention: string[];
  attentionTier: "critical" | "watch" | null;
  /** Overall status (lib/client-status, same rule as Home) and its most important issue. */
  status: ClientStatus;
  issue: string | null;
  /** This month's budget in plain words (lib/pacing/plain-status, same rule as the client's Budgets page). Kept apart from the client status. */
  budgetStatus: PlainStatus;
}

type SortKey = "name" | "spend" | "used" | "alerts" | "priority";

const OVER: BudgetState[] = ["OVERSPENDING", "SLIGHTLY_OVER"];
const UNDER: BudgetState[] = ["UNDERSPENDING", "SLIGHTLY_UNDER"];

/** Quick filters by overall status. "Data unavailable" appears only when a client has it. */
const STATUS_FILTERS: { key: StatusFilter; label: string; test: (c: DirectoryClient) => boolean }[] = [
  { key: "all", label: "All clients", test: () => true },
  { key: "attention", label: CLIENT_STATUS_LABEL.attention, test: (c) => c.status === "attention" },
  { key: "on_track", label: CLIENT_STATUS_LABEL.on_track, test: (c) => c.status === "on_track" },
  { key: "setup", label: CLIENT_STATUS_LABEL.setup, test: (c) => c.status === "setup" },
  { key: "unavailable", label: CLIENT_STATUS_LABEL.unavailable, test: (c) => c.status === "unavailable" },
];
/** The budget filters from before, kept as a secondary filter. */
const BUDGET_FILTERS: { key: BudgetFilter; label: string; test: (c: DirectoryClient) => boolean }[] = [
  { key: "", label: "All budgets", test: () => true },
  { key: "over", label: "Over budget", test: (c) => OVER.includes(c.state) },
  { key: "under", label: "Under budget", test: (c) => UNDER.includes(c.state) },
  { key: "nobudget", label: "No budget", test: (c) => c.state === "NO_BUDGET" || c.state === "NOT_CONNECTED" },
];

const usedPct = (c: DirectoryClient) => (c.budgetMinor && c.spendMinor !== null ? (c.spendMinor / c.budgetMinor) * 100 : null);
const money = (n: number | null, currency: string) => (n === null ? "—" : formatMoney(n, currency, { whole: true }));

/** Spend so far against the month's budget, with a tick where spend should be today. */
function PaceBar({ c }: { c: DirectoryClient }) {
  const used = usedPct(c);
  if (used === null) return <div className="h-1.5 rounded-full bg-track/60" aria-hidden />;
  const expected = c.budgetMinor && c.expectedMinor !== null ? (c.expectedMinor / c.budgetMinor) * 100 : null;
  // Same colour as the budget status beside it.
  const tone = c.budgetStatus.tone;
  const fill = tone === "attention" ? "bg-critical" : tone === "warning" ? "bg-dot-watch" : tone === "ok" ? "bg-good" : "bg-text-3";
  return (
    <div className="relative h-1.5 rounded-full bg-track" aria-hidden>
      <div className={cn("h-full rounded-full", fill)} style={{ width: `${Math.min(100, used)}%` }} />
      {expected !== null && <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-text" style={{ left: `calc(${Math.min(100, expected)}% - 1px)` }} />}
    </div>
  );
}

function Logo({ c, size }: { c: DirectoryClient; size: "sm" | "md" }) {
  const box = size === "md" ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs";
  if (c.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c.logo} alt="" loading="lazy" decoding="async" className={cn("shrink-0 rounded-lg border border-border bg-surface object-contain p-1", box)} />;
  }
  // Letters and digits only, so "HPOG (Hyperbaric…)" gives "HH", not "H(".
  const initials = c.name.replace(/^(dr\.?\s+)/i, "").replace(/\([^)]*\)/g, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
  return <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-lg bg-surface-2 font-semibold text-text-2 ring-1 ring-inset ring-border", box)}>{initials}</span>;
}

function AlertBadge({ c }: { c: DirectoryClient }) {
  if (!c.alerts) return null;
  const crit = c.criticalAlerts > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular", crit ? "bg-critical-bg text-critical-ink" : "bg-warning-bg text-warning-ink")}>
      <AlertTriangle className="h-3 w-3" aria-hidden />
      {c.alerts}
      <span className="sr-only"> open alert{c.alerts === 1 ? "" : "s"}{crit ? `, ${c.criticalAlerts} critical` : ""}</span>
    </span>
  );
}

/** Status in words with its icon; the precise reasons on hover. */
function Status({ c, className }: { c: DirectoryClient; className?: string }) {
  // Watch-level attention (an underspend, a slow drift) is amber; critical is red.
  const tone = c.status === "attention" && c.attentionTier === "watch" ? "warning" : CLIENT_STATUS_TONE[c.status];
  return <StatusLabel tone={tone} detail={c.attention.length > 1 ? c.attention.join(" · ") : undefined} className={cn("text-[13px]", className)}>{CLIENT_STATUS_LABEL[c.status]}</StatusLabel>;
}

/** This month's budget status in words (kept apart from the client's overall status). */
function BudgetWords({ c, className }: { c: DirectoryClient; className?: string }) {
  return <StatusLabel tone={c.budgetStatus.tone} detail={c.budgetStatus.detail} className={cn("text-xs font-normal", className)}>{c.budgetStatus.label}</StatusLabel>;
}

/** The most important current issue, or a dash. */
function Issue({ c, className }: { c: DirectoryClient; className?: string }) {
  if (!c.issue) return <span className={cn("text-xs text-text-3", className)}>—</span>;
  return (
    <span className={cn("block truncate text-xs", c.attentionTier === "critical" ? "font-medium text-critical-ink" : c.status === "attention" ? "font-medium text-warning-ink" : "text-text-2", className)} title={c.attention.length ? c.attention.join(" · ") : c.issue}>
      {c.issue}{c.attention.length > 1 ? ` · +${c.attention.length - 1}` : ""}
    </span>
  );
}

/**
 * The Clients page: find a client and see its status. A table by default
 * (status, top issue, manager, platforms, spend and budget used), or the card
 * view; the chosen layout is remembered in a cookie. Quick filters by status,
 * the older budget filters in a select, sorting on the table headers.
 */
export function ClientDirectory({ clients, initialLayout, initialFilter, actions }: { clients: DirectoryClient[]; initialLayout: DirectoryLayout; initialFilter?: string; actions?: React.ReactNode }) {
  const initial = parseDirectoryFilter(initialFilter);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<StatusFilter>(initial.status);
  const [budget, setBudget] = useState<BudgetFilter>(initial.budget);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "name", desc: false });
  const [layout, setLayout] = useState<DirectoryLayout>(initialLayout);
  // Phones: compact rows by default; the full table is one tap away (not remembered).
  const [fullTable, setFullTable] = useState(false);

  const counts = useMemo(() => Object.fromEntries(STATUS_FILTERS.map((f) => [f.key, clients.filter(f.test).length])) as Record<StatusFilter, number>, [clients]);
  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    const test = STATUS_FILTERS.find((f) => f.key === filter)!.test;
    const budgetTest = BUDGET_FILTERS.find((f) => f.key === budget)!.test;
    const list = clients.filter((c) => test(c) && budgetTest(c) && (!needle || c.name.toLocaleLowerCase().includes(needle)));
    const val = (c: DirectoryClient): number | string =>
      sort.key === "name" ? c.name.toLocaleLowerCase()
      : sort.key === "spend" ? c.spendMinor ?? -1
      : sort.key === "used" ? usedPct(c) ?? -1
      : sort.key === "priority" ? CLIENT_STATUS_RANK[c.status] * 10000 + (c.attentionTier === "critical" ? 2000 : c.attentionTier === "watch" ? 1000 : 0) + c.attention.length
      : c.criticalAlerts * 1000 + c.alerts;
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      const r = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return (sort.desc ? -r : r) || a.name.localeCompare(b.name);
    });
  }, [clients, q, filter, budget, sort]);

  const choose = (l: DirectoryLayout) => {
    setLayout(l);
    document.cookie = `${CLIENTS_VIEW_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  };
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" }));

  const SortHead = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th scope="col" aria-sort={sort.key === k ? (sort.desc ? "descending" : "ascending") : undefined} className={cn("px-3 py-2.5 font-semibold", className)}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex min-h-8 cursor-pointer items-center gap-1 hover:text-text">
        {children}
        {sort.key === k && (sort.desc ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search clients</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-3" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search clients..."
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-[15px] text-text placeholder:text-text-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:h-9 md:text-sm"
          />
        </label>
        {/* Secondary filter in the shared drawer (status chips below are the main filter). */}
        <FilterDrawer activeCount={budget ? 1 : 0} onReset={() => setBudget("")} className="max-sm:flex-1">
          <label className="flex flex-col gap-1.5">
            <span className="type-small font-medium text-text">Budget</span>
            <Select value={budget} onChange={(e) => setBudget(e.target.value as BudgetFilter)} className="h-11 md:h-9">
              {BUDGET_FILTERS.map((f) => <option key={f.key || "any"} value={f.key}>{f.label}</option>)}
            </Select>
          </label>
        </FilterDrawer>
        <div role="group" aria-label="Layout" className="inline-flex rounded-lg bg-track/50 p-0.5">
          {(["list", "grid"] as const).map((l) => {
            const Icon = l === "grid" ? LayoutGrid : List;
            return (
              <button
                key={l}
                type="button"
                aria-pressed={layout === l}
                aria-label={l === "grid" ? "Card view" : "List view"}
                title={l === "grid" ? "Card view" : "List view"}
                onClick={() => choose(l)}
                className={cn(
                  "inline-flex h-10 w-11 cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:h-8 md:w-9",
                  layout === l ? "bg-surface text-text shadow-sm" : "text-text-2 hover:text-text",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
              </button>
            );
          })}
        </div>
        {layout === "list" && (
          <button
            type="button"
            aria-pressed={fullTable}
            onClick={() => setFullTable((f) => !f)}
            className={buttonVariants({ variant: "outline", className: "h-10 md:hidden" })}
          >
            {fullTable ? "Compact" : "Full table"}
          </button>
        )}
        {actions && <div className="ml-auto">{actions}</div>}
      </div>

      <div role="group" aria-label="Filter clients by status" className="flex items-center gap-2 overflow-x-auto pb-0.5 max-sm:-mx-1 max-sm:px-1 sm:flex-wrap scroll-cue [--cue-bg:var(--background)]">
        {STATUS_FILTERS.filter((f) => f.key !== "unavailable" || counts.unavailable > 0).map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap",
              filter === f.key ? "border-text bg-text text-surface" : "border-border bg-surface text-text-2 hover:text-text",
            )}
          >
            {f.label}
            <span className={cn("tabular", filter === f.key ? "text-surface/70" : "text-text-3")}>{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface px-5 py-10 text-center text-sm text-text-3">{clients.length === 0 ? "No clients yet." : "No clients match"}</p>
      ) : layout === "grid" ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((c) => {
            return (
              <li key={c.id}>
                <Link
                  {...loadOnHover}
                  href={`/clients/${c.id}`}
                  className="group flex h-full flex-col gap-4 rounded-xl border border-border bg-surface p-4 transition hover:-translate-y-px hover:border-text-3/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  <div className="flex items-start gap-3">
                    <Logo c={c} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-text group-hover:text-brand-text">{c.name}</p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-text-3">
                        <PlatformIcons platforms={c.platforms} size="xs" />
                        {c.manager && <span className="truncate">{c.manager}</span>}
                      </div>
                    </div>
                    <AlertBadge c={c} />
                  </div>
                  <div className="-mt-2 flex min-w-0 flex-col gap-0.5">
                    <Status c={c} />
                    {c.issue && <Issue c={c} />}
                  </div>
                  <div className="mt-auto flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-semibold tabular">{money(c.spendMinor, c.currency)}</span>
                      <span className="text-xs text-text-3 tabular">{c.budgetMinor ? `of ${money(c.budgetMinor, c.currency)}` : ""}</span>
                    </div>
                    <PaceBar c={c} />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <BudgetWords c={c} />
                      {c.requiredDailyMinor !== null && needsAdjustment(c.budgetStatus.status) && c.budgetMinor ? (
                        c.requiredDailyMinor <= 0
                          ? <span className="font-medium text-critical-ink">Budget used up</span>
                          : <span className="shrink-0 text-text-3 tabular">Needed {money(c.requiredDailyMinor, c.currency)}/day</span>
                      ) : null}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          {/* Phones: one compact row per client (name, status and top issue, spend and budget status). */}
          {!fullTable && (
            <ul className="card-frame divide-y divide-border overflow-hidden md:hidden">
              {shown.map((c) => {
                const used = usedPct(c);
                return (
                  <li key={c.id}>
                    <Link {...loadOnHover} href={`/clients/${c.id}`} className="row-link flex min-h-11 items-start gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate type-card-title text-text">{c.name}</span>
                        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2"><Status c={c} className="text-xs" /></span>
                        {c.issue && c.status === "attention" && <Issue c={c} className="mt-0.5" />}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5 text-right tabular">
                        <span className="text-sm font-semibold">{money(c.spendMinor, c.currency)}</span>
                        <span className="text-xs text-text-3">{c.budgetMinor ? `of ${money(c.budgetMinor, c.currency)}${used === null ? "" : ` · ${Math.round(used)}%`}` : ""}</span>
                        <BudgetWords c={c} className="max-w-40" />
                      </span>
                      <RowChevron className="mt-1" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className={cn("card-frame relative", fullTable ? "max-md:overflow-x-auto" : "overflow-hidden max-md:hidden")}>
          <table className={cn("w-full table-fixed text-sm", fullTable && "max-md:min-w-[860px]")}>
            <colgroup>
              <col />
              <col className={cn("w-[18%] lg:w-[13%]", !fullTable && "hidden md:table-column")} />
              <col className={cn("w-[20%] xl:w-[17%]", !fullTable && "hidden lg:table-column")} />
              <col className={cn("w-[10%]", !fullTable && "hidden xl:table-column")} />
              <col className={cn("w-[9%] xl:w-[6%]", !fullTable && "hidden md:table-column")} />
              <col className="w-[30%] sm:w-[22%] md:w-[13%] xl:w-[10%]" />
              <col className={cn("w-[20%] xl:w-[18%]", !fullTable && "hidden md:table-column")} />
              <col className={cn("w-9", !fullTable && "hidden md:table-column")} />
            </colgroup>
            <thead className="border-b border-border text-left type-th">
              <tr>
                <SortHead k="name" className="pl-4 md:pl-5">Client</SortHead>
                <SortHead k="priority" className={cn(!fullTable && "hidden md:table-cell")}>Client status</SortHead>
                <th scope="col" className={cn("px-3 py-2.5 font-semibold", !fullTable && "hidden lg:table-cell")}>Top issue</th>
                <th scope="col" className={cn("px-3 py-2.5 font-semibold", !fullTable && "hidden xl:table-cell")}>Manager</th>
                <th scope="col" className={cn("px-3 py-2.5 font-semibold", !fullTable && "hidden md:table-cell")}>Platforms</th>
                <SortHead k="spend" className="pr-4 md:pr-3">Spent so far</SortHead>
                <SortHead k="used" className={cn(!fullTable && "hidden md:table-cell")}>Budget</SortHead>
                <th scope="col" className={cn(!fullTable && "hidden md:table-cell")}><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((c) => {
                const used = usedPct(c);
                return (
                  <tr key={c.id} className="group row-link relative">
                    <td className="py-3 pr-3 pl-4 md:pl-5">
                      <Link {...loadOnHover} href={`/clients/${c.id}`} className="flex min-h-11 items-center gap-3 text-text after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus-ring">
                        <Logo c={c} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate type-card-title">{c.name}</span>
                          {c.manager && <span className={cn("truncate text-xs font-normal text-text-3", fullTable ? "hidden" : "hidden md:block xl:hidden")}>{c.manager}</span>}
                        </span>
                      </Link>
                    </td>
                    <td className={cn("px-3 py-3", !fullTable && "hidden md:table-cell")}><Status c={c} /></td>
                    <td className={cn("px-3 py-3", !fullTable && "hidden lg:table-cell")}><Issue c={c} /></td>
                    <td className={cn("truncate px-3 py-3 text-xs text-text-2", !fullTable && "hidden xl:table-cell")}>{c.manager ?? <span className="text-text-3">—</span>}</td>
                    <td className={cn("px-3 py-3", !fullTable && "hidden md:table-cell")}><PlatformIcons platforms={c.platforms} size="xs" /></td>
                    <td className="py-3 pr-4 pl-3 tabular md:pr-3">
                      <span className="block font-medium">{money(c.spendMinor, c.currency)}</span>
                      <span className="mt-0.5 block truncate text-xs text-text-3">{c.budgetMinor ? `of ${money(c.budgetMinor, c.currency)}` : "No budget"}</span>
                    </td>
                    <td className={cn("py-3 pr-2 pl-3", !fullTable && "hidden md:table-cell")}>
                      <BudgetWords c={c} />
                      <div className="mt-1.5" title={used === null ? undefined : `${Math.round(used)}% of the budget used`}><PaceBar c={c} /></div>
                    </td>
                    <td className={cn("py-3 pr-3", !fullTable && "hidden md:table-cell")}><RowChevron /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
