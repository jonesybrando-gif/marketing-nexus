import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "./cn";
import { ScrollArea } from "./scroll-area";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <ScrollArea label={props["aria-label"]}>
      <table className={cn("w-full type-table tabular", className)} {...props} />
    </ScrollArea>
  );
}
export function THead(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead {...props} className={cn("border-b border-border", props.className)} />;
}
export function TBody(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} className={cn("divide-y divide-border", props.className)} />;
}
/** `interactive`: the row opens something (pointer, hover wash; put a <RowChevron/> in its last cell). */
export function TR({ interactive, className, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean }) {
  return <tr {...props} className={cn(interactive ? "row-link" : "hover:bg-surface-2/60", className)} />;
}
/** The trailing affordance of a clickable row or card: a chevron that nudges on hover. Decorative. */
export function RowChevron({ className }: { className?: string }) {
  return <ChevronRight aria-hidden className={cn("row-chevron h-4 w-4 shrink-0", className)} />;
}
export function TH({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("px-3 py-2.5 text-left type-th whitespace-nowrap", className)} {...props} />;
}
export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-3 py-3 align-middle whitespace-nowrap", className)} {...props} />;
}
