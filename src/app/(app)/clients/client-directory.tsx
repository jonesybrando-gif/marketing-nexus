"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, LayoutGrid, List, Search } from "lucide-react";
import { loadOnHover } from "@/lib/link-hover";
import { cn } from "@/components/ui/cn";
import { CLIENTS_VIEW_COOKIE, type DirectoryLayout, type StatusFilter } from "@/lib/client-directory";
import type { PlatformKey } from "@/lib/platforms";
import { StatusLabel } from "@/components/ui/status-label";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_RANK, CLIENT_STATUS_TONE, type ClientStatus } from "@/lib/client-status";
import { directorySearch, effectiveSort, hasDirectoryState, lastStateKey, parseDirectoryQuery, type DirectorySort, type DirectorySortKey } from "@/lib/list-context";
import { useScrollMemory } from "@/components/list-context";
import { PlatformIcons } from "@/components/platform-badge";
import { RowChevron } from "@/components/ui/table";

/** One issue under Needs attention: its words and the place that fixes it (lib/issue-links). */
export interface DirectoryIssue {
  label: string;
  href: string;
  tone: "critical" | "warning" | "info";
}

export interface DirectoryClient {
  id: string;
  name: string;
  /** Logo URL (cached image route), or null when the client has no logo. */
  logo: string | null;
  platforms: PlatformKey[];
  manager: string | null;
  alerts: number;
  criticalAlerts: number;
  attentionTier: "critical" | "watch" | null;
  /** Overall status (lib/client-status, same rule as Home). */
  status: ClientStatus;
  /** Every issue, most important first, each a link to its record (lib/client-issues). Empty = nothing to fix. */
  issues: DirectoryIssue[];
}

/** Status tabs. "Data unavailable" appears only when a client has it. */
const STATUS_FILTERS: { key: StatusFilter; label: string; test: (c: DirectoryClient) => boolean }[] = [
  { key: "all", label: "All clients", test: () => true },
  { key: "attention", label: CLIENT_STATUS_LABEL.attention, test: (c) => c.status === "attention" },
  { key: "on_track", label: CLIENT_STATUS_LABEL.on_track, test: (c) => c.status === "on_track" },
  { key: "setup", label: CLIENT_STATUS_LABEL.setup, test: (c) => c.status === "setup" },
  { key: "unavailable", label: CLIENT_STATUS_LABEL.unavailable, test: (c) => c.status === "unavailable" },
];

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

/** Status in words with its icon. */
function Status({ c, className }: { c: DirectoryClient; className?: string }) {
  // Watch-level attention (an underspend, a slow drift) is amber; critical is red.
  const tone = c.status === "attention" && c.attentionTier === "watch" ? "warning" : CLIENT_STATUS_TONE[c.status];
  return <StatusLabel tone={tone} className={cn("text-[13px]", className)}>{CLIENT_STATUS_LABEL[c.status]}</StatusLabel>;
}

const ISSUE_INK: Record<DirectoryIssue["tone"], string> = { critical: "text-critical-ink", warning: "text-warning-ink", info: "text-text-2" };

/**
 * The client's issues as short bullets; each one is a link to the record
 * that fixes it. They sit above the row's own link (z-10), so the row still
 * opens the client and each issue opens its own place.
 */
function Issues({ c, className }: { c: DirectoryClient; className?: string }) {
  if (!c.issues.length) return <span className={cn("text-xs text-text-3", className)}>—</span>;
  return (
    <ul aria-label={`${c.name} issues`} className={cn("flex min-w-0 list-disc flex-col gap-0.5 pl-4 marker:text-text-3", className)}>
      {c.issues.map((i) => (
        <li key={`${i.href}|${i.label}`} className="min-w-0">
          <Link
            href={i.href}
            className={cn(
              "relative z-10 inline-flex max-w-full items-center rounded-sm text-[13px] font-medium underline-offset-2 decoration-1 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring max-md:min-h-11 md:min-h-6",
              ISSUE_INK[i.tone],
            )}
          >
            <span className="truncate">{i.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The Clients page: find a client, see its status and what needs fixing. A
 * table by default (Client, Status, Needs attention) or the card view; the
 * chosen layout is remembered in a cookie. Search, status tab and sort are in
 * the URL, and the scroll position is kept per URL, so Back and links back
 * to Clients return to the same place.
 */
export function ClientDirectory({ clients, initialLayout, initialQuery, actions }: { clients: DirectoryClient[]; initialLayout: DirectoryLayout; /** The page's query string (search, status tab, sort, and old ?filter= values). */ initialQuery: Record<string, string | undefined>; actions?: React.ReactNode }) {
  const pathname = usePathname() ?? "/clients";
  const initial = useMemo(() => parseDirectoryQuery(initialQuery), [initialQuery]);
  const [q, setQ] = useState(initial.q);
  const [filter, setFilter] = useState<StatusFilter>(initial.status);
  const [sort, setSort] = useState<DirectorySort>(initial.sort);
  // Needs attention lists the most urgent clients first (it replaces Home's Today's priorities),
  // until someone picks a sort themselves.
  const [sortChosen, setSortChosen] = useState(!!initialQuery.sort);
  const [layout, setLayout] = useState<DirectoryLayout>(initialLayout);
  // Ready once any remembered state has been applied, so the scroll is restored for the right list.
  const [ready, setReady] = useState(false);

  // On arrival the address bar is the truth (Back can reuse props rendered for another query); a bare
  // /clients (an in-app link back, or the nav) returns to the last search, tab and sort of this visit.
  useEffect(() => {
    const apply = (search: string) => {
      const s = parseDirectoryQuery(new URLSearchParams(search));
      setQ(s.q);
      setFilter(s.status);
      setSort(s.sort);
      setSortChosen(new URLSearchParams(search).has("sort"));
    };
    if (hasDirectoryState(window.location.search)) apply(window.location.search);
    else {
      try {
        const last = window.sessionStorage.getItem(lastStateKey(pathname));
        if (last && hasDirectoryState(last)) apply(last);
      } catch {
        // No storage: the URL alone keeps the state.
      }
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The state in the URL (replaceState: no server round trip, no new history entry per keystroke).
  const search = directorySearch({ q, status: filter, sort });
  useEffect(() => {
    if (!ready) return;
    const keep = new URLSearchParams(window.location.search);
    const next = directorySearch({ q, status: filter, sort }, keep);
    if (next !== keep.toString()) window.history.replaceState(null, "", next ? `${pathname}?${next}` : pathname);
    try {
      window.sessionStorage.setItem(lastStateKey(pathname), search);
    } catch {
      // ignore
    }
  }, [ready, q, filter, sort, search, pathname]);
  useScrollMemory(pathname, search, ready);

  const effSort = effectiveSort(filter, sort, sortChosen);
  const counts = useMemo(() => Object.fromEntries(STATUS_FILTERS.map((f) => [f.key, clients.filter(f.test).length])) as Record<StatusFilter, number>, [clients]);
  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    const test = (STATUS_FILTERS.find((f) => f.key === filter) ?? STATUS_FILTERS[0]).test;
    const list = clients.filter((c) => test(c) && (!needle || c.name.toLocaleLowerCase().includes(needle)));
    const val = (c: DirectoryClient): number | string =>
      effSort.key === "name" ? c.name.toLocaleLowerCase() : CLIENT_STATUS_RANK[c.status] * 10000 + (c.attentionTier === "critical" ? 2000 : c.attentionTier === "watch" ? 1000 : 0) + c.issues.length;
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      const r = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return (effSort.desc ? -r : r) || a.name.localeCompare(b.name);
    });
  }, [clients, q, filter, effSort.key, effSort.desc]);

  const choose = (l: DirectoryLayout) => {
    setLayout(l);
    document.cookie = `${CLIENTS_VIEW_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  };
  const sortBy = (key: DirectorySortKey) => {
    const s = effSort;
    setSortChosen(true);
    setSort(s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" });
  };

  const SortHead = ({ k, children, className }: { k: DirectorySortKey; children: React.ReactNode; className?: string }) => (
    <th scope="col" aria-sort={effSort.key === k ? (effSort.desc ? "descending" : "ascending") : undefined} className={cn("px-3 py-2.5 font-semibold", className)}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-sm hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
        {children}
        {effSort.key === k && (effSort.desc ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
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
                  "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:h-8 md:w-9",
                  layout === l ? "bg-surface text-text shadow-sm" : "text-text-2 hover:text-text",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
              </button>
            );
          })}
        </div>
        {actions && <div className="ml-auto">{actions}</div>}
      </div>

      <div role="group" aria-label="Filter clients by status" className="flex items-center gap-2 overflow-x-auto pb-0.5 max-sm:-mx-1 max-sm:px-1 sm:flex-wrap scroll-cue [--cue-bg:var(--background)]">
        {STATUS_FILTERS.filter((f) => f.key !== "unavailable" || counts.unavailable > 0 || filter === "unavailable").map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:h-9",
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
          {shown.map((c) => (
            <li key={c.id} className="group relative flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-text-3/40 hover:shadow-md motion-reduce:transition-none">
              <div className="flex items-start gap-3">
                <Logo c={c} size="md" />
                <div className="min-w-0 flex-1">
                  {/* The card opens the client (the link covers it); the issues below sit above it. */}
                  <Link {...loadOnHover} href={`/clients/${c.id}`} className="block truncate rounded-sm font-semibold text-text after:absolute after:inset-0 after:rounded-xl group-hover:text-brand-text focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus-ring">
                    {c.name}
                  </Link>
                  <div className="mt-1 flex items-center gap-2 text-xs text-text-3">
                    <PlatformIcons platforms={c.platforms} size="xs" />
                    {c.manager && <span className="truncate">{c.manager}</span>}
                  </div>
                </div>
                <AlertBadge c={c} />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Status c={c} />
                {c.issues.length > 0 && <Issues c={c} />}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {/* Phones: one row per client (name, status, issues). */}
          <ul className="card-frame divide-y divide-border overflow-hidden md:hidden">
            {shown.map((c) => (
              <li key={c.id} className="row-link relative flex min-h-11 items-start gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link {...loadOnHover} href={`/clients/${c.id}`} className="block truncate type-card-title text-text after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus-ring">
                    {c.name}
                  </Link>
                  <Status c={c} className="text-xs" />
                  {c.issues.length > 0 && <Issues c={c} />}
                </span>
                <RowChevron className="mt-1" />
              </li>
            ))}
          </ul>
          <div className="card-frame relative overflow-hidden max-md:hidden">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col className="w-[38%] lg:w-[34%]" />
                <col className="w-[22%] lg:w-[18%]" />
                <col />
                <col className="w-9" />
              </colgroup>
              <thead className="border-b border-border text-left type-th">
                <tr>
                  <SortHead k="name" className="pl-5">Client</SortHead>
                  <SortHead k="priority">Status</SortHead>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Needs attention</th>
                  <th scope="col"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((c) => (
                  <tr key={c.id} className="group row-link relative align-top">
                    <td className="py-3 pr-3 pl-5">
                      <Link {...loadOnHover} href={`/clients/${c.id}`} className="flex min-h-11 items-center gap-3 text-text after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus-ring">
                        <Logo c={c} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate type-card-title">{c.name}</span>
                          {c.manager && <span className="block truncate text-xs font-normal text-text-3">{c.manager}</span>}
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3"><span className="flex min-h-11 items-center"><Status c={c} /></span></td>
                    <td className="px-3 py-3"><span className="flex min-h-11 items-center">{c.issues.length ? <Issues c={c} className="py-1.5" /> : <span className="text-xs text-text-3">—</span>}</span></td>
                    <td className="py-3 pr-3"><Link href={`/clients/${c.id}`} aria-label={`Open ${c.name}`} className="relative z-10 flex min-h-11 min-w-9 items-center justify-center rounded-md text-text-3 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"><RowChevron /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
