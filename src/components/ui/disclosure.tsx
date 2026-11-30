"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";

/**
 * An expandable section: a real button (Enter / Space, aria-expanded,
 * aria-controls) that shows or hides its content. For "Show details",
 * technical notes and secondary data. Unlike CollapsibleSection (a full card
 * whose state is remembered per browser), this is lightweight and inline.
 *
 * Props
 * - summary: the button text ("Technical details", "View all metrics"). Keep it 1 to 4 words.
 * - children: the hidden content. It stays in the page (hidden), so links inside are reachable once opened.
 * - hint: optional short text after the summary while closed ("3 more").
 * - defaultOpen: start open (default false).
 * - variant: "inline" (a small text link, default) or "card" (a bordered section with a header row).
 * - headingLevel: for "card", render the summary inside an h2 or h3 so it appears in the page outline.
 * - open / onOpenChange: optional controlled state.
 * - lazy: optional; the content is added to the page the first time it opens (then kept), for long
 *   secondary sections that shouldn't weigh on the default view. Default false (always in the page).
 */
export function Disclosure({
  summary,
  children,
  hint,
  defaultOpen = false,
  variant = "inline",
  headingLevel,
  open: controlled,
  onOpenChange,
  lazy = false,
  className,
}: {
  summary: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  defaultOpen?: boolean;
  variant?: "inline" | "card";
  headingLevel?: 2 | 3;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  lazy?: boolean;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const content = !lazy || open || opened ? children : null;
  const id = useId();
  const toggle = () => {
    const next = !open;
    if (controlled === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const button = (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-controls={id}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
        // Inline: a text control in body colour (not grey), so it reads as clickable. Card: a full-width header row.
        variant === "inline" ? "min-h-8 type-small font-medium text-text underline-offset-4 hover:underline" : "min-h-12 w-full justify-between px-4 py-2 type-card-title text-text hover:bg-surface-2 md:px-5",
      )}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <span className={cn(variant === "card" && "truncate")}>{summary}</span>
        {hint && !open && <span className="truncate type-small font-normal text-text-3">{hint}</span>}
      </span>
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-text-2 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
    </button>
  );
  const Heading = headingLevel === 2 ? "h2" : headingLevel === 3 ? "h3" : null;
  if (variant === "card") {
    return (
      <section className={cn("card-frame overflow-hidden", className)}>
        {Heading ? <Heading className="m-0">{button}</Heading> : button}
        <div id={id} hidden={!open} className="border-t border-border px-4 pt-3 pb-4 md:px-5 md:pb-5">
          {content}
        </div>
      </section>
    );
  }
  return (
    <div className={className}>
      {button}
      <div id={id} hidden={!open} className="mt-2">
        {content}
      </div>
    </div>
  );
}
