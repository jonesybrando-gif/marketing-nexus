"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BarChart3, Bell, Building2, FileText, Gauge, Home, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plug, ScanSearch, Search, Settings, Sparkles, X } from "lucide-react";
import { cn } from "./ui/cn";
import { LinkPending } from "./link-pending";
import { loadOnHover } from "@/lib/link-hover";
import { currentNavHref, type NavItem, type NavSection } from "@/lib/app-nav";
import { useDialog } from "./ui/use-dialog";
import { OPEN_SEARCH_EVENT } from "./command-palette";

export { isActive, type NavItem, type NavSection } from "@/lib/app-nav";

const ICONS = { home: Home, clients: Building2, reports: BarChart3, report: FileText, insights: Sparkles, pacing: Gauge, audit: ScanSearch, alerts: Bell, integrations: Plug, settings: Settings } as const;

const countText = (n: number) => `${n} unresolved issue${n === 1 ? "" : "s"}`;

/** Sidebar / drawer links with a clear current-page state, in groups ("Tools", "Administration"). */
export function NavLinks({ sections, onNavigate, collapsed = false }: { sections: NavSection[]; onNavigate?: () => void; collapsed?: boolean }) {
  const pathname = usePathname() ?? "";
  const current = currentNavHref(pathname, sections.flatMap((s) => s.items));
  return (
    <div className="flex flex-col gap-3">
      {sections.map((sec, si) => (
        <div key={sec.label ?? si} role={sec.label ? "group" : undefined} aria-label={sec.label}>
          {sec.label &&
            (collapsed ? (
              <div aria-hidden className="mx-2 mb-2 border-t border-border" />
            ) : (
              <p aria-hidden className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-text-3">{sec.label}</p>
            ))}
          <ul className="flex flex-col gap-0.5">
            {sec.items.map(({ href, label, icon, count = 0 }) => {
              const Icon = ICONS[icon];
              const active = href === current;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    {...loadOnHover}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? label : undefined}
                    className={cn(
                      "relative flex min-h-10 items-center gap-2 rounded-md py-2 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                      collapsed ? "justify-center px-0" : "px-3",
                      // Active: the brand's light wash and an orange edge (brief: accent for active navigation).
                      active ? "bg-brand-tint font-semibold text-text shadow-[inset_3px_0_0_var(--brand)]" : "text-text-2 hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active && "text-brand-text")} aria-hidden />
                    <span className={cn(collapsed && "sr-only")}>{label}</span>
                    {!collapsed && <LinkPending />}
                    {collapsed && count > 0 && <span aria-hidden className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-brand" />}
                    {count > 0 && (
                      <span className={cn(collapsed ? "sr-only" : "ml-auto text-xs font-semibold text-text-2 tabular")} title={collapsed ? undefined : countText(count)}>
                        <span aria-hidden className={cn(collapsed && "hidden")}>{count > 99 ? "99+" : count}</span>
                        <span className="sr-only">, {countText(count)}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Phones and small tablets (below md), agency staff: a compact sticky top bar
 * (agency and search) and a fixed bottom bar with Overview (Client Overview,
 * with the issue count), Budgets, Reports and More. More opens a sheet with
 * search, the remaining sections (Site Audits, Settings) and the account. The sheet traps focus, closes on Escape,
 * on navigation and on the backdrop. Pages get bottom padding (pb-bottom-nav
 * on <main>) so the bar never covers content.
 */
export function MobileShell({ brand, search, bar, more, account }: { brand: ReactNode; search?: ReactNode; bar: NavItem[]; more: NavItem[]; account: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? "";
  const panel = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = () => setOpen(false);
  useDialog(open, panel, close, { opener: moreButton, closeAbove: 768 });

  // Close when the route changes (a link in the sheet was followed).
  useEffect(() => setOpen(false), [pathname]);

  const current = currentNavHref(pathname, [...bar, ...more]);
  const moreActive = !!current && more.some((i) => i.href === current);

  const openSearch = () => {
    setOpen(false);
    // After the sheet has closed and returned focus, open the palette in the top bar.
    setTimeout(() => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT)), 0);
  };

  const tab = "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-[11px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring";
  return (
    <>
      {/* A direct child of the page root, so it stays stuck for the whole page. */}
      <header className="sticky top-0 z-40 flex h-12 items-center gap-1 border-b border-border bg-surface/95 px-2 backdrop-blur md:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2">{brand}</div>
        {search}
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="mx-auto flex h-[var(--bottom-nav-h)] max-w-lg items-stretch gap-0.5 px-1 py-1">
          {bar.map(({ href, label, shortLabel, icon, count = 0 }) => {
            const Icon = ICONS[icon];
            const active = href === current;
            return (
              <li key={href} className="flex min-w-0 flex-1">
                <Link href={href} {...loadOnHover} aria-current={active ? "page" : undefined} className={cn(tab, active ? "font-semibold text-text" : "text-text-2 hover:text-text")}>
                  <span className="relative">
                    <Icon className={cn("h-5 w-5", active && "text-brand-text")} aria-hidden />
                    {count > 0 && (
                      <span aria-hidden className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-critical px-1 text-center text-[10px] font-semibold leading-4 text-white tabular">
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{shortLabel ?? label}</span>
                  {count > 0 && <span className="sr-only">, {countText(count)}</span>}
                </Link>
              </li>
            );
          })}
          <li className="flex min-w-0 flex-1">
            <button
              ref={moreButton}
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-current={moreActive ? "page" : undefined}
              className={cn(tab, "cursor-pointer", moreActive ? "font-semibold text-text" : "text-text-2 hover:text-text")}
            >
              <MoreHorizontal className={cn("h-5 w-5", moreActive && "text-brand-text")} aria-hidden />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
          <div className="absolute inset-0 bg-black/40" aria-hidden onMouseDown={close} />
          <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl">
            <div className="flex h-12 items-center justify-between border-b border-border pl-4 pr-2">
              <h2 id={titleId} className="text-sm font-semibold">More</h2>
              <button type="button" onClick={close} aria-label="Close" className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="p-2">
              <button type="button" onClick={openSearch} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
                <Search className="h-4 w-4" aria-hidden /> Search clients and pages
              </button>
              <nav aria-label="More sections" className="mt-1">
                <NavLinks sections={[{ items: more }]} onNavigate={close} />
              </nav>
            </div>
            <div className="border-t border-border p-2">{account}</div>
          </div>
        </div>
      )}
    </>
  );
}

/** Cookie that remembers the collapsed sidebar, read on the server so the page renders at the right width. */
export const SIDEBAR_COOKIE = "mn_sidebar";

/**
 * The agency sidebar (md and up): brand, the grouped sections and the
 * account. No search field: Ctrl/Cmd-K opens the palette (search, a
 * keyboard-only CommandPalette), and Client Overview has its own client search.
 * Collapses to icons only; the choice is remembered per browser.
 */
export function DesktopSidebar({ brand, brandMark, search, sections, account, accountCompact, initialCollapsed }: { brand: ReactNode; brandMark: ReactNode; search?: ReactNode; sections: NavSection[]; account: ReactNode; accountCompact: ReactNode; initialCollapsed: boolean }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () =>
    setCollapsed((c) => {
      document.cookie = `${SIDEBAR_COOKIE}=${c ? "open" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
      return !c;
    });
  return (
    <aside className={cn("hidden border-r border-border bg-surface transition-[width] duration-150 motion-reduce:transition-none md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col", collapsed ? "md:w-16" : "md:w-60")}>
      <div className={cn("flex items-center gap-2 py-4", collapsed ? "flex-col px-2" : "px-4")}>
        {collapsed ? brandMark : <div className="flex min-w-0 flex-1 items-center gap-2">{brand}</div>}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-3 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
        </button>
      </div>
      {search}
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-2">
        <NavLinks sections={sections} collapsed={collapsed} />
      </nav>
      <div className="border-t border-border p-2">{collapsed ? accountCompact : account}</div>
    </aside>
  );
}
