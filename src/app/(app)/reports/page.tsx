import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireAgencyStaff } from "@/server/access";
import { loadReportsWorkspace, type WorkspaceRow } from "@/server/report-workflow";
import { parseReadinessFilter, readinessChecks, READINESS_LABEL, READINESS_ORDER, reportReadiness, type Readiness } from "@/lib/report-workflow";
import { formatDate, relativeTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dot } from "@/components/status-dot";
import { cn } from "@/components/ui/cn";
import { LIVE_CONTENT_NOTE } from "@/components/reports/report-workflow";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

const BADGE: Record<Readiness, "neutral" | "warning" | "good" | "info"> = { not_set_up: "neutral", needs_review: "warning", ready: "good", scheduled: "info" };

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
 * Agency-wide report workspace: for each client, whether this period's report
 * is ready (summary approved, next steps approved, data fresh), how it's
 * delivered (schedule, last email and its status from the email log) and when
 * the client last looked. Filter by status; each row opens the client's Report.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAgencyStaff();
  const filter = parseReadinessFilter((await searchParams).status);
  const all = (await loadReportsWorkspace(user)).map((r) => ({ ...r, status: reportReadiness(r.facts) }));
  const counts = Object.fromEntries(READINESS_ORDER.map((k) => [k, all.filter((r) => r.status === k).length])) as Record<Readiness, number>;
  const rows = filter ? all.filter((r) => r.status === filter) : all;
  const unshared = counts.not_set_up;
  const action = (r: (typeof all)[number]) =>
    r.status === "not_set_up"
      ? <Link href={`/clients/${r.id}/share`} className={buttonVariants({ variant: "outline", size: "sm" })}>Set up</Link>
      : r.status === "needs_review"
        ? <Link href={`/clients/${r.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>Review</Link>
        : <Link href={`/clients/${r.id}`} className="font-medium text-brand-text hover:underline">Open</Link>;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="max-w-[70ch] text-sm text-text-2">
          Whether each client&apos;s report is ready, how it gets to them and when they last looked.{" "}
          {unshared > 0 ? <>{unshared} client{unshared === 1 ? " doesn't" : "s don't"} get a report yet.</> : "Every client gets a report."}
        </p>
      </div>
      {unshared > 0 && (() => {
        const first = all.find((r) => r.status === "not_set_up")!;
        return (
          // The gap is the headline: most clients have no report yet, so lead with how to fix that.
          <Card className="overflow-hidden">
            <div className="grid gap-6 p-6 md:grid-cols-[1fr_280px] md:items-center">
              <div>
                <p className="text-xs font-semibold tracking-widest text-brand-text uppercase">Reports</p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight">{unshared} of {all.length} clients don&apos;t get a report yet</h2>
                <p className="mt-2 max-w-[60ch] text-sm text-text-2">Each client can get a live link, a login, or a branded PDF by email every month. It opens with four plain answers: what you spent, what you got, whether it&apos;s improving and what&apos;s next.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/clients/${first.id}/share#schedule`} className={buttonVariants()}>Set up {first.name}</Link>
                  <Link href="/settings/reports" className={buttonVariants({ variant: "outline" })}>Default report layout</Link>
                </div>
              </div>
              <div aria-hidden className="hidden rounded-lg border border-border bg-surface-2 p-3 shadow-sm md:block">
                <div className="h-1.5 w-full rounded-full bg-brand" />
                <div className="mt-3 h-2 w-24 rounded bg-text/70" />
                <div className="mt-1.5 h-1.5 w-36 rounded bg-text-3/40" />
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((i) => <div key={i} className="rounded border border-border bg-surface p-1.5"><div className="h-1 w-6 rounded bg-text-3/40" /><div className="mt-1 h-2 w-8 rounded bg-text/70" /></div>)}
                </div>
                <div className="mt-2 h-10 rounded border border-border bg-surface" />
              </div>
            </div>
          </Card>
        );
      })()}

      <nav aria-label="Filter by status" className="-mb-2 flex flex-wrap gap-2">
        {[null, ...READINESS_ORDER].map((k) => {
          const on = filter === k;
          return (
            <Link
              key={k ?? "all"}
              href={k ? `/reports?status=${k}` : "/reports"}
              aria-current={on ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                on ? "border-brand bg-selected font-medium text-text" : "border-border bg-surface text-text-2 hover:bg-surface-2 hover:text-text",
              )}
            >
              {k ? READINESS_LABEL[k] : "All"} <span className="text-text-3 tabular">{k ? counts[k] : all.length}</span>
            </Link>
          );
        })}
      </nav>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-text-3">No clients with this status.</p>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-1.5 px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/clients/${r.id}`} className="text-sm font-medium hover:underline">{r.name}</Link>
                    <Badge variant={BADGE[r.status]}>{READINESS_LABEL[r.status]}</Badge>
                  </div>
                  <ReadinessCell r={r} />
                  <div className="text-[13px]"><Delivery r={r} /></div>
                  <div className="text-[13px]"><Engagement r={r} /></div>
                </li>
              ))}
            </ul>
            <div className="max-md:hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-text-2">
                    <th scope="col" className="px-5 py-3 font-medium">Client</th>
                    <th scope="col" className="px-4 py-3 font-medium">Report readiness</th>
                    <th scope="col" className="px-4 py-3 font-medium">Delivery</th>
                    <th scope="col" className="px-4 py-3 font-medium">Engagement</th>
                    <th scope="col" className="px-5 py-3"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => (
                    <tr key={r.id} className="align-top hover:bg-surface-2">
                      <td className="px-5 py-3">
                        <Link href={`/clients/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                        <div className="mt-1"><Badge variant={BADGE[r.status]}>{READINESS_LABEL[r.status]}</Badge></div>
                      </td>
                      <td className="px-4 py-3">
                        <ReadinessCell r={r} />
                        <p className="mt-1 text-xs text-text-3">{r.period.label}: {formatDate(r.period.from)} – {formatDate(r.period.to, { month: "short", day: "numeric", year: "numeric" })}</p>
                      </td>
                      <td className="px-4 py-3"><Delivery r={r} /></td>
                      <td className="px-4 py-3"><Engagement r={r} /></td>
                      <td className="px-5 py-3 text-right">{action(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
      <p className="text-xs text-text-3">
        Ready means the summary for the period is approved, at least one next step is approved with no drafts waiting, and the data synced within about a day. {LIVE_CONTENT_NOTE}
      </p>
      {user.role === "AGENCY_ADMIN" && <p className="text-sm text-text-3">Report layout, sections and the agency default range are under <Link href="/settings/reports" className="text-brand-text hover:underline">Settings › Reports</Link>.</p>}
    </div>
  );
}
