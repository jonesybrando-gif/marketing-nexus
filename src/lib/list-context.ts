// Navigation context for list pages (Clients first): the search, status tab
// and sort live in the URL, and the scroll position is kept per URL in
// sessionStorage, so browser Back and in-app links back to the list return to
// the same place. Pure helpers here (tested in lib/__tests__/list-context.test.ts);
// the hook that uses them is components/list-context.tsx.

import { parseDirectoryFilter, type StatusFilter } from "./client-directory";

export type DirectorySortKey = "name" | "priority";
export interface DirectorySort {
  key: DirectorySortKey;
  desc: boolean;
}
export interface DirectoryQuery {
  q: string;
  status: StatusFilter;
  sort: DirectorySort;
}

export const DEFAULT_DIRECTORY_SORT: DirectorySort = { key: "name", desc: false };

type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const get = (p: Params, k: string): string | undefined => {
  if (p instanceof URLSearchParams) return p.get(k) ?? undefined;
  const v = p[k];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * The status tab for ?filter=. The budget filters that used to sit behind the
 * Filters button map to the nearest tab: over and under budget to Needs
 * attention (an off-budget forecast is an attention reason), no budget to
 * Setup needed. Status values map to themselves.
 */
export function statusTabFor(filter: string | undefined): StatusFilter {
  const f = parseDirectoryFilter(filter);
  if (f.budget === "over" || f.budget === "under") return "attention";
  if (f.budget === "nobudget") return "setup";
  return f.status;
}

/** ?sort=: name (default, A–Z), name-desc, status (most urgent first) or status-asc. Old column sorts fall back to name. */
export function parseSort(v: string | undefined): DirectorySort {
  switch (v) {
    case "name-desc":
      return { key: "name", desc: true };
    case "status":
    case "priority":
      return { key: "priority", desc: true };
    case "status-asc":
      return { key: "priority", desc: false };
    default:
      return DEFAULT_DIRECTORY_SORT;
  }
}

export function sortParam(s: DirectorySort): string | null {
  if (s.key === "name") return s.desc ? "name-desc" : null;
  return s.desc ? "status" : "status-asc";
}

export function parseDirectoryQuery(p: Params): DirectoryQuery {
  return { q: (get(p, "q") ?? "").slice(0, 200), status: statusTabFor(get(p, "filter")), sort: parseSort(get(p, "sort")) };
}

/** The canonical query string for a state ("" for the defaults), without "?". Other parameters are kept. */
export function directorySearch(state: DirectoryQuery, keep?: URLSearchParams): string {
  const out = new URLSearchParams(keep);
  for (const k of ["q", "filter", "sort"]) out.delete(k);
  const q = state.q.trim();
  if (q) out.set("q", q);
  if (state.status !== "all") out.set("filter", state.status);
  const s = sortParam(state.sort);
  if (s) out.set("sort", s);
  return out.toString();
}

/** True when the URL carries any list state; a bare /clients may restore the last one. */
export const hasDirectoryState = (search: string) => {
  const p = new URLSearchParams(search);
  return ["q", "filter", "sort"].some((k) => p.has(k));
};

/** sessionStorage key for a page's scroll position: path and query, so each search and tab has its own. */
export const scrollKey = (pathname: string, search: string) => `mn:scroll:${pathname}${search ? `?${search.replace(/^\?/, "")}` : ""}`;
/** sessionStorage key for the last list state of a page (its query string). */
export const lastStateKey = (pathname: string) => `mn:last:${pathname}`;

/** A stored scroll position, or null when missing or unreadable. */
export function readScroll(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Where to scroll: the saved position, kept within what the page can scroll to now. */
export const clampScroll = (saved: number, scrollHeight: number, viewport: number) => Math.max(0, Math.min(saved, Math.max(0, scrollHeight - viewport)));

/**
 * The sort actually applied: Needs attention lists the most urgent clients
 * first (it replaces Home's Today's priorities) until someone picks a sort.
 */
export function effectiveSort(status: StatusFilter, sort: DirectorySort, chosen: boolean): DirectorySort {
  return status === "attention" && !chosen ? { key: "priority", desc: true } : sort;
}
