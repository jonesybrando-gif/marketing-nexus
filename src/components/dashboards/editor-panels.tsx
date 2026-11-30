"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useDialog } from "@/components/ui/use-dialog";
import { cn } from "@/components/ui/cn";

/**
 * From 1024px the editors show the Sections (or Widgets) panel; from 1400px
 * also the Settings panel. The centre keeps room for the 12-column grid
 * (it stacks widgets below 560px). Below 1400px settings open in a drawer;
 * below 1024px a selector replaces the left panel.
 */
export const SETTINGS_FROM = 1400;

/** True when the Settings panel is showing (read at click time; the layout itself is CSS). */
export function usePanelsShown(): () => boolean {
  return useCallback(() => typeof window !== "undefined" && window.matchMedia(`(min-width: ${SETTINGS_FROM}px)`).matches, []);
}

/**
 * The editors' layout on desktop: Sections (or Widgets) on the left, the
 * preview in the centre and Settings for the selection on the right. `wide`
 * hides both side panels so the preview gets the full width.
 */
export function EditorPanels({ left, leftLabel, centre, right, rightLabel, wide }: { left: ReactNode; leftLabel: string; centre: ReactNode; right: ReactNode; rightLabel: string; wide: boolean }) {
  return (
    <div className={cn("grid min-w-0 gap-4", !wide && "min-[1024px]:grid-cols-[12rem_minmax(0,1fr)] min-[1400px]:grid-cols-[12rem_minmax(0,1fr)_16rem]")}>
      {!wide && (
        <nav aria-label={leftLabel} className="hidden min-w-0 lg:block">
          <div className="card-frame sticky top-40 flex max-h-[calc(100vh-11rem)] flex-col overflow-y-auto">{left}</div>
        </nav>
      )}
      <div className="min-w-0">{centre}</div>
      {!wide && (
        <aside aria-label={rightLabel} className="hidden min-w-0 min-[1400px]:block">
          <div className="card-frame sticky top-40 flex max-h-[calc(100vh-11rem)] flex-col overflow-y-auto p-4">{right}</div>
        </aside>
      )}
    </div>
  );
}

/** One row of the left panel: selects an item; optional controls sit beside it. */
export function PanelItem({ label, hint, selected, onSelect, controls }: { label: string; hint?: string; selected: boolean; onSelect: () => void; controls?: ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1 border-l-[3px] pr-1", selected ? "border-brand bg-brand-tint" : "border-transparent hover:bg-surface-2")}>
      <button type="button" onClick={onSelect} aria-current={selected ? "true" : undefined} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-start justify-center px-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring">
        <span className={cn("w-full truncate text-sm", selected ? "font-semibold text-text" : "text-text")}>{label}</span>
        {hint && <span className="w-full truncate text-xs text-text-3">{hint}</span>}
      </button>
      {controls}
    </li>
  );
}

/**
 * Settings below 1400px (or with the panels hidden): a sheet from the bottom
 * on phones, a drawer from the right from 768px, with the same controls the
 * Settings panel shows. Closes on Escape, the backdrop, Close, or when the
 * window widens to show the Settings panel.
 */
export function SettingsDrawer({ open, title, onClose, children, desktopToo = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; desktopToo?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // With the side panels hidden (Full width) the drawer is the Settings panel on desktop too.
  useDialog(open, panel, onClose, { closeAbove: desktopToo ? undefined : SETTINGS_FROM });
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:flex-row">
      <div className="absolute inset-0 bg-black/40" aria-hidden onMouseDown={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border-t border-border bg-surface shadow-2xl md:h-full md:max-h-none md:w-96 md:rounded-none md:border-t-0 md:border-l">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border pr-2 pl-4">
          <h2 id={titleId} className="type-card-title truncate">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

/** Remembers whether the side panels are hidden ("Full width"), per browser. */
export function useWide(key: string): [boolean, (v: boolean) => void] {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(key) === "1") setWide(true);
    } catch {
      // Storage blocked: panels shown.
    }
  }, [key]);
  const set = (v: boolean) => {
    setWide(v);
    try {
      window.localStorage.setItem(key, v ? "1" : "0");
    } catch {
      // Not remembered.
    }
  };
  return [wide, set];
}
