// One vocabulary for the state of an ad platform connection or a linked ad
// account, so every screen says the same thing for the same situation. Pure:
// callers pass in what they already loaded.

export type ConnectionState =
  | "not_connected"
  | "connecting"
  | "syncing"
  | "connected_with_data"
  | "connected_without_data"
  | "needs_attention"
  | "not_applicable"
  | "coming_soon";

export type ConnectionStateTone = "neutral" | "info" | "good" | "warning" | "critical";

export interface ConnectionStateCopy {
  label: string;
  /** One short sentence for under the label. */
  description: string;
  /** Badge variant (src/components/ui/badge.tsx). */
  tone: ConnectionStateTone;
}

export const CONNECTION_STATE: Record<ConnectionState, ConnectionStateCopy> = {
  not_connected: { label: "Not connected", description: "Sign in to start importing data.", tone: "neutral" },
  connecting: { label: "Connecting", description: "Linked. The first sync starts shortly.", tone: "info" },
  syncing: { label: "Syncing", description: "Importing history. This usually takes a few minutes.", tone: "info" },
  connected_with_data: { label: "Connected with data", description: "Synced, with spend and results to report on.", tone: "good" },
  connected_without_data: { label: "Connected without data", description: "Synced, but there's no spend or activity yet.", tone: "warning" },
  needs_attention: { label: "Needs attention", description: "The last sync failed or the login needs reconnecting.", tone: "critical" },
  not_applicable: { label: "Not applicable", description: "This doesn't apply here.", tone: "neutral" },
  coming_soon: { label: "Coming soon", description: "Not available to connect yet.", tone: "neutral" },
};

export function connectionStateLabel(state: ConnectionState): string {
  return CONNECTION_STATE[state].label;
}

/** Connected and synced, with or without data: nothing left to wait for. */
export function isSettled(state: ConnectionState): boolean {
  return state === "connected_with_data" || state === "connected_without_data";
}

/** Still moving on its own: worth polling. */
export function isInProgress(state: ConnectionState): boolean {
  return state === "connecting" || state === "syncing";
}

/** A RUNNING sync older than this is treated as stuck (matches the sync lock in sync-account.ts). */
export const STUCK_SYNC_MS = 30 * 60 * 1000;

type LoginStatus = "ACTIVE" | "NEEDS_REAUTH" | "DISCONNECTED" | "PENDING_APPROVAL";

export interface AccountStateInput {
  isDemo?: boolean;
  /** The ad account's own status. */
  status: LoginStatus;
  /** Status of the login it syncs through; null when it has none. */
  connectionStatus: LoginStatus | null;
  latestRun: { status: "RUNNING" | "SUCCEEDED" | "PARTIAL" | "FAILED"; startedAt: Date } | null;
  lastSuccessfulSyncAt: Date | null;
  /** Any stored day with spend, impressions or clicks. */
  hasData: boolean;
  now?: Date;
}

/** State of one linked ad account. */
export function accountConnectionState(a: AccountStateInput): ConnectionState {
  if (a.isDemo) return "not_applicable"; // sample data never syncs
  if (a.status === "DISCONNECTED" || a.connectionStatus === null || a.connectionStatus === "DISCONNECTED") return "not_connected";
  if (a.connectionStatus === "NEEDS_REAUTH" || a.status === "NEEDS_REAUTH") return "needs_attention";
  if (a.connectionStatus === "PENDING_APPROVAL" || a.status === "PENDING_APPROVAL") return "connecting";
  const now = a.now ?? new Date();
  const run = a.latestRun;
  if (run?.status === "RUNNING" && now.getTime() - run.startedAt.getTime() < STUCK_SYNC_MS) return "syncing";
  const failed = run?.status === "FAILED" || run?.status === "RUNNING"; // RUNNING here = stuck
  if (failed) return "needs_attention";
  if (!a.lastSuccessfulSyncAt) return "connecting";
  return a.hasData ? "connected_with_data" : "connected_without_data";
}

export interface PlatformStateInput {
  /** From integrationStatus(): whether the server can connect this platform at all. */
  availability: "not_implemented" | "awaiting_credentials" | "built_unverified" | "verified";
  /** The agency's logins for this platform (disconnected ones can be left out or passed; they're ignored). */
  logins: { status: LoginStatus }[];
  /** States of the accounts linked through those logins. */
  accounts: ConnectionState[];
}

/**
 * State of a platform as a whole for the agency. The worst account state wins
 * over the best, so a problem is never hidden behind a healthy account.
 */
export function platformConnectionState(p: PlatformStateInput): ConnectionState {
  const logins = p.logins.filter((l) => l.status !== "DISCONNECTED");
  if (logins.length === 0) return p.availability === "not_implemented" || p.availability === "awaiting_credentials" ? "coming_soon" : "not_connected";
  if (!logins.some((l) => l.status === "ACTIVE")) return logins.some((l) => l.status === "NEEDS_REAUTH") ? "needs_attention" : "connecting";
  const order: ConnectionState[] = ["needs_attention", "syncing", "connecting", "connected_with_data", "connected_without_data"];
  for (const s of order) if (p.accounts.includes(s)) return s;
  // Signed in, nothing linked (or nothing synced) yet.
  return "connected_without_data";
}
