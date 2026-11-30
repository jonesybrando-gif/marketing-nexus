"use client";

import { useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { buttonVariants } from "./button";
import { DrawerPanel } from "./drawer";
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
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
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
      <DrawerPanel
        open={open}
        onClose={close}
        title={title ?? label}
        opener={button}
        // Close after the form inside has submitted (closing first would detach it).
        onSubmit={() => setTimeout(close, 0)}
        onBodyClick={(e) => (e.target as HTMLElement).closest("a[href]") && setTimeout(close, 0)}
        footer={
          <>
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
          </>
        }
      >
        {children}
      </DrawerPanel>
    </>
  );
}
