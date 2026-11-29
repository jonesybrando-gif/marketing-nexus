// One status and one action for each integration row on Connections (brief
// section 21). Pure: the server loads the facts. A platform that can't be
// connected on this server, or whose login is still waiting on approval, is
// never shown as working.

import type { StatusTone } from "@/components/ui/status-label";

export type LoginStatus = "ACTIVE" | "NEEDS_REAUTH" | "PENDING_APPROVAL" | "DISCONNECTED";

export interface ConnectionRowInput {
  /** The server can connect this integration (implemented and its credentials are set). */
  available: boolean;
  /** The agency's logins for it. Disconnected ones are ignored. */
  logins: { status: LoginStatus; expiringSoon?: boolean }[];
  /** Linked items whose latest sync failed. */
  failing?: number;
  /** A linked item is importing for the first time or a sync is running now. */
  syncing?: boolean;
}

export type ConnectionRowStatus = "connected" | "not_connected" | "reconnect" | "syncing" | "coming_soon" | "awaiting_approval" | "sync_failing";
export type ConnectionRowAction = "connect" | "manage" | "reconnect" | "details" | null;

export const CONNECTION_ROW_COPY: Record<ConnectionRowStatus, { label: string; tone: StatusTone }> = {
  connected: { label: "Connected", tone: "ok" },
  not_connected: { label: "Not connected", tone: "setup" },
  reconnect: { label: "Reconnect required", tone: "attention" },
  syncing: { label: "Syncing", tone: "info" },
  coming_soon: { label: "Coming soon", tone: "unavailable" },
  awaiting_approval: { label: "Awaiting approval", tone: "warning" },
  sync_failing: { label: "Sync failing", tone: "warning" },
};

export const ACTION_LABEL: Record<Exclude<ConnectionRowAction, null>, string> = {
  connect: "Connect",
  manage: "Manage",
  reconnect: "Reconnect",
  details: "Details",
};

export function connectionRowStatus(i: ConnectionRowInput): ConnectionRowStatus {
  const logins = i.logins.filter((l) => l.status !== "DISCONNECTED");
  if (logins.length === 0) return i.available ? "not_connected" : "coming_soon";
  if (logins.some((l) => l.status === "NEEDS_REAUTH" || (l.status === "ACTIVE" && l.expiringSoon))) return "reconnect";
  if (!logins.some((l) => l.status === "ACTIVE")) return "awaiting_approval";
  if ((i.failing ?? 0) > 0) return "sync_failing";
  if (i.syncing) return "syncing";
  return "connected";
}

/**
 * The row's one action. Only administrators connect or reconnect; others can
 * open the management view of something already set up. Reconnecting needs the
 * server to be able to connect, otherwise the management view explains.
 */
export function connectionRowAction(status: ConnectionRowStatus, o: { admin: boolean; available: boolean }): ConnectionRowAction {
  switch (status) {
    case "not_connected":
      return o.admin ? "connect" : null;
    case "coming_soon":
      return o.admin ? "details" : null;
    case "reconnect":
      return o.admin && o.available ? "reconnect" : "manage";
    default:
      return "manage";
  }
}
