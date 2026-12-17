import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { displayPrefix, generateApiKey, hashApiKey } from "../keys";
import { GET as clientsGET } from "@/app/api/v1/clients/route";
import { GET as statusGET } from "@/app/api/v1/status/route";
import { GET as perfGET } from "@/app/api/v1/clients/[id]/performance/route";
import { GET as totalsGET } from "@/app/api/v1/clients/[id]/totals/route";
import { GET as pacingGET } from "@/app/api/v1/clients/[id]/pacing/route";
import { GET as metricsGET } from "@/app/api/v1/clients/[id]/metrics/route";
import { GET as rankingsGET } from "@/app/api/v1/clients/[id]/rankings/route";

const hasDb = !!process.env.DATABASE_URL;
const prisma = new PrismaClient();
const SLUG = "data-api-test";
const ids = { agency: "", other: "", a: "", b: "", otherClient: "", campaign: "", excluded: "" };
const keys = { scoped: "", all: "", revoked: "", expired: "", otherAgency: "" };

async function makeKey(agencyId: string, data: { clientIds?: string[]; revokedAt?: Date; expiresAt?: Date } = {}) {
  const key = generateApiKey();
  await prisma.apiKey.create({ data: { agencyId, name: "test", prefix: displayPrefix(key), keyHash: hashApiKey(key), ...data } });
  return key;
}

// Route handlers take different params shapes; the tests pass whatever each needs.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: NextRequest, ctx: { params: Promise<any> }) => Promise<Response>;
async function call(handler: Handler, path: string, key: string | null, params: Record<string, string> = {}) {
  const req = new NextRequest(`http://localhost/api/v1${path}`, { headers: key ? { authorization: `Bearer ${key}` } : {} });
  const res = await handler(req, { params: Promise.resolve(params) });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* csv */
  }
  return { status: res.status, headers: res.headers, text, json: json as { data: never; meta: Record<string, unknown>; error?: { code: string } } };
}

describe.skipIf(!hasDb)("Data API (database)", () => {
  beforeAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: { in: [SLUG, `${SLUG}-other`] } } });
    ids.agency = (await prisma.agency.create({ data: { name: "API", slug: SLUG } })).id;
    ids.other = (await prisma.agency.create({ data: { name: "Other", slug: `${SLUG}-other` } })).id;
    ids.a = (await prisma.client.create({ data: { agencyId: ids.agency, name: "Alpha", timezone: "UTC" } })).id;
    ids.b = (await prisma.client.create({ data: { agencyId: ids.agency, name: "Bravo", timezone: "UTC" } })).id;
    ids.otherClient = (await prisma.client.create({ data: { agencyId: ids.other, name: "Elsewhere", timezone: "UTC" } })).id;
    const acct = (await prisma.adAccount.create({ data: { clientId: ids.a, platform: "GOOGLE_ADS", externalId: "111", name: "Alpha Ads", currency: "USD", dataCompleteThrough: new Date("2026-12-07T00:00:00Z") } })).id;
    const meta = (await prisma.adAccount.create({ data: { clientId: ids.a, platform: "META_ADS", externalId: "222", name: "Alpha Meta", currency: "USD", dataCompleteThrough: new Date("2026-12-07T00:00:00Z") } })).id;
    const demo = (await prisma.adAccount.create({ data: { clientId: ids.a, platform: "MICROSOFT_ADS", externalId: "333", name: "Demo", currency: "USD", isDemo: true } })).id;
    ids.campaign = (await prisma.campaign.create({ data: { accountId: acct, externalId: "c1", name: "Search" } })).id;
    ids.excluded = (await prisma.campaign.create({ data: { accountId: acct, externalId: "c2", name: "Boost", excludedAt: new Date() } })).id;
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    await prisma.dailyPerformance.createMany({
      data: [
        { accountId: acct, campaignId: ids.campaign, date: d("2026-12-01"), currency: "USD", costMinor: 12345n, impressions: 1000n, clicks: 50n, conversions: 5 },
        { accountId: acct, campaignId: ids.campaign, date: d("2026-12-02"), currency: "USD", costMinor: 10000n, impressions: 800n, clicks: 40n, conversions: 2 },
        { accountId: acct, campaignId: ids.excluded, date: d("2026-12-01"), currency: "USD", costMinor: 99900n, impressions: 10n, clicks: 1n, conversions: 0 },
        { accountId: meta, campaignId: null, date: d("2026-12-01"), currency: "USD", costMinor: 5000n, impressions: 2000n, clicks: 20n, conversions: 1, leads: 3 },
        { accountId: acct, campaignId: ids.campaign, date: d("2026-11-30"), currency: "USD", costMinor: 7000n, impressions: 100n, clicks: 10n, conversions: 1 },
        { accountId: demo, campaignId: null, date: d("2026-12-01"), currency: "USD", costMinor: 777700n, isDemo: true },
      ],
    });
    const ga4 = (await prisma.dataAsset.create({ data: { clientId: ids.a, kind: "GA4_PROPERTY", externalId: "p1", name: "alpha.com" } })).id;
    await prisma.metricDaily.createMany({
      data: [
        { assetId: ga4, clientId: ids.a, date: d("2026-12-01"), metric: "sessions", value: 120 },
        { assetId: ga4, clientId: ids.a, date: d("2026-12-01"), metric: "sessions", dimension: "channel", dimensionValue: "Organic Search", value: 80 },
      ],
    });
    const kw = (await prisma.trackedKeyword.create({ data: { assetId: ga4, clientId: ids.a, keyword: "alpha widgets", targetDomain: "alpha.com" } })).id;
    await prisma.keywordRank.create({ data: { keywordId: kw, date: d("2026-12-01"), position: 4, url: "https://alpha.com/" } });

    keys.scoped = await makeKey(ids.agency, { clientIds: [ids.a] });
    keys.all = await makeKey(ids.agency);
    keys.revoked = await makeKey(ids.agency, { revokedAt: new Date() });
    keys.expired = await makeKey(ids.agency, { expiresAt: new Date(Date.now() - 1000) });
    keys.otherAgency = await makeKey(ids.other);
  });
  afterAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: { in: [SLUG, `${SLUG}-other`] } } });
    await prisma.$disconnect();
  });

  it("rejects missing, malformed, revoked and expired keys with 401", async () => {
    for (const k of [null, "mnx_nope", generateApiKey(), keys.revoked, keys.expired]) {
      const r = await call(clientsGET, "/clients", k);
      expect(r.status).toBe(401);
      expect(r.json.error?.code).toBe("unauthorized");
      expect(r.headers.get("www-authenticate")).toContain("Bearer");
    }
  });

  it("limits a scoped key to its clients and 404s the rest", async () => {
    const list = await call(clientsGET, "/clients", keys.scoped);
    expect(list.status).toBe(200);
    expect((list.json.data as { name: string }[]).map((c) => c.name)).toEqual(["Alpha"]);
    expect((await call(perfGET, `/clients/${ids.b}/performance`, keys.scoped, { id: ids.b })).status).toBe(404);
    expect((await call(perfGET, `/clients/${ids.otherClient}/performance`, keys.all, { id: ids.otherClient })).status).toBe(404);
    expect((await call(clientsGET, "/clients", keys.all)).json.data).toHaveLength(2);
    const last = await prisma.apiKey.findUnique({ where: { keyHash: hashApiKey(keys.scoped) }, select: { lastUsedAt: true } });
    expect(last?.lastUsedAt).not.toBeNull();
  });

  it("returns performance in dollars, leaving out excluded campaigns and demo data", async () => {
    const r = await call(perfGET, `/clients/${ids.a}/performance?start=2026-12-01&end=2026-12-02`, keys.scoped, { id: ids.a });
    expect(r.status).toBe(200);
    const rows = r.json.data as { date: string; platform: string; spend: number; leads: number | null; cpc: number | null }[];
    const g1 = rows.find((x) => x.date === "2026-12-01" && x.platform === "google_ads")!;
    expect(g1.spend).toBe(123.45);
    expect(g1.cpc).toBe(2.47);
    expect(g1.leads).toBeNull();
    expect(rows.find((x) => x.platform === "meta_ads")!.leads).toBe(3);
    expect(rows.some((x) => x.platform === "microsoft_ads")).toBe(false);
    expect(rows.reduce((s, x) => s + x.spend, 0)).toBeCloseTo(273.45, 2);
    expect(r.json.meta.data_complete_through).toBe("2026-12-07");

    const withExcluded = await call(perfGET, `/clients/${ids.a}/performance?start=2026-12-01&end=2026-12-01&group=campaign&include_excluded=true`, keys.scoped, { id: ids.a });
    const boost = (withExcluded.json.data as { campaign?: { name: string; excluded: boolean } }[]).find((x) => x.campaign?.name === "Boost");
    expect(boost?.campaign?.excluded).toBe(true);
  });

  it("serves CSV with a header row and no CORS headers", async () => {
    const r = await call(perfGET, `/clients/${ids.a}/performance?start=2026-12-01&end=2026-12-02&format=csv&group=campaign`, keys.scoped, { id: ids.a });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    const lines = r.text.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(lines[0]).toBe("date,platform,account,account_id,campaign,campaign_id,excluded,currency,spend,spend_is_estimated,impressions,clicks,ctr,cpc,conversions,conversion_value,cost_per_conversion,leads,roas");
    expect(lines).toHaveLength(4);
  });

  it("compares totals with the previous period", async () => {
    const r = await call(totalsGET, `/clients/${ids.a}/totals?start=2026-12-01&end=2026-12-02`, keys.scoped, { id: ids.a });
    const d = r.json.data as unknown as { overall: { current: { spend: number }; previous: { spend: number }; change_pct: { spend: number } }; platforms: { platform: string; current: { conversions: number } }[] };
    expect(d.overall.current.spend).toBe(273.45);
    expect(d.overall.previous.spend).toBe(70);
    expect(d.platforms.find((p) => p.platform === "google_ads")!.current.conversions).toBe(7);
  });

  it("returns pacing, website metrics, rankings and status", async () => {
    const p = await call(pacingGET, `/clients/${ids.a}/pacing?month=2026-12`, keys.scoped, { id: ids.a });
    expect(p.status).toBe(200);
    expect(p.json.data).toHaveProperty("budget_lines");

    const m = await call(metricsGET, `/clients/${ids.a}/metrics?source=ga4&start=2026-12-01&end=2026-12-01`, keys.scoped, { id: ids.a });
    expect(m.json.data).toEqual([{ date: "2026-12-01", source: "ga4", asset: "alpha.com", metric: "sessions", dimension: null, dimension_value: null, value: 120 }]);
    const md = await call(metricsGET, `/clients/${ids.a}/metrics?source=ga4&dimension=channel&start=2026-12-01&end=2026-12-01`, keys.scoped, { id: ids.a });
    expect((md.json.data as { value: number }[])[0].value).toBe(80);
    expect((await call(metricsGET, `/clients/${ids.a}/metrics`, keys.scoped, { id: ids.a })).status).toBe(400);

    const k = await call(rankingsGET, `/clients/${ids.a}/rankings?start=2026-12-01&end=2026-12-01`, keys.scoped, { id: ids.a });
    expect((k.json.data as { position: number }[])[0].position).toBe(4);

    const s = await call(statusGET, "/status", keys.scoped);
    const rows = s.json.data as { client: string; source: string }[];
    expect(new Set(rows.map((x) => x.client))).toEqual(new Set(["Alpha"]));
    expect(rows.some((x) => x.source === "microsoft_ads")).toBe(false); // demo account hidden
  });

  it("checks parameters", async () => {
    const r = await call(perfGET, `/clients/${ids.a}/performance?group=week`, keys.scoped, { id: ids.a });
    expect(r.status).toBe(400);
    expect(r.json.error?.code).toBe("bad_request");
  });
});
