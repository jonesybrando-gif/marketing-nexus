import { loadOnHover } from "@/lib/link-hover";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { AttentionKind, AttentionReason } from "@/lib/portfolio";
import { Dot } from "../status-dot";
import { issueHref, type IssueKind } from "@/lib/issue-links";

export interface AttentionClient {
  id: string;
  name: string;
  reasons: AttentionReason[];
  tier: "critical" | "watch";
}

/**
 * The one thing to do about a client's most important reason. A critical
 * alert is named by its label ("Ad account disconnected", "Spend stopped"),
 * so the action follows what it says.
 */
export function actionFor(kind: AttentionKind, id: string, label = ""): { href: string; label: string } {
  // Destinations from the shared issue mapping (lib/issue-links), the same places Clients › Needs attention opens.
  const to = (k: IssueKind) => issueHref({ kind: k, clientId: id });
  switch (kind) {
    case "disconnected":
      return { href: to("ads_disconnected"), label: "Reconnect" };
    case "alerts":
      if (/disconnected|sync failing/i.test(label)) return { href: to("ads_disconnected"), label: "Reconnect" };
      if (/spend stopped/i.test(label)) return { href: to("spend_stopped"), label: "Review campaigns" };
      if (/overspending/i.test(label)) return { href: to("budget_adjust"), label: "Review budget" };
      if (/no conversions/i.test(label)) return { href: to("tracking"), label: "Check tracking" };
      return { href: to("alert"), label: "View alert" };
    case "over":
    case "under":
      return { href: to("budget_adjust"), label: "Review budget" };
    case "stale":
      return { href: to("stale_data"), label: "Check data" };
    case "cpr_up":
      return { href: to("cpa_up"), label: "Investigate" };
    case "results_down":
      return { href: to("results_down"), label: "Investigate" };
    default:
      return { href: `/clients/${id}`, label: "Investigate" };
  }
}

/**
 * Home: the few clients to look at first — Critical before Watch — each with
 * one short reason and one action. The full list lives on Clients.
 */
export function NeedsAttention({ clients, total, limit = 5 }: { clients: AttentionClient[]; total: number; limit?: number }) {
  return (
    <section aria-labelledby="needs-attention" className="rounded-xl border border-border bg-surface">
      <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-2">
        <h2 id="needs-attention" className="text-[15px] font-semibold">Needs attention</h2>
        {clients.length > 0 && <Link href="/clients?filter=attention" className="text-[13px] font-medium text-brand-text hover:underline">View all {clients.length}</Link>}
      </div>
      {clients.length === 0 ? (
        <p className="flex items-center gap-2 px-5 pt-1 pb-5 text-sm text-text-2">
          <CheckCircle2 className="h-4 w-4 text-good-ink" aria-hidden /> All clear. None of your {total} client{total === 1 ? "" : "s"} needs attention.
        </p>
      ) : (
        <ul className="px-2 pb-2">
          {clients.slice(0, limit).map((c) => {
            const top = c.reasons[0];
            const act = actionFor(top.kind, c.id, top.label);
            return (
              <li key={c.id} className="flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-2">
                <Dot tone={c.tier} />
                <span className="sr-only">{c.tier === "critical" ? "Critical" : "Watch"}:</span>
                <Link {...loadOnHover} href={`/clients/${c.id}`} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text">{c.name}</span>
                  <span className="block text-[13px] text-text-2">
                    {/* Say what's wrong, so you can decide without clicking. */}
                    {c.reasons.slice(0, 2).map((r) => r.label).join(" · ")}
                    {c.reasons.length > 2 && <span className="text-text-3"> · +{c.reasons.length - 2} more</span>}
                  </span>
                </Link>
                <Link href={act.href} className="shrink-0 rounded-md px-2 py-1 text-[13px] font-semibold text-brand-text hover:bg-surface hover:underline">
                  {act.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
