import Link from "next/link";
import { Check, Eye } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { loadWorkflowFacts } from "@/server/report-workflow";
import { workflowSteps, type StepKey } from "@/lib/report-workflow";
import { formatDate } from "@/lib/time";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

/** What editing does to what's already been shared. Checked against /r/[token] and sendScheduledReport. */
export const LIVE_CONTENT_NOTE =
  "Live links and client logins always show what's approved now (edits to an approved summary show right away). Scheduled PDFs are built when they're sent, from what's approved then. Approval is per date range.";

/**
 * Staff only, at the top of a client's Report tab: the monthly report as five
 * steps, each done or not from the report's real state, with a link to where
 * it's done; then what the client reads now against drafts they don't see.
 */
export async function ReportWorkflow({ rep, hrefs }: { rep: ClientReport; hrefs: Record<StepKey, string> }) {
  const facts = await loadWorkflowFacts(rep);
  const steps = workflowSteps(facts);
  const s = facts.summary;
  const ns = facts.nextSteps;
  const period = `${formatDate(rep.range.from)} – ${formatDate(rep.range.to, { month: "short", day: "numeric", year: "numeric" })}`;
  const published = [
    !s.shownToClient ? "no executive summary (switched off)" : s.approved ? "your approved summary" : "the automatic summary from the figures",
    ns.clientVisible ? `${ns.clientVisible} approved next step${ns.clientVisible === 1 ? "" : "s"}` : "no next steps",
  ];
  const drafts = [
    s.unapprovedDraft ? (s.approved ? "a newer summary (not approved)" : "this period's summary (not approved)") : null,
    ns.drafts ? `${ns.drafts} draft next step${ns.drafts === 1 ? "" : "s"}` : null,
    "AI suggestions and internal notes",
  ].filter(Boolean);

  return (
    <section aria-labelledby="report-workflow" className="rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-3">
        <h2 id="report-workflow" className="text-sm font-semibold">
          Monthly report <span className="font-normal text-text-3">· {period}</span>
        </h2>
        <Link href={hrefs.preview} scroll={false} className={buttonVariants({ size: "sm" })}>
          <Eye className="h-3.5 w-3.5" aria-hidden /> Preview as client
        </Link>
      </div>
      <ol className="grid gap-1 p-2 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((st) => (
          <li key={st.key}>
            <Link
              href={hrefs[st.key]}
              scroll={st.key === "summary" ? undefined : false}
              className="flex h-full items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                  st.state === "done" ? "bg-good-bg text-good-ink" : st.state === "todo" ? "border border-brand text-brand-text" : "bg-surface-2 text-text-2",
                )}
              >
                {st.state === "done" ? <Check className="h-3 w-3" /> : st.state === "info" ? <Eye className="h-3 w-3" /> : st.n}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {st.label}
                  <span className="sr-only">{st.state === "done" ? " (done)" : st.state === "todo" ? " (to do)" : ""}</span>
                </span>
                <span className={cn("block text-xs", st.state === "todo" ? "text-warning-ink" : "text-text-3")}>{st.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="grid gap-x-6 gap-y-2 border-t border-border px-4 py-3 text-xs md:grid-cols-2">
        <p>
          <span className="mr-1.5 inline-flex items-center rounded-full bg-good-bg px-2 py-0.5 font-medium text-good-ink">Published</span>
          <span className="text-text-2">The client sees: {published.join(" · ")}.</span>
        </p>
        <p>
          <span className="mr-1.5 inline-flex items-center rounded-full border border-border bg-surface-2 px-2 py-0.5 font-medium text-text-2">Draft</span>
          <span className="text-text-2">Only your team sees: {drafts.join(" · ")}.</span>
        </p>
        <p className="text-text-3 md:col-span-2">{LIVE_CONTENT_NOTE}</p>
      </div>
    </section>
  );
}
