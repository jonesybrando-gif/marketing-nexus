"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/components/ui/cn";

/** One client on the Reports page: a single line, with a details toggle that opens readiness, delivery and engagement below. */
export function ReportRow({ name, head, action, children }: { name: string; head: ReactNode; action: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="flex flex-col px-4 py-2 md:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {head}
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={id}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-9"
          >
            <span className="max-sm:sr-only">Details</span>
            <span className="sr-only"> for {name}</span>
            <ChevronDown className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
          </button>
          {action}
        </span>
      </div>
      <div id={id} hidden={!open} className="pt-1 pb-2">
        {children}
      </div>
    </li>
  );
}
