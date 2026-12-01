import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireAgencyStaff } from "@/server/access";
import { loadReportsWorkspace, type WorkspaceRow } from "@/server/report-workflow";
import { parseReportsFilter, readinessChecks, REPORTS_NEXT_ACTION, REPORTS_STATUS_LABEL, REPORTS_STATUS_ORDER, reportsStatus, type ReportsStatus } from "@/lib/report-workflow";
import { formatDate, relativeTime } from "@/lib/time";
import { PageHeader } from "@/components/ui/page-header";
import { ReportRow } from "./report-row";
import { InfoTip } from "@/components/ui/info-tip";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { Card } from "@/components/ui/card";
import { Dot } from "@/components/status-dot";
import { cn } from "@/components/ui/cn";
import { LIVE_CONTENT_NOTE } from "@/components/reports/report-workflow";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

const TONE: Record<ReportsStatus, StatusTone> = { needs_setup: "setup", needs_review: "warning", ready: "ok", scheduled: "info", delivered: "ok" };

const ago = (d: Date) => relativeTime(d.toISOString()).toLowerCase();

/** One readiness check: a tick or a dash, with the words beside it. */
function Check1({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", ok ? "text-text-2" : "text-warning-ink")}>
      {ok ? <Check className="h-3.5 w-3.5 text-good-ink" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
      {label}
      <span className="sr-only">{ok ? ": done" : ": not yet"}</span>
    </span>
  );
}

function ReadinessCell({ r }: { r: WorkspaceRow }) {
  const c = readinessChecks(r.facts);
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
      <Check1 ok={c.summary} label="Summary approved" />
      <Check1 ok={c.nextSteps} label={r.facts.draftNextSteps ? `Next steps (${r.facts.draftNextSteps} draft${r.facts.draftNextSteps === 1 ? "" : "s"})` : "Next steps"} />
      <Check1 ok={c.data} label={c.data ? "Data fresh" : "Data stale"} />
    </div>
  );
}

function Delivery({ r }: { r: WorkspaceRow }) {
  const e = r.lastEmail;
  return (
    <div className="flex flex-col gap-0.5">
      {r.schedule.text && !r.schedule.paused ? (
        <span className="flex items-center gap-2"><Dot tone="good" /> {r.schedule.text}</span>
      ) : (
        <span className="text-text-3">{r.schedule.paused ? "Schedule paused" : "Not scheduled"}</span>
      )}
      <span className="text-xs text-text-3">
        {e
          ? <>Last email {ago(e.at)}: {e.status === "sent" ? <span className="text-good-ink">sent</span> : e.status === "failed" ? <span className="text-critical-ink">failed</span> : <span className="text-warning-ink">not delivered (email not set up)</span>}</>
          : r.lastSentAt ? <>Last sent {ago(r.lastSentAt)}</> : r.schedule.nextRunAt ? <>Next {r.schedule.nextRunAt.toLocaleString("en-US", { timeZone: r.schedule.timezone, month: "short", day: "numeric" })}</> : "Never emailed"}
      </span>
    </div>
  );
}

function Engagement({ r }: { r: WorkspaceRow }) {
  const ways = [r.activeLinks > 0 && `${r.activeLinks} link${r.activeLinks === 1 ? "" : "s"}`, r.logins > 0 && `${r.logins} login${r.logins === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-text-2">{r.lastViewed ? `Viewed ${ago(r.lastViewed)}` : <span className="text-text-3">Never viewed</span>}</span>
      <span className="text-xs text-text-3">{ways || "No links or logins"}</span>
    </div>
  );
}

/**
 * Agency-wide Reports: which reports need attention, which are ready and which
 * have been delivered. One status and one next action per client; readiness,
 * delivery (schedule, last email from the email log) and engagement open under
 * Details. Filter by status (?status=; the old not_set_up key still works).
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAgencyStaff();
  const filter = parseReportsFilter((await searchParams).status);
  const all = (await loadReportsWorkspace(user)).map((r) => ({ ...r, status: reportsStatus(r.facts, { periodTo: r.period.to, lastEmail: r.lastEmail, lastViewed: r.lastViewed }) }));
  const counts = Object.fromEntries(REPORTS_STATUS_ORDER.map((k) => [k, all.filter((r) => r.status === k).length])) as Record<ReportsStatus, number>;
  const rows = filter ? all.filter((r) => r.status === filter) : all;
  const actionHref = (r: (typeof all)[number]) => (r.status === "needs_setup" ? `/clients/${r.id}/share` : `/clients/${r.id}`);
  const attention = counts.needs_setup + counts.needs_review;
  // When every client reports on the same period (the usual case), say it once in the header instead of on every row.
  const periodText = (p: (typeof all)[number]["period"]) => `${p.label}: ${formatDate(p.from)} – ${formatDate(p.to, { month: "short", day: "numeric", year: "numeric" })}`;
  const shared = all.length > 0 && all.every((r) => periodText(r.period) === periodText(all[0].period)) ? periodText(all[0].period) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <PageHeader
        className="mb-0"
        title="Reports"
        meta={<span>{shared && <>{shared} · </>}{attention > 0 ? `${attention} need attention` : "Nothing needs attention"} · {counts.ready + counts.scheduled} ready · {counts.delivered} delivered</span>}
        actions={user.role === "AGENCY_ADMIN" ? <Link href="/settings/reports" className={buttonVariants({ variant: "outline" })}>Report templates</Link> : undefined}
      />

      <nav aria-label="Filter by status" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0 scroll-cue [--cue-bg:var(--background)]">
        {[null, ...REPORTS_STATUS_ORDER].map((k) => {
          const on = filter === k;
          return (
            <Link
              key={k ?? "all"}
              href={k ? `/reports?status=${k}` : "/reports"}
              aria-current={on ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-9",
                on ? "border-brand bg-selected font-medium text-text" : "border-border bg-surface text-text-2 hover:bg-surface-2 hover:text-text",
              )}
            >
              {k ? REPORTS_STATUS_LABEL[k] : "All"} <span className="text-text-3 tabular">{k ? counts[k] : all.length}</span>
            </Link>
          );
        })}
        <span className="flex shrink-0 items-center">
          <InfoTip
            label="What the statuses mean"
            text={`Needs review: the summary, next steps or data aren't ready. Not shared yet: reviewed, but there's no schedule, live link or client login. Ready: the summary for the period is approved, at least one next step is approved with no drafts waiting, and the data synced within about a day. Scheduled: ready, with a scheduled email. Delivered: the client has this period's report. ${LIVE_CONTENT_NOTE}`}
          />
        </span>
      </nav>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-text-3">No clients with this status.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <ReportRow
                key={r.id}
                name={r.name}
                head={
                  <>
                    <Link href={`/clients/${r.id}`} className="min-w-0 truncate font-medium hover:underline max-sm:basis-full md:w-56">{r.name}</Link>
                    <StatusLabel tone={TONE[r.status]} className="md:w-36">{REPORTS_STATUS_LABEL[r.status]}</StatusLabel>
                    {!shared && <span className="text-xs text-text-3 max-lg:hidden">{periodText(r.period)}</span>}
                  </>
                }
                action={
                  <Link href={actionHref(r)} className={buttonVariants({ variant: r.status === "needs_setup" || r.status === "needs_review" ? "default" : "outline", size: "sm", className: "max-md:min-h-11" })}>
                    {REPORTS_NEXT_ACTION[r.status]}<span className="sr-only"> {r.name}</span>
                  </Link>
                }
              >
                <div className="grid gap-3 text-sm md:grid-cols-3">
                  <div><p className="mb-1 text-xs font-medium text-text-3">Report status</p><ReadinessCell r={r} /></div>
                  <div><p className="mb-1 text-xs font-medium text-text-3">Delivery</p><Delivery r={r} /></div>
                  <div><p className="mb-1 text-xs font-medium text-text-3">Engagement</p><Engagement r={r} /></div>
                </div>
                {!shared && <p className="mt-2 text-xs text-text-3 lg:hidden">{periodText(r.period)}</p>}
              </ReportRow>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
