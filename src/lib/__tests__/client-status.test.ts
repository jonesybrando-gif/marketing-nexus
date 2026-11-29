import { describe, expect, it } from "vitest";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_RANK, CLIENT_STATUS_TONE, clientStatus, clientStatusFromPacing, countStatuses, type ClientStatus } from "../client-status";
import type { AttentionReason } from "../portfolio";

const synced = { isDemo: false, lastSuccessfulSyncAt: "2026-11-28T10:00:00Z" };
const never = { isDemo: false, lastSuccessfulSyncAt: null };
const demo = { isDemo: true, lastSuccessfulSyncAt: null };
const reason = (label: string, tone: "critical" | "warning" = "critical"): AttentionReason => ({ kind: "disconnected", label, tone });

describe("clientStatus", () => {
  it("is On track only with live data, a budget and no attention reason", () => {
    expect(clientStatus({ reasons: [], accounts: [synced], hasBudget: true })).toEqual({ status: "on_track", issue: null });
    expect(clientStatus({ reasons: [], accounts: [demo], hasBudget: true }).status).toBe("on_track");
  });

  it("puts any attention reason first, with the top reason as the issue", () => {
    const r = clientStatus({ reasons: [reason("Ad account disconnected"), reason("Data 40 hours old", "warning")], accounts: [synced], hasBudget: true });
    expect(r).toEqual({ status: "attention", issue: "Ad account disconnected" });
    // Even with no budget or no data, a reason wins: it is the most useful thing to say.
    expect(clientStatus({ reasons: [reason("Spend stopped")], accounts: [], hasBudget: false }).status).toBe("attention");
  });

  it("never counts missing setup as healthy", () => {
    expect(clientStatus({ reasons: [], accounts: [], hasBudget: false })).toEqual({ status: "setup", issue: "No ad account linked" });
    expect(clientStatus({ reasons: [], accounts: [synced], hasBudget: false })).toEqual({ status: "setup", issue: "No budget set" });
    // Accounts kept only for history don't count as linked.
    expect(clientStatus({ reasons: [], accounts: [{ ...synced, monitored: false }], hasBudget: true }).status).toBe("setup");
  });

  it("never counts missing data as healthy", () => {
    expect(clientStatus({ reasons: [], accounts: [never], hasBudget: true })).toEqual({ status: "unavailable", issue: "Waiting for first sync" });
    expect(clientStatus({ reasons: [], accounts: [synced], hasBudget: false, budgetWithoutData: true })).toEqual({ status: "unavailable", issue: "Budget has no spend data yet" });
    expect(clientStatus({ reasons: [], accounts: [synced], hasBudget: true, loadFailed: true }).status).toBe("unavailable");
  });

  it("has a label, a tone and a rank for every status, with On track last", () => {
    for (const s of ["attention", "on_track", "setup", "unavailable"] as ClientStatus[]) {
      expect(CLIENT_STATUS_LABEL[s]).toBeTruthy();
      expect(CLIENT_STATUS_TONE[s]).toBeTruthy();
    }
    expect(CLIENT_STATUS_TONE.setup).not.toBe("ok");
    expect(CLIENT_STATUS_TONE.unavailable).not.toBe("ok");
    expect(Math.min(...Object.values(CLIENT_STATUS_RANK))).toBe(CLIENT_STATUS_RANK.on_track);
  });
});

describe("clientStatusFromPacing", () => {
  it("treats a missing pacing entry as unavailable, not as setup or healthy", () => {
    expect(clientStatusFromPacing(undefined, [])).toEqual({ status: "unavailable", issue: "Figures couldn't load" });
  });
  it("reads budget and data from the pacing rows", () => {
    expect(clientStatusFromPacing({ accounts: [synced], rows: [{ notConnected: false, level: "ACCOUNT" }], connectedTotal: {} }, []).status).toBe("on_track");
    expect(clientStatusFromPacing({ accounts: [synced], rows: [{ notConnected: true, level: "ACCOUNT" }], connectedTotal: null }, []).status).toBe("unavailable");
    // An unbudgeted line with no data is not a budget.
    expect(clientStatusFromPacing({ accounts: [synced], rows: [{ notConnected: true, level: "UNBUDGETED" }], connectedTotal: null }, []).status).toBe("setup");
  });
});

describe("countStatuses", () => {
  it("counts every client exactly once, so the groups add up to the total", () => {
    const c = countStatuses(["attention", "on_track", "setup", "unavailable", "on_track", "attention"]);
    expect(c).toEqual({ total: 6, attention: 2, on_track: 2, setup: 1, unavailable: 1 });
    expect(c.attention + c.on_track + c.setup + c.unavailable).toBe(c.total);
  });
});
