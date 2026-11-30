// Where each client issue leads (brief: client overview refinements, Nov 30).
//
// Every issue on Clients › Needs attention is a link straight to the place
// that fixes it, for that client and, when the alert or pacing line says
// which, that account, budget record or campaign. Never the agency-wide
// Budgets page. Home's Today's priorities and the Action Center reuse the
// same mapping. Pure, so every type is unit-tested
// (lib/__tests__/issue-links.test.ts).

import { PLATFORM_LABEL, type PlatformKey } from "./platforms";

export type IssueKind =
  | "budget_exceeded"
  | "budget_adjust"
  | "budget_missing"
  | "budget_no_data"
  | "ads_disconnected"
  | "sync_failed"
  | "stale_data"
  | "no_ad_account"
  | "waiting_sync"
  | "figures_failed"
  | "tracking"
  | "spend_stopped"
  | "spend_spike"
  | "campaign_no_spend"
  | "cpa_up"
  | "results_down"
  | "callrail_missing"
  | "audit_critical"
  | "rankings_down"
  | "alert";

/** What an issue is about, from the alert or pacing line behind it. */
export interface IssueTarget {
  clientId: string;
  /** Pacing line key: a Budget id, or campaigns:<accountId> for an account's campaign budgets. */
  budgetKey?: string | null;
  accountId?: string | null;
  campaignId?: string | null;
}

export interface ClientIssue extends IssueTarget {
  kind: IssueKind;
  /** A few plain words, no figures ("Budget adjustment needed", "Google Ads disconnected"). */
  label: string;
  tone: "critical" | "warning" | "info";
}

const enc = encodeURIComponent;
const q = (base: string, params: Record<string, string | null | undefined>) => {
  const s = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${enc(v!)}`)
    .join("&");
  return s ? `${base}?${s}` : base;
};

/**
 * The destination for an issue, client-scoped:
 * - budgets: the client's Budgets tab with that budget record expanded (?budget=), or the Set budget panel;
 * - connections: the client's ad accounts page with that account picked out, returning to Advertising;
 * - performance and tracking: the client's Advertising view, narrowed to the account (and campaign) when known;
 * - Calls, Site Audits and Keyword Rankings: their tab, with the CallRail panel or the critical findings open.
 */
export function issueHref(i: Pick<ClientIssue, "kind" | "clientId" | "budgetKey" | "accountId" | "campaignId">): string {
  const c = `/clients/${enc(i.clientId)}`;
  switch (i.kind) {
    case "budget_exceeded":
    case "budget_adjust":
      return q(c, { tab: "budgets", budget: i.budgetKey });
    case "budget_missing":
      return q(c, { tab: "budgets", setup: "budget" });
    case "budget_no_data":
      return q(c, { tab: "budgets" });
    case "ads_disconnected":
    case "sync_failed":
    case "stale_data":
      return q(`${c}/accounts`, { tab: "paid", account: i.accountId });
    case "no_ad_account":
    case "waiting_sync":
      return q(c, { tab: "paid" });
    case "tracking":
    case "spend_stopped":
    case "spend_spike":
    case "cpa_up":
    case "results_down":
      return q(c, { tab: "paid", accounts: i.accountId });
    case "campaign_no_spend":
      return q(c, { tab: "paid", accounts: i.accountId, campaign: i.campaignId });
    case "callrail_missing":
      return q(c, { tab: "callrail", setup: "callrail" });
    case "audit_critical":
      return q(c, { tab: "audit", findings: "critical" });
    case "rankings_down":
      return q(c, { tab: "rankings" });
    case "alert":
      return `/clients?view=issues&client=${enc(i.clientId)}`;
    case "figures_failed":
    default:
      return c;
  }
}

/**
 * The pacing line key in a pacing alert's dedupe key: PACING_OVER:<key>:<YYYY-MM-DD>
 * (or PACING_UNDER). Keys can contain colons (campaigns:<accountId>). Null for any other alert.
 */
export function budgetKeyFromDedupe(dedupeKey: string | null | undefined): string | null {
  const m = /^PACING_(?:OVER|UNDER):(.+):\d{4}-\d{2}-\d{2}$/.exec(dedupeKey ?? "");
  return m ? m[1] : null;
}

/** The id after TYPE: in an alert's dedupe key (SYNC_FAILED:<accountId>, CAMPAIGN_NO_SPEND:<campaignId>, SPEND_SPIKE:<accountId>:<date>). */
function idFromDedupe(dedupeKey: string | null | undefined, type: string): string | null {
  const m = new RegExp(`^${type}:([^:]+)`).exec(dedupeKey ?? "");
  return m ? m[1] : null;
}

/** A stored alert, as much of it as the mapping needs. */
export interface AlertLike {
  type: string;
  severity?: string;
  clientId: string | null;
  accountId?: string | null;
  dedupeKey?: string | null;
  /** The alert's account's platform, when it has one. */
  platform?: string | null;
}

const platformWord = (p: string | null | undefined) => (p && p in PLATFORM_LABEL ? PLATFORM_LABEL[p as PlatformKey] : null);

/**
 * One alert as a client issue: what it is called on Clients and what it is
 * about (budget line, account, campaign), from the alert's stored data. Null
 * for an alert with no client.
 */
export function alertIssue(a: AlertLike): ClientIssue | null {
  if (!a.clientId) return null;
  const clientId = a.clientId;
  const tone = a.severity === "critical" ? "critical" : "warning";
  const acct = a.accountId ?? null;
  const p = platformWord(a.platform);
  switch (a.type) {
    case "OVERSPENDING":
      // Spending well ahead of plan; "exceeded" is only said when the pacing line shows the budget used up.
      return { kind: "budget_adjust", label: "Budget adjustment needed", tone: "critical", clientId, budgetKey: budgetKeyFromDedupe(a.dedupeKey) };
    case "UNDERSPENDING":
    case "PROJECTED_OVERRUN":
      return { kind: "budget_adjust", label: "Budget adjustment needed", tone, clientId, budgetKey: budgetKeyFromDedupe(a.dedupeKey) };
    case "ACCOUNT_DISCONNECTED":
      return { kind: "ads_disconnected", label: p ? `${p} disconnected` : "Ad account disconnected", tone: "critical", clientId, accountId: acct ?? idFromDedupe(a.dedupeKey, a.type) };
    case "SYNC_FAILED":
      return { kind: "sync_failed", label: p ? `${p} sync failing` : "Data sync failing", tone: "critical", clientId, accountId: acct ?? idFromDedupe(a.dedupeKey, a.type) };
    case "TRACKING_ZERO":
      return { kind: "tracking", label: "Conversion tracking issue", tone: "critical", clientId, accountId: acct ?? idFromDedupe(a.dedupeKey, a.type) };
    case "SPEND_STOPPED":
      return { kind: "spend_stopped", label: "Spend stopped", tone: "critical", clientId, accountId: acct ?? idFromDedupe(a.dedupeKey, a.type) };
    case "SPEND_SPIKE":
      return { kind: "spend_spike", label: "Spend spike", tone, clientId, accountId: acct ?? idFromDedupe(a.dedupeKey, a.type) };
    case "CAMPAIGN_NO_SPEND":
      return { kind: "campaign_no_spend", label: "Campaign not spending", tone, clientId, accountId: acct, campaignId: idFromDedupe(a.dedupeKey, a.type) };
    case "CPA_SPIKE":
      return { kind: "cpa_up", label: "Cost per result increased", tone, clientId, accountId: acct };
    case "RESULTS_DROP":
      return { kind: "results_down", label: "Results declined", tone, clientId, accountId: acct };
    default:
      return { kind: "alert", label: "Open alert", tone, clientId };
  }
}

/** The fix for one stored alert (Action Center), with the action words it has always used. */
export function alertDestination(a: AlertLike): { href: string; label: string } | null {
  const i = alertIssue(a);
  if (!i) return null;
  const label =
    i.kind === "budget_exceeded" || i.kind === "budget_adjust" ? "Review budget"
    : i.kind === "ads_disconnected" || i.kind === "sync_failed" ? "Fix connection"
    : i.kind === "alert" ? "View alert"
    : "Review campaigns";
  return { href: issueHref(i), label };
}

/** Unique key for an issue, so the same problem from two sources (a pacing line and its alert) shows once. */
export const issueKey = (i: Pick<ClientIssue, "kind" | "budgetKey" | "accountId" | "campaignId">) =>
  [i.kind === "budget_exceeded" ? "budget_adjust" : i.kind === "sync_failed" ? "ads_disconnected" : i.kind, i.budgetKey ?? "", i.accountId ?? "", i.campaignId ?? ""].join("|");
