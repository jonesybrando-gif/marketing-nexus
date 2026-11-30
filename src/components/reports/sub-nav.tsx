import Link from "next/link";
import { cn } from "@/components/ui/cn";

/**
 * A row of views inside a client tab (SEO: Search · Website Health; Calls:
 * Overview · Call log · Sources · More). Plain links, so each view has its own
 * URL; hidden when there's only one view.
 */
export function SubNav({ label, items, className }: { label: string; items: { href: string; label: string; current: boolean }[]; className?: string }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label={label} className={cn("-mt-1 flex gap-1 overflow-x-auto scroll-cue [--cue-bg:var(--background)]", className)}>
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href}
          scroll={false}
          aria-current={it.current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-9",
            it.current ? "bg-surface font-medium text-text ring-1 ring-border" : "text-text-2 hover:bg-surface-2 hover:text-text",
          )}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
