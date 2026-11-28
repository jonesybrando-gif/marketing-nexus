import { describe, expect, it } from "vitest";
import { lastDelivery, parseReadinessFilter, readinessChecks, reportReadiness, workflowSteps, type ReadinessFacts, type WorkflowFacts } from "../report-workflow";

const facts = (o: Partial<WorkflowFacts> = {}): WorkflowFacts => ({
  unreviewedFindings: 0,
  openAlerts: 0,
  summary: { shownToClient: true, approved: true, unapprovedDraft: false },
  nextSteps: { drafts: 0, clientVisible: 2 },
  delivery: { scheduled: true, activeLinks: 1, clientLogins: 0 },
  ...o,
});
const state = (f: WorkflowFacts) => Object.fromEntries(workflowSteps(f).map((s) => [s.key, s.state]));

describe("workflowSteps", () => {
  it("lists the five steps in order", () => {
    expect(workflowSteps(facts()).map((s) => `${s.n} ${s.label}`)).toEqual(["1 Review findings", "2 Edit summary", "3 Approve next steps", "4 Preview as client", "5 Send or schedule"]);
  });

  it("marks everything done when the report is ready and shared; preview has no stored state", () => {
    expect(state(facts())).toEqual({ findings: "done", summary: "done", nextSteps: "done", preview: "info", send: "done" });
  });

  it("counts unreviewed findings and open alerts", () => {
    const s = workflowSteps(facts({ unreviewedFindings: 3, openAlerts: 1 }))[0];
    expect(s.state).toBe("todo");
    expect(s.detail).toBe("3 findings to review · 1 open alert");
    expect(workflowSteps(facts({ unreviewedFindings: null }))[0]).toMatchObject({ state: "done", detail: "No open alerts" });
  });

  it("needs the summary approved, unless it's hidden from the client", () => {
    expect(state(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: false } })).summary).toBe("todo");
    expect(workflowSteps(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: false } }))[1].detail).toBe("Client sees the automatic summary");
    expect(workflowSteps(facts({ summary: { shownToClient: true, approved: false, unapprovedDraft: true } }))[1].detail).toBe("Draft not approved: client sees the automatic summary");
    expect(state(facts({ summary: { shownToClient: false, approved: false, unapprovedDraft: false } })).summary).toBe("done");
    // An older version is approved, but a newer edit or regeneration is waiting.
    const s = workflowSteps(facts({ summary: { shownToClient: true, approved: true, unapprovedDraft: true } }))[1];
    expect(s).toMatchObject({ state: "todo", detail: "Newer draft not approved" });
  });

  it("needs at least one approved next step and no drafts waiting", () => {
    expect(workflowSteps(facts({ nextSteps: { drafts: 0, clientVisible: 0 } }))[2]).toMatchObject({ state: "todo", detail: "None approved yet" });
    expect(workflowSteps(facts({ nextSteps: { drafts: 2, clientVisible: 0 } }))[2].detail).toBe("2 drafts, none approved");
    expect(workflowSteps(facts({ nextSteps: { drafts: 1, clientVisible: 3 } }))[2]).toMatchObject({ state: "todo", detail: "3 approved · 1 draft waiting" });
  });

  it("is sent once there's a schedule, a live link or a client login", () => {
    expect(workflowSteps(facts({ delivery: { scheduled: false, activeLinks: 0, clientLogins: 0 } }))[4]).toMatchObject({ state: "todo", detail: "Not shared yet" });
    expect(workflowSteps(facts({ delivery: { scheduled: false, activeLinks: 0, clientLogins: 2 } }))[4]).toMatchObject({ state: "done", detail: "2 client logins" });
  });
});

const ready = (o: Partial<ReadinessFacts> = {}): ReadinessFacts => ({ summaryApproved: true, approvedNextSteps: 1, draftNextSteps: 0, dataFresh: true, scheduled: false, activeLinks: 1, clientLogins: 0, ...o });

describe("reportReadiness", () => {
  it("is not set up without a schedule, link or login, whatever else is ready", () => {
    expect(reportReadiness(ready({ activeLinks: 0 }))).toBe("not_set_up");
  });
  it("needs review when the summary, next steps or data aren't ready", () => {
    expect(reportReadiness(ready({ summaryApproved: false }))).toBe("needs_review");
    expect(reportReadiness(ready({ approvedNextSteps: 0 }))).toBe("needs_review");
    expect(reportReadiness(ready({ draftNextSteps: 1 }))).toBe("needs_review");
    expect(reportReadiness(ready({ dataFresh: false, scheduled: true }))).toBe("needs_review");
  });
  it("is scheduled when ready with a schedule, otherwise ready", () => {
    expect(reportReadiness(ready())).toBe("ready");
    expect(reportReadiness(ready({ scheduled: true }))).toBe("scheduled");
  });
  it("doesn't ask to approve a summary the client doesn't see", () => {
    expect(readinessChecks(ready({ summaryApproved: false, summaryHidden: true })).summary).toBe(true);
  });
});

describe("helpers", () => {
  it("parses the status filter", () => {
    expect(parseReadinessFilter("needs_review")).toBe("needs_review");
    expect(parseReadinessFilter("bogus")).toBeNull();
    expect(parseReadinessFilter(undefined)).toBeNull();
  });
  it("reads the latest email log row", () => {
    const at = new Date("2026-11-03T16:00:00Z");
    expect(lastDelivery([])).toBeNull();
    expect(lastDelivery([{ status: "NOT_CONFIGURED", createdAt: at }, { status: "SENT", createdAt: new Date(0) }])).toEqual({ at, status: "not_delivered" });
    expect(lastDelivery([{ status: "FAILED", createdAt: at }])?.status).toBe("failed");
  });
});
