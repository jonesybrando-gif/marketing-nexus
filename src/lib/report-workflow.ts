// The monthly report workflow, as pure functions of the report's real state:
// the five steps on a client's Report tab (staff only) and the readiness
// status on the agency Reports page. The server gathers the facts (see
// src/server/report-workflow.ts); nothing here touches the database.

export type StepKey = "findings" | "summary" | "nextSteps" | "preview" | "send";
/** "done": nothing left to do; "todo": needs someone; "info": an action with no stored state (preview). */
export type StepState = "done" | "todo" | "info";

export interface WorkflowFacts {
  /** AI findings in the latest review not yet reviewed, planned, done or dismissed; null when there's no review. */
  unreviewedFindings: number | null;
  /** Open alerts for the client (not snoozed). */
  openAlerts: number;
  summary: {
    /** The executive summary section is switched on for the client. */
    shownToClient: boolean;
    /** Clients read text a person approved (otherwise the automatic summary from the figures). */
    approved: boolean;
    /** A saved summary staff see (AI-written or edited) that isn't approved yet; clients still read the approved or automatic one. */
    unapprovedDraft: boolean;
  };
  nextSteps: { drafts: number; clientVisible: number };
  delivery: { scheduled: boolean; activeLinks: number; clientLogins: number };
}

export interface WorkflowStep {
  key: StepKey;
  n: number;
  label: string;
  state: StepState;
  detail: string;
}

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The five steps, in order, each with its state and a short reason. */
export function workflowSteps(f: WorkflowFacts): WorkflowStep[] {
  const findingsLeft = (f.unreviewedFindings ?? 0) + f.openAlerts;
  const findings: WorkflowStep = {
    key: "findings",
    n: 1,
    label: "Review findings",
    state: findingsLeft === 0 ? "done" : "todo",
    detail:
      findingsLeft === 0
        ? f.unreviewedFindings === null ? "No open alerts" : "All findings reviewed"
        : [f.unreviewedFindings ? `${plural(f.unreviewedFindings, "finding")} to review` : null, f.openAlerts ? plural(f.openAlerts, "open alert") : null].filter(Boolean).join(" · "),
  };
  const s = f.summary;
  const summary: WorkflowStep = {
    key: "summary",
    n: 2,
    label: "Edit summary",
    state: !s.shownToClient || (s.approved && !s.unapprovedDraft) ? "done" : "todo",
    detail: !s.shownToClient
      ? "Hidden from the client"
      : s.approved
        ? s.unapprovedDraft ? "Newer draft not approved" : "Approved for the client"
        : s.unapprovedDraft ? "Draft not approved: client sees the automatic summary" : "Client sees the automatic summary",
  };
  const ns = f.nextSteps;
  const nextSteps: WorkflowStep = {
    key: "nextSteps",
    n: 3,
    label: "Approve next steps",
    state: ns.clientVisible > 0 && ns.drafts === 0 ? "done" : "todo",
    detail:
      ns.clientVisible === 0
        ? ns.drafts ? `${plural(ns.drafts, "draft")}, none approved` : "None approved yet"
        : ns.drafts ? `${ns.clientVisible} approved · ${plural(ns.drafts, "draft")} waiting` : `${ns.clientVisible} approved`,
  };
  const preview: WorkflowStep = { key: "preview", n: 4, label: "Preview as client", state: "info", detail: "See exactly what they see" };
  const d = f.delivery;
  const ways = [d.scheduled ? "scheduled email" : null, d.activeLinks ? plural(d.activeLinks, "live link") : null, d.clientLogins ? plural(d.clientLogins, "client login") : null].filter(Boolean);
  const send: WorkflowStep = { key: "send", n: 5, label: "Send or schedule", state: ways.length ? "done" : "todo", detail: ways.length ? capitalize(ways.join(" · ")) : "Not shared yet" };
  return [findings, summary, nextSteps, preview, send];
}

export type Readiness = "not_set_up" | "needs_review" | "ready" | "scheduled";

export const READINESS_LABEL: Record<Readiness, string> = {
  not_set_up: "Not set up",
  needs_review: "Needs review",
  ready: "Ready",
  scheduled: "Scheduled",
};

export interface ReadinessFacts {
  summaryApproved: boolean;
  /** The summary section is switched off for the client: nothing to approve. */
  summaryHidden?: boolean;
  approvedNextSteps: number;
  draftNextSteps: number;
  /** Every live (non-demo) ad account synced recently. */
  dataFresh: boolean;
  scheduled: boolean;
  activeLinks: number;
  clientLogins: number;
}

/** The parts of a report that are ready for the client, for the readiness column. */
export function readinessChecks(f: ReadinessFacts) {
  return {
    summary: f.summaryHidden || f.summaryApproved,
    nextSteps: f.approvedNextSteps > 0 && f.draftNextSteps === 0,
    data: f.dataFresh,
  };
}

/**
 * One status per client, for the Reports page filters:
 *  - not_set_up: the client gets no report (no schedule, live link or login);
 *  - needs_review: it does, but the summary, next steps or data need attention;
 *  - scheduled: ready, with a scheduled email;
 *  - ready: ready, shared by link or login only.
 */
export function reportReadiness(f: ReadinessFacts): Readiness {
  if (!f.scheduled && f.activeLinks === 0 && f.clientLogins === 0) return "not_set_up";
  const c = readinessChecks(f);
  if (!c.summary || !c.nextSteps || !c.data) return "needs_review";
  return f.scheduled ? "scheduled" : "ready";
}

/** Filter keys for the Reports page (the URL's ?status=). */
export const READINESS_ORDER: Readiness[] = ["not_set_up", "needs_review", "ready", "scheduled"];
export const parseReadinessFilter = (v: string | undefined): Readiness | null => (READINESS_ORDER as string[]).includes(v ?? "") ? (v as Readiness) : null;

/** How the last scheduled email went, from the email log rows for one client (newest first). */
export function lastDelivery(rows: { status: "SENT" | "FAILED" | "NOT_CONFIGURED"; createdAt: Date }[]): { at: Date; status: "sent" | "failed" | "not_delivered" } | null {
  const r = rows[0];
  if (!r) return null;
  return { at: r.createdAt, status: r.status === "SENT" ? "sent" : r.status === "FAILED" ? "failed" : "not_delivered" };
}
