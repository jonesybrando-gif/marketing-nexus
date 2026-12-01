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
  delivery: { scheduled: boolean; activeLinks: number; clientLogins: number; /** The client has this period's report: its scheduled email was sent, or they opened a link or signed in, after the period ended. */ delivered?: boolean };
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
 *  - needs_review: the summary, next steps or data need attention (checked first, like the Report tab);
 *  - not_set_up: reviewed, but the client gets no report yet (no schedule, live link or login);
 *  - scheduled: ready, with a scheduled email;
 *  - ready: ready, shared by link or login only.
 */
export function reportReadiness(f: ReadinessFacts): Readiness {
  // Same order as the Report tab's Review → Approve → Share: a report that still needs review says so,
  // whether or not it has been shared yet (the Reports page and the client's page never disagree).
  const c = readinessChecks(f);
  if (!c.summary || !c.nextSteps || !c.data) return "needs_review";
  if (!f.scheduled && f.activeLinks === 0 && f.clientLogins === 0) return "not_set_up";
  return f.scheduled ? "scheduled" : "ready";
}

/** Filter keys for the Reports page (the URL's ?status=). */
export const READINESS_ORDER: Readiness[] = ["needs_review", "not_set_up", "ready", "scheduled"];
export const parseReadinessFilter = (v: string | undefined): Readiness | null => (READINESS_ORDER as string[]).includes(v ?? "") ? (v as Readiness) : null;

/** How the last scheduled email went, from the email log rows for one client (newest first). */
export function lastDelivery(rows: { status: "SENT" | "FAILED" | "NOT_CONFIGURED"; createdAt: Date }[]): { at: Date; status: "sent" | "failed" | "not_delivered" } | null {
  const r = rows[0];
  if (!r) return null;
  return { at: r.createdAt, status: r.status === "SENT" ? "sent" : r.status === "FAILED" ? "failed" : "not_delivered" };
}

// ---------------------------------------------------------------------------
// Review → Approve → Share: the five steps above grouped into three stages for
// the Report tab. Nothing is dropped or loosened: each stage is done only when
// every step in it is done, and the same facts decide each step.
//   Review  = Review findings (1) + Preview as client (4, no stored state)
//   Approve = Edit summary (2) + Approve next steps (3)
//   Share   = Send or schedule (5)
// ---------------------------------------------------------------------------

export type StageKey = "review" | "approve" | "share";
export const STAGE_STEPS: Record<StageKey, StepKey[]> = { review: ["findings", "preview"], approve: ["summary", "nextSteps"], share: ["send"] };
export const STAGE_LABEL: Record<StageKey, string> = { review: "Review", approve: "Approve", share: "Share" };

export interface WorkflowStage {
  key: StageKey;
  label: string;
  done: boolean;
  /** The steps inside the stage, unchanged. */
  steps: WorkflowStep[];
  /** Short reason: the first step still to do, else the last step's detail. */
  detail: string;
}

export function workflowStages(steps: WorkflowStep[]): WorkflowStage[] {
  return (Object.keys(STAGE_STEPS) as StageKey[]).map((key) => {
    const mine = STAGE_STEPS[key].map((k) => steps.find((s) => s.key === k)).filter((s): s is WorkflowStep => !!s);
    const todo = mine.filter((s) => s.state === "todo");
    return { key, label: STAGE_LABEL[key], done: todo.length === 0, steps: mine, detail: (todo[0] ?? mine.filter((s) => s.state !== "info").at(-1) ?? mine[0])?.detail ?? "" };
  });
}

/** What the report is, in one word or two, for the Report tab header. */
export type ReportStatus = "draft" | "ready_for_approval" | "approved" | "scheduled" | "delivered";
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  draft: "Draft",
  ready_for_approval: "Ready for approval",
  approved: "Approved",
  scheduled: "Scheduled",
  delivered: "Delivered",
};

/**
 * - draft: findings still to review (and not yet approved);
 * - ready_for_approval: reviewed, the summary or next steps still need approval;
 * - approved: approved, not delivered or scheduled yet (it may already be on a live link);
 * - scheduled: approved, with a scheduled email that hasn't delivered this period yet;
 * - delivered: approved and the client has this period's report (same rule as the Reports page).
 */
export function reportStatus(f: WorkflowFacts): ReportStatus {
  const [review, approve] = workflowStages(workflowSteps(f));
  if (!approve.done) return review.done ? "ready_for_approval" : "draft";
  if (f.delivery.delivered) return "delivered";
  return f.delivery.scheduled ? "scheduled" : "approved";
}

/** The one next action: the first step still to do, in stage order (Review, Approve, Share). Null when nothing is left. */
export function nextWorkflowAction(steps: WorkflowStep[]): { step: StepKey; label: string } | null {
  const order: StepKey[] = ["findings", "summary", "nextSteps", "send"];
  const label: Record<StepKey, string> = { findings: "Review findings", summary: "Approve summary", nextSteps: "Approve next steps", preview: "Preview as client", send: "Share report" };
  for (const k of order) if (steps.find((s) => s.key === k)?.state === "todo") return { step: k, label: label[k] };
  return null;
}

// ---------------------------------------------------------------------------
// Reports page statuses: Needs review, Not shared yet, Ready, Scheduled, Delivered.
// The first four are reportReadiness unchanged; Delivered is a ready report the
// client already has for this period (the scheduled email for it was sent, or
// they opened a live link or signed in after the period ended).
// ---------------------------------------------------------------------------

export type ReportsStatus = "needs_setup" | "needs_review" | "ready" | "scheduled" | "delivered";
export const REPORTS_STATUS_ORDER: ReportsStatus[] = ["needs_review", "needs_setup", "ready", "scheduled", "delivered"];
export const REPORTS_STATUS_LABEL: Record<ReportsStatus, string> = { needs_setup: "Not shared yet", needs_review: "Needs review", ready: "Ready", scheduled: "Scheduled", delivered: "Delivered" };

export interface DeliveryFacts {
  /** Last day of the period the report covers (YYYY-MM-DD). */
  periodTo: string;
  lastEmail: { at: Date; status: "sent" | "failed" | "not_delivered" } | null;
  lastViewed: Date | null;
}

/** The client has the period's report: the scheduled email went out, or they opened it, after the period's last day. */
export function deliveredForPeriod(d: DeliveryFacts): boolean {
  // From midnight UTC after the period's last day, so a look during the period doesn't count.
  const after = (x: Date | null | undefined) => !!x && x.getTime() >= Date.parse(`${d.periodTo}T00:00:00Z`) + 86_400_000;
  return (d.lastEmail?.status === "sent" && after(d.lastEmail.at)) || after(d.lastViewed);
}

export function reportsStatus(f: ReadinessFacts, d: DeliveryFacts): ReportsStatus {
  const r = reportReadiness(f);
  if (r === "not_set_up") return "needs_setup";
  if (r === "needs_review") return "needs_review";
  return deliveredForPeriod(d) ? "delivered" : r;
}

/** ?status= on the Reports page; the old not_set_up key still works. */
export const parseReportsFilter = (v: string | undefined): ReportsStatus | null =>
  v === "not_set_up" ? "needs_setup" : (REPORTS_STATUS_ORDER as string[]).includes(v ?? "") ? (v as ReportsStatus) : null;

/** The one next action per client on the Reports page. */
export const REPORTS_NEXT_ACTION: Record<ReportsStatus, string> = { needs_setup: "Share", needs_review: "Review", ready: "Open", scheduled: "Open", delivered: "Open" };
