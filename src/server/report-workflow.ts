import "server-only";
import { prisma } from "./db";
import type { ClientReport } from "./client-report";
import { clientFacingSummary, getExecutiveSummary } from "./exec-summary";
import { listNextSteps } from "./next-steps";
import { getClientSchedule, listAgencySchedules } from "./scheduled-reports";
import { visibleClientsWhere } from "./access";
import { STALE_AFTER_MS } from "./pacing-service";
import { StoredSuggestionsSchema } from "./ai/assistant";
import { insightFingerprint, clientVisibleSteps } from "@/lib/next-steps";
import { deliveredForPeriod, lastDelivery, type ReadinessFacts, type WorkflowFacts } from "@/lib/report-workflow";
import type { SessionUser } from "@/lib/access";
import { isAccountRetired } from "@/lib/account-health";
import { describeSchedule } from "@/lib/report-schedule";
import { PRESET_LABEL, resolveRange } from "@/lib/date-ranges";
import { dateToIso, todayInTimeZone } from "@/lib/pacing/dates";

/**
 * The facts behind the Report tab's workflow bar, for the report on screen
 * (its date range, comparison and account filter): what the client reads now
 * against what's still a draft. Never calls the AI.
 */
export async function loadWorkflowFacts(rep: ClientReport, now: Date = new Date()): Promise<WorkflowFacts> {
  const clientId = rep.client.id;
  const [staffShown, clientShown, steps, schedule, links, logins, alerts, muted, review, statuses, seen] = await Promise.all([
    getExecutiveSummary(rep, { generate: false, now }),
    clientFacingSummary(rep),
    listNextSteps(clientId),
    getClientSchedule(clientId),
    prisma.reportShareLink.count({ where: { clientId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    prisma.user.count({ where: { clientId, role: "CLIENT_USER", deactivatedAt: null } }),
    prisma.alert.findMany({ where: { clientId, status: "OPEN", OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] }, select: { type: true }, take: 200 }),
    prisma.client.findUnique({ where: { id: clientId }, select: { mutedAlertTypes: true } }),
    prisma.aiInsight.findFirst({ where: { clientId, kind: "suggestions" }, orderBy: { createdAt: "desc" }, select: { content: true } }),
    prisma.insightStatus.findMany({ where: { clientId }, select: { fingerprint: true } }),
    lastSeenAndEmailed(clientId, rep.client.name),
  ]);
  const mutedTypes = new Set((muted?.mutedAlertTypes as string[] | undefined) ?? []);
  // Same reading as the AI Insights cards: a finding with no status row is new (not reviewed).
  const parsed = review ? StoredSuggestionsSchema.safeParse(review.content) : null;
  const handled = new Set(statuses.map((s) => s.fingerprint));
  const unreviewed = parsed?.success ? parsed.data.suggestions.filter((s) => !handled.has(insightFingerprint(s.title))).length : null;
  const approved = clientShown.source !== "auto";
  return {
    unreviewedFindings: unreviewed,
    openAlerts: alerts.filter((a) => !mutedTypes.has(a.type)).length,
    summary: {
      shownToClient: rep.template.sections.executive,
      approved,
      // Staff see the newest saved summary; until it's approved, clients read the older approved text or the automatic one.
      unapprovedDraft: !!staffShown.insightId && !staffShown.approved,
    },
    nextSteps: { drafts: steps.filter((s) => s.status === "DRAFT").length, clientVisible: clientVisibleSteps(steps, rep.today).length },
    delivery: { scheduled: !!schedule?.enabled, activeLinks: links, clientLogins: logins, delivered: deliveredForPeriod({ periodTo: rep.range.to, ...seen }) },
  };
}

/** When the client last opened a live link or signed in, and the last report email for them (as on the Reports page). */
async function lastSeenAndEmailed(clientId: string, name: string): Promise<{ lastViewed: Date | null; lastEmail: ReturnType<typeof lastDelivery> }> {
  const c = await prisma.client.findUnique({
    where: { id: clientId },
    select: { agencyId: true, shareLinks: { where: { revokedAt: null, lastViewedAt: { not: null } }, select: { lastViewedAt: true }, orderBy: { lastViewedAt: "desc" }, take: 1 }, users: { where: { role: "CLIENT_USER", deactivatedAt: null, lastLoginAt: { not: null } }, select: { lastLoginAt: true }, orderBy: { lastLoginAt: "desc" }, take: 1 } },
  });
  if (!c) return { lastViewed: null, lastEmail: null };
  const emails = await prisma.emailMessage.findMany({ where: { agencyId: c.agencyId, kind: "scheduled_report", subject: { startsWith: `${name} · ` } }, select: { subject: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 });
  const lastViewed = [c.shareLinks[0]?.lastViewedAt, c.users[0]?.lastLoginAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  return { lastViewed, lastEmail: lastDelivery(emails) };
}

export interface WorkspaceRow {
  id: string;
  name: string;
  /** The period readiness is checked for: the scheduled email's range, else last month. */
  period: { from: string; to: string; label: string };
  facts: ReadinessFacts;
  schedule: { text: string | null; paused: boolean; nextRunAt: Date | null; timezone: string };
  lastEmail: ReturnType<typeof lastDelivery>;
  lastSentAt: Date | null;
  activeLinks: number;
  logins: number;
  /** Last time the client opened a live link or signed in. */
  lastViewed: Date | null;
}

/**
 * Every visible client's report readiness, delivery and engagement, for the
 * agency Reports page. A few grouped queries, never a full report per client:
 * "summary approved" means an approved summary is saved for the period (the
 * client-facing lookup also matches the comparison and account filter).
 */
export async function loadReportsWorkspace(user: SessionUser, now: Date = new Date()): Promise<WorkspaceRow[]> {
  const clients = await prisma.client.findMany({
    where: visibleClientsWhere(user),
    select: {
      id: true,
      name: true,
      timezone: true,
      shareLinks: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { lastViewedAt: true } },
      users: { where: { deactivatedAt: null, role: "CLIENT_USER" }, select: { lastLoginAt: true } },
      accounts: { select: { isDemo: true, status: true, connectionId: true, lastSuccessfulSyncAt: true } },
    },
    orderBy: { name: "asc" },
  });
  const ids = clients.map((c) => c.id);
  const [schedules, summaries, steps, emails] = await Promise.all([
    listAgencySchedules(user.agencyId),
    prisma.aiInsight.findMany({ where: { clientId: { in: ids }, kind: "exec_summary" }, select: { clientId: true, rangeFrom: true, rangeTo: true, content: true }, orderBy: { createdAt: "desc" }, take: 2000 }),
    prisma.nextStep.findMany({ where: { clientId: { in: ids } }, select: { clientId: true, status: true, doneOn: true } }),
    // Scheduled and "Send now" report emails; their subject starts with the client's name (see scheduledReportEmail).
    prisma.emailMessage.findMany({ where: { agencyId: user.agencyId, kind: "scheduled_report" }, select: { subject: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1000 }),
  ]);
  const scheduleOf = new Map(schedules.map((s) => [s.client.id, s]));
  return clients.map((c) => {
    const s = scheduleOf.get(c.id);
    const preset = s?.range ?? "last_month";
    const today = todayInTimeZone(c.timezone, now);
    const range = resolveRange(preset, today);
    const approved = summaries.some((r) => r.clientId === c.id && r.rangeFrom === range.from && r.rangeTo === range.to && typeof (r.content as { approvedAt?: unknown })?.approvedAt === "string");
    const mine = steps.filter((x) => x.clientId === c.id).map((x) => ({ status: x.status, doneOn: x.doneOn ? dateToIso(x.doneOn) : null }));
    const live = c.accounts.filter((a) => !a.isDemo && !isAccountRetired(a));
    const dataFresh = live.every((a) => !!a.lastSuccessfulSyncAt && now.getTime() - a.lastSuccessfulSyncAt.getTime() <= STALE_AFTER_MS);
    const seen = [...c.shareLinks.map((l) => l.lastViewedAt), ...c.users.map((u) => u.lastLoginAt)].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const enabled = !!s?.schedule.enabled;
    return {
      id: c.id,
      name: c.name,
      period: { ...range, label: PRESET_LABEL[preset] },
      facts: {
        summaryApproved: approved,
        approvedNextSteps: clientVisibleSteps(mine, today).length,
        draftNextSteps: mine.filter((x) => x.status === "DRAFT").length,
        dataFresh,
        scheduled: enabled,
        activeLinks: c.shareLinks.length,
        clientLogins: c.users.length,
      },
      schedule: {
        text: s ? describeSchedule({ frequency: s.schedule.frequency === "weekly" ? "weekly" : "monthly", dayOfMonth: s.schedule.dayOfMonth, dayOfWeek: s.schedule.dayOfWeek }) : null,
        paused: !!s && !enabled,
        nextRunAt: enabled ? s!.schedule.nextRunAt : null,
        timezone: c.timezone,
      },
      lastEmail: lastDelivery(emails.filter((e) => e.subject.startsWith(`${c.name} · `))),
      lastSentAt: s?.schedule.lastSentAt ?? null,
      activeLinks: c.shareLinks.length,
      logins: c.users.length,
      lastViewed: seen,
    };
  });
}
