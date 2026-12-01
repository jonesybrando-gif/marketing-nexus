import Link from "next/link";
import { clientBackHref, withReportQuery } from "@/lib/client-nav";
import { ChevronLeft, Download, ExternalLink, Eye, FileText, Lock, PenLine } from "lucide-react";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { getClientTemplate } from "@/server/report-templates";
import { listShareLinks } from "@/server/share-links";
import { getClientSchedule } from "@/server/scheduled-reports";
import { emailConfigured } from "@/server/email";
import { describeSchedule, SCHEDULE_RANGES } from "@/lib/report-schedule";
import { PRESET_LABEL } from "@/lib/date-ranges";
import { formatDate, relativeTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { deleteScheduleAction, revokeShareLinkAction } from "./actions";
import { CopyButton, CreateShareLinkForm, InviteClientForm, RevokeButton, ScheduleForm, SendNowForm } from "./forms";
import { ShareChooser } from "./share-chooser";
import { LIVE_CONTENT_NOTE } from "@/components/reports/report-workflow";
import { ActionButton } from "@/components/action-button";
import { exportHref } from "@/components/export-buttons";
import { firstView, REPORT_VIEW_LABEL, REPORT_VIEWS } from "@/lib/report-view";

export const dynamic = "force-dynamic";

const RANGES = ["mtd", "last_month", "last_7", "last_30", "last_90"] as const;

/** One option's panel: a heading, at most one line on what happens, then its fields. */
function Panel({ title, note, children, aside }: { title: string; note?: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="card-frame card-pad flex flex-col gap-4" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="type-section-title text-text">{title}</h2>
          {note && <p className="type-small text-text-2">{note}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export default async function ShareLinksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const back = clientBackHref(id, sp);
  const user = await requireClientEdit(id);
  const admin = user.role === "AGENCY_ADMIN";
  const [client, { template }, links, schedule] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id }, select: { name: true, timezone: true, reportFirstView: true, users: { where: { deactivatedAt: null }, select: { id: true, name: true, email: true, passwordHash: true, lastLoginAt: true }, orderBy: { name: "asc" } } } }),
    getClientTemplate(user.agencyId, id),
    listShareLinks(id),
    getClientSchedule(id),
  ]);
  const now = new Date();
  const activeLinks = links.filter((l) => !l.revokedAt && !(l.expiresAt && l.expiresAt <= now)).length;
  const ranges: [string, string][] = [["template", `Report default (${PRESET_LABEL[template.defaultRange].toLowerCase()})`], ...RANGES.map((r) => [r, PRESET_LABEL[r]] as [string, string])];
  const mail = emailConfigured();
  const clientEmails = client.users.map((u) => u.email).join(", ");
  const sendRange = (SCHEDULE_RANGES as readonly string[]).includes(template.defaultRange) ? (template.defaultRange as (typeof SCHEDULE_RANGES)[number]) : "last_month";
  const noEmail = !mail && (
    <p className="type-small text-warning-ink" role="note">Email isn&apos;t set up yet, so emails are recorded{admin ? " in Email history" : ""} but not delivered.</p>
  );
  const lastSent = schedule?.lastSentAt ? `Last sent ${relativeTime(schedule.lastSentAt.toISOString()).toLowerCase()}` : null;
  const history = admin && <Link href="/settings/email" className="text-sm text-text-2 hover:text-text hover:underline">Email history</Link>;

  const linkPanel = (
    <>
      <Panel title="Copy a report link" note="Anyone with the link can view the report and download the PDF.">
        <CreateShareLinkForm clientId={id} ranges={ranges} />
      </Panel>
      <Panel title="Your links" note={links.length ? "Turning a link off stops it working immediately." : undefined}>
        {links.length === 0 ? (
          <EmptyState kind="not-configured" size="sm" message="No links yet." />
        ) : (
          <div className="-mx-4 md:-mx-5">
            <Table>
              <THead>
                <tr><TH className="pl-5">Link</TH><TH className="hidden md:table-cell">Status</TH><TH className="hidden text-right md:table-cell">Views</TH><TH className="hidden md:table-cell">Last viewed</TH><TH className="pr-5 text-right">Actions</TH></tr>
              </THead>
              <TBody>
                {links.map((l) => {
                  const expired = !!l.expiresAt && l.expiresAt <= now;
                  const active = !l.revokedAt && !expired;
                  const range = l.range ? PRESET_LABEL[l.range as keyof typeof PRESET_LABEL] ?? l.range : "Report default";
                  return (
                    <TR key={l.id}>
                      <TD className="pl-5">
                        <div className="flex items-center gap-1.5 font-medium">{l.label ?? `${client.name} · ${range}`}{l.hasPassword && <Lock className="h-3.5 w-3.5 text-text-3" aria-label="Password protected" />}</div>
                        <div className="text-xs text-text-3">{range} · created {formatDate(l.createdAt.toISOString().slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</div>
                        {/* Phones: status and views under the name, so the actions stay on screen. */}
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-2 md:hidden">
                          {l.revokedAt ? <Badge variant="neutral">Turned off</Badge> : expired ? <Badge variant="warning">Expired</Badge> : <Badge variant="good">Active</Badge>}
                          <span>{l.viewCount} view{l.viewCount === 1 ? "" : "s"} · {l.lastViewedAt ? `last ${relativeTime(l.lastViewedAt.toISOString())}` : "never viewed"}</span>
                        </div>
                      </TD>
                      <TD className="hidden md:table-cell">
                        {l.revokedAt ? <Badge variant="neutral">Turned off</Badge> : expired ? <Badge variant="warning">Expired</Badge> : <Badge variant="good">Active</Badge>}
                        <div className="mt-0.5 text-xs text-text-3">{active ? (l.expiresAt ? `Expires ${formatDate(l.expiresAt.toISOString().slice(0, 10))}` : "No expiry") : ""}</div>
                      </TD>
                      <TD className="hidden text-right md:table-cell">{l.viewCount}</TD>
                      <TD className="hidden text-sm text-text-2 md:table-cell">{l.lastViewedAt ? relativeTime(l.lastViewedAt.toISOString()) : "Never"}</TD>
                      <TD className="pr-5">
                        <div className="flex flex-wrap justify-end gap-2">
                          {active && l.url && (
                            <>
                              <CopyButton text={l.url} label="Copy" />
                              <a href={l.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open</a>
                            </>
                          )}
                          {active && <RevokeButton action={revokeShareLinkAction.bind(null, id, l.id)} />}
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );

  const emailPanel = (
    <Panel title="Send by email" note="The client-facing PDF, with the summary in the message." aside={history}>
      {noEmail}
      <SendNowForm clientId={id} recipients={schedule?.recipients.join(", ") || clientEmails} ranges={[...SCHEDULE_RANGES]} defaultRange={sendRange} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-4">
        <Link href={`/clients/${id}/email`} className={buttonVariants({ variant: "outline" })}><PenLine className="h-4 w-4" aria-hidden /> Write a custom email</Link>
        <span className="type-small text-text-3">Draft an update yourself or with AI.</span>
      </div>
    </Panel>
  );

  const schedulePanel = (
    <Panel
      title="Schedule reports"
      note={
        schedule
          ? [schedule.enabled ? `${describeSchedule(schedule)} (${client.timezone})` : "Paused", schedule.enabled && schedule.nextRunAt ? `Next: ${schedule.nextRunAt.toLocaleString("en-US", { timeZone: client.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : null, lastSent].filter(Boolean).join(" · ")
          : "Email the PDF automatically each week or month."
      }
      aside={
        <span className="flex flex-wrap items-center gap-3">
          {history}
          {schedule && <ActionButton action={deleteScheduleAction.bind(null, id)} label="Delete schedule" variant="ghost" confirm="Delete this schedule? No more reports are sent automatically." />}
        </span>
      }
    >
      {noEmail}
      <ScheduleForm
        clientId={id}
        exists={!!schedule}
        values={{
          enabled: schedule?.enabled ?? true,
          frequency: schedule?.frequency ?? "monthly",
          dayOfMonth: schedule?.dayOfMonth ?? 3,
          dayOfWeek: schedule?.dayOfWeek ?? 1,
          recipients: (schedule?.recipients ?? client.users.map((u) => u.email)).join(", "),
          range: schedule?.range ?? "last_month",
        }}
      />
    </Panel>
  );

  // Download: the same PDF the client gets (the page's date range, the client's view), the other view,
  // the staff-only copy with internal notes, and the daily rows as CSV.
  const exportBase = `/api/reports/clients/${id}`;
  const clientFirst = firstView(client.reportFirstView);
  const pdfFor = (view: string, extra = "") => exportHref(exportBase, { ...sp, view }, "pdf", extra);
  const downloadPanel = (
    <Panel title="Download" note={`For the page's date range. The client's PDF is the ${REPORT_VIEW_LABEL[clientFirst]} view, exactly as they see it.`}>
      <div className="flex flex-wrap items-center gap-2">
        <a href={pdfFor(clientFirst)} download className={buttonVariants({})}><FileText className="h-4 w-4" aria-hidden /> PDF ({REPORT_VIEW_LABEL[clientFirst]})</a>
        {REPORT_VIEWS.filter((v) => v !== clientFirst).map((v) => (
          <a key={v} href={pdfFor(v)} download className={buttonVariants({ variant: "outline" })}><FileText className="h-4 w-4" aria-hidden /> PDF ({REPORT_VIEW_LABEL[v]})</a>
        ))}
        <a href={exportHref(exportBase, sp, "csv")} download className={buttonVariants({ variant: "outline" })}><Download className="h-4 w-4" aria-hidden /> CSV (every daily row)</a>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-4">
        <a href={pdfFor(clientFirst, "internal=1")} download className={buttonVariants({ variant: "ghost" })}><FileText className="h-4 w-4" aria-hidden /> PDF with internal notes</a>
        <span className="type-small text-text-3">For your team only: adds the AI&apos;s suggestions and supporting analysis.</span>
      </div>
    </Panel>
  );

  const portalPanel = (
    <Panel title="Invite to client portal" note={`A read-only login that sees only ${client.name}.`}>
      {client.users.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {client.users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0 break-words"><span className="font-medium">{u.name}</span> <span className="text-text-3">{u.email}</span></span>
              <span className="text-xs text-text-2">{!u.passwordHash ? <Badge variant="warning">Invited</Badge> : u.lastLoginAt ? `Last signed in ${relativeTime(u.lastLoginAt.toISOString()).toLowerCase()}` : "Never signed in"}</span>
            </li>
          ))}
        </ul>
      )}
      {admin ? (
        <>
          <InviteClientForm clientId={id} />
          <p className="text-xs text-text-3">They get a one-time link to set a password. Resend, cancel or turn logins off in <Link href="/settings/team" className="text-brand-text hover:underline">Team and permissions</Link>.</p>
        </>
      ) : (
        <p className="text-sm text-text-2">Only an admin can invite client logins.</p>
      )}
    </Panel>
  );

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
      <div>
        <Link href={back} className="inline-flex min-h-8 items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" aria-hidden /> {client.name}</Link>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 className="type-page-title text-text">Share report</h1>
          <Link className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline md:min-h-8" href={withReportQuery(`/clients/${id}?preview=client`, sp, { tab: false })}><Eye className="h-4 w-4" aria-hidden /> Preview as client</Link>
        </div>
        <p className="flex items-center gap-1 type-small text-text-2">
          Clients see the client-facing report only, never internal notes or AI suggestions.
          <InfoTip label="What clients see" text={LIVE_CONTENT_NOTE} align="end" />
        </p>
      </div>

      <ShareChooser
        initial={sp.option}
        status={{
          link: activeLinks ? `${activeLinks} active link${activeLinks === 1 ? "" : "s"}` : "No active links",
          email: lastSent ?? "Send the PDF now",
          schedule: schedule?.enabled ? describeSchedule(schedule) : schedule ? "Paused" : "Not scheduled",
          portal: client.users.length ? `${client.users.length} client login${client.users.length === 1 ? "" : "s"}` : "No client logins",
          download: "PDF or CSV",
        }}
        panels={{ link: linkPanel, email: emailPanel, schedule: schedulePanel, portal: portalPanel, download: downloadPanel }}
      />
    </div>
  );
}
