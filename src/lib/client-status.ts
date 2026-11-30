// One overall status per client, shared by Home (Clients / Need attention /
// On track cards) and the Clients list (status column and quick filters).
//
// The rule is strict on purpose: a client is "On track" only when it has live
// data, a budget to judge it against and no attention reason. Missing data, a
// disconnected account or an unfinished setup is never counted as healthy.
// Pure, so the rules are unit-tested (lib/__tests__/client-status.test.ts).

import type { AttentionReason } from "./portfolio";
import type { StatusTone } from "@/components/ui/status-label";

export type ClientStatus = "attention" | "on_track" | "setup" | "unavailable";

export interface ClientStatusInput {
  /** Attention reasons from attentionReasons() (lost connections, alerts, budget forecasts, old data…). */
  reasons: AttentionReason[];
  /** The client's ad accounts. Demo accounts always count as having data; accounts kept only for history (monitored false) don't count. */
  accounts: { isDemo: boolean; lastSuccessfulSyncAt: Date | string | null; monitored?: boolean }[];
  /** A connected budget for the current period (the pacing engine's connected total). */
  hasBudget: boolean;
  /** A budget is set, but none of its accounts has synced yet (the pacing engine's not-connected rows). */
  budgetWithoutData?: boolean;
  /** Pacing could not be loaded for this client (the figures failed), so nothing is known. */
  loadFailed?: boolean;
}

export interface ClientStatusResult {
  status: ClientStatus;
  /** The most important current issue in a few plain words, or null when on track. */
  issue: string | null;
}

export const CLIENT_STATUS_LABEL: Record<ClientStatus, string> = {
  attention: "Needs attention",
  on_track: "On track",
  setup: "Setup needed",
  unavailable: "Data unavailable",
};

export const CLIENT_STATUS_TONE: Record<ClientStatus, StatusTone> = {
  attention: "attention",
  on_track: "ok",
  setup: "setup",
  unavailable: "unavailable",
};

/** Sort order, most urgent first: attention, data unavailable, setup needed, on track. */
export const CLIENT_STATUS_RANK: Record<ClientStatus, number> = { attention: 3, unavailable: 2, setup: 1, on_track: 0 };

/**
 * Needs attention: any attention reason (these include a disconnected account and data older than 36 hours).
 * Data unavailable: the figures failed to load, every linked account is still waiting for its first sync,
 *   or the only budgets are on accounts with no data yet.
 * Setup needed: no ad account linked, or no budget set for this month.
 * On track: none of the above.
 */
export function clientStatus(i: ClientStatusInput): ClientStatusResult {
  if (i.reasons.length > 0) return { status: "attention", issue: i.reasons[0].label };
  if (i.loadFailed) return { status: "unavailable", issue: "Figures couldn't load" };
  const linked = i.accounts.filter((a) => a.monitored !== false);
  if (linked.length === 0) return { status: "setup", issue: "No ad account linked" };
  if (!linked.some((a) => a.isDemo || a.lastSuccessfulSyncAt)) return { status: "unavailable", issue: "Waiting for first sync" };
  if (!i.hasBudget && i.budgetWithoutData) return { status: "unavailable", issue: "Budget has no spend data yet" };
  if (!i.hasBudget) return { status: "setup", issue: "No budget set" };
  return { status: "on_track", issue: null };
}

export interface StatusCounts {
  total: number;
  attention: number;
  on_track: number;
  setup: number;
  unavailable: number;
}

/** Home's cards: how many clients in each status. The four groups always add up to the total. */
export function countStatuses(statuses: ClientStatus[]): StatusCounts {
  const out: StatusCounts = { total: statuses.length, attention: 0, on_track: 0, setup: 0, unavailable: 0 };
  for (const s of statuses) out[s]++;
  return out;
}

/** The parts of a client's pacing (server/pacing-service ClientPacing) the status needs. */
export interface PacingForStatus {
  accounts: { isDemo: boolean; lastSuccessfulSyncAt: Date | string | null; monitored?: boolean }[];
  rows: { notConnected: boolean; level?: string }[];
  connectedTotal: unknown | null;
}

/** clientStatus() from a client's pacing and attention reasons; a missing pacing entry means the figures failed. */
export function clientStatusFromPacing(p: PacingForStatus | undefined, reasons: AttentionReason[]): ClientStatusResult {
  if (!p) return clientStatus({ reasons, accounts: [], hasBudget: false, loadFailed: true });
  return clientStatus({
    reasons,
    accounts: p.accounts,
    hasBudget: p.connectedTotal != null,
    budgetWithoutData: p.rows.some((r) => r.notConnected && r.level !== "UNBUDGETED"),
  });
}
