import { describe, expect, it } from "vitest";
import { accountConnectionState, CONNECTION_STATE, connectionStateLabel, isInProgress, isSettled, platformConnectionState, STUCK_SYNC_MS, type AccountStateInput, type ConnectionState } from "../connection-state";

const now = new Date("2026-11-28T12:00:00Z");
const base: AccountStateInput = { status: "ACTIVE", connectionStatus: "ACTIVE", latestRun: null, lastSuccessfulSyncAt: null, hasData: false, now };
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("connection state wording", () => {
  it("has the standard label for every state", () => {
    const labels: Record<ConnectionState, string> = {
      not_connected: "Not connected",
      connecting: "Connecting",
      syncing: "Syncing",
      connected_with_data: "Connected with data",
      connected_without_data: "Connected without data",
      needs_attention: "Needs attention",
      not_applicable: "Not applicable",
      coming_soon: "Coming soon",
    };
    for (const [state, label] of Object.entries(labels)) expect(connectionStateLabel(state as ConnectionState)).toBe(label);
    expect(Object.keys(CONNECTION_STATE).sort()).toEqual(Object.keys(labels).sort());
  });

  it("gives every state a one-sentence description and a tone", () => {
    for (const c of Object.values(CONNECTION_STATE)) {
      expect(c.description).toMatch(/^[A-Z].*\.$/);
      expect(c.description).not.toMatch(/[—–]/);
      expect(["neutral", "info", "good", "warning", "critical"]).toContain(c.tone);
    }
  });

  it("groups states as settled or in progress", () => {
    expect(isSettled("connected_with_data")).toBe(true);
    expect(isSettled("connected_without_data")).toBe(true);
    expect(isSettled("syncing")).toBe(false);
    expect(isInProgress("connecting")).toBe(true);
    expect(isInProgress("syncing")).toBe(true);
    expect(isInProgress("needs_attention")).toBe(false);
  });
});

describe("accountConnectionState", () => {
  it("is Connecting right after linking, before any sync", () => {
    expect(accountConnectionState(base)).toBe("connecting");
  });
  it("is Syncing while a recent sync runs", () => {
    expect(accountConnectionState({ ...base, latestRun: { status: "RUNNING", startedAt: ago(60_000) } })).toBe("syncing");
  });
  it("treats a sync stuck past the lock as needing attention", () => {
    expect(accountConnectionState({ ...base, latestRun: { status: "RUNNING", startedAt: ago(STUCK_SYNC_MS + 1) } })).toBe("needs_attention");
  });
  it("splits a finished sync by whether there is data", () => {
    const done = { ...base, latestRun: { status: "SUCCEEDED" as const, startedAt: ago(1000) }, lastSuccessfulSyncAt: ago(500) };
    expect(accountConnectionState({ ...done, hasData: true })).toBe("connected_with_data");
    expect(accountConnectionState(done)).toBe("connected_without_data");
    expect(accountConnectionState({ ...done, latestRun: { status: "PARTIAL", startedAt: ago(1000) }, hasData: true })).toBe("connected_with_data");
  });
  it("needs attention when the latest sync failed, even after an earlier success", () => {
    expect(accountConnectionState({ ...base, latestRun: { status: "FAILED", startedAt: ago(1000) } })).toBe("needs_attention");
    expect(accountConnectionState({ ...base, latestRun: { status: "FAILED", startedAt: ago(1000) }, lastSuccessfulSyncAt: ago(86_400_000), hasData: true })).toBe("needs_attention");
  });
  it("needs attention when the login needs reconnecting", () => {
    expect(accountConnectionState({ ...base, connectionStatus: "NEEDS_REAUTH", lastSuccessfulSyncAt: ago(1), hasData: true })).toBe("needs_attention");
  });
  it("is Connecting while the platform approves access", () => {
    expect(accountConnectionState({ ...base, connectionStatus: "PENDING_APPROVAL" })).toBe("connecting");
  });
  it("is Not connected without a login or once tracking stopped", () => {
    expect(accountConnectionState({ ...base, connectionStatus: null })).toBe("not_connected");
    expect(accountConnectionState({ ...base, status: "DISCONNECTED" })).toBe("not_connected");
  });
  it("is Not applicable for demo accounts, which never sync", () => {
    expect(accountConnectionState({ ...base, isDemo: true, connectionStatus: null })).toBe("not_applicable");
  });
});

describe("platformConnectionState", () => {
  it("is Coming soon when the server can't connect it and nobody has", () => {
    expect(platformConnectionState({ availability: "awaiting_credentials", logins: [], accounts: [] })).toBe("coming_soon");
    expect(platformConnectionState({ availability: "not_implemented", logins: [], accounts: [] })).toBe("coming_soon");
  });
  it("is Not connected when it can be connected but isn't", () => {
    expect(platformConnectionState({ availability: "verified", logins: [], accounts: [] })).toBe("not_connected");
    expect(platformConnectionState({ availability: "built_unverified", logins: [{ status: "DISCONNECTED" }], accounts: [] })).toBe("not_connected");
  });
  it("needs attention when every login needs reconnecting", () => {
    expect(platformConnectionState({ availability: "verified", logins: [{ status: "NEEDS_REAUTH" }], accounts: [] })).toBe("needs_attention");
  });
  it("is Connecting while waiting on platform approval", () => {
    expect(platformConnectionState({ availability: "verified", logins: [{ status: "PENDING_APPROVAL" }], accounts: [] })).toBe("connecting");
  });
  it("lets the worst account state win", () => {
    const logins = [{ status: "ACTIVE" as const }];
    expect(platformConnectionState({ availability: "verified", logins, accounts: ["connected_with_data", "needs_attention"] })).toBe("needs_attention");
    expect(platformConnectionState({ availability: "verified", logins, accounts: ["connected_with_data", "syncing"] })).toBe("syncing");
    expect(platformConnectionState({ availability: "verified", logins, accounts: ["connected_without_data", "connected_with_data"] })).toBe("connected_with_data");
  });
  it("is Connected without data when signed in with nothing linked yet", () => {
    expect(platformConnectionState({ availability: "verified", logins: [{ status: "ACTIVE" }], accounts: [] })).toBe("connected_without_data");
  });
});
