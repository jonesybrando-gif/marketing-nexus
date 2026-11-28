import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { loadOnHover } from "@/lib/link-hover";
import { formatMoney } from "@/lib/money";
import type { RankedAttention } from "@/server/briefing";
import { Dot } from "../status-dot";
import { actionFor } from "./needs-attention";

const VISIBLE = 8;

function Row({ r }: { r: RankedAttention }) {
  const top = r.reasons[0];
  const act = actionFor(top.kind, r.id);
  const impact = r.varianceMinor !== null && (top.kind === "over" || top.kind === "under" || r.reasons.some((x) => x.kind === "over" || x.kind === "under"))
    ? `${r.varianceMinor >= 0 ? "+" : "−"}${formatMoney(Math.abs(r.varianceMinor), r.currency, { whole: true })} ${r.varianceMinor >= 0 ? "over" : "under"} by month-end`
    : null;
  return (
    <tr className="group relative hover:bg-surface-2/70">
      <td className="w-6 py-3 pl-5 align-top"><Dot tone={r.tier} className="mt-1.5" /><span className="sr-only">{r.tier === "critical" ? "Critical" : "Watch"}</span></td>
      <td className="py-3 pr-3 align-top">
        <Link {...loadOnHover} href={`/clients/${r.id}`} className="font-medium text-text hover:underline">{r.name}</Link>
        {r.manager && <span className="block text-xs text-text-3">{r.manager}</span>}
      </td>
      <td className="py-3 pr-3 align-top">
        <span className={`block text-sm font-medium ${r.tier === "critical" ? "text-critical-ink" : "text-text"}`}>{top.label}</span>
        {r.reasons.length > 1 && <span className="block text-xs text-text-3">Also: {r.reasons.slice(1).map((x) => x.label).join(" · ")}</span>}
      </td>
      <td className="hidden py-3 pr-3 align-top text-sm whitespace-nowrap text-text-2 tabular md:table-cell">{impact ?? <span className="text-text-3">—</span>}</td>
      <td className="py-3 pr-5 text-right align-top whitespace-nowrap">
        <Link href={act.href} className="inline-flex min-h-8 items-center rounded-md border border-border bg-surface px-3 text-[13px] font-medium hover:bg-surface-2">{act.label}</Link>
      </td>
    </tr>
  );
}

/**
 * Home's prioritized action queue: every client that needs attention (same rule
 * as Clients), Critical first, with the evidence, the budget impact when it's a
 * forecast, the manager and the one next step.
 */
export function ActionQueue({ rows, total }: { rows: RankedAttention[]; total: number }) {
  const head = (
    <thead className="border-b border-border text-left text-xs text-text-3">
      <tr>
        <th scope="col" className="py-2.5 pl-5"><span className="sr-only">Severity</span></th>
        <th scope="col" className="py-2.5 pr-3 font-medium">Client</th>
        <th scope="col" className="py-2.5 pr-3 font-medium">Issue and evidence</th>
        <th scope="col" className="hidden py-2.5 pr-3 font-medium md:table-cell">Budget impact</th>
        <th scope="col" className="py-2.5 pr-5 text-right font-medium">Next step</th>
      </tr>
    </thead>
  );
  return (
    <section aria-labelledby="action-queue" className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-3 px-5 pt-5 pb-3">
        <h2 id="action-queue" className="text-[15px] font-semibold">Action queue <span className="font-normal text-text-3">· {rows.length} of {total} client{total === 1 ? "" : "s"}</span></h2>
        <Link href="/clients?filter=attention" className="text-[13px] font-medium text-brand-text hover:underline">Open in Clients</Link>
      </div>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 px-5 pb-5 text-sm text-text-2"><CheckCircle2 className="h-4 w-4 text-good-ink" aria-hidden /> All clear. None of your {total} client{total === 1 ? "" : "s"} needs attention.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            {head}
            <tbody className="divide-y divide-border">{rows.slice(0, VISIBLE).map((r) => <Row key={r.id} r={r} />)}</tbody>
          </table>
          {rows.length > VISIBLE && (
            <details className="group border-t border-border">
              <summary className="cursor-pointer list-none px-5 py-3 text-sm font-medium text-brand-text hover:bg-surface-2">
                <span className="group-open:hidden">Show {rows.length - VISIBLE} more</span><span className="hidden group-open:inline">Show fewer</span>
              </summary>
              <table className="w-full min-w-[640px] text-sm"><tbody className="divide-y divide-border border-t border-border">{rows.slice(VISIBLE).map((r) => <Row key={r.id} r={r} />)}</tbody></table>
            </details>
          )}
        </div>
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
    { label: "Data or connection problems", n: connection, href: "/insights", tone: "watch" },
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
