import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { loadOnHover } from "@/lib/link-hover";
import { STATUS_TONES } from "../ui/status-label";
import { cn } from "../ui/cn";
import { buttonVariants } from "../ui/button";
import type { RankedAttention } from "@/server/briefing";
import { Dot } from "../status-dot";
import { actionFor } from "./needs-attention";

const TOP = 5;

/**
 * Home's Today's Priorities: the five most urgent clients (same rule and order
 * as Clients › Needs attention: Critical first, then by weight), each with the
 * client, one plain description, the severity in words and one action. The
 * rest are one click away in the Action Center and on Clients.
 */
export function TodaysPriorities({ rows, total }: { rows: RankedAttention[]; total: number }) {
  const top = rows.slice(0, TOP);
  return (
    <section aria-labelledby="priorities" className="card-frame overflow-hidden border-border-strong">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-3 pb-2 md:px-5 md:pt-4">
        <h2 id="priorities" className="type-section-title font-semibold">Today&apos;s priorities</h2>
        {rows.length > 0 && <Link href="/clients?view=issues" className="inline-flex min-h-11 items-center type-small font-medium text-brand-text hover:underline md:min-h-0">View all issues</Link>}
      </div>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 px-4 pb-5 type-body text-text-2 md:px-5"><CheckCircle2 className="h-4 w-4 text-good-ink" aria-hidden /> Nothing urgent across your {total} client{total === 1 ? "" : "s"}.</p>
      ) : (
        <>
          <ol className="divide-y divide-border border-t border-border">
            {top.map((r) => {
              const issue = r.reasons[0];
              const act = actionFor(issue.kind, r.id, issue.label);
              const critical = r.tier === "critical";
              const tone = STATUS_TONES[critical ? "attention" : "warning"];
              return (
                // A thin severity edge (red for critical, amber for watch) plus the icon and the word.
                <li key={r.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:gap-y-0.5 md:px-5 md:py-4", critical ? "edge-critical" : "edge-watch")}>
                  <Link {...loadOnHover} href={`/clients/${r.id}`} className="col-start-1 row-start-1 flex min-h-11 min-w-0 items-center type-card-title text-text hover:underline md:min-h-0"><span className="truncate">{r.name}</span></Link>
                  <p className="col-span-2 row-start-2 type-small text-text-2 md:col-span-1">
                    <span className={cn("mr-1.5 inline-flex items-center gap-1 font-semibold whitespace-nowrap", tone.ink)}><tone.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />{critical ? "Critical" : "Watch"}</span>
                    {issue.label}{r.reasons.length > 1 && <span className="text-text-3"> · +{r.reasons.length - 1} more</span>}
                  </p>
                  <Link href={act.href} className={buttonVariants({ variant: "outline", size: "sm", className: "col-start-2 row-start-1 min-h-11 shrink-0 md:row-span-2 md:min-h-9" })}>{act.label}</Link>
                </li>
              );
            })}
          </ol>
          {rows.length > TOP && (
            <Link href="/clients?filter=attention" className="row-link flex min-h-11 items-center border-t border-border px-4 type-small font-medium text-brand-text md:px-5">
              {rows.length - TOP} more client{rows.length - TOP === 1 ? "" : "s"} need attention
            </Link>
          )}
        </>
      )}
    </section>
  );
}

/** Critical issues and budget exceptions at a glance, above the queue. Each links to the matching filter. */
export function ExceptionChips({ rows, counts }: { rows: RankedAttention[]; counts: { over: number; under: number } }) {
  const critical = rows.filter((r) => r.tier === "critical").length;
  // Lost connections and failing syncs arrive either as their own reason or as a critical alert.
  const connection = rows.filter((r) => r.reasons.some((x) => x.kind === "disconnected" || x.kind === "stale" || (x.kind === "alerts" && /disconnected|sync failing/i.test(x.label)))).length;
  const items: { label: string; n: number; href: string; tone: "critical" | "watch" | "none" }[] = [
    { label: "Critical", n: critical, href: "/clients?filter=attention", tone: "critical" },
    { label: "Over budget", n: counts.over, href: "/budget-pacing", tone: "critical" },
    { label: "Under budget", n: counts.under, href: "/budget-pacing", tone: "watch" },
    { label: "Data or connection problems", n: connection, href: "/clients?view=issues", tone: "watch" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((i) => (
        <Link key={i.label} href={i.href} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 hover:bg-surface-2">
          <span className="flex items-center gap-2 text-sm text-text-2"><Dot tone={i.n ? i.tone : "none"} /> {i.label}</span>
          <span className={`text-xl font-semibold tabular ${i.n && i.tone === "critical" ? "text-critical-ink" : "text-text"}`}>{i.n}</span>
        </Link>
      ))}
    </div>
  );
}
