import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusLabel } from "@/components/ui/status-label";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { ACTION_LABEL, CONNECTION_ROW_COPY, connectionRowAction } from "@/lib/connection-row";
import type { ConnectionRow } from "@/server/integrations/connection-rows";

/** A coloured letter tile for an integration (the app's platform icons are monograms, not trademarked logos). */
export function ConnectionTile({ tile, size = "md" }: { tile: ConnectionRow["tile"]; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md font-bold leading-none text-white", size === "lg" ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs")}
      style={{ background: tile.color }}
    >
      {tile.glyph}
    </span>
  );
}

export function ConnectionStatus({ row }: { row: Pick<ConnectionRow, "status"> }) {
  const c = CONNECTION_ROW_COPY[row.status];
  return <StatusLabel tone={c.tone}>{c.label}</StatusLabel>;
}

/** One integration: tile, name, status and one action. Details live in its management view. */
function Row({ row, admin }: { row: ConnectionRow; admin: boolean }) {
  const action = connectionRowAction(row.status, { admin, available: row.available });
  const manageHref = `/integrations/${row.key}`;
  const href = action === "connect" || action === "reconnect" ? row.connectHref : manageHref;
  // Sign-in flows leave the app, so they're plain links; the rest are in-app pages.
  const external = href.startsWith("/api/");
  const cls = buttonVariants({ variant: action === "connect" || action === "reconnect" ? "default" : "outline", size: "sm" });
  const label = action ? ACTION_LABEL[action] : null;
  return (
    <li className="flex items-center gap-3 px-4 py-3 md:px-5">
      <ConnectionTile tile={row.tile} />
      <div className="min-w-0 flex-1">
        <Link href={manageHref} className="rounded text-sm font-medium text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">{row.name}</Link>
        {row.meta && <p className="type-small text-text-3">{row.meta}</p>}
        <span className="block sm:hidden"><ConnectionStatus row={row} /></span>
      </div>
      <span className="hidden w-44 shrink-0 sm:block"><ConnectionStatus row={row} /></span>
      <span className="flex shrink-0 justify-end sm:min-w-[6.5rem]">
        {label ? (
          external ? (
            <a href={href} className={cn(cls, "min-h-11 sm:min-h-8")}>{label}<span className="sr-only"> {row.name}</span></a>
          ) : (
            <Link href={href} className={cn(cls, "min-h-11 sm:min-h-8")}>{label}<span className="sr-only"> {row.name}</span></Link>
          )
        ) : (
          <ChevronRight className="h-4 w-4 text-transparent" aria-hidden />
        )}
      </span>
    </li>
  );
}

export function ConnectionList({ title, rows, admin }: { title: string; rows: ConnectionRow[]; admin: boolean }) {
  return (
    <section aria-labelledby={`conn-${title}`} className="card-frame overflow-hidden">
      <h2 id={`conn-${title}`} className="border-b border-border px-4 py-3 type-section-title text-text md:px-5">{title}</h2>
      <ul className="divide-y divide-border">
        {rows.map((r) => <Row key={r.key} row={r} admin={admin} />)}
      </ul>
    </section>
  );
}
