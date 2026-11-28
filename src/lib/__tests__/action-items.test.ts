import { describe, expect, it } from "vitest";
import {
  alertWorkflowStatus,
  carriedOwnerId,
  dueLabel,
  earliestDue,
  effectiveOwnerId,
  eligibleOwners,
  groupOwnerId,
  isOverdue,
  matchesOwnerFilter,
  opportunityWorkflowStatus,
  parseDueDate,
} from "../action-items";
import type { SessionUser } from "../access";

const NOW = new Date("2026-11-28T15:00:00Z");

describe("alert workflow status", () => {
  it("maps open, acknowledged and resolved alerts to Needs review, In progress and Resolved", () => {
    expect(alertWorkflowStatus({ status: "OPEN" }, NOW)).toBe("needs_review");
    expect(alertWorkflowStatus({ status: "ACKNOWLEDGED" }, NOW)).toBe("in_progress");
    expect(alertWorkflowStatus({ status: "RESOLVED" }, NOW)).toBe("resolved");
  });

  it("treats an alert snoozed into the future as Snoozed, and an expired snooze as not", () => {
    expect(alertWorkflowStatus({ status: "OPEN", snoozedUntil: new Date("2026-11-29T00:00:00Z") }, NOW)).toBe("snoozed");
    expect(alertWorkflowStatus({ status: "ACKNOWLEDGED", snoozedUntil: new Date("2026-11-29T00:00:00Z") }, NOW)).toBe("snoozed");
    expect(alertWorkflowStatus({ status: "OPEN", snoozedUntil: new Date("2026-11-27T00:00:00Z") }, NOW)).toBe("needs_review");
  });

  it("never reports a resolved alert as snoozed", () => {
    expect(alertWorkflowStatus({ status: "RESOLVED", snoozedUntil: new Date("2026-12-01T00:00:00Z") }, NOW)).toBe("resolved");
  });
});

describe("opportunity workflow status", () => {
  it("maps stored states to Open, Planned, Completed and Dismissed", () => {
    expect(opportunityWorkflowStatus(undefined)).toBe("open");
    expect(opportunityWorkflowStatus("NEW")).toBe("open");
    expect(opportunityWorkflowStatus("REVIEWED")).toBe("open");
    expect(opportunityWorkflowStatus("PLANNED")).toBe("planned");
    expect(opportunityWorkflowStatus("DONE")).toBe("completed");
    expect(opportunityWorkflowStatus("DISMISSED")).toBe("dismissed");
  });
});

describe("overdue", () => {
  it("flags open work due before today, not today or later", () => {
    expect(isOverdue("2026-11-27", "2026-11-28", "needs_review")).toBe(true);
    expect(isOverdue("2026-11-27", "2026-11-28", "in_progress")).toBe(true);
    expect(isOverdue("2026-11-27", "2026-11-28", "planned")).toBe(true);
    expect(isOverdue("2026-11-28", "2026-11-28", "open")).toBe(false);
    expect(isOverdue("2026-12-01", "2026-11-28", "open")).toBe(false);
    expect(isOverdue(null, "2026-11-28", "open")).toBe(false);
  });

  it("never flags finished work", () => {
    expect(isOverdue("2026-11-01", "2026-11-28", "resolved")).toBe(false);
    expect(isOverdue("2026-11-01", "2026-11-28", "completed")).toBe(false);
    expect(isOverdue("2026-11-01", "2026-11-28", "dismissed")).toBe(false);
  });

  it("works across month and year ends", () => {
    expect(isOverdue("2026-12-31", "2027-01-01", "open")).toBe(true);
    expect(dueLabel("2026-12-31", "2027-01-01", "open")).toBe("Overdue by 1 day (due Dec 31)");
  });

  it("labels due dates plainly", () => {
    expect(dueLabel("2026-11-25", "2026-11-28", "open")).toBe("Overdue by 3 days (due Nov 25)");
    expect(dueLabel("2026-11-28", "2026-11-28", "open")).toBe("Due today");
    expect(dueLabel("2026-11-29", "2026-11-28", "open")).toBe("Due tomorrow");
    expect(dueLabel("2026-12-03", "2026-11-28", "open")).toBe("Due Dec 3");
    expect(dueLabel("2026-11-25", "2026-11-28", "resolved")).toBe("Was due Nov 25");
  });
});

describe("default owner", () => {
  it("uses the stored owner, else the client's primary manager, else nobody", () => {
    expect(effectiveOwnerId("u-owner", "u-pm")).toBe("u-owner");
    expect(effectiveOwnerId(null, "u-pm")).toBe("u-pm");
    expect(effectiveOwnerId(undefined, null)).toBeNull();
  });

  it("summarizes a group's owners as one owner, mixed, or none", () => {
    expect(groupOwnerId(["a", "a"])).toBe("a");
    expect(groupOwnerId(["a", "b"])).toBe("mixed");
    expect(groupOwnerId([null, null])).toBeNull();
    expect(groupOwnerId(["a", null])).toBe("mixed");
    expect(groupOwnerId([])).toBeNull();
  });

  it("picks the earliest due date in a group", () => {
    expect(earliestDue([null, "2026-12-05", "2026-12-01"])).toBe("2026-12-01");
    expect(earliestDue([null, undefined])).toBeNull();
  });

  it("carries a recent owner over when an alert comes back, ignoring old or ownerless ones", () => {
    const day = 86_400_000;
    expect(
      carriedOwnerId(
        [
          { ownerId: "old", resolvedAt: new Date(NOW.getTime() - 40 * day) },
          { ownerId: "recent", resolvedAt: new Date(NOW.getTime() - 2 * day) },
          { ownerId: "older", resolvedAt: new Date(NOW.getTime() - 10 * day) },
          { ownerId: null, resolvedAt: new Date(NOW.getTime() - day) },
        ],
        NOW,
      ),
    ).toBe("recent");
    expect(carriedOwnerId([{ ownerId: "old", resolvedAt: new Date(NOW.getTime() - 40 * day) }], NOW)).toBeNull();
    expect(carriedOwnerId([], NOW)).toBeNull();
  });
});

describe("who can own work", () => {
  const base = { agencyId: "ag", clientId: null, email: "x@test", name: "x" };
  const admin: SessionUser = { ...base, id: "admin", role: "AGENCY_ADMIN" };
  const am1: SessionUser = { ...base, id: "am1", role: "ACCOUNT_MANAGER" };
  const am2: SessionUser = { ...base, id: "am2", role: "ACCOUNT_MANAGER" };
  const clientUser: SessionUser = { ...base, id: "cu", role: "CLIENT_USER", clientId: "c1" };
  const other: SessionUser = { ...base, id: "other", agencyId: "other-agency", role: "AGENCY_ADMIN" };
  const c1 = { id: "c1", agencyId: "ag", primaryManagerId: "am1", assignedUserIds: [] };
  const c2 = { id: "c2", agencyId: "ag", primaryManagerId: null, assignedUserIds: ["am1", "am2"] };

  it("allows admins and managers who can see the client, never client logins or other agencies", () => {
    expect(eligibleOwners([admin, am1, am2, clientUser, other], [c1]).map((u) => u.id)).toEqual(["admin", "am1"]);
  });

  it("requires access to every client in a grouped issue", () => {
    expect(eligibleOwners([admin, am1, am2], [c1, c2]).map((u) => u.id)).toEqual(["admin", "am1"]);
    expect(eligibleOwners([admin, am1, am2], [c2]).map((u) => u.id)).toEqual(["admin", "am1", "am2"]);
  });
});

describe("owner filter", () => {
  it("matches Assigned to me, No owner and a specific person", () => {
    expect(matchesOwnerFilter("me1", "me", "me1")).toBe(true);
    expect(matchesOwnerFilter("u2", "me", "me1")).toBe(false);
    expect(matchesOwnerFilter(null, "none", "me1")).toBe(true);
    expect(matchesOwnerFilter("u2", "none", "me1")).toBe(false);
    expect(matchesOwnerFilter("u2", "u2", "me1")).toBe(true);
    expect(matchesOwnerFilter("u2", undefined, "me1")).toBe(true);
  });
});

describe("due date input", () => {
  it("accepts a real date or empty, and rejects anything else", () => {
    expect(parseDueDate("")).toEqual({ ok: true, value: null });
    expect(parseDueDate("2026-12-01")).toEqual({ ok: true, value: "2026-12-01" });
    expect(parseDueDate("2026-02-30").ok).toBe(false);
    expect(parseDueDate("12/01/2026").ok).toBe(false);
    expect(parseDueDate("1999-01-01").ok).toBe(false);
  });
});
