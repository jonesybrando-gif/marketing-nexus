"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SetupPanel } from "@/lib/client-tabs";
import { buttonVariants } from "@/components/ui/button";
import { DrawerCloseProvider, DrawerPanel } from "@/components/ui/drawer";
import { cn } from "@/components/ui/cn";

// A client tab's setup panel (Connect CallRail, Set budget, Set up site audit…)
// can be opened three ways: its own button, the header's primary action
// (SetupLink, which may sit outside the tab's content), and a ?setup=<panel>
// link, e.g. on returning from Google's sign-in. One small event keeps them in
// step without lifting state into the server-rendered page.

const EVENT = "mn:setup";
const mounted = new Map<SetupPanel, number>();

/** Opens a setup panel that's on the page; returns false if none is mounted yet. */
export function openSetupPanel(panel: SetupPanel): boolean {
  if (!mounted.get(panel)) return false;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: panel }));
  return true;
}

/**
 * Open state for one setup panel. Starts open when the URL asked for it
 * (?setup=<panel>); closing removes that parameter, so a reload doesn't reopen it.
 */
export function useSetupPanel(panel: SetupPanel, defaultOpen = false): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(defaultOpen);
  useEffect(() => {
    mounted.set(panel, (mounted.get(panel) ?? 0) + 1);
    const on = (e: Event) => { if ((e as CustomEvent).detail === panel) setOpenState(true); };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      mounted.set(panel, (mounted.get(panel) ?? 1) - 1);
    };
  }, [panel]);
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (!next) {
      const url = new URL(window.location.href);
      if (url.searchParams.get("setup") === panel) {
        url.searchParams.delete("setup");
        window.history.replaceState(window.history.state, "", url.toString());
      }
    }
  }, [panel]);
  return [open, setOpen];
}

/**
 * The header's primary action for a setup panel: opens the panel in place when
 * it's on the page, else follows `href` (the same tab with ?setup=<panel>).
 */
export function SetupLink({ panel, href, children, className }: { panel: SetupPanel; href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      aria-haspopup="dialog"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (openSetupPanel(panel)) e.preventDefault();
      }}
      className={cn(buttonVariants({ className: "max-md:min-h-11" }), className)}
    >
      {children}
    </a>
  );
}

/**
 * A setup task in the shared side panel (DrawerPanel: sheet on phones, drawer
 * from md up, focus trapped, Escape closes, focus returns to the button).
 * A form inside can call useDrawerClose() once it has saved.
 */
export function SetupDrawer({ panel, label, title, icon, defaultOpen = false, variant = "default", size = "lg", className, children }: {
  panel: SetupPanel;
  label: string;
  title?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  variant?: "default" | "outline";
  size?: "sm" | "lg";
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useSetupPanel(panel, defaultOpen);
  const button = useRef<HTMLButtonElement>(null);
  // The portal needs document.body: render it after hydration (server and first client render match).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const close = () => setOpen(false);
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={cn(buttonVariants({ variant }), "min-h-11 md:min-h-9", className)}>
        {icon}
        {label}
      </button>
      {/* In a portal: the panel is often opened from inside an empty state (centred text, a status
          region), and shouldn't inherit either. */}
      {open && mounted && createPortal(
        <div className="text-left">
          <DrawerPanel open={open} onClose={close} title={title ?? label} opener={button} size={size}>
            <DrawerCloseProvider close={close}>{children}</DrawerCloseProvider>
          </DrawerPanel>
        </div>,
        document.body,
      )}
    </>
  );
}
