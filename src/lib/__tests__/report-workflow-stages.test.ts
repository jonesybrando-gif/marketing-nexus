import { describe, expect, it } from "vitest";
import {
  deliveredForPeriod,
  nextWorkflowAction,
  parseReportsFilter,
  REPORT_STATUS_LABEL,
  reportReadiness,
  reportStatus,
  reportsStatus,
  REPORTS_STATUS_LABEL,
  REPORTS_STATUS_ORDER,
  STAGE_STEPS,
  workflowStages,
  workflowSteps,
  type ReadinessFacts,
  type WorkflowFacts,
} from "../report-workflow";

const facts = (o: Partial<WorkflowFacts> = {}): WorkflowFacts => ({
  unreviewedFindings: 0,
  openAlerts: 0,
  summary: { shownToClient: true, approved: true, unapprovedDraft: false },
  nextSteps: { drafts: 0, clientVisible: 2 },
  delivery: { scheduled: false, activeLinks: 0, clientLogins: 0 },
  ...o,
});
const stages = (f: WorkflowFacts) => Object.fromEntries(workflowStages(workflowSteps(f)).map((s) => [s.key, s.done]));

describe("Review → Approve → Share", () => {
  it("maps every one of the five steps to exactly one stage", () => {
    const all = Object.values(STAGE_STEPS).flat().sort();
    expect(all).toEqual(workflowSteps(facts()).map((s) => s.key).sort());
    expect(workflowStages(workflowSteps(facts())).map((s) => s.label)).toEqual(["Review", "Approve", "Share"]);
  });

  it("Review is done only when findings and alerts are dealt with (preview has no stored state)", () => {
    expect(stages(facts()).review).toBe(true);
    expect(stages(facts({ openAlerts: 1 })).review).toBe(false);
    expect(stages(facts({ unreviewedFindings: 2 })).review).toBe(false);
  });

  it("Approve needs both the summary and the next steps, exactly as the steps do", () => {
    expect(stages(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: false } })).approve).toBe(false);
    expect(stages(facts({ summary: { shownToClient: true, approved: true, unapprovedDraft: true } })).approve).toBe(false);
    expect(stages(facts({ nextSteps: { drafts: 1, clientVisible: 2 } })).approve).toBe(false);
    expect(stages(facts({ nextSteps: { drafts: 0, clientVisible: 0 } })).approve).toBe(false);
    // A summary switched off for the client has nothing to approve (unchanged rule).
    expect(stages(facts({ summary: { shownToClient: false, approved: false, unapprovedDraft: false } })).approve).toBe(true);
  });

  it("Share is done with a schedule, a live link or a client login", () => {
    expect(stages(facts()).share).toBe(false);
    expect(stages(facts({ delivery: { scheduled: true, activeLinks: 0, clientLogins: 0 } })).share).toBe(true);
    expect(stages(facts({ delivery: { scheduled: false, activeLinks: 0, clientLogins: 1 } })).share).toBe(true);
  });

  it("gives the first step still to do as the stage's reason", () => {
    const [, approve] = workflowStages(workflowSteps(facts({ nextSteps: { drafts: 2, clientVisible: 0 } })));
    expect(approve.detail).toBe("2 drafts, none approved");
  });
});

describe("reportStatus", () => {
  it("is a draft while findings wait and nothing is approved", () => {
    expect(reportStatus(facts({ openAlerts: 1, summary: { shownToClient: true, approved: false, unapprovedDraft: true } }))).toBe("draft");
  });
  it("is ready for approval once reviewed", () => {
    expect(reportStatus(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: true } }))).toBe("ready_for_approval");
  });
  it("approval wins over open findings: approved text is what the client reads", () => {
    expect(reportStatus(facts({ openAlerts: 3 }))).toBe("approved");
  });
  it("is scheduled, then delivered", () => {
    expect(reportStatus(facts({ delivery: { scheduled: true, activeLinks: 0, clientLogins: 0 } }))).toBe("scheduled");
    expect(reportStatus(facts({ delivery: { scheduled: true, activeLinks: 1, clientLogins: 0, delivered: true } }))).toBe("delivered");
  });
  it("is never delivered or scheduled before it's approved", () => {
    expect(reportStatus(facts({ nextSteps: { drafts: 1, clientVisible: 0 }, delivery: { scheduled: true, activeLinks: 1, clientLogins: 1, delivered: true } }))).toBe("ready_for_approval");
  });
  it("has the five status words", () => {
    expect(Object.values(REPORT_STATUS_LABEL)).toEqual(["Draft", "Ready for approval", "Approved", "Scheduled", "Delivered"]);
  });
});

describe("nextWorkflowAction", () => {
  it("is the first step to do, in stage order", () => {
    expect(nextWorkflowAction(workflowSteps(facts({ openAlerts: 1, nextSteps: { drafts: 1, clientVisible: 0 } })))?.step).toBe("findings");
    expect(nextWorkflowAction(workflowSteps(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: false } })))?.label).toBe("Approve summary");
    expect(nextWorkflowAction(workflowSteps(facts()))?.label).toBe("Share report");
    expect(nextWorkflowAction(workflowSteps(facts({ delivery: { scheduled: true, activeLinks: 0, clientLogins: 0 } })))).toBeNull();
  });
});

const ready = (o: Partial<ReadinessFacts> = {}): ReadinessFacts => ({ summaryApproved: true, approvedNextSteps: 1, draftNextSteps: 0, dataFresh: true, scheduled: false, activeLinks: 1, clientLogins: 0, ...o });
const none = { periodTo: "2026-10-31", lastEmail: null, lastViewed: null };

describe("Reports page statuses", () => {
  it("maps the existing readiness one to one, apart from Delivered", () => {
    expect(reportsStatus(ready({ activeLinks: 0 }), none)).toBe("needs_setup");
    expect(reportsStatus(ready({ summaryApproved: false }), none)).toBe("needs_review");
    // Review comes before sharing, as on the Report tab: unreviewed and unshared is Needs review.
    expect(reportsStatus(ready({ summaryApproved: false, activeLinks: 0 }), none)).toBe("needs_review");
    expect(reportsStatus(ready({ dataFresh: false }), none)).toBe("needs_review");
    expect(reportsStatus(ready(), none)).toBe("ready");
    expect(reportsStatus(ready({ scheduled: true }), none)).toBe("scheduled");
    for (const f of [ready(), ready({ scheduled: true }), ready({ activeLinks: 0 }), ready({ draftNextSteps: 2 })]) {
      const s = reportsStatus(f, none);
      expect(s === "needs_setup" ? "not_set_up" : s).toBe(reportReadiness(f));
    }
  });

  it("is Delivered when the period's email was sent or the client looked after the period ended", () => {
    expect(reportsStatus(ready({ scheduled: true }), { ...none, lastEmail: { at: new Date("2026-11-01T09:00:00Z"), status: "sent" } })).toBe("delivered");
    expect(reportsStatus(ready(), { ...none, lastViewed: new Date("2026-11-03T12:00:00Z") })).toBe("delivered");
  });

  it("isn't Delivered from a failed email, a look during the period, or when the report still needs review", () => {
    expect(reportsStatus(ready({ scheduled: true }), { ...none, lastEmail: { at: new Date("2026-11-01T09:00:00Z"), status: "failed" } })).toBe("scheduled");
    expect(reportsStatus(ready(), { ...none, lastViewed: new Date("2026-10-31T22:00:00Z") })).toBe("ready");
    expect(reportsStatus(ready({ summaryApproved: false }), { ...none, lastViewed: new Date("2026-11-03T12:00:00Z") })).toBe("needs_review");
    expect(deliveredForPeriod({ ...none, lastEmail: { at: new Date("2026-11-02T00:00:00Z"), status: "not_delivered" } })).toBe(false);
  });

  it("has the five filters in order and keeps old links working", () => {
    expect(REPORTS_STATUS_ORDER.map((k) => REPORTS_STATUS_LABEL[k])).toEqual(["Needs review", "Not shared yet", "Ready", "Scheduled", "Delivered"]);
    expect(parseReportsFilter("not_set_up")).toBe("needs_setup");
    expect(parseReportsFilter("delivered")).toBe("delivered");
    expect(parseReportsFilter("nope")).toBeNull();
    expect(parseReportsFilter(undefined)).toBeNull();
  });
});
