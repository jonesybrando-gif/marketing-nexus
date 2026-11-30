import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { AlertType, Prisma } from "@prisma/client";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { prisma } from "@/server/db";
import { requireAgencyStaff, userCanEditClient, visibleClientsWhere } from "@/server/access";
import { agencyStaff } from "@/server/action-owners";
import { aiConfigured } from "@/server/ai/assistant";
import { relativeTime } from "@/lib/time";
import { dateToIso, todayInTimeZone } from "@/lib/pacing/dates";
import { resolveAlertSettings } from "@/lib/alerts";
import { ALERT_KIND_LABEL, alertFixLink, groupAlertsByCause, visibleAlerts, type AlertIssue } from "@/lib/alert-groups";
import { alertDestination } from "@/lib/issue-links";
import {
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
import { PageHeader } from "@/components/ui/page-header";
import { FilterDrawer } from "@/components/ui/filter-drawer";
import { InfoTip } from "@/components/ui/info-tip";
import { MuteAlertTypeButton } from "@/components/alerts/mute-button";
import { InboxRow } from "./inbox-row";
import { AcknowledgeButton, AlertFilters, CheckNowButton, SnoozeControl } from "../alerts/buttons";
import { OwnerDueControl } from "./controls";
import { loadOpportunities, OpportunitiesList } from "./opportunities";

export const dynamic = "force-dynamic";
export const metadata = { title: "Action Center" };

const SEV = {
  critical: { Icon: AlertOctagon, cls: "text-critical-ink", label: "Critical", group: "Urgent", stripe: "edge-critical" },
  warning: { Icon: AlertTriangle, cls: "text-warning-ink", label: "Warning", group: "Warnings", stripe: "edge-watch" },
  info: { Icon: Info, cls: "text-info-ink", label: "Info", group: "For information", stripe: "edge-info" },
} as const;

/** Alert status navigation. "open" keeps its old key so existing links land on Needs attention; Snoozed is in the filter drawer. */
const TABS: { key: string; status: AlertWorkflow; hint: string }[] = [
  { key: "open", status: "needs_review", hint: "Open, and nobody is on it yet." },
  { key: "progress", status: "in_progress", hint: "Someone said “I'm on it”. These stay open until the problem clears; they close on their own, so there's nothing to mark done." },
  { key: "snoozed", status: "snoozed", hint: "Hidden for a while. They stay open, keep updating and still close on their own." },
  { key: "resolved", status: "resolved", hint: "Closed on their own when the problem cleared, in the last 14 days." },
];

const I_AM_ON_IT = "Moves it to In progress so the team knows you're on it. It doesn't resolve the alert: alerts close on their own when the problem clears.";

/** The Action Center's own words for each state (the stored states are unchanged). */
const STATUS_LABEL: Record<AlertWorkflow, string> = { needs_review: "Needs attention", in_progress: "In progress", snoozed: "Snoozed", resolved: "Resolved" };

type Sp = { view?: string; status?: string; tab?: string; type?: string; client?: string; label?: string; owner?: string; due?: string };

const alertSelect = {
  id: true,
  type: true,
  severity: true,
  status: true,
  clientId: true,
  accountId: true,
  dedupeKey: true,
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

  // ---- Counts for the status navigation and quick toggles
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

  // Secondary filters live in the drawer; "Assigned to me" and "Overdue" stay one tap away.
  const mine = sp.owner === "me";
  const secondaryInUse = [sp.type && view === "issues", sp.client, sp.label, sp.owner && !mine, dueFilter && dueFilter !== "overdue"].filter(Boolean).length;
  const drawer = (
    <FilterDrawer activeCount={secondaryInUse} resetHref={q({ type: undefined, client: undefined, label: undefined, owner: mine ? "me" : undefined, due: undefined })}>
      <div className="flex flex-col gap-4">
        <AlertFilters
          types={view === "issues" ? Object.entries(ALERT_KIND_LABEL) : []}
          clients={visibleClients.map((c) => [c.id, c.name])}
          labels={labels.map((l) => [l.id, l.name])}
          owners={[["me", "Assigned to me"], ...staff.filter((u) => u.id !== user.id).map((u) => [u.id, u.name] as [string, string]), ["none", "No owner"]]}
          dues={[["overdue", "Overdue"], ["set", "Has a due date"], ["none", "No due date"]]}
          stacked
        />
        {view === "issues" && (
          <div className="border-t border-border pt-3">
            <p className="text-xs font-medium text-text-3">Hidden for now</p>
            <Link href={tabHref("snoozed")} aria-current={tab.key === "snoozed" ? "page" : undefined} className="mt-1 flex min-h-11 items-center justify-between rounded-md px-2 text-sm hover:bg-surface-2">
              <span>Snoozed alerts</span>
              <span className="tabular text-text-3">{snoozedIssues.length}</span>
            </Link>
          </div>
        )}
      </div>
    </FilterDrawer>
  );
  const toggle = (on: boolean, href: string, label: React.ReactNode) => (
    <Link href={href} aria-current={on ? "true" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap md:min-h-9 ${on ? "border-text bg-text text-surface" : "border-border bg-surface text-text-2 hover:text-text"}`}>
      {label}
    </Link>
  );
  const quick = (
    <>
      {toggle(mine, q({ owner: mine ? undefined : "me" }), "Assigned to me")}
      {(overdueAlerts + overdueOpps > 0 || dueFilter === "overdue") &&
        toggle(dueFilter === "overdue", q({ due: dueFilter === "overdue" ? undefined : "overdue" }), <>Overdue <span className="tabular opacity-70">{view === "issues" ? overdueAlerts : overdueOpps}</span></>)}
      {drawer}
    </>
  );

  let body: React.ReactNode;
  if (view === "opportunities") {
    const editableIds = [...new Set(oppAll.map((o) => o.clientId))];
    const can = await Promise.all(editableIds.map((id) => userCanEditClient(user, id)));
    const editable = new Set(editableIds.filter((_, i) => can[i]));
    const scoped = oppClients.map((c) => ({ id: c.id, name: c.name }));
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">{quick}</div>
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
    const editableClients = new Set(
      (await Promise.all([...new Set(issues.flatMap((i) => i.alerts.map((a) => a.clientId)).filter((x): x is string => !!x))].map(async (id) => ((await userCanEditClient(user, id)) ? id : null)))).filter((x): x is string => !!x),
    );

    /** Status of one alert in words (inside the details). */
    const statusWords = (a: Row) =>
      a.workflow === "in_progress" ? `In progress · ${ackers.get(a.acknowledgedById ?? "") ?? "someone"} is on it`
      : a.workflow === "snoozed" && a.snoozedUntil ? `Snoozed until ${a.snoozedUntil.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : a.workflow === "resolved" ? "Resolved"
      : STATUS_LABEL.needs_review;

    /** Evidence for one alert: what it says, the rule's detail and when it was seen. */
    const evidence = (a: Row) => {
      const d = (a.details ?? {}) as { detail?: string; isDemo?: boolean };
      return (
        <div className="flex flex-col gap-1">
          {d.detail && <p className="type-body text-text">{d.detail}</p>}
          <p className="type-small text-text-3">
            {ALERT_KIND_LABEL[a.type] ?? a.type} · first seen {relativeTime(a.firstSeenAt.toISOString()).toLowerCase()}
            {a.status === "RESOLVED" && a.resolvedAt ? ` · resolved ${relativeTime(a.resolvedAt.toISOString()).toLowerCase()}` : ` · still true as of ${relativeTime(a.lastSeenAt.toISOString()).toLowerCase()}`}
            {d.isDemo && " · demo data"}
          </p>
        </div>
      );
    };

    const issueRow = (issue: AlertIssue<Row>) => {
      const sev = SEV[issue.severity];
      const single = issue.alerts.length === 1;
      const ids = issue.alerts.map((a) => a.id);
      const clientsIn = [...new Set(issue.alerts.map((a) => a.clientId))];
      const first = issue.alerts[0];
      const client = clientById.get(first.clientId ?? "");
      const owner = groupOwnerId(issue.alerts.map((a) => a.owner));
      const due = earliestDue(issue.alerts.map((a) => a.due));
      const overdue = issue.alerts.some((a) => a.overdue);
      const dueAlert = issue.alerts.find((a) => a.due === due) ?? first;
      // The recommended fix, when every alert in the issue points at the same place.
      // One alert: its own record (that budget, account or campaign, lib/issue-links); several: the shared place.
      const fixes = single ? [alertDestination(first)] : issue.alerts.map((a) => (a.clientId ? alertFixLink(a.type, a.clientId) : null));
      const fix = fixes.every((f) => f && f.href === fixes[0]?.href) ? fixes[0] : null;
      const canEditAll = clientsIn.every((id) => !!id && facts.has(id));
      const groupLabel = single ? `${first.message}, ${client?.name ?? "client"}` : issue.title;
      const headline = single ? first.message : issue.title;
      const clientText = single ? (client?.name ?? "Unknown client") : `${plural(clientsIn.length, "client")}: ${clientsIn.slice(0, 3).map((id) => clientById.get(id ?? "")?.name ?? "Unknown").join(", ")}${clientsIn.length > 3 ? ` and ${clientsIn.length - 3} more` : ""}`;
      // One primary action: the fix when there is one, else claim it.
      const primary = closed ? null : fix ? (
        <Link href={fix.href} className={buttonVariants({ size: "sm", className: "min-h-11 md:min-h-8" })}>{fix.label}</Link>
      ) : tab.status === "needs_review" ? (
        <AcknowledgeButton alertIds={ids} variant="outline" label={single ? "I'm on it" : `I'm on all ${ids.length}`} title={I_AM_ON_IT} />
      ) : null;
      return (
        <InboxRow
          key={issue.key}
          stripe={sev.stripe}
          icon={<sev.Icon className={`h-5 w-5 ${sev.cls}`} aria-hidden />}
          headline={headline}
          action={primary}
          meta={
            <>
              {/* Collapsed: severity, who it's about and (only when late) the due date. Owner and the rest are in the details. */}
              <span className={`font-semibold ${sev.cls}`}>{sev.label}</span>
              {/* The dot travels with the client, so a wrapped line never ends in a lone "·". */}
              <span className="min-w-0">
                <span aria-hidden className="mr-1.5">·</span>
                {single && client ? <Link href={`/clients/${client.id}`} className="relative py-1 font-medium text-text hover:underline">{client.name}</Link> : <span className="font-medium text-text">{clientText}</span>}
              </span>
              {overdue && <span className="font-medium text-critical-ink">· {dueLabel(due!, dueAlert.today, dueAlert.workflow)}</span>}
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {single ? evidence(first) : (
              <div>
                <p className="type-small font-medium text-text-2">{plural(issue.alerts.length, "alert")} with the same cause</p>
                <ul className="mt-1 divide-y divide-border rounded-lg border border-border bg-surface">
                  {issue.alerts.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="type-small">
                          {clientById.get(a.clientId ?? "") ? <Link href={`/clients/${a.clientId}`} className="font-medium hover:underline">{clientById.get(a.clientId ?? "")!.name}</Link> : <span className="font-medium">Unknown client</span>}
                          <span className="text-text-3"> · {statusWords(a)} · {ownerName(a.owner)}</span>
                        </p>
                        <p className="type-body">{a.message}</p>
                        {evidence(a)}
                      </div>
                      {a.workflow === "needs_review" && <AcknowledgeButton alertIds={[a.id]} variant="ghost" label="I'm on it" title={I_AM_ON_IT} />}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {fix && !closed && <p className="type-small text-text-2"><span className="font-medium text-text">Recommended:</span> <Link href={fix.href} className="text-brand-text hover:underline">{fix.label}</Link></p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-text-3">
              {single && <span>Status: <span className="text-text-2">{statusWords(first)}</span></span>}
              {closed || !canEditAll ? (
                <>
                  <span>Owner: <span className="text-text-2">{owner === "mixed" ? "Mixed owners" : ownerName(owner)}</span></span>
                  {due && <span>{dueLabel(due, dueAlert.today, dueAlert.workflow)}</span>}
                </>
              ) : (
                <OwnerDueControl target={{ kind: "alert", ids }} ownerId={owner === "mixed" ? null : owner} mixedOwners={owner === "mixed"} due={due} options={ownerOptions(clientsIn)} label={groupLabel} />
              )}
            </div>
            {!closed && (
              <div className="flex flex-wrap items-center gap-2">
                {tab.status === "needs_review" && fix && <AcknowledgeButton alertIds={ids} variant="outline" label={single ? "I'm on it" : `I'm on all ${ids.length}`} title={I_AM_ON_IT} />}
                <SnoozeControl alertIds={ids} snoozed={tab.status === "snoozed"} label={single ? "Snooze" : "Snooze all"} />
                {single && first.clientId && editableClients.has(first.clientId) && <MuteAlertTypeButton clientId={first.clientId} type={first.type} typeLabel={ALERT_KIND_LABEL[first.type] ?? first.type} />}
                <span className="text-xs text-text-3">Alerts close on their own when the problem clears.</span>
              </div>
            )}
          </div>
        </InboxRow>
      );
    };

    const empty =
      filtered ? "No alerts match these filters."
      : tab.status === "resolved" ? "Nothing resolved in the last 14 days."
      : tab.status === "snoozed" ? "No snoozed alerts."
      : tab.status === "in_progress" ? "Nobody is working on an alert right now."
      : byStatus.in_progress.length ? "Nothing new. Everything open has an owner on it."
      : "No open alerts. Every monitored account looks healthy.";

    const navTabs = TABS.filter((t) => t.key !== "snoozed" || tab.key === "snoozed");
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Alert status" className="inline-flex max-w-full overflow-x-auto rounded-lg bg-track/50 p-0.5">
            {navTabs.map((t) => (
              <Link key={t.key} href={tabHref(t.key)} title={t.hint} aria-current={tab.key === t.key ? "page" : undefined} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] whitespace-nowrap md:min-h-8 ${tab.key === t.key ? "bg-surface font-semibold text-text shadow-sm" : "font-medium text-text-2 hover:text-text"}`}>
                {STATUS_LABEL[t.status]}
                {tabCounts[t.status] !== null && <span className="tabular font-normal text-text-3">{tabCounts[t.status]}</span>}
              </Link>
            ))}
          </nav>
          <div className="flex min-w-0 gap-2 overflow-x-auto max-sm:w-full max-sm:pb-0.5 scroll-cue [--cue-bg:var(--background)]">{quick}</div>
          {/* Bulk action stays quiet: look at alerts before claiming them. */}
          {tab.status === "needs_review" && openIds.length > 1 && <span className="ml-auto"><AcknowledgeButton alertIds={openIds} variant="ghost" label={`I'm on all ${openIds.length}`} title={I_AM_ON_IT} /></span>}
        </div>
        {issues.length === 0 ? (
          <Card>
            <p className="flex items-center justify-center gap-2 px-5 py-10 text-center text-sm text-text-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-good-ink" aria-hidden />
              {empty}
            </p>
          </Card>
        ) : (
          // Urgent problems first, then routine warnings, each under its own heading so they never blur together.
          <div className="flex flex-col gap-4">
            {(["critical", "warning", "info"] as const).map((level) => {
              const group = issues.filter((i) => i.severity === level);
              if (!group.length) return null;
              const sev = SEV[level];
              return (
                <section key={level} aria-labelledby={`alerts-${level}`} className="flex flex-col gap-2">
                  <h2 id={`alerts-${level}`} className={`flex items-center gap-1.5 type-card-title ${sev.cls}`}>
                    <sev.Icon className="h-4 w-4" aria-hidden /> {sev.group} <span className="font-normal text-text-3 tabular">{group.length}</span>
                  </h2>
                  <ul aria-label={`${sev.group}: ${STATUS_LABEL[tab.status]} alerts`} className="card-frame divide-y divide-border overflow-hidden">{group.map((i) => issueRow(i))}</ul>
                </section>
              );
            })}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4">
      <PageHeader
        className="mb-0"
        title="Action Center"
        meta={
          <span className="inline-flex items-center gap-1">
            {user.role === "ACCOUNT_MANAGER" ? "Your clients' alerts and suggestions" : "Alerts and suggestions across your clients"}
            <InfoTip label="About the Action Center" text="Alerts come from rules checked after every hourly sync and close on their own when the problem clears. Suggested improvements come from each client's AI review. Each item has an owner and can have a due date." />
          </span>
        }
        primaryAction={view === "issues" && user.role === "AGENCY_ADMIN" ? <CheckNowButton /> : undefined}
      />
      <div role="tablist" aria-label="Kind of work" className="inline-flex max-w-full self-start overflow-x-auto rounded-lg bg-surface-2 p-1">
        {(["issues", "opportunities"] as const).map((v) => (
          <Link key={v} role="tab" aria-selected={view === v} href={viewHref(v)} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap ${view === v ? "bg-surface font-semibold text-text shadow-sm" : "text-text-2 hover:text-text"}`}>
            {v === "issues" ? "Alerts" : "Suggested Improvements"}
            {v === "opportunities" && ai && openOpps > 0 && <span className="tabular font-normal text-text-3">{openOpps}</span>}
          </Link>
        ))}
      </div>
      {body}
    </div>
  );
}
