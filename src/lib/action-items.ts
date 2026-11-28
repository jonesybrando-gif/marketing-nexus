// Action Center workflow rules: what status an alert or an AI opportunity is in,
// who owns it, and whether it is overdue. Pure, so the rules can be unit-tested.
//
// Alerts and opportunities are different kinds of work and are never mixed:
// - Alerts are rule-based problems, checked after every hourly sync. Someone
//   acknowledging one only says "I'm on it"; it resolves itself when the
//   condition clears.
// - Opportunities are AI suggestions. People move them along by hand.

import { canViewClient, type ClientAccessFacts, type SessionUser } from "./access";

export type ActionKind = "alert" | "opportunity";
export const ACTION_KIND_LABEL: Record<ActionKind, string> = { alert: "Alert", opportunity: "Opportunity" };

// ---------------------------------------------------------------------------
// Alerts

export type AlertWorkflow = "needs_review" | "in_progress" | "snoozed" | "resolved";

export const ALERT_WORKFLOW_LABEL: Record<AlertWorkflow, string> = {
  needs_review: "Needs review",
  in_progress: "In progress",
  snoozed: "Snoozed",
  resolved: "Resolved",
};

/**
 * OPEN → Needs review (nobody on it yet), ACKNOWLEDGED → In progress (someone
 * is on it, still open), RESOLVED → Resolved (closed itself when the problem
 * cleared). An open alert snoozed into the future is Snoozed.
 */
export function alertWorkflowStatus(a: { status: string; snoozedUntil?: Date | null }, now: Date = new Date()): AlertWorkflow {
  if (a.status === "RESOLVED") return "resolved";
  if (a.snoozedUntil && a.snoozedUntil.getTime() > now.getTime()) return "snoozed";
  return a.status === "ACKNOWLEDGED" ? "in_progress" : "needs_review";
}

// ---------------------------------------------------------------------------
// Opportunities (InsightStatus.status; no row = "NEW")

export type OpportunityWorkflow = "open" | "planned" | "completed" | "dismissed";

export const OPPORTUNITY_WORKFLOW_LABEL: Record<OpportunityWorkflow, string> = {
  open: "Open",
  planned: "Planned",
  completed: "Completed",
  dismissed: "Dismissed",
};

/** NEW and REVIEWED are both Open (reviewed only means someone read it). */
export function opportunityWorkflowStatus(state: string | null | undefined): OpportunityWorkflow {
  switch (state) {
    case "PLANNED":
      return "planned";
    case "DONE":
      return "completed";
    case "DISMISSED":
      return "dismissed";
    default:
      return "open";
  }
}

/** Finished work is never overdue. */
export function isClosed(s: AlertWorkflow | OpportunityWorkflow): boolean {
  return s === "resolved" || s === "completed" || s === "dismissed";
}

// ---------------------------------------------------------------------------
// Owner and due date

/** The stored owner, else the client's primary manager, else nobody. */
export function effectiveOwnerId(ownerId: string | null | undefined, primaryManagerId: string | null | undefined): string | null {
  return ownerId ?? primaryManagerId ?? null;
}

/**
 * One owner for a group of alerts (an issue): the shared owner, "mixed" when
 * they differ, null when nobody owns any of them.
 */
export function groupOwnerId(owners: (string | null)[]): string | "mixed" | null {
  const set = new Set(owners);
  if (set.size === 0) return null;
  if (set.size === 1) return owners[0];
  return "mixed";
}

/** The earliest due date in a group (ISO dates compare as strings). */
export function earliestDue(dues: (string | null | undefined)[]): string | null {
  const ds = dues.filter((d): d is string => !!d).sort();
  return ds[0] ?? null;
}

/** Overdue: a due date before today (in the client's time zone) on work that is still open. */
export function isOverdue(dueIso: string | null | undefined, todayIso: string, status: AlertWorkflow | OpportunityWorkflow): boolean {
  return !!dueIso && !isClosed(status) && dueIso < todayIso;
}

const dayMs = 86_400_000;
const isoMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** "Overdue by 2 days", "Due today", "Due tomorrow", "Due Dec 3". */
export function dueLabel(dueIso: string, todayIso: string, status: AlertWorkflow | OpportunityWorkflow): string {
  const days = Math.round((isoMs(dueIso) - isoMs(todayIso)) / dayMs);
  const date = new Date(isoMs(dueIso)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (isClosed(status)) return `Was due ${date}`;
  if (days < 0) return `Overdue by ${-days} ${days === -1 ? "day" : "days"} (due ${date})`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${date}`;
}

/** Accepts "" (clear) or a real YYYY-MM-DD date within a sane range. */
export function parseDueDate(v: string | null | undefined): { ok: true; value: string | null } | { ok: false } {
  if (!v) return { ok: true, value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false };
  const ms = isoMs(v);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== v) return { ok: false };
  const y = Number(v.slice(0, 4));
  if (y < 2000 || y > 2100) return { ok: false };
  return { ok: true, value: v };
}

/**
 * Agency staff who may own work for every one of these clients: admins, plus
 * account managers who can see each client. Client logins never own work.
 */
export function eligibleOwners<U extends SessionUser>(staff: U[], clients: ClientAccessFacts[]): U[] {
  return staff.filter((u) => u.role !== "CLIENT_USER" && clients.every((c) => canViewClient(u, c)));
}

/** How long a resolved alert's owner is carried over to the same alert when it comes back. */
export const OWNER_CARRY_DAYS = 30;

/**
 * When an alert comes back (same dedupeKey) after resolving, it keeps the
 * owner someone chose last time, if it resolved recently. Due dates are not
 * carried: the old one has usually passed.
 */
export function carriedOwnerId(prior: { ownerId: string | null; resolvedAt: Date | null }[], now: Date, days = OWNER_CARRY_DAYS): string | null {
  const since = now.getTime() - days * dayMs;
  const recent = prior
    .filter((p) => p.ownerId && p.resolvedAt && p.resolvedAt.getTime() >= since)
    .sort((a, b) => b.resolvedAt!.getTime() - a.resolvedAt!.getTime());
  return recent[0]?.ownerId ?? null;
}

// ---------------------------------------------------------------------------
// Owner filter

/** URL owner filter: "me", "none" (nobody), or a user id. Empty = everyone. */
export function matchesOwnerFilter(ownerId: string | null, filter: string | undefined, meId: string): boolean {
  if (!filter) return true;
  if (filter === "me") return ownerId === meId;
  if (filter === "none") return ownerId === null;
  return ownerId === filter;
}
