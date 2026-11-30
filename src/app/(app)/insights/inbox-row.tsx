"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

/**
 * One Action Center item as an inbox row. Collapsed: severity, headline,
 * client, owner and one primary action. The headline is a real button
 * (aria-expanded) that opens the details: explanation, evidence, the
 * recommended action, owner and due date, and the status controls (added
 * to the page the first time they open).
 */
export function InboxRow({ stripe, icon, headline, meta, action, children, defaultOpen = false }: { /** Severity edge: edge-critical, edge-watch or a border-l-* class. */ stripe: string; icon: ReactNode; headline: ReactNode; meta: ReactNode; action?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  // The details join the page the first time they open, so a long inbox stays light.
  const [opened, setOpened] = useState(defaultOpen);
  const id = useId();
  const headId = useId();
  return (
    <li className={cn("bg-surface", stripe)}>
      <div className="flex items-start gap-3 px-4 py-3 md:px-5">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0 flex-1">
          <button
            id={headId}
            type="button"
            onClick={() => {
              setOpen((o) => !o);
              setOpened(true);
            }}
            aria-expanded={open}
            aria-controls={id}
            className="group flex min-h-6 w-full cursor-pointer items-start gap-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <span className="min-w-0 flex-1 text-[15px] font-semibold text-text group-hover:underline md:text-sm">{headline}</span>
            <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-text-3 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
            <span className="sr-only">{open ? "Hide details" : "Show details"}</span>
          </button>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-2">{meta}</div>
        </div>
        {action && <div className="shrink-0 max-sm:hidden">{action}</div>}
      </div>
      {action && <div className="-mt-1 px-4 pb-3 pl-12 sm:hidden">{action}</div>}
      <div id={id} hidden={!open} className="border-t border-border bg-surface-2/40 px-4 py-3 md:px-5 md:pl-12">
        {opened && children}
        {/* Closing is as easy as opening: a button at the end of the details too. */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 -ml-2 min-h-11 text-text-2 md:min-h-8"
          onClick={() => {
            setOpen(false);
            document.getElementById(headId)?.focus();
          }}
        >
          <ChevronUp className="h-4 w-4" aria-hidden /> Hide details
        </Button>
      </div>
    </li>
  );
}
