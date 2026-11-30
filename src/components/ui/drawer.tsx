"use client";

import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { buttonVariants } from "./button";
import { useDialog } from "./use-dialog";
import { cn } from "./cn";

/**
 * The app's side panel: a sheet from the bottom on phones, a drawer from the
 * right from md up. Modal (useDialog): focus moves in, Tab is trapped, Escape,
 * the backdrop or the close button close it and focus returns to the opener.
 * Used by FilterDrawer (secondary filters) and Drawer (a secondary task such as
 * a settings form, kept apart from the screen's main content).
 */
export function DrawerPanel({ open, onClose, title, children, footer, opener, size = "sm", onSubmit, onBodyClick }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  opener?: React.RefObject<HTMLElement | null>;
  /** sm: 384px (filters); lg: 560px (forms with more fields). Phones: full width either way. */
  size?: "sm" | "lg";
  onSubmit?: () => void;
  onBodyClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(open, panel, onClose, { opener });
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:flex-row md:justify-end">
      <div className="absolute inset-0 bg-black/40" aria-hidden onMouseDown={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={onSubmit}
        className={cn(
          "relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border-t border-border bg-surface shadow-2xl md:h-full md:max-h-none md:rounded-none md:border-t-0 md:border-l",
          size === "lg" ? "md:w-[560px]" : "md:w-96",
        )}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border pl-4 pr-2">
          <h2 id={titleId} className="type-card-title">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4" onClick={onBodyClick}>
          {children}
        </div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

const DrawerContext = createContext<{ close: () => void } | null>(null);

/** Inside a Drawer: closes it (e.g. after its form saved). Outside one: does nothing. */
export function useDrawerClose(): () => void {
  return useContext(DrawerContext)?.close ?? noop;
}
const noop = () => {};

/** For panels opened another way (e.g. a client tab's setup panel): lets forms inside call useDrawerClose(). */
export function DrawerCloseProvider({ close, children }: { close: () => void; children: ReactNode }) {
  return <DrawerContext.Provider value={{ close }}>{children}</DrawerContext.Provider>;
}

/**
 * A button that opens a secondary task in a DrawerPanel ("Add keywords",
 * "Tracking settings"). The content mounts when opened, so forms start fresh.
 *
 * Props
 * - label: the button text (1 to 3 words); title: the panel heading (defaults to label).
 * - icon: optional icon before the label.
 * - variant: button style, "outline" (default) or "default" for the screen's primary action.
 * - size: panel width, "lg" (default) or "sm".
 * - children: the panel content. A form inside can call useDrawerClose() after it succeeds.
 */
export function Drawer({ label, title, icon, variant = "outline", size = "lg", className, children }: { label: string; title?: string; icon?: ReactNode; variant?: "outline" | "default"; size?: "sm" | "lg"; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={cn(buttonVariants({ variant }), "min-h-11 md:min-h-9", className)}>
        {icon}
        {label}
      </button>
      <DrawerContext.Provider value={{ close }}>
        <DrawerPanel open={open} onClose={close} title={title ?? label} opener={button} size={size}>
          {children}
        </DrawerPanel>
      </DrawerContext.Provider>
    </>
  );
}
