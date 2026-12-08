import { describe, expect, it } from "vitest";
import {
  classifyWindsorError,
  createWindsorMetaAdapter,
  decodeEntities,
  parseWindsorAccounts,
  parseWindsorCampaigns,
  parseWindsorDaily,
  WINDSOR_ENV_TOKEN,
  type FetchLike,
} from "../adapter";
import { getAdapter } from "../../registry";

function mockFetch(body: unknown, status = 200, seen: string[] = []): FetchLike {
  return async (url) => {
    seen.push(url);
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
}

describe("Windsor parsing", () => {
  it("decodes HTML entities in names", () => {
    expect(decodeEntities("Q4 DTSD 90 Day - Online Orders &amp; Catering")).toBe("Q4 DTSD 90 Day - Online Orders & Catering");
    expect(decodeEntities("Sam&#8217;s &quot;Club&quot;")).toBe("Sam’s \"Club\"");
  });

  it("builds one row per campaign per day, summing split rows, with leads and purchases as conversions", () => {
    const { rows, campaigns } = parseWindsorDaily([
      { date: "2026-12-07", campaign_id: "120229297843420024", campaign: "Q3 - Sam’s Club Awareness", spend: 22.59, impressions: "1000", clicks: 12, reach: 800, actions_lead: 1 },
      { date: "2026-12-07", campaign_id: "120229297843420024", campaign: "Q3 - Sam’s Club Awareness", spend: "0.01", impressions: 5, clicks: 0, actions_omni_purchase: 2, action_values_omni_purchase: "40.5" },
      { date: "2026-12-06", campaign_id: "120253118583000255", campaign: "Q4 DTSD 90 Day - Online Orders &amp; Catering", spend: 7.0138 },
      { date: "2026-12-06", campaign_id: null, spend: 5 },
    ]);
    expect(rows).toHaveLength(2);
    const sams = rows.find((r) => r.campaignExternalId === "120229297843420024")!;
    expect(sams).toMatchObject({ date: "2026-12-07", costMinor: 2260, impressions: 1005, clicks: 12, reach: 800, leads: 1, conversions: 3, conversionValueMinor: 4050, costIsEstimated: false });
    const dtsd = rows.find((r) => r.date === "2026-12-06")!;
    expect(dtsd.costMinor).toBe(701);
    expect(campaigns.find((c) => c.externalId === "120253118583000255")!.name).toBe("Q4 DTSD 90 Day - Online Orders & Catering");
  });

  it("reads campaign status and budgets (daily in cents, lifetime set, ad set budgets unreported)", () => {
    const c = parseWindsorCampaigns([
      { campaign_id: "1", campaign: "Q3 - Walmart", campaign_effective_status: "ACTIVE", campaign_daily_budget: 1000, campaign_lifetime_budget: 0 },
      { campaign_id: "2", campaign: "Q3 San Diego Opening", campaign_effective_status: "PAUSED", campaign_daily_budget: null, campaign_lifetime_budget: 0 },
      { campaign_id: "3", campaign: "UTC", campaign_effective_status: "ACTIVE", campaign_daily_budget: null, campaign_lifetime_budget: 1500 },
      { campaign_id: "4", campaign: "Old", campaign_effective_status: "ARCHIVED" },
    ]);
    expect(c[0]).toEqual({ externalId: "1", name: "Q3 - Walmart", status: "ENABLED", budgetKind: "DAILY", dailyBudgetMinor: 1000, budgetId: "meta:1" });
    expect(c[1]).toEqual({ externalId: "2", name: "Q3 San Diego Opening", status: "PAUSED" });
    expect(c[2]).toMatchObject({ budgetKind: "LIFETIME", budgetId: "meta:3" });
    expect(c[2].dailyBudgetMinor).toBeUndefined();
    expect(c[3].status).toBe("REMOVED");
  });

  it("lists each account once", () => {
    const a = parseWindsorAccounts([
      { account_id: "211254013573249", account_name: "Board and Brew", account_currency: "usd", account_timezone: "America/Los_Angeles" },
      { account_id: "211254013573249", account_name: "Board and Brew" },
      { account_id: "act_1330965437012298", account_name: "KiZE Concepts", account_currency: "USD", account_timezone: "America/Chicago" },
    ]);
    expect(a.map((x) => x.externalId)).toEqual(["211254013573249", "1330965437012298"]);
    expect(a[0]).toMatchObject({ currency: "USD", timezone: "America/Los_Angeles", isManager: false, displayId: "act_211254013573249" });
  });
});

describe("Windsor errors", () => {
  it("classifies API errors", () => {
    expect(classifyWindsorError(401, { error: { code: "authentication_error", message: "Invalid API key provided" } }).kind).toBe("AUTH_REVOKED");
    expect(classifyWindsorError(400, { error: "Not authorized" }).kind).toBe("AUTH_REVOKED");
    expect(classifyWindsorError(429, {}).kind).toBe("RATE_LIMITED");
    expect(classifyWindsorError(400, { error: { message: "None of the requested accounts are connected. Your connected accounts: 1, 2" } }).kind).toBe("PERMISSION_DENIED");
    expect(classifyWindsorError(503, "bad gateway").kind).toBe("TRANSIENT");
    expect(classifyWindsorError(400, { error: { code: "invalid_request", message: "Unknown field" } }).kind).toBe("INVALID_REQUEST");
  });
});

describe("Windsor adapter (mocked HTTP)", () => {
  it("pulls daily rows for one account and date range with the server key", async () => {
    const seen: string[] = [];
    const adapter = createWindsorMetaAdapter({ apiKey: "k123", fetch: mockFetch({ data: [{ date: "2026-12-01", campaign_id: "9", campaign: "C", spend: 10 }] }, 200, seen) });
    const res = await adapter.fetchDailyPerformance(WINDSOR_ENV_TOKEN, { externalId: "211254013573249" }, "2026-12-01", "2026-12-07");
    expect(res.rows).toHaveLength(1);
    const url = new URL(seen[0]);
    expect(url.origin + url.pathname).toBe("https://connectors.windsor.ai/facebook");
    expect(url.searchParams.get("api_key")).toBe("k123");
    expect(url.searchParams.get("select_accounts")).toBe("211254013573249");
    expect(url.searchParams.get("date_from")).toBe("2026-12-01");
    expect(url.searchParams.get("date_to")).toBe("2026-12-07");
    expect(url.searchParams.get("fields")).toContain("spend");
  });

  it("keeps 18-digit ids exact when Windsor sends them as numbers", async () => {
    const raw = '{"data":[{"date":"2026-12-06","account_id":211254013573249,"campaign_id":120253118583000255,"campaign":"C","spend":1.5}]}';
    const adapter = createWindsorMetaAdapter({ apiKey: "k", fetch: mockFetch(raw) });
    const res = await adapter.fetchDailyPerformance(WINDSOR_ENV_TOKEN, { externalId: "211254013573249" }, "2026-12-06", "2026-12-06");
    expect(res.rows[0].campaignExternalId).toBe("120253118583000255");
    expect(res.rows[0].costMinor).toBe(150);
  });

  it("treats an error body on HTTP 200 as an error", async () => {
    const adapter = createWindsorMetaAdapter({ apiKey: "k", fetch: mockFetch({ error: { code: "authentication_error", message: "Invalid API key provided" } }) });
    await expect(adapter.listAccounts(WINDSOR_ENV_TOKEN)).rejects.toMatchObject({ kind: "AUTH_REVOKED" });
  });

  it("refuses to run without a key", async () => {
    const adapter = createWindsorMetaAdapter({ apiKey: null, fetch: mockFetch({ data: [] }) });
    expect(adapter.isConfigured()).toBe(false);
    await expect(adapter.listAccounts(WINDSOR_ENV_TOKEN)).rejects.toMatchObject({ kind: "NOT_CONFIGURED" });
  });

  it("is the META_ADS adapter for Windsor logins only", () => {
    expect(getAdapter("META_ADS", "windsor").maxRangeDays).toBe(92);
    expect(getAdapter("META_ADS").maxRangeDays).toBe(31);
  });
});
