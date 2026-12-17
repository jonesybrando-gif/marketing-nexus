import "server-only";
// Read-only queries behind the Data API (/api/v1). Money leaves here in major
// units (dollars) of each account's currency. Demo rows are never returned.
// Campaigns removed in Nexus are left out unless include_excluded=true, the
// same rule as the app's reports and exports.
import type { DataAssetKind, Platform, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { loadPacing } from "../pacing-service";
import { INCLUDED_ROWS } from "../campaign-selection";
import { major, pacingSummary, rowSummary } from "../mcp/tools";
import { dateToIso, isoToDate, type IsoDate } from "@/lib/pacing/dates";
import { derive } from "@/lib/metrics";
import { round, slug, type Cell } from "@/lib/csv";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { scopedClient, scopedClients, type ApiContext, type ApiResult } from "./handler";
import { badRequest, boolParam, enumParam, monthParam, parseRange, previousPeriod } from "./params";

type Range = { start: IsoDate; end: IsoDate };
const PLATFORMS = ["google_ads", "meta_ads", "microsoft_ads", "google_lsa"] as const;
const toPlatform = (p: string) => p.toUpperCase() as Platform;
const platformKey = (p: Platform) => p.toLowerCase();
const iso = (d: Date | null | undefined) => (d ? dateToIso(d) : null);
const minIso = (ds: (Date | null)[]) => {
  const known = ds.filter((d): d is Date => !!d).map(dateToIso).sort();
  return known.length === ds.length && known.length ? known[0] : null;
};

// ---------------------------------------------------------------- clients

export async function listClients(ctx: ApiContext): Promise<ApiResult> {
  const clients = await prisma.client.findMany({
    where: scopedClients(ctx),
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, timezone: true, currency: true,
      labels: { select: { name: true }, orderBy: { name: "asc" } },
      accounts: { where: { isDemo: false }, orderBy: [{ platform: "asc" }, { name: "asc" }], select: { platform: true, name: true, externalId: true, currency: true, status: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true } },
      dataAssets: { where: { status: { not: "DISCONNECTED" } }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { kind: true, name: true, externalId: true, status: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true } },
    },
  });
  const data = clients.map((c) => ({
    id: c.id,
    name: c.name,
    timezone: c.timezone,
    currency: c.currency,
    labels: c.labels.map((l) => l.name),
    ad_accounts: c.accounts.map((a) => ({ platform: platformKey(a.platform), name: a.name, external_id: a.externalId, currency: a.currency, status: a.status, last_successful_sync_at: a.lastSuccessfulSyncAt?.toISOString() ?? null, data_complete_through: iso(a.dataCompleteThrough) })),
    data_sources: c.dataAssets.map((a) => ({ kind: assetKindKey(a.kind), name: a.name, external_id: a.externalId, status: a.status, last_successful_sync_at: a.lastSuccessfulSyncAt?.toISOString() ?? null, data_complete_through: iso(a.dataCompleteThrough) })),
  }));
  return {
    data,
    meta: { count: data.length },
    csv: {
      filename: "clients",
      header: ["client_id", "client", "timezone", "currency", "labels", "ad_accounts", "data_sources"],
      rows: data.map((c) => [c.id, c.name, c.timezone, c.currency, c.labels.join("; "), c.ad_accounts.map((a) => `${a.platform}:${a.external_id}`).join("; "), c.data_sources.map((a) => `${a.kind}:${a.name}`).join("; ")]),
    },
  };
}

// ------------------------------------------------------------ performance

interface Sum {
  costMinor: number; impressions: number; clicks: number; conversions: number; conversionValueMinor: number;
  leads: number; leadsReported: boolean; hasEstimatedCost: boolean; currency: string;
}
const emptySum = (currency: string): Sum => ({ costMinor: 0, impressions: 0, clicks: 0, conversions: 0, conversionValueMinor: 0, leads: 0, leadsReported: false, hasEstimatedCost: false, currency });

type PerfRow = Prisma.DailyPerformanceGetPayload<{ include: { account: { select: { id: true; name: true; platform: true; externalId: true } }; campaign: { select: { name: true; externalId: true; excludedAt: true } } } }>;

async function perfRows(clientId: string, range: Range, opts: { platform?: Platform; includeExcluded: boolean }): Promise<PerfRow[]> {
  return prisma.dailyPerformance.findMany({
    where: {
      account: { clientId, isDemo: false, ...(opts.platform ? { platform: opts.platform } : {}) },
      isDemo: false,
      date: { gte: isoToDate(range.start), lte: isoToDate(range.end) },
      ...(opts.includeExcluded ? {} : INCLUDED_ROWS),
    },
    include: { account: { select: { id: true, name: true, platform: true, externalId: true } }, campaign: { select: { name: true, externalId: true, excludedAt: true } } },
    orderBy: [{ date: "asc" }],
  });
}

function addRow(s: Sum, r: PerfRow) {
  s.costMinor += Number(r.costMinor);
  s.impressions += Number(r.impressions);
  s.clicks += Number(r.clicks);
  s.conversions += Number(r.conversions);
  s.conversionValueMinor += Number(r.conversionValueMinor);
  if (r.leads !== null) {
    s.leads += Number(r.leads);
    s.leadsReported = true;
  }
  if (r.costIsEstimated) s.hasEstimatedCost = true;
}

/** Metrics for one summed line, money in major units. Conversions are as each platform reports them. */
function metrics(s: Sum) {
  const d = derive({ ...s });
  const m = (v: number | null) => (v === null ? null : major(Math.round(v)));
  return {
    currency: s.currency,
    spend: major(s.costMinor),
    spend_is_estimated: s.hasEstimatedCost,
    impressions: s.impressions,
    clicks: s.clicks,
    ctr: round(d.ctr),
    cpc: m(d.cpcMinor),
    conversions: round(s.conversions),
    conversion_value: major(s.conversionValueMinor),
    cost_per_conversion: m(d.costPerConversionMinor),
    leads: s.leadsReported ? round(s.leads) : null,
    roas: round(d.roas),
  };
}

const METRIC_COLUMNS = ["currency", "spend", "spend_is_estimated", "impressions", "clicks", "ctr", "cpc", "conversions", "conversion_value", "cost_per_conversion", "leads", "roas"] as const;

export async function performance(ctx: ApiContext, clientId: string, q: URLSearchParams): Promise<ApiResult> {
  const client = await scopedClient(ctx, clientId);
  const range = parseRange(q, client.timezone);
  const group = enumParam(q, "group", ["platform", "account", "campaign"] as const, "platform");
  const platformQ = q.get("platform") ? enumParam(q, "platform", PLATFORMS, "google_ads") : null;
  const includeExcluded = boolParam(q, "include_excluded");
  const rows = await perfRows(client.id, range, { platform: platformQ ? toPlatform(platformQ) : undefined, includeExcluded });

  const lines = new Map<string, { date: string; platform: string; account?: { name: string; external_id: string }; campaign?: { name: string; external_id: string | null; excluded: boolean }; sum: Sum }>();
  for (const r of rows) {
    const date = dateToIso(r.date);
    const k = [date, r.account.platform, group !== "platform" ? r.account.id : "", group === "campaign" ? (r.campaignId ?? "-") : ""].join("|");
    let line = lines.get(k);
    if (!line) {
      line = {
        date,
        platform: platformKey(r.account.platform),
        ...(group !== "platform" ? { account: { name: r.account.name, external_id: r.account.externalId } } : {}),
        ...(group === "campaign"
          ? { campaign: r.campaign ? { name: r.campaign.name, external_id: r.campaign.externalId, excluded: !!r.campaign.excludedAt } : { name: "(account-level, no campaign)", external_id: null, excluded: false } }
          : {}),
        sum: emptySum(r.currency),
      };
      lines.set(k, line);
    }
    addRow(line.sum, r);
  }
  const data = [...lines.values()].map(({ sum, ...rest }) => ({ ...rest, ...metrics(sum) }));
  const complete = await completeThrough(client.id, platformQ ? toPlatform(platformQ) : undefined);
  const header = ["date", "platform", ...(group !== "platform" ? ["account", "account_id"] : []), ...(group === "campaign" ? ["campaign", "campaign_id", "excluded"] : []), ...METRIC_COLUMNS];
  return {
    data,
    meta: {
      client: { id: client.id, name: client.name }, start: range.start, end: range.end, group, currency: client.currency,
      data_complete_through: complete,
      note: "Money is in each row's currency. Conversions are as each platform reports them; don't add them across platforms without saying so.",
    },
    csv: {
      filename: `${slug(client.name)}-performance-${range.start}-${range.end}`,
      header,
      rows: data.map((d): Cell[] => [
        d.date, PLATFORM_LABEL[toPlatform(d.platform)],
        ...(d.account ? [d.account.name, d.account.external_id] : []),
        ...(d.campaign ? [d.campaign.name, d.campaign.external_id, d.campaign.excluded] : []),
        ...METRIC_COLUMNS.map((c) => d[c] as Cell),
      ]),
    },
  };
}

async function completeThrough(clientId: string, platform?: Platform): Promise<string | null> {
  const accounts = await prisma.adAccount.findMany({ where: { clientId, isDemo: false, ...(platform ? { platform } : {}) }, select: { dataCompleteThrough: true } });
  return minIso(accounts.map((a) => a.dataCompleteThrough));
}

// ----------------------------------------------------------------- totals

export async function totals(ctx: ApiContext, clientId: string, q: URLSearchParams): Promise<ApiResult> {
  const client = await scopedClient(ctx, clientId);
  const range = parseRange(q, client.timezone);
  const prev = previousPeriod(range);
  const includeExcluded = boolParam(q, "include_excluded");
  const [cur, old] = await Promise.all([perfRows(client.id, range, { includeExcluded }), perfRows(client.id, prev, { includeExcluded })]);

  const byPlatform = (rows: PerfRow[]) => {
    const m = new Map<Platform, Sum>();
    for (const r of rows) {
      const s = m.get(r.account.platform) ?? emptySum(r.currency);
      addRow(s, r);
      m.set(r.account.platform, s);
    }
    return m;
  };
  const a = byPlatform(cur);
  const b = byPlatform(old);
  const change = (x: number | null, y: number | null) => (x === null || y === null || y === 0 ? null : round(((x - y) / y) * 100));
  const platforms = [...new Set([...a.keys(), ...b.keys()])].sort().map((p) => {
    const c = metrics(a.get(p) ?? emptySum(client.currency));
    const o = metrics(b.get(p) ?? emptySum(client.currency));
    return { platform: platformKey(p), current: c, previous: o, change_pct: { spend: change(c.spend, o.spend), clicks: change(c.clicks, o.clicks), impressions: change(c.impressions, o.impressions), conversions: change(c.conversions, o.conversions), leads: change(c.leads, o.leads) } };
  });
  // Overall: spend, clicks and impressions add up across platforms; conversions stay per platform.
  const currencies = new Set([...cur, ...old].map((r) => r.currency));
  const overall = (rows: PerfRow[]) => {
    const s = emptySum(client.currency);
    for (const r of rows) addRow(s, r);
    return { spend: major(s.costMinor), impressions: s.impressions, clicks: s.clicks, spend_is_estimated: s.hasEstimatedCost };
  };
  const oc = overall(cur);
  const oo = overall(old);
  const data = {
    period: range,
    previous_period: prev,
    overall:
      currencies.size > 1
        ? null
        : { currency: [...currencies][0] ?? client.currency, current: oc, previous: oo, change_pct: { spend: change(oc.spend, oo.spend), clicks: change(oc.clicks, oo.clicks), impressions: change(oc.impressions, oo.impressions) } },
    platforms,
  };
  return {
    data,
    meta: {
      client: { id: client.id, name: client.name }, start: range.start, end: range.end, currency: client.currency,
      data_complete_through: await completeThrough(client.id),
      note: currencies.size > 1 ? "Accounts use more than one currency, so there's no overall total; use the per-platform lines." : "Conversions and leads are per platform only, because platforms count them differently.",
    },
    csv: {
      filename: `${slug(client.name)}-totals-${range.start}-${range.end}`,
      header: ["platform", "period", "start", "end", ...METRIC_COLUMNS],
      rows: platforms.flatMap((p) => [
        [p.platform, "current", range.start, range.end, ...METRIC_COLUMNS.map((c) => p.current[c] as Cell)],
        [p.platform, "previous", prev.start, prev.end, ...METRIC_COLUMNS.map((c) => p.previous[c] as Cell)],
      ]),
    },
  };
}

// ----------------------------------------------------------------- pacing

export async function pacing(ctx: ApiContext, clientId: string, q: URLSearchParams): Promise<ApiResult> {
  const client = await scopedClient(ctx, clientId);
  const month = monthParam(q);
  const [p] = await loadPacing({ AND: [scopedClients(ctx), { id: client.id }] }, new Date(), month);
  if (!p) throw badRequest("No pacing for this client.");
  const lines = p.rows.map(rowSummary);
  const sub = p.subRows.map(rowSummary);
  const flat = (l: ReturnType<typeof rowSummary>, kind: string): Cell[] => [
    kind, l.label, l.level, l.platforms.map((x) => PLATFORM_LABEL[x]).join(" + "),
    l.pacing?.budget ?? null, l.pacing?.spentToDate ?? l.unbudgetedSpend ?? null, l.pacing?.expectedToDate ?? null, l.pacing?.projectedMonthEnd ?? null,
    l.pacing?.pacingPct ?? null, l.pacing?.status ?? "NO_BUDGET", l.pacing?.requiredDaily ?? null, l.pacing?.currentDailyRate ?? null,
    l.currentPlatformDailyBudget?.amount ?? null, `${l.recommendation.headline}. ${l.recommendation.detail}`, l.warnings.join(" | "),
  ];
  return {
    data: { period: p.period, total: pacingSummary(p.total), budget_lines: lines, sub_lines: sub },
    meta: { client: { id: client.id, name: client.name }, currency: p.client.currency, today: p.today, note: "pacingPct = spend to date ÷ expected spend to date. Amounts in the client's currency." },
    csv: {
      filename: `${slug(client.name)}-pacing-${(month ?? p.period.start).slice(0, 7)}`,
      header: ["line_type", "label", "level", "platforms", "budget", "spend_to_date", "expected_to_date", "projected_month_end", "pacing_pct", "status", "required_daily", "current_daily_rate", "platform_daily_budget", "recommendation", "warnings"],
      rows: [...lines.map((l) => flat(l, "budget")), ...sub.map((l) => flat(l, "sub"))],
    },
  };
}

// ---------------------------------------------------------------- metrics

const SOURCE_KIND = { ga4: "GA4_PROPERTY", gsc: "GSC_SITE", gbp: "GBP_LOCATION", callrail: "CALLRAIL_COMPANY", facebook: "FB_PAGE", instagram: "IG_ACCOUNT" } as const satisfies Record<string, DataAssetKind>;
const SOURCES = Object.keys(SOURCE_KIND) as (keyof typeof SOURCE_KIND)[];
function assetKindKey(k: DataAssetKind): string {
  return (Object.entries(SOURCE_KIND).find(([, v]) => v === k)?.[0] ?? k.toLowerCase());
}
const MAX_METRIC_ROWS = 50_000;

export async function websiteMetrics(ctx: ApiContext, clientId: string, q: URLSearchParams): Promise<ApiResult> {
  const client = await scopedClient(ctx, clientId);
  if (!q.get("source")) throw badRequest(`source is required: ${SOURCES.join(", ")}.`);
  const source = enumParam(q, "source", SOURCES, "ga4");
  const range = parseRange(q, client.timezone);
  const metricNames = q.getAll("metric").flatMap((m) => m.split(",")).map((m) => m.trim()).filter(Boolean);
  const dimension = q.get("dimension")?.trim() ?? "";
  const assets = await prisma.dataAsset.findMany({ where: { clientId: client.id, kind: SOURCE_KIND[source], status: { not: "DISCONNECTED" } }, select: { id: true, name: true, externalId: true, dataCompleteThrough: true } });
  const where: Prisma.MetricDailyWhereInput = {
    assetId: { in: assets.map((a) => a.id) },
    date: { gte: isoToDate(range.start), lte: isoToDate(range.end) },
    dimension,
    ...(metricNames.length ? { metric: { in: metricNames } } : {}),
  };
  const rows = assets.length ? await prisma.metricDaily.findMany({ where, orderBy: [{ date: "asc" }, { metric: "asc" }, { dimensionValue: "asc" }], take: MAX_METRIC_ROWS + 1 }) : [];
  if (rows.length > MAX_METRIC_ROWS) throw badRequest(`More than ${MAX_METRIC_ROWS} rows; shorten the range or ask for fewer metrics.`);
  const assetName = new Map(assets.map((a) => [a.id, a.name]));
  const data = rows.map((r) => ({ date: dateToIso(r.date), source, asset: assetName.get(r.assetId) ?? "", metric: r.metric, dimension: r.dimension || null, dimension_value: r.dimensionValue || null, value: r.value }));
  // Metric and dimension names available, so a dashboard can discover them.
  const available = assets.length
    ? await prisma.metricDaily.groupBy({ by: ["metric", "dimension"], where: { assetId: { in: assets.map((a) => a.id) }, date: { gte: isoToDate(range.start), lte: isoToDate(range.end) } } })
    : [];
  return {
    data,
    meta: {
      client: { id: client.id, name: client.name }, source, start: range.start, end: range.end,
      assets: assets.map((a) => ({ name: a.name, external_id: a.externalId })),
      data_complete_through: minIso(assets.map((a) => a.dataCompleteThrough)),
      available: available.map((x) => ({ metric: x.metric, dimension: x.dimension || null })),
      note: dimension ? `Rows broken down by ${dimension}.` : "Daily totals. Add dimension=<name> for a breakdown; see meta.available.",
    },
    csv: {
      filename: `${slug(client.name)}-${source}-${range.start}-${range.end}`,
      header: ["date", "source", "asset", "metric", "dimension", "dimension_value", "value"],
      rows: data.map((d) => [d.date, d.source, d.asset, d.metric, d.dimension, d.dimension_value, d.value]),
    },
  };
}

// --------------------------------------------------------------- rankings

export async function rankings(ctx: ApiContext, clientId: string, q: URLSearchParams): Promise<ApiResult> {
  const client = await scopedClient(ctx, clientId);
  const range = parseRange(q, client.timezone);
  const includeArchived = boolParam(q, "include_archived");
  const keywords = await prisma.trackedKeyword.findMany({
    where: { clientId: client.id, ...(includeArchived ? {} : { archivedAt: null, active: true }) },
    orderBy: [{ keyword: "asc" }],
    select: { id: true, keyword: true, locationName: true, locationCode: true, device: true, targetDomain: true, ranks: { where: { date: { gte: isoToDate(range.start), lte: isoToDate(range.end) } }, orderBy: { date: "asc" }, select: { date: true, position: true, url: true } } },
  });
  const data = keywords.flatMap((k) => k.ranks.map((r) => ({ date: dateToIso(r.date), keyword: k.keyword, location: k.locationName ?? String(k.locationCode), device: k.device, target_domain: k.targetDomain, position: r.position, url: r.url })));
  return {
    data,
    meta: { client: { id: client.id, name: client.name }, start: range.start, end: range.end, keywords: keywords.length, note: "position null = not found in the results checked." },
    csv: { filename: `${slug(client.name)}-rankings-${range.start}-${range.end}`, header: ["date", "keyword", "location", "device", "target_domain", "position", "url"], rows: data.map((d) => [d.date, d.keyword, d.location, d.device, d.target_domain, d.position, d.url]) },
  };
}

// ----------------------------------------------------------------- status

export async function status(ctx: ApiContext): Promise<ApiResult> {
  const clients = await prisma.client.findMany({
    where: scopedClients(ctx),
    orderBy: { name: "asc" },
    select: {
      id: true, name: true,
      accounts: { where: { isDemo: false }, select: { platform: true, name: true, externalId: true, status: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true } },
      dataAssets: { where: { status: { not: "DISCONNECTED" } }, select: { kind: true, name: true, externalId: true, status: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true, lastError: true } },
    },
  });
  const rows = clients.flatMap((c) => [
    ...c.accounts.map((a) => ({ client_id: c.id, client: c.name, type: "ad_account", source: platformKey(a.platform), name: a.name, external_id: a.externalId, status: a.status, last_successful_sync_at: a.lastSuccessfulSyncAt?.toISOString() ?? null, data_complete_through: iso(a.dataCompleteThrough) })),
    ...c.dataAssets.map((a) => ({ client_id: c.id, client: c.name, type: "data_source", source: assetKindKey(a.kind), name: a.name, external_id: a.externalId, status: a.status, last_successful_sync_at: a.lastSuccessfulSyncAt?.toISOString() ?? null, data_complete_through: iso(a.dataCompleteThrough) })),
  ]);
  return {
    data: rows,
    meta: { count: rows.length },
    csv: { filename: "status", header: ["client_id", "client", "type", "source", "name", "external_id", "status", "last_successful_sync_at", "data_complete_through"], rows: rows.map((r) => [r.client_id, r.client, r.type, r.source, r.name, r.external_id, r.status, r.last_successful_sync_at, r.data_complete_through]) },
  };
}
