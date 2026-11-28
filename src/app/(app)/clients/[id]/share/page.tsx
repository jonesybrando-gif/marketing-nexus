import Link from "next/link";
import { clientBackHref } from "@/lib/client-nav";
import { ChevronLeft, ExternalLink, Eye, Link2, Lock, Mail, UserPlus } from "lucide-react";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { getClientTemplate } from "@/server/report-templates";
import { listShareLinks } from "@/server/share-links";
import { getClientSchedule } from "@/server/scheduled-reports";
import { emailConfigured } from "@/server/email";
import { describeSchedule } from "@/lib/report-schedule";
import { PRESET_LABEL } from "@/lib/date-ranges";
import { formatDate, relativeTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { deleteScheduleAction, revokeShareLinkAction } from "./actions";
import { CopyButton, CreateShareLinkForm, InviteClientForm, RevokeButton, ScheduleForm } from "./forms";
import { LIVE_CONTENT_NOTE } from "@/components/reports/report-workflow";
import { ActionButton } from "@/components/action-button";

export const dynamic = "force-dynamic";

const RANGES = ["mtd", "last_month", "last_7", "last_30", "last_90"] as const;

export default async function ShareLinksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const back = clientBackHref(id, await searchParams);
  const user = await requireClientEdit(id);
  const [client, { template }, links, schedule] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id }, select: { name: true, timezone: true, users: { where: { deactivatedAt: null }, select: { id: true, name: true, email: true, passwordHash: true, lastLoginAt: true }, orderBy: { name: "asc" } } } }),
    getClientTemplate(user.agencyId, id),
    listShareLinks(id),
    getClientSchedule(id),
  ]);
  const now = new Date();
  const activeLinks = links.filter((l) => !l.revokedAt && !(l.expiresAt && l.expiresAt <= now)).length;
  const ranges: [string, string][] = [["template", `Report default (${PRESET_LABEL[template.defaultRange].toLowerCase()})`], ...RANGES.map((r) => [r, PRESET_LABEL[r]] as [string, string])];

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
      <div>
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" /> {client.name}</Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Share {client.name}&apos;s report</h1>
        <p className="max-w-[90ch] text-sm text-text-2">
          Every option shows the client-facing version (the sections chosen in <Link className="underline" href={`/clients/${id}/report`}>Customize report</Link>), never your internal notes or AI suggestions.{" "}
          <Link className="font-medium text-brand-text hover:underline" href={`/clients/${id}?preview=client`}><Eye className="mr-0.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />Preview as client</Link>
        </p>
      </div>

      {/* The three ways to get the report to the client. */}
      <nav aria-label="Ways to share" className="grid gap-3 md:grid-cols-3">
        {[
          { href: "#links", Icon: Link2, title: "Share report link", body: "A live link they open in a browser without signing in. Password and expiry optional.", status: activeLinks ? `${activeLinks} active link${activeLinks === 1 ? "" : "s"}` : "No active links" },
          { href: "#schedule", Icon: Mail, title: "Email report", body: "Send the PDF with the summary in the message, now or on a schedule.", status: schedule?.enabled ? describeSchedule(schedule) : schedule ? "Schedule paused" : "Not scheduled" },
          { href: "#portal", Icon: UserPlus, title: "Invite client to portal", body: "A login so they can see their reports and download PDFs any time.", status: client.users.length ? `${client.users.length} client login${client.users.length === 1 ? "" : "s"}` : "No client logins" },
        ].map(({ href, Icon, title, body, status }) => (
          <a key={href} href={href} className="flex flex-col gap-1 rounded-xl border border-border bg-surface px-5 py-4 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60">
            <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-text-2" aria-hidden /> {title}</span>
            <span className="text-xs text-text-3">{body}</span>
            <span className="mt-1 text-xs font-medium text-text-2">{status}</span>
          </a>
        ))}
      </nav>
      <p className="-mt-3 text-xs text-text-3">{LIVE_CONTENT_NOTE}</p>

      <Card id="links" className="scroll-mt-4">
        <CardHeader>
          <CardTitle>Share report link</CardTitle>
          <CardDescription>Anyone with the link can view the report and download the PDF. The figures update as new data syncs; ranges like “Last month” move forward with the calendar.</CardDescription>
        </CardHeader>
        <CardContent><CreateShareLinkForm clientId={id} ranges={ranges} /></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your links</CardTitle>
          <CardDescription>Views and the last visit for each link. Turn a link off at any time; it stops working immediately.</CardDescription>
        </CardHeader>
        {links.length === 0 ? (
          <CardContent><p className="text-sm text-text-3">No links yet.</p></CardContent>
        ) : (
          <Table>
            <THead>
              <tr><TH className="pl-5">Link</TH><TH>Range</TH><TH>Status</TH><TH className="text-right">Views</TH><TH>Last viewed</TH><TH className="pr-5 text-right">Actions</TH></tr>
            </THead>
            <TBody>
              {links.map((l) => {
                const expired = !!l.expiresAt && l.expiresAt <= now;
                const active = !l.revokedAt && !expired;
                return (
                  <TR key={l.id}>
                    <TD className="pl-5">
                      <div className="flex items-center gap-1.5 font-medium">{l.label ?? `${client.name} · ${l.range ? PRESET_LABEL[l.range as keyof typeof PRESET_LABEL] ?? l.range : "Report default"}`}{l.hasPassword && <Lock className="h-3.5 w-3.5 text-text-3" aria-label="Password protected" />}</div>
                      <div className="text-xs text-text-3">Created {formatDate(l.createdAt.toISOString().slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</div>
                    </TD>
                    <TD className="text-sm">{l.range ? PRESET_LABEL[l.range as keyof typeof PRESET_LABEL] ?? l.range : "Report default"}</TD>
                    <TD>
                      {l.revokedAt ? <Badge variant="neutral">Turned off</Badge> : expired ? <Badge variant="warning">Expired</Badge> : <Badge variant="good">Active</Badge>}
                      <div className="mt-0.5 text-xs text-text-3">{active ? (l.expiresAt ? `Expires ${formatDate(l.expiresAt.toISOString().slice(0, 10))}` : "No expiry") : ""}</div>
                    </TD>
                    <TD className="text-right">{l.viewCount}</TD>
                    <TD className="text-sm text-text-2">{l.lastViewedAt ? relativeTime(l.lastViewedAt.toISOString()) : "Never"}</TD>
                    <TD className="pr-5">
                      <div className="flex flex-wrap justify-end gap-2">
                        {active && l.url && (
                          <>
                            <CopyButton text={l.url} label="Copy" />
                            <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-xs hover:bg-surface-2"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open</a>
                          </>
                        )}
                        {active && (
                          <RevokeButton action={revokeShareLinkAction.bind(null, id, l.id)} />
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
        <div className="h-3" />
      </Card>

      <Card id="schedule" className="scroll-mt-4">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>Email report</CardTitle>
              <CardDescription>
                Send the client-facing PDF with the executive summary in the message: now, or automatically on a set day.
                {schedule && (schedule.enabled
                  ? <> {describeSchedule(schedule)} ({client.timezone}).{schedule.nextRunAt && <> Next: {schedule.nextRunAt.toLocaleString("en-US", { timeZone: client.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.</>}</>
                  : <> Paused.</>)}
                {schedule?.lastSentAt && <> Last sent {relativeTime(schedule.lastSentAt.toISOString()).toLowerCase()}.</>}
              </CardDescription>
            </div>
            {schedule && <ActionButton action={deleteScheduleAction.bind(null, id)} label="Delete schedule" variant="ghost" confirm="Delete this schedule? No more reports are sent automatically." />}
          </div>
          {!emailConfigured() && <p className="mt-1 text-xs text-warning-ink">Outgoing email isn&apos;t set up (SMTP_URL and EMAIL_FROM), so scheduled emails are skipped until it is. “Send now” records a copy in Settings → Email log.</p>}
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      <Card id="portal" className="scroll-mt-4">
        <CardHeader>
          <CardTitle>Invite client to portal</CardTitle>
          <CardDescription>A client login sees only {client.name}, read-only: the Report and the channel tabs that are connected. They get a one-time link to set a password.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {client.users.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {client.users.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="min-w-0"><span className="font-medium">{u.name}</span> <span className="text-text-3">{u.email}</span></span>
                  <span className="text-xs text-text-2">{!u.passwordHash ? <Badge variant="warning">Invited</Badge> : u.lastLoginAt ? `Last signed in ${relativeTime(u.lastLoginAt.toISOString()).toLowerCase()}` : "Never signed in"}</span>
                </li>
              ))}
            </ul>
          )}
          {user.role === "AGENCY_ADMIN" ? (
            <InviteClientForm clientId={id} />
          ) : (
            <p className="text-sm text-text-2">Only an admin can invite client logins. Ask an admin to invite them from this page or Settings › Team.</p>
          )}
          {user.role === "AGENCY_ADMIN" && <p className="text-xs text-text-3">Resend or cancel invitations, and turn logins off, in <Link href="/settings/team" className="text-brand-text hover:underline">Settings › Team</Link>.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
