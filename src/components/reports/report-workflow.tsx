import Link from "next/link";
import { ArrowRight, Check, Eye } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { loadWorkflowFacts } from "@/server/report-workflow";
import { nextWorkflowAction, REPORT_STATUS_LABEL, reportStatus, workflowStages, workflowSteps, type ReportStatus, type StepKey, type WorkflowFacts } from "@/lib/report-workflow";
import { formatDate } from "@/lib/time";
import { buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { cn } from "@/components/ui/cn";

/** What editing does to what's already been shared. Checked against /r/[token] and sendScheduledReport. */
export const LIVE_CONTENT_NOTE =
  "Live links and client logins always show what's approved now (edits to an approved summary show right away). Scheduled PDFs are built when they're sent, from what's approved then. Approval is per date range.";

export const STATUS_TONE: Record<ReportStatus, StatusTone> = { draft: "setup", ready_for_approval: "warning", approved: "ok", scheduled: "info", delivered: "ok" };

/**
 * Staff only, at the top of a client's Report tab: the report's status, the
 * one next action, and Review → Approve → Share. Each stage is the existing
 * steps grouped (src/lib/report-workflow.ts): nothing is skipped or loosened.
 * The five steps and what the client reads now are under Details.
 */
export async function ReportWorkflow({ rep, hrefs, facts: given }: { rep: ClientReport; hrefs: Record<StepKey, string>; facts?: Promise<WorkflowFacts> }) {
  const facts = await (given ?? loadWorkflowFacts(rep));
  const steps = workflowSteps(facts);
  const stages = workflowStages(steps);
  const status = reportStatus(facts);
  const next = nextWorkflowAction(steps);
  const s = facts.summary;
  const ns = facts.nextSteps;
  const period = `${formatDate(rep.range.from)} – ${formatDate(rep.range.to, { month: "short", day: "numeric", year: "numeric" })}`;
  const published = [
    !s.shownToClient ? "no Performance Summary (switched off)" : s.approved ? "your approved summary" : "the automatic summary from the figures",
    ns.clientVisible ? `${ns.clientVisible} approved next step${ns.clientVisible === 1 ? "" : "s"}` : "no next steps",
  ];
  const drafts = [
    s.unapprovedDraft ? (s.approved ? "a newer summary (not approved)" : "this period's summary (not approved)") : null,
    ns.drafts ? `${ns.drafts} draft next step${ns.drafts === 1 ? "" : "s"}` : null,
    "AI suggestions and internal notes",
  ].filter(Boolean);
  const stageHref = (st: (typeof stages)[number]) => hrefs[st.steps.find((x) => x.state === "todo")?.key ?? st.steps[0].key];

  return (
    <section aria-labelledby="report-workflow" className="rounded-xl border border-border bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="report-workflow" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          This period&apos;s report <StatusLabel tone={STATUS_TONE[status]} variant="soft" className="sm:hidden">{REPORT_STATUS_LABEL[status]}</StatusLabel>
          <span className="font-normal text-text-3 max-sm:hidden">{period}</span>
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:w-full">
          <Link href={hrefs.preview} scroll={false} className={buttonVariants({ variant: next ? "outline" : "default", size: "sm", className: "max-sm:flex-1" })}>
            <Eye className="h-3.5 w-3.5" aria-hidden /> Preview as client
          </Link>
          {next && (
            <Link href={hrefs[next.step]} scroll={next.step === "summary" ? undefined : false} className={buttonVariants({ size: "sm", className: "max-sm:flex-1" })}>
              <span className="sr-only">Next: </span>{next.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <ol className="mt-2 grid grid-cols-3 gap-1" aria-label="Review, approve, share">
        {stages.map((st, i) => (
          <li key={st.key}>
            <Link href={stageHref(st)} scroll={false} className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 py-1.5 sm:gap-2.5 sm:px-2 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
              <span
                aria-hidden
                className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", st.done ? "bg-good-bg text-good-ink" : "border border-brand text-brand-text")}
              >
                {st.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {st.label}
                  <span className="sr-only">{st.done ? " (done)" : " (to do)"}</span>
                </span>
                <span className={cn("block truncate text-xs max-sm:sr-only", st.done ? "text-text-3" : "text-warning-ink")}>{st.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Disclosure summary="Details" className="mt-1">
        <div className="mt-2 flex flex-col gap-3 text-xs">
          <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {steps.map((st) => (
              <li key={st.key} className="flex items-baseline gap-2">
                <span aria-hidden className={cn("shrink-0", st.state === "done" ? "text-good-ink" : st.state === "todo" ? "text-warning-ink" : "text-text-3")}>
                  {st.state === "done" ? "✓" : st.state === "todo" ? "•" : "○"}
                </span>
                <Link href={hrefs[st.key]} scroll={st.key === "summary" ? undefined : false} className="font-medium hover:underline">{st.label}</Link>
                <span className="text-text-3">{st.detail}<span className="sr-only">{st.state === "done" ? " (done)" : st.state === "todo" ? " (to do)" : ""}</span></span>
              </li>
            ))}
          </ol>
          <p className="text-text-2"><span className="font-medium text-good-ink">Published:</span> {published.join(" · ")}.</p>
          <p className="text-text-2"><span className="font-medium">Team only:</span> {drafts.join(" · ")}.</p>
          <p className="text-text-3">{LIVE_CONTENT_NOTE}</p>
        </div>
      </Disclosure>
    </section>
  );
}
