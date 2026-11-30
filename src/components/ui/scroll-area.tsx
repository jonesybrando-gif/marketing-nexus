"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "./cn";

/**
 * A region that scrolls sideways when its content (usually a wide table) is
 * wider than the screen. It shows an edge shadow while there is more to see
 * (.scroll-cue), and only while it actually overflows it becomes a labelled,
 * focusable region, so keyboard users can scroll it with the arrow keys
 * (WCAG 2.1.1) without adding a tab stop to tables that fit.
 *
 * Props
 * - label: what the region holds, for screen readers ("Calls table").
 * - className: extra classes for the scrolling box.
 */
/** True while the element's content is larger than its box (it scrolls). Rechecks on resize. */
export function useOverflows<T extends HTMLElement>(ref: RefObject<T | null>, axis: "x" | "both" = "x") {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1 || (axis === "both" && el.scrollHeight > el.clientHeight + 1));
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [ref, axis]);
  return overflows;
}

export function ScrollArea({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const overflows = useOverflows(ref);
  return (
    <div
      ref={ref}
      data-scroll-cue=""
      className={cn("scroll-cue relative w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring", className)}
      tabIndex={overflows ? 0 : undefined}
      role={overflows ? "region" : undefined}
      aria-label={overflows ? `${label ?? "Table"}, scrolls sideways` : undefined}
    >
      {children}
    </div>
  );
}
