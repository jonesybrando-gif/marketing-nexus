// Meta Ads through Windsor.ai: a stand-in for the Meta Marketing API while the
// Marketing Nexus Meta app can't read an ad account directly (app in
// Development mode, business verification pending). Windsor already reads the
// account through its own Meta connection; this adapter pulls the same daily
// campaign rows from Windsor's REST API (https://connectors.windsor.ai).
//
// It plugs in as a META_ADS adapter for a PlatformConnection whose
// identityProvider is "windsor", so accounts linked through it are ordinary
// META_ADS accounts: pacing, budgets, campaign inclusion, alerts and the
// connector tools all work unchanged. Read only: it never changes anything in
// Meta or Windsor.
//
// Credentials: the Windsor API key lives in the server env (WINDSOR_API_KEY).
// The connection's stored "token" is only the marker WINDSOR_ENV_TOKEN, so the
// key is never stored in the database or passed through the connector.

import { assertIsoDate, type IsoDate } from "@/lib/pacing/dates";
import { IntegrationError } from "../errors";
import { completeThrough, decimalToMinor } from "../common";
import type { DailyPerformanceResult, PlatformAdapter, RemoteAccount, RemoteCampaign, RemoteDailyRow } from "../types";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const WINDSOR_IDENTITY_PROVIDER = "windsor";
/** Stored as the connection's access token: "use WINDSOR_API_KEY from the server env". */
export const WINDSOR_ENV_TOKEN = "windsor:env";
const BASE = "https://connectors.windsor.ai";
const CONNECTOR = "facebook";

export function windsorApiKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const k = env.WINDSOR_API_KEY?.trim();
  return k ? k : null;
}

/** Windsor returns some names HTML-escaped ("Online Orders &amp; Catering"). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const STATUS_MAP: Record<string, RemoteCampaign["status"]> = {
  ACTIVE: "ENABLED",
  PAUSED: "PAUSED",
  CAMPAIGN_PAUSED: "PAUSED",
  ADSET_PAUSED: "PAUSED",
  IN_PROCESS: "ENABLED",
  WITH_ISSUES: "ENABLED",
  DELETED: "REMOVED",
  ARCHIVED: "REMOVED",
};

type Num = number | string | null | undefined;
const num = (v: Num): number => {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export interface WindsorRow {
  date?: string;
  account_id?: string | number;
  account_name?: string | null;
  account_currency?: string | null;
  account_timezone?: string | null;
  campaign_id?: string | number | null;
  campaign?: string | null;
  campaign_effective_status?: string | null;
  /** Minor units (cents for USD). null = ad set budgets. */
  campaign_daily_budget?: Num;
  /** Major units. 0 = none. */
  campaign_lifetime_budget?: Num;
  spend?: Num;
  impressions?: Num;
  clicks?: Num;
  reach?: Num;
  actions_lead?: Num;
  actions_omni_purchase?: Num;
  action_values_omni_purchase?: Num;
}

/**
 * JSON.parse with Meta ids kept exact: campaign and account ids are 15 to 18
 * digits, beyond Number's safe range, so any sent as bare numbers are quoted first.
 */
export function parseWindsorJson(text: string): unknown {
  if (!text) return undefined;
  const safe = text.replace(/("(?:campaign_id|account_id)"\s*:\s*)(-?\d{15,})(?=\s*[,}])/g, '$1"$2"');
  try {
    return JSON.parse(safe);
  } catch {
    return text;
  }
}

export function classifyWindsorError(status: number, body: unknown): IntegrationError {
  const b = body as { error?: { code?: string; message?: string } | string; message?: string } | string | undefined;
  const errObj = typeof b === "object" && b ? b.error : undefined;
  const code = typeof errObj === "object" && errObj ? errObj.code : undefined;
  const message =
    (typeof errObj === "object" && errObj?.message) || (typeof errObj === "string" ? errObj : undefined) || (typeof b === "object" && b?.message) || (typeof b === "string" && b.trim() ? b.trim().slice(0, 300) : undefined) || `Windsor.ai returned HTTP ${status}`;
  const label = `Windsor.ai: ${message}`;
  if (status === 401 || code === "authentication_error" || /not authori[sz]ed|invalid api key/i.test(message)) return new IntegrationError("AUTH_REVOKED", label, undefined, 401);
  if (status === 429 || code === "rate_limit_exceeded") return new IntegrationError("RATE_LIMITED", label, 60_000, status);
  // Windsor answers an account that isn't selected (or was deselected) with an error listing the connected accounts.
  if (status === 403 || code === "permission_denied" || /connected accounts|not connected|no access/i.test(message)) return new IntegrationError("PERMISSION_DENIED", label, undefined, status);
  if (status >= 500 || code === "server_error") return new IntegrationError("TRANSIENT", label, undefined, status);
  return new IntegrationError("INVALID_REQUEST", label, undefined, status);
}

/** Campaign budgets: daily in minor units; lifetime when set; null daily + no lifetime = ad set budgets (not reported). */
export function windsorCampaignBudget(r: WindsorRow, id: string): Pick<RemoteCampaign, "dailyBudgetMinor" | "budgetKind" | "budgetId"> {
  const daily = num(r.campaign_daily_budget);
  const lifetime = num(r.campaign_lifetime_budget);
  if (daily > 0) return { budgetKind: "DAILY", dailyBudgetMinor: Math.round(daily), budgetId: `meta:${id}` };
  if (lifetime > 0) return { budgetKind: "LIFETIME", budgetId: `meta:${id}` };
  return {};
}

/** Daily rows → one row per campaign per day (Windsor may split a day across rows). */
export function parseWindsorDaily(rows: WindsorRow[]): { rows: RemoteDailyRow[]; campaigns: RemoteCampaign[] } {
  const out = new Map<string, RemoteDailyRow>();
  const campaigns = new Map<string, RemoteCampaign>();
  for (const r of rows) {
    const id = r.campaign_id === null || r.campaign_id === undefined ? "" : String(r.campaign_id).trim();
    if (!id || !r.date) continue;
    const date = r.date.slice(0, 10);
    assertIsoDate(date);
    if (r.campaign || !campaigns.has(id)) {
      campaigns.set(id, { externalId: id, name: r.campaign ? decodeEntities(r.campaign) : `Campaign ${id}`, status: "UNKNOWN" });
    }
    const key = `${id}|${date}`;
    const row = out.get(key) ?? { campaignExternalId: id, date, costMinor: 0, costIsEstimated: false, impressions: 0, clicks: 0, conversions: 0, conversionValueMinor: 0, leads: 0 };
    const leads = num(r.actions_lead);
    row.costMinor += decimalToMinor(r.spend ?? 0);
    row.impressions += Math.round(num(r.impressions));
    row.clicks += Math.round(num(r.clicks));
    // Daily reach is unique people that day; never summed across days.
    if (r.reach !== undefined && r.reach !== null) row.reach = Math.round(num(r.reach));
    row.leads = (row.leads ?? 0) + leads;
    row.conversions += leads + num(r.actions_omni_purchase);
    row.conversionValueMinor += decimalToMinor(r.action_values_omni_purchase ?? 0);
    out.set(key, row);
  }
  return { rows: [...out.values()], campaigns: [...campaigns.values()] };
}

export function parseWindsorCampaigns(rows: WindsorRow[]): RemoteCampaign[] {
  const out = new Map<string, RemoteCampaign>();
  for (const r of rows) {
    const id = r.campaign_id === null || r.campaign_id === undefined ? "" : String(r.campaign_id).trim();
    if (!id) continue;
    const status = STATUS_MAP[String(r.campaign_effective_status ?? "").toUpperCase()] ?? "UNKNOWN";
    out.set(id, { externalId: id, name: r.campaign ? decodeEntities(r.campaign) : `Campaign ${id}`, status, ...windsorCampaignBudget(r, id) });
  }
  return [...out.values()];
}

export function parseWindsorAccounts(rows: WindsorRow[]): RemoteAccount[] {
  const out = new Map<string, RemoteAccount>();
  for (const r of rows) {
    const id = r.account_id === undefined || r.account_id === null ? "" : String(r.account_id).replace(/^act_/i, "").trim();
    if (!/^\d+$/.test(id) || out.has(id)) continue;
    out.set(id, {
      externalId: id,
      name: r.account_name ? decodeEntities(r.account_name).trim() : id,
      currency: (r.account_currency || "USD").toUpperCase(),
      timezone: r.account_timezone || "America/New_York",
      isManager: false,
      displayId: `act_${id}`,
      statusNote: "via Windsor.ai",
    });
  }
  return [...out.values()];
}

export function createWindsorMetaAdapter(opts: { apiKey?: string | null; fetch?: FetchLike } = {}): PlatformAdapter {
  const fetchImpl = opts.fetch ?? fetch;
  const keyFor = (token: string): string => {
    const k = token && token !== WINDSOR_ENV_TOKEN ? token : opts.apiKey !== undefined ? opts.apiKey : windsorApiKeyFromEnv();
    if (!k) throw new IntegrationError("NOT_CONFIGURED", "WINDSOR_API_KEY is not set on the server. Add it in Railway (Windsor.ai: Settings > API key).");
    return k;
  };

  async function pull(token: string, params: Record<string, string>): Promise<WindsorRow[]> {
    const url = new URL(`${BASE}/${CONNECTOR}`);
    url.searchParams.set("api_key", keyFor(token));
    url.searchParams.set("_renderer", "json");
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), { headers: { accept: "application/json" }, cache: "no-store" });
    } catch (e) {
      throw new IntegrationError("TRANSIENT", `Windsor.ai request failed: ${(e as Error).message}`);
    }
    const body = parseWindsorJson(await res.text());
    const errField = (body as { error?: unknown } | undefined)?.error;
    if (!res.ok || errField) throw classifyWindsorError(res.status === 200 ? 400 : res.status, body);
    const data = (body as { data?: unknown } | undefined)?.data;
    if (!Array.isArray(data)) throw new IntegrationError("TRANSIENT", "Windsor.ai returned an unexpected response (no data array)");
    return data as WindsorRow[];
  }

  const notOAuth = () => {
    throw new IntegrationError("INVALID_REQUEST", "Windsor.ai logins don't use OAuth. Create one with the connector tool connect_windsor_meta.");
  };

  return {
    platform: "META_ADS",
    connectionPlatform: "META_ADS",
    linkablePlatforms: ["META_ADS"],
    spendIsVerified: true,
    // Windsor serves Meta's restated numbers from its cache; re-read the same window Meta uses.
    restatementWindowDays: 28,
    initialBackfillDays: 400,
    maxRangeDays: 92,
    isConfigured: () => (opts.apiKey !== undefined ? !!opts.apiKey : windsorApiKeyFromEnv() !== null),
    authorizationUrl: notOAuth,
    exchangeCode: notOAuth,

    async listAccounts(token) {
      // Accounts selected in Windsor's facebook connector that reported in the last 90 days.
      const rows = await pull(token, { fields: "account_id,account_name,account_currency,account_timezone", date_preset: "last_90d" });
      return parseWindsorAccounts(rows);
    },

    async listCampaigns(token, account) {
      const rows = await pull(token, {
        fields: "campaign_id,campaign,campaign_effective_status,campaign_daily_budget,campaign_lifetime_budget",
        date_preset: "last_90d",
        select_accounts: account.externalId,
      });
      return parseWindsorCampaigns(rows);
    },

    async fetchDailyPerformance(token, account, from: IsoDate, to: IsoDate): Promise<DailyPerformanceResult> {
      const rows = await pull(token, {
        fields: "date,campaign_id,campaign,spend,impressions,clicks,reach,actions_lead,actions_omni_purchase,action_values_omni_purchase",
        date_from: from,
        date_to: to,
        select_accounts: account.externalId,
      });
      return parseWindsorDaily(rows);
    },

    // Windsor refreshes its cache of the previous day early in the morning; give it until 6am account time.
    dataCompleteThrough: (tz, now) => completeThrough(tz, now, 6),
  };
}
