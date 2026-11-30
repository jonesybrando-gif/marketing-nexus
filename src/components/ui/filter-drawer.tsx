"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { buttonVariants } from "./button";
import { useDialog } from "./use-dialog";
import { cn } from "./cn";

/**
 * Secondary filters behind one button (brief: collapsible filter drawers).
 * The button opens a panel: a sheet from the bottom on phones, a drawer from
 * the right from md up. Focus moves into the panel, Tab stays inside it,
 * Escape / the backdrop / Done close it and focus returns to the button.
 *
 * Props
 * - children: the filter controls. Either links (each applies at once) or a GET <form>; for a form,
 *   pass its id as `formId` and the footer shows an Apply button that submits it.
 * - label: button text (default "Filters"); title: the panel heading (defaults to label).
 * - activeCount: optional number of secondary filters in use, shown on the button ("Filters · 2")
 *   so a filtered view is never mistaken for everything.
 * - resetHref: optional link that clears the secondary filters, shown in the footer.
 * - formId: optional id of a form inside children; adds an Apply button (type=submit form=formId).
 * - onReset: optional, for filters held in page state (they apply as they change): a Reset button that calls it.
 */
export function FilterDrawer({ children, label = "Filters", title, activeCount = 0, resetHref, formId, onReset, className }: { children: ReactNode; label?: string; title?: string; activeCount?: number; resetHref?: string; formId?: string; onReset?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = () => setOpen(false);
  useDialog(open, panel, close, { opener: button });
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9", className)}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden />
        {label}
        {activeCount > 0 && (
          <span className="rounded-full bg-surface-2 px-1.5 text-xs font-semibold text-text tabular ring-1 ring-border">
            {activeCount}
            <span className="sr-only"> in use</span>
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:flex-row md:justify-end">
          <div className="absolute inset-0 bg-black/40" aria-hidden onMouseDown={close} />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            // Close after the form inside has submitted (closing first would detach it).
            onSubmit={() => setTimeout(close, 0)}
            className="relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border-t border-border bg-surface shadow-2xl md:h-full md:max-h-none md:w-96 md:rounded-none md:border-t-0 md:border-l"
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border pl-4 pr-2">
              <h2 id={titleId} className="type-card-title">{title ?? label}</h2>
              <button type="button" onClick={close} aria-label="Close" className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4" onClick={(e) => (e.target as HTMLElement).closest("a[href]") && setTimeout(close, 0)}>
              {children}
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {resetHref && (
                <a href={resetHref} className={cn(buttonVariants({ variant: "ghost" }), "mr-auto min-h-11 md:min-h-9")}>
                  Reset
                </a>
              )}
              {onReset && !resetHref && (
                <button type="button" onClick={onReset} className={cn(buttonVariants({ variant: "ghost" }), "mr-auto min-h-11 md:min-h-9")}>
                  Reset
                </button>
              )}
              {formId ? (
                <button type="submit" form={formId} className={cn(buttonVariants(), "min-h-11 md:min-h-9")}>
                  Apply
                </button>
              ) : (
                <button type="button" onClick={close} className={cn(buttonVariants(), "min-h-11 md:min-h-9")}>
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
