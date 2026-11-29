import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { AlertType, Prisma } from "@prisma/client";
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { prisma } from "@/server/db";
import { requireAgencyStaff, userCanEditClient, visibleClientsWhere } from "@/server/access";
import { agencyStaff } from "@/server/action-owners";
import { aiConfigured } from "@/server/ai/assistant";
import { relativeTime } from "@/lib/time";
import { dateToIso, todayInTimeZone } from "@/lib/pacing/dates";
import { resolveAlertSettings } from "@/lib/alerts";
import { ALERT_KIND_LABEL, alertFixLink, displaySeverity, groupAlertsByCause, visibleAlerts, type AlertIssue } from "@/lib/alert-groups";
import {
  ALERT_WORKFLOW_LABEL,
  alertWorkflowStatus,
  dueLabel,
  earliestDue,
  effectiveOwnerId,
  eligibleOwners,
  groupOwnerId,
  isOverdue,
  matchesOwnerFilter,
  type AlertWorkflow,
  type OpportunityWorkflow,
} from "@/lib/action-items";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DemoBadge } from "@/components/status-badge";
import { AcknowledgeButton, AlertFilters, CheckNowButton, SnoozeControl } from "../alerts/buttons";
import { OwnerDueControl } from "./controls";
import { loadOpportunities, OpportunitiesList } from "./opportunities";

export const dynamic = "force-dynamic";
export const metadata = { title: "Action Center" };

const SEV = {
  critical: { Icon: AlertOctagon, cls: "text-critical-ink", label: "Critical", stripe: "border-l-critical" },
  warning: { Icon: AlertTriangle, cls: "text-warning-ink", label: "Warning", stripe: "border-l-warning" },
  info: { Icon: Info, cls: "text-info-ink", label: "Info", stripe: "border-l-info-ink" },
} as const;

/** Alert tabs. "open" keeps its old key so existing links land on Needs review. */
const TABS: { key: string; status: AlertWorkflow; hint: string }[] = [
  { key: "open", status: "needs_review", hint: "Open, and nobody is on it yet." },
  { key: "progress", status: "in_progress", hint: "Someone said “I'm on it”. These stay open until the problem clears; they close on their own, so there's nothing to mark done." },
  { key: "snoozed", status: "snoozed", hint: "Hidden for a while. They stay open, keep updating and still close on their own." },
  { key: "resolved", status: "resolved", hint: "Closed on their own when the problem cleared, in the last 14 days." },
];

const I_AM_ON_IT = "Moves it to In progress so the team knows you're on it. It doesn't resolve the alert: alerts close on their own when the problem clears.";

type Sp = { view?: string; status?: string; tab?: string; type?: string; client?: string; label?: string; owner?: string; due?: string };

const alertSelect = {
  id: true,
  type: true,
  severity: true,
  status: true,
  clientId: true,
  accountId: true,
  message: true,
  details: true,
  firstSeenAt: true,
  lastSeenAt: true,
  resolvedAt: true,
  snoozedUntil: true,
  acknowledgedById: true,
  ownerId: true,
  dueAt: true,
  account: { select: { platform: true, connection: { select: { id: true, platform: true, status: true } } } },
} satisfies Prisma.AlertSelect;

export default async function ActionCenterPage({ searchParams }: { searchParams: Promise<Sp> }) {
  // Agency staff only: client logins are sent to their own report.
  const user = await requireAgencyStaff();
  const sp = await searchParams;
  const view = sp.view === "opportunities" ? "opportunities" : "issues";
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const now = new Date();
  // Account managers only ever see their own clients.
  const [visibleClients, labels, agency, staff] = await Promise.all([
    prisma.client.findMany({
      where: visibleClientsWhere(user),
      select: {
        id: true,
        agencyId: true,
        name: true,
        timezone: true,
        mutedAlertTypes: true,
        primaryManagerId: true,
        assignments: { select: { userId: true } },
        labels: { select: { id: true, name: true, color: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.clientLabel.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { alertSettings: true } }),
    agencyStaff(user.agencyId),
  ]);
  const clientById = new Map(visibleClients.map((c) => [c.id, { ...c, today: todayInTimeZone(c.timezone, now) }]));
  const facts = new Map(visibleClients.map((c) => [c.id, { id: c.id, agencyId: c.agencyId, primaryManagerId: c.primaryManagerId, assignedUserIds: c.assignments.map((a) => a.userId) }]));
  const staffName = new Map(staff.map((u) => [u.id, u.name]));
  const ownerName = (id: string | null) => (id ? (id === user.id ? `${staffName.get(id) ?? "You"} (you)` : staffName.get(id) ?? "Former team member") : "No owner");
  /** Staff who can own work for all of these clients: admins and their managers. */
  const ownerOptions = (clientIds: (string | null)[]): [string, string][] =>
    eligibleOwners(staff, clientIds.map((id) => facts.get(id ?? "")).filter((f) => !!f)).map((u) => [u.id, u.id === user.id ? `${u.name} (you)` : u.name]);

  // Client and label filters narrow the clients; owner and due filters apply to each item.
  const clientIds = visibleClients
    .filter((c) => !sp.client || c.id === sp.client)
    .filter((c) => !sp.label || c.labels.some((l) => l.id === sp.label))
    .map((c) => c.id);
  const dueFilter = sp.due === "overdue" || sp.due === "set" || sp.due === "none" ? sp.due : undefined;
  const filtered = !!(sp.type || sp.client || sp.label || sp.owner || dueFilter);
  const passesDue = (due: string | null, overdue: boolean) => !dueFilter || (dueFilter === "overdue" ? overdue : dueFilter === "set" ? !!due : !due);

  // ---- Alerts: every open one (for the summary and tabs), resolved ones only on that tab.
  const typeWhere = sp.type && sp.type in ALERT_KIND_LABEL ? { type: sp.type as AlertType } : {};
  const [rawActive, rawResolved] = await Promise.all([
    prisma.alert.findMany({ where: { agencyId: user.agencyId, clientId: { in: clientIds }, ...typeWhere, status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: alertSelect, orderBy: [{ firstSeenAt: "desc" }], take: 1000 }),
    tab.status === "resolved" && view === "issues"
      ? prisma.alert.findMany({ where: { agencyId: user.agencyId, clientId: { in: clientIds }, ...typeWhere, status: "RESOLVED", resolvedAt: { gte: new Date(now.getTime() - 14 * 86_400_000) } }, select: alertSelect, orderBy: [{ firstSeenAt: "desc" }], take: 1000 })
      : Promise.resolve([]),
  ]);
  const enrich = (a: (typeof rawActive)[number]) => {
    const client = clientById.get(a.clientId ?? "");
    const workflow = alertWorkflowStatus(a, now);
    const due = a.dueAt ? dateToIso(a.dueAt) : null;
    const today = client?.today ?? todayInTimeZone("America/New_York", now);
    return {
      ...a,
      connection: a.account?.connection ?? null,
      platform: a.account?.platform ?? null,
      workflow,
      owner: effectiveOwnerId(a.ownerId, client?.primaryManagerId),
      due,
      today,
      overdue: isOverdue(due, today, workflow),
    };
  };
  type Row = ReturnType<typeof enrich>;
  // Muted types and alerts explained by another alert (underspend while spend stopped) are hidden,
  // judged separately for shown and snoozed alerts, as before. Then the owner and due filters.
  const muted = new Map(visibleClients.map((c) => [c.id, c.mutedAlertTypes as string[]]));
  const active = rawActive.map(enrich);
  const keep = (rows: Row[]) => rows.filter((a) => matchesOwnerFilter(a.owner, sp.owner, user.id) && passesDue(a.due, a.overdue));
  const shown = keep(visibleAlerts(active.filter((a) => a.workflow !== "snoozed"), muted));
  const snoozed = keep(visibleAlerts(active.filter((a) => a.workflow === "snoozed"), muted));
  const resolved = keep(rawResolved.map(enrich));
  const settings = resolveAlertSettings(agency.alertSettings);
  const opts = { campaignNoSpendDays: settings.campaignNoSpendDays };
  const byStatus: Record<AlertWorkflow, Row[]> = {
    needs_review: shown.filter((a) => a.workflow === "needs_review"),
    in_progress: shown.filter((a) => a.workflow === "in_progress"),
    snoozed,
    resolved,
  };
  const issuesFor = (s: AlertWorkflow) => groupAlertsByCause(byStatus[s], opts);
  const needsReviewIssues = issuesFor("needs_review");
  const inProgressIssues = issuesFor("in_progress");
  const snoozedIssues = issuesFor("snoozed");

  // ---- Opportunities (AI suggestions), with the same client, label, owner and due filters.
  const ai = aiConfigured();
  const oppClients = clientIds.map((id) => clientById.get(id)!).map((c) => ({ id: c.id, name: c.name, primaryManagerId: c.primaryManagerId, today: c.today }));
  const opp = await loadOpportunities(oppClients);
  const oppAll = opp.items.filter((o) => matchesOwnerFilter(o.ownerId, sp.owner, user.id) && passesDue(o.due, o.overdue));
  const oppStatus: OpportunityWorkflow = sp.status === "planned" ? "planned" : sp.status === "done" || sp.status === "completed" ? "completed" : sp.status === "dismissed" ? "dismissed" : "open";

  // ---- Summary strip
  const overdueAlerts = [...needsReviewIssues, ...inProgressIssues, ...snoozedIssues].filter((i) => i.alerts.some((a) => a.overdue)).length;
  const overdueOpps = ai ? oppAll.filter((o) => o.overdue).length : 0;
  const openOpps = oppAll.filter((o) => o.workflow === "open").length;

  const q = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/insights${next.size ? `?${next}` : ""}`;
  };
  const viewHref = (v: "issues" | "opportunities") => q({ view: v === "opportunities" ? "opportunities" : undefined, tab: undefined, status: undefined, type: v === "opportunities" ? undefined : sp.type });
  const tabHref = (key: string) => q({ view: undefined, status: undefined, tab: key === "open" ? undefined : key });
  const oppTabHref = (key: string) => q({ view: "opportunities", tab: undefined, type: undefined, status: key === "open" ? undefined : key });
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  const strip = [
    { label: "Needs review", n: needsReviewIssues.length, href: tabHref("open"), hint: "Open alerts nobody is on yet (grouped by cause)", tone: needsReviewIssues.length ? "text-text" : "text-text-3", current: view === "issues" && tab.key === "open" },
    { label: "In progress", n: inProgressIssues.length, href: tabHref("progress"), hint: "Someone is on it; closes on its own when it clears", tone: "text-text", current: view === "issues" && tab.key === "progress" },
    {
      label: "Overdue",
      n: overdueAlerts + overdueOpps,
      href: overdueAlerts || !overdueOpps ? q({ view: undefined, status: undefined, tab: undefined, due: "overdue" }) : q({ view: "opportunities", tab: undefined, status: undefined, type: undefined, due: "overdue" }),
      hint: `${plural(overdueAlerts, "alert")} and ${overdueOpps} ${overdueOpps === 1 ? "opportunity" : "opportunities"} past their due date`,
      tone: overdueAlerts + overdueOpps ? "text-critical-ink" : "text-text-3",
      current: dueFilter === "overdue",
    },
    { label: "Suggestions open", n: ai ? openOpps : null, href: oppTabHref("open"), hint: ai ? "AI suggestions not yet planned, completed or dismissed" : "AI insights are currently unavailable.", tone: "text-text", current: view === "opportunities" && oppStatus === "open" },
  ];

  const filters = (
    <AlertFilters
      types={view === "issues" ? Object.entries(ALERT_KIND_LABEL) : []}
      clients={visibleClients.map((c) => [c.id, c.name])}
      labels={labels.map((l) => [l.id, l.name])}
      owners={[["me", "Assigned to me"], ...staff.filter((u) => u.id !== user.id).map((u) => [u.id, u.name] as [string, string]), ["none", "No owner"]]}
      dues={[["overdue", "Overdue"], ["set", "Has a due date"], ["none", "No due date"]]}
    />
  );
  const mine = sp.owner === "me";
  const mineToggle = (
    <Link href={q({ owner: mine ? undefined : "me" })} aria-pressed={mine} className={`inline-flex h-9 items-center rounded-md border px-3 text-sm ${mine ? "border-brand bg-brand/10 font-medium text-text" : "border-border bg-surface text-text-2 hover:text-text"}`}>
      Assigned to me
    </Link>
  );

  let body: React.ReactNode;
  if (view === "opportunities") {
    const editableIds = [...new Set(oppAll.map((o) => o.clientId))];
    const can = await Promise.all(editableIds.map((id) => userCanEditClient(user, id)));
    const editable = new Set(editableIds.filter((_, i) => can[i]));
    const scoped = oppClients.map((c) => ({ id: c.id, name: c.name }));
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">{mineToggle}{filters}</div>
        <OpportunitiesList
          items={oppAll.filter((o) => o.workflow === oppStatus)}
          total={oppAll}
          status={oppStatus}
          tabHref={oppTabHref}
          clients={scoped}
          notReviewed={scoped.filter((c) => !opp.reviewedClientIds.has(c.id))}
          editable={editable}
          ownerOptions={(id) => ownerOptions([id])}
          ownerName={ownerName}
          filtered={filtered}
          admin={user.role === "AGENCY_ADMIN"}
        />
      </>
    );
  } else {
    // Opening the alerts view marks this person's alert notifications as read.
    await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    const ackers = new Map(
      (await prisma.user.findMany({ where: { id: { in: shown.concat(snoozed).map((a) => a.acknowledgedById).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
    );
    const issues = tab.status === "needs_review" ? needsReviewIssues : tab.status === "in_progress" ? inProgressIssues : tab.status === "snoozed" ? snoozedIssues : issuesFor("resolved");
    const tabCounts: Record<AlertWorkflow, number | null> = { needs_review: needsReviewIssues.length, in_progress: inProgressIssues.length, snoozed: snoozedIssues.length, resolved: null };
    const openIds = byStatus.needs_review.map((a) => a.id);
    const closed = tab.status === "resolved";

    const statusBadge = (a: Row) =>
      a.workflow === "in_progress" ? (
        <Badge variant="info" title="Acknowledged: someone is on it. It closes on its own when the problem clears.">In progress · {ackers.get(a.acknowledgedById ?? "") ?? "someone"}</Badge>
      ) : a.workflow === "snoozed" && a.snoozedUntil ? (
        <Badge variant="neutral">Snoozed until {a.snoozedUntil.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</Badge>
      ) : a.workflow === "resolved" ? (
        <Badge variant="good">Resolved</Badge>
      ) : (
        <Badge variant="warning">Needs review</Badge>
      );

    const alertBody = (a: Row, withTitleSize: boolean) => {
      const d = (a.details ?? {}) as { detail?: string; isDemo?: boolean };
      const client = clientById.get(a.clientId ?? "");
      const fix = a.clientId ? alertFixLink(a.type, a.clientId) : null;
      const sev = displaySeverity(a);
      return (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {client ? <Link href={`/clients/${client.id}`} className="font-medium text-text hover:underline">{client.name}</Link> : <span className="font-medium">Unknown client</span>}
            <Badge variant={sev === "critical" ? "critical" : "warning"}>{ALERT_KIND_LABEL[a.type] ?? a.type}</Badge>
            {d.isDemo && <DemoBadge />}
          </div>
          <p className={`mt-1 ${withTitleSize ? "text-sm font-semibold" : "text-sm font-medium"}`}>{a.message}</p>
          {d.detail && <p className="text-sm text-text-2">{d.detail}</p>}
          <p className="mt-1 text-xs text-text-3">
            First seen {relativeTime(a.firstSeenAt.toISOString()).toLowerCase()}
            {a.status === "RESOLVED" && a.resolvedAt ? ` · resolved ${relativeTime(a.resolvedAt.toISOString()).toLowerCase()}` : ` · still true as of ${relativeTime(a.lastSeenAt.toISOString()).toLowerCase()}`}
            {/* A single alert's card already has its fix as the main button. */}
            {fix && !withTitleSize && a.status !== "RESOLVED" && <> · Recommended: <Link href={fix.href} className="text-brand-text hover:underline">{fix.label}</Link></>}
          </p>
        </>
      );
    };

    const issueCard = (issue: AlertIssue<Row>) => {
      const sev = SEV[issue.severity];
      const single = issue.alerts.length === 1;
      const ids = issue.alerts.map((a) => a.id);
      const clientsIn = [...new Set(issue.alerts.map((a) => a.clientId))];
      const first = issue.alerts[0];
      const owner = groupOwnerId(issue.alerts.map((a) => a.owner));
      const due = earliestDue(issue.alerts.map((a) => a.due));
      const overdue = issue.alerts.some((a) => a.overdue);
      const dueAlert = issue.alerts.find((a) => a.due === due) ?? first;
      // The recommended fix, when every alert in the issue points at the same place.
      const fixes = issue.alerts.map((a) => (a.clientId ? alertFixLink(a.type, a.clientId) : null));
      const fix = fixes.every((f) => f && f.href === fixes[0]?.href) ? fixes[0] : null;
      const canEditAll = clientsIn.every((id) => !!id && facts.has(id));
      const groupLabel = single ? `${first.message}, ${clientById.get(first.clientId ?? "")?.name ?? "client"}` : issue.title;
      return (
        <Card key={issue.key} className={`border-l-4 ${sev.stripe}`}>
          <div className="flex flex-wrap items-start gap-3 px-5 py-4">
            <sev.Icon className={`mt-0.5 h-5 w-5 shrink-0 ${sev.cls}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                <Badge variant="neutral">Alert · checked hourly</Badge>
                <span className={`font-medium ${sev.cls}`}>{sev.label}</span>
                {single ? statusBadge(first) : <Badge variant={tab.status === "resolved" ? "good" : tab.status === "in_progress" ? "info" : tab.status === "snoozed" ? "neutral" : "warning"}>{ALERT_WORKFLOW_LABEL[tab.status]}</Badge>}
              </div>
              {single ? (
                alertBody(first, true)
              ) : (
                <>
                  <p className="text-sm font-semibold">{issue.title}</p>
                  <p className="text-xs text-text-3">
                    {plural(clientsIn.length, "client")}: {clientsIn.slice(0, 4).map((id) => clientById.get(id ?? "")?.name ?? "Unknown").join(", ")}
                    {clientsIn.length > 4 && ` and ${clientsIn.length - 4} more`}
                  </p>
                </>
              )}
            </div>
            {!closed && (
              <div className="flex flex-wrap items-center gap-2">
                {/* Look first: the main action opens the fix; acknowledging and snoozing are secondary. */}
                {fix && <Link href={fix.href} className={buttonVariants({ size: "sm" })}>{fix.label}</Link>}
                {tab.status === "needs_review" && <AcknowledgeButton alertIds={ids} variant="outline" label={single ? "I'm on it" : `I'm on all ${ids.length}`} title={I_AM_ON_IT} />}
                <SnoozeControl alertIds={ids} snoozed={tab.status === "snoozed"} label={single ? "Snooze" : "Snooze all"} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-5 py-2.5 text-xs text-text-3">
            {closed || !canEditAll ? (
              <>
                <span>Owner: <span className="text-text-2">{owner === "mixed" ? "Mixed owners" : ownerName(owner)}</span></span>
                {due && <span>{dueLabel(due, dueAlert.today, dueAlert.workflow)}</span>}
              </>
            ) : (
              <OwnerDueControl target={{ kind: "alert", ids }} ownerId={owner === "mixed" ? null : owner} mixedOwners={owner === "mixed"} due={due} options={ownerOptions(clientsIn)} label={groupLabel} />
            )}
            {overdue && <Badge variant="critical">{dueLabel(due!, dueAlert.today, dueAlert.workflow)}</Badge>}
          </div>
          {!single && (
            <details className="group border-t border-border">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 px-5 py-2 text-sm text-text-2 hover:bg-surface-2 hover:text-text">
                <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden /> Show the {issue.alerts.length} alerts
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {issue.alerts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-start gap-3 py-3 pr-5 pl-12">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">{statusBadge(a)}<span className="text-text-3">Owner: <span className="text-text-2">{ownerName(a.owner)}</span></span></div>
                      {alertBody(a, false)}
                    </div>
                    {a.workflow === "needs_review" && <AcknowledgeButton alertIds={[a.id]} variant="ghost" label="I'm on it" title={I_AM_ON_IT} />}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      );
    };

    const empty =
      filtered ? "No alerts match these filters."
      : tab.status === "resolved" ? "Nothing resolved in the last 14 days."
      : tab.status === "snoozed" ? "No snoozed alerts."
      : tab.status === "in_progress" ? "Nobody is working on an alert right now."
      : byStatus.in_progress.length ? "Nothing new. Everything open has an owner on it."
      : "No open alerts. Every monitored account looks healthy.";

    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Status is one more filter, not a second row of tabs. */}
            <nav aria-label="Alert status" className="inline-flex max-w-full overflow-x-auto rounded-lg bg-track/50 p-0.5">
              {TABS.map((t) => (
                <Link key={t.key} href={tabHref(t.key)} aria-current={tab.key === t.key ? "page" : undefined} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] whitespace-nowrap ${tab.key === t.key ? "bg-surface font-semibold text-text shadow-sm" : "font-medium text-text-2 hover:text-text"}`}>
                  {ALERT_WORKFLOW_LABEL[t.status]}
                  {tabCounts[t.status] !== null && <span className="tabular font-normal text-text-3">{tabCounts[t.status]}</span>}
                </Link>
              ))}
            </nav>
            {mineToggle}
            {filters}
          </div>
          {/* Bulk action stays quiet: look at alerts before claiming them. */}
          {tab.status === "needs_review" && openIds.length > 1 && <AcknowledgeButton alertIds={openIds} variant="ghost" label={`I'm on all ${openIds.length}`} title={I_AM_ON_IT} />}
        </div>
        <p className="text-sm text-text-2">
          <span className="font-medium text-text">{ALERT_WORKFLOW_LABEL[tab.status]}:</span> {tab.hint}
          {tab.status !== "resolved" && byStatus[tab.status].length !== issues.length && <> {plural(byStatus[tab.status].length, "alert")} in {plural(issues.length, "issue")} (an issue groups alerts with the same cause).</>}
          {filtered && " (filtered)"}
        </p>
        {issues.length === 0 ? (
          <Card>
            <p className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-text-2">
              <CheckCircle2 className="h-4 w-4 text-good-ink" aria-hidden />
              {empty}
            </p>
          </Card>
        ) : (
          issues.map((i) => issueCard(i))
        )}
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Action Center</h1>
            <p className="max-w-[75ch] text-sm text-text-2">
              What needs fixing and what could be better, across every client{user.role === "ACCOUNT_MANAGER" ? " you manage" : ""}. Alerts come from rules checked after every hourly sync; suggested improvements come from AI. Each has an owner and can have a due date.
            </p>
          </div>
          {view === "issues" && user.role === "AGENCY_ADMIN" && <CheckNowButton />}
        </div>
        <section aria-label="Summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {strip.map((s) => (
            <Link key={s.label} href={s.href} title={s.hint} aria-current={s.current ? "true" : undefined} className={`flex flex-col rounded-lg border bg-surface px-4 py-3 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${s.current ? "border-brand" : "border-border"}`}>
              <span className="text-xs font-medium text-text-3">{s.label}</span>
              <span className={`tabular text-2xl font-semibold ${s.tone}`}>{s.n ?? "–"}</span>
              <span className="sr-only">{s.hint}</span>
            </Link>
          ))}
        </section>
        <div role="tablist" aria-label="Kind of work" className="inline-flex self-start rounded-lg bg-surface-2 p-1">
          {(["issues", "opportunities"] as const).map((v) => (
            <Link key={v} role="tab" aria-selected={view === v} href={viewHref(v)} className={`min-h-9 rounded-md px-3 py-1.5 text-sm whitespace-nowrap ${view === v ? "bg-surface font-semibold text-text shadow-sm" : "text-text-2 hover:text-text"}`}>
              {v === "issues" ? "Alerts" : "Suggested Improvements"}
              {v === "issues" && <span className="ml-1.5 font-normal text-text-3 max-sm:hidden">rule-based</span>}
            </Link>
          ))}
        </div>
      </div>
      {body}
    </div>
  );
}
