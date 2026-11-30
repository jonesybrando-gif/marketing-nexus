// The issues listed under Clients › Needs attention, one per problem, each
// tied to the record that fixes it (lib/issue-links). Built from the same
// attention reasons that decide the client's status (lib/portfolio), so the
// status, Home and this list agree; the alert and pacing line behind each
// reason say which budget, account or campaign it is about. No figures:
// spend, forecasts and daily amounts stay on the Budgets tab.
// Pure, so it is unit-tested (lib/__tests__/client-issues.test.ts).

import { PLATFORM_LABEL, type PlatformKey } from "./platforms";
import { CRITICAL_ALERT_TYPES, forecastOffBudget, type AttentionReason } from "./portfolio";
import type { ClientStatusResult } from "./client-status";
import { alertIssue, issueKey, type AlertLike, type ClientIssue } from "./issue-links";

export interface IssueLine {
  /** Pacing line key (Budget id, or campaigns:<accountId>). */
  key: string;
  platforms: PlatformKey[];
  notConnected: boolean;
  result: {
    phase: "NOT_STARTED" | "ACTIVE" | "ENDED";
    budgetMinor: number;
    projectedVarianceMinor: number;
    status?: string;
    forecastStatus?: string;
    actualToDateMinor?: number;
  } | null;
}

export interface IssueAccount {
  id: string;
  platform: PlatformKey;
  disconnected: boolean;
  /** Live (not demo), active and synced; with its last sync, for "Data out of date". */
  lastSuccessfulSyncAt?: string | null;
  isDemo?: boolean;
  status?: string;
}

export interface ClientIssueInput {
  clientId: string;
  /** attentionReasons() for this client: what makes it Needs attention. */
  reasons: AttentionReason[];
  /** clientStatus(): its setup or data-unavailable issue when there is no attention reason. */
  status: ClientStatusResult;
  /** The client's budget lines (pacing rows, not sub-rows). */
  lines: IssueLine[];
  /** Open, unsnoozed alerts for this client (the ones attentionReasons counts). */
  alerts: AlertLike[];
  accounts: IssueAccount[];
  /** "lead", "call"…: what a result is for this client. */
  unit?: string | null;
  /** Calls, Site Audits and Keyword Rankings signals (they don't change the client's status). */
  extras?: { callrailMissing?: boolean; auditCritical?: boolean; rankingsDown?: boolean };
}

const CRITICAL = new Set<string>(CRITICAL_ALERT_TYPES);
const ORDER: ClientIssue["kind"][] = [
  "ads_disconnected", "sync_failed", "tracking", "spend_stopped", "budget_exceeded", "budget_adjust", "cpa_up", "results_down",
  "campaign_no_spend", "spend_spike", "stale_data", "alert", "budget_missing", "no_ad_account", "waiting_sync", "budget_no_data", "figures_failed",
  "callrail_missing", "audit_critical", "rankings_down",
];
const TONE_RANK = { critical: 0, warning: 1, info: 2 } as const;

const lineWord = (l: IssueLine) => (l.platforms.length === 1 ? PLATFORM_LABEL[l.platforms[0]] : "Combined");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every issue for one client, most important first. Empty when it is on track with nothing to fix. */
export function buildClientIssues(i: ClientIssueInput): ClientIssue[] {
  const out = new Map<string, ClientIssue>();
  const add = (x: ClientIssue | null) => {
    if (!x) return;
    const k = issueKey(x);
    const prev = out.get(k);
    if (!prev) return void out.set(k, x);
    // The same problem from a pacing line and its alert: keep one, with the stronger wording and tone.
    const keep = x.kind === "budget_exceeded" && prev.kind !== "budget_exceeded" ? x : prev;
    out.set(k, { ...keep, tone: TONE_RANK[x.tone] < TONE_RANK[prev.tone] ? x.tone : prev.tone });
  };
  const kinds = new Set(i.reasons.map((r) => r.kind));
  const clientId = i.clientId;
  const unitWord = i.unit && i.unit !== "result" ? i.unit : "result";

  // Budgets: one issue per budget line that is off (same rule as the attention reason), on that line.
  const budgeted = i.lines.filter((l) => l.result && !l.notConnected);
  for (const l of budgeted) {
    const r = l.result!;
    if (r.phase !== "ACTIVE" || !forecastOffBudget(r.budgetMinor, r.projectedVarianceMinor)) continue;
    const over = r.projectedVarianceMinor > 0;
    if ((over && !kinds.has("over")) || (!over && !kinds.has("under"))) continue;
    const usedUp = (r.actualToDateMinor ?? 0) >= r.budgetMinor;
    const serious = over && (usedUp || r.status === "OVERSPENDING" || r.forecastStatus === "OVERSPENDING");
    add(usedUp
      ? { kind: "budget_exceeded", label: "Advertising budget exceeded", tone: "critical", clientId, budgetKey: l.key }
      : { kind: "budget_adjust", label: "Budget adjustment needed", tone: serious ? "critical" : "warning", clientId, budgetKey: l.key });
  }

  // Alerts the status counts: critical types always, other critical ones when nothing else explains the client.
  const othersCount = kinds.has("alerts") && !i.reasons.some((r) => r.kind === "alerts" && r.tone === "critical");
  for (const a of i.alerts) {
    if (CRITICAL.has(a.type) || (othersCount && a.severity === "critical")) add(alertIssue(a));
  }

  // Lost connections: one per disconnected account, on that account.
  if (kinds.has("disconnected")) {
    for (const a of i.accounts.filter((x) => x.disconnected)) add({ kind: "ads_disconnected", label: `${PLATFORM_LABEL[a.platform]} disconnected`, tone: "critical", clientId, accountId: a.id });
  }
  if (kinds.has("cpr_up")) {
    const alert = i.alerts.find((a) => a.type === "CPA_SPIKE");
    add({ kind: "cpa_up", label: `Cost per ${unitWord} increased`, tone: "warning", clientId, accountId: alert?.accountId ?? null });
  }
  if (kinds.has("results_down")) {
    const alert = i.alerts.find((a) => a.type === "RESULTS_DROP");
    add({ kind: "results_down", label: `${cap(unitWord)}s declined`, tone: "warning", clientId, accountId: alert?.accountId ?? null });
  }
  if (kinds.has("stale")) {
    // The account that synced longest ago.
    const stalest = i.accounts
      .filter((a) => !a.isDemo && !a.disconnected && a.lastSuccessfulSyncAt)
      .sort((x, y) => String(x.lastSuccessfulSyncAt).localeCompare(String(y.lastSuccessfulSyncAt)))[0];
    add({ kind: "stale_data", label: "Data out of date", tone: "warning", clientId, accountId: stalest?.id ?? null });
  }
  // Collapse duplicate "cost per result" wording from the alert into the reason's (the reason knows the unit).
  for (const [k, v] of out) if (v.kind === "cpa_up") out.set(k, { ...v, label: `Cost per ${unitWord} increased` });
  for (const [k, v] of out) if (v.kind === "results_down") out.set(k, { ...v, label: `${cap(unitWord)}s declined` });

  // Not attention: the setup or data issue that sets the status.
  if (i.status.status === "setup") {
    add(i.status.issue === "No budget set"
      ? { kind: "budget_missing", label: "Monthly budget not configured", tone: "info", clientId }
      : { kind: "no_ad_account", label: "No ad account linked", tone: "info", clientId });
  } else if (i.status.status === "unavailable") {
    const kind = i.status.issue === "Waiting for first sync" ? "waiting_sync" : i.status.issue === "Budget has no spend data yet" ? "budget_no_data" : "figures_failed";
    add({ kind, label: i.status.issue ?? "Data unavailable", tone: "info", clientId });
  }

  // Never an attention status without something to click: fall back to the client's alerts.
  if (i.reasons.length && out.size === 0) add({ kind: "alert", label: "Review open alerts", tone: i.reasons[0].tone, clientId });

  // Calls, website and rankings: listed, without changing the status.
  if (i.extras?.callrailMissing) add({ kind: "callrail_missing", label: "CallRail not connected", tone: "warning", clientId });
  if (i.extras?.auditCritical) add({ kind: "audit_critical", label: "Critical website issues", tone: "warning", clientId });
  if (i.extras?.rankingsDown) add({ kind: "rankings_down", label: "Keyword rankings declined", tone: "warning", clientId });

  // Several budget issues: say which budget each one is.
  const list = [...out.values()];
  const budgetIssues = list.filter((x) => x.budgetKey && (x.kind === "budget_adjust" || x.kind === "budget_exceeded"));
  if (budgetIssues.length > 1 || (budgetIssues.length === 1 && budgeted.length > 1)) {
    const byKey = new Map(i.lines.map((l) => [l.key, l]));
    for (const x of budgetIssues) {
      const l = byKey.get(x.budgetKey!);
      if (l) x.label = `${x.label} · ${lineWord(l)}`;
    }
  }
  return list.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/**
 * Keyword rankings declined: over the last 7 days at least two tracked
 * keywords fell three or more places (or out of the top 100), and more fell
 * than rose. Three places is the Keyword Rankings tab's "big move".
 */
export function rankingsDeclined(rows: { change7: number | null; droppedOut?: boolean }[]): boolean {
  const fell = rows.filter((r) => r.droppedOut || (r.change7 !== null && r.change7 >= 3)).length;
  const rose = rows.filter((r) => r.change7 !== null && r.change7 <= -3).length;
  return fell >= 2 && fell > rose;
}
