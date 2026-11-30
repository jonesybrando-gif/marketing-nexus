import "server-only";
import { prisma } from "../db";
import { isoToDate, dateToIso, type IsoDate } from "@/lib/pacing/dates";
import { METRIC_BY_KEY } from "@/lib/metrics-registry";
import { aggregateMetric, type DailyValue } from "@/lib/metrics-registry/aggregate";
import { summaryMetrics } from "../data-sources/dataforseo/core";

// Read API for non-ad metrics stored in MetricDaily. Dashboards, reports and
// the AI assistant use these; never query MetricDaily directly elsewhere.

/** Every metric a weighted metric needs (itself plus its ratio parts). */
function withDeps(keys: string[]): string[] {
  const out = new Set<string>();
  for (const k of keys) {
    out.add(k);
    const r = METRIC_BY_KEY[k]?.ratioOf;
    if (r) { out.add(r.numerator); out.add(r.denominator); }
    const d = METRIC_BY_KEY[k]?.diffOf;
    if (d) { out.add(d.minuend); out.add(d.subtrahend); }
  }
  return [...out];
}

async function totalsByDay(clientId: string, keys: string[], from: IsoDate, to: IsoDate): Promise<Record<string, DailyValue[]>> {
  const wanted = withDeps(keys);
  const [rows, rankDays] = await Promise.all([
    prisma.metricDaily.groupBy({
      by: ["metric", "date"],
      where: { clientId, metric: { in: wanted }, dimension: "", date: { gte: isoToDate(from), lte: isoToDate(to) } },
      _sum: { value: true },
    }),
    wanted.some((k) => k.startsWith("rank.")) ? rankSummariesFromChecks(clientId, from, to) : Promise.resolve(null),
  ]);
  const out: Record<string, DailyValue[]> = {};
  for (const r of rows) (out[r.metric] ??= []).push({ date: dateToIso(r.date), value: r._sum.value ?? 0 });
  if (rankDays) fillRankGaps(out, rankDays, new Set(wanted));
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

/**
 * The daily rank.* summary rows, worked out from the keyword checks themselves
 * (KeywordRank: what the SEO tab and the rankings table read). The rank sync
 * writes the same rows to MetricDaily, but only for dates it collected in that
 * run, so checks stored any other way (an import, a missed summary write, demo
 * data) left the report's ranking tiles and trend saying "No data" while the
 * SEO tab listed the keywords. Same formula as the sync (summaryMetrics).
 */
async function rankSummariesFromChecks(clientId: string, from: IsoDate, to: IsoDate): Promise<Map<IsoDate, { metric: string; value: number }[]>> {
  const checks = await prisma.keywordRank.findMany({
    where: { date: { gte: isoToDate(from), lte: isoToDate(to) }, keyword: { clientId, archivedAt: null, asset: { kind: "RANK_PROJECT" } } },
    select: { date: true, position: true },
  });
  const byDate = new Map<IsoDate, { position: number | null }[]>();
  for (const c of checks) {
    const d = dateToIso(c.date);
    byDate.set(d, [...(byDate.get(d) ?? []), { position: c.position }]);
  }
  return new Map([...byDate].map(([d, ranks]) => [d, summaryMetrics(d, ranks, ranks.length)]));
}

/** Adds the worked-out rank rows only for dates with no stored rank summary, so stored figures always win. */
export function fillRankGaps(out: Record<string, DailyValue[]>, rankDays: Map<IsoDate, { metric: string; value: number }[]>, wanted: Set<string>) {
  const stored = new Set(Object.entries(out).filter(([k]) => k.startsWith("rank.")).flatMap(([, v]) => v.map((x) => x.date)));
  for (const [date, metrics] of rankDays) {
    if (stored.has(date)) continue;
    for (const m of metrics) if (wanted.has(m.metric)) (out[m.metric] ??= []).push({ date, value: m.value });
  }
}

/** Range totals per metric (null = no data). */
export async function metricTotals(clientId: string, keys: string[], from: IsoDate, to: IsoDate): Promise<Record<string, number | null>> {
  const byDay = await totalsByDay(clientId, keys, from, to);
  return Object.fromEntries(keys.map((k) => [k, aggregateMetric(k, byDay[k] ?? [], byDay)]));
}

/** Daily series per metric (weighted metrics computed per day). */
export async function metricSeries(clientId: string, keys: string[], from: IsoDate, to: IsoDate): Promise<Record<string, DailyValue[]>> {
  const byDay = await totalsByDay(clientId, keys, from, to);
  const out: Record<string, DailyValue[]> = {};
  for (const k of keys) {
    const def = METRIC_BY_KEY[k];
    if (def?.aggregation === "weighted" && def.ratioOf) {
      const dates = [...new Set((byDay[def.ratioOf.numerator] ?? []).map((d) => d.date))].sort();
      out[k] = dates.map((date) => {
        const pick = (m: string) => (byDay[m] ?? []).filter((d) => d.date === date);
        return { date, value: aggregateMetric(k, [], { [def.ratioOf!.numerator]: pick(def.ratioOf!.numerator), [def.ratioOf!.denominator]: pick(def.ratioOf!.denominator) }) ?? 0 };
      });
    } else if (def?.aggregation === "difference" && def.diffOf) {
      const parts = [def.diffOf.minuend, def.diffOf.subtrahend];
      out[k] = (byDay[def.diffOf.minuend] ?? []).map(({ date }) => {
        const pick = Object.fromEntries(parts.map((m) => [m, (byDay[m] ?? []).filter((x) => x.date === date)]));
        return { date, value: aggregateMetric(k, [], pick) ?? 0 };
      });
    } else out[k] = byDay[k] ?? [];
  }
  return out;
}

/** Breakdown table: top dimension values for the given metrics over the range, sorted by the first metric. */
export async function metricBreakdown(clientId: string, dimension: string, keys: string[], from: IsoDate, to: IsoDate, limit = 25): Promise<{ value: string; metrics: Record<string, number | null> }[]> {
  const rows = await prisma.metricDaily.findMany({
    where: { clientId, dimension, metric: { in: withDeps(keys) }, date: { gte: isoToDate(from), lte: isoToDate(to) } },
    select: { metric: true, date: true, dimensionValue: true, value: true },
  });
  const byValue = new Map<string, Record<string, DailyValue[]>>();
  for (const r of rows) {
    const m = byValue.get(r.dimensionValue) ?? {};
    (m[r.metric] ??= []).push({ date: dateToIso(r.date), value: r.value });
    byValue.set(r.dimensionValue, m);
  }
  const table = [...byValue.entries()].map(([value, m]) => ({ value, metrics: Object.fromEntries(keys.map((k) => [k, aggregateMetric(k, m[k] ?? [], m)])) }));
  const first = keys[0];
  const dir = METRIC_BY_KEY[first]?.better === "down" ? 1 : -1;
  table.sort((a, b) => ((a.metrics[first] ?? (dir > 0 ? Infinity : -Infinity)) - (b.metrics[first] ?? (dir > 0 ? Infinity : -Infinity))) * dir);
  return table.slice(0, limit);
}
