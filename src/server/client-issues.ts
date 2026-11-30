import "server-only";
import { prisma } from "./db";
import { addDays, dateToIso, isoToDate, type IsoDate } from "@/lib/pacing/dates";
import { rankingsDeclined } from "@/lib/client-issues";
import type { AlertLike } from "@/lib/issue-links";

// What Clients › Needs attention needs beyond the status rule: each client's
// open alerts with their stored data (to link each issue to its budget,
// account or campaign), and the Calls, Site Audits and Keyword Rankings
// signals. Read-only; a failure only drops these, never the list.

/** Open, unsnoozed alerts per client (the same set the attention rule counts), with what they are about. */
export async function openAlertsForIssues(clientIds: string[], now: Date = new Date()): Promise<Map<string, AlertLike[]>> {
  const out = new Map<string, AlertLike[]>();
  if (!clientIds.length) return out;
  const rows = await prisma.alert.findMany({
    where: { clientId: { in: clientIds }, status: "OPEN", OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] },
    select: { type: true, severity: true, clientId: true, accountId: true, dedupeKey: true, account: { select: { platform: true } } },
    orderBy: { firstSeenAt: "asc" },
    take: 5000,
  });
  for (const r of rows) {
    if (!r.clientId) continue;
    out.set(r.clientId, [...(out.get(r.clientId) ?? []), { type: r.type, severity: r.severity, clientId: r.clientId, accountId: r.accountId, dedupeKey: r.dedupeKey, platform: r.account?.platform ?? null }]);
  }
  return out;
}

export interface SourceSignals {
  callrailMissing: boolean;
  auditCritical: boolean;
  rankingsDown: boolean;
}

/**
 * Per client:
 * - CallRail not connected: its linked CallRail company (or the agency's CallRail connection) stopped
 *   working, or it is a calls client (goal Calls) with no CallRail company linked while the agency has CallRail.
 * - Critical website issues: the latest finished site audit has issue types marked as errors (the Site Audits tab's "Critical issues").
 * - Keyword rankings declined: rankingsDeclined() over the last 7 days of checks.
 */
export async function sourceSignals(agencyId: string, clients: { id: string; goal: string | null }[]): Promise<Map<string, SourceSignals>> {
  const ids = clients.map((c) => c.id);
  const out = new Map<string, SourceSignals>(ids.map((id) => [id, { callrailMissing: false, auditCritical: false, rankingsDown: false }]));
  if (!ids.length) return out;

  const [callrail, agencyCallrail, audits, keywords] = await Promise.all([
    prisma.dataAsset.findMany({ where: { clientId: { in: ids }, kind: "CALLRAIL_COMPANY" }, select: { clientId: true, status: true, connection: { select: { status: true } } } }),
    prisma.dataSourceConnection.count({ where: { agencyId, provider: "CALLRAIL", status: "ACTIVE" } }),
    prisma.$queryRaw<{ clientId: string; errors: number }[]>`
      SELECT DISTINCT ON (a."clientId") a."clientId",
        (SELECT COUNT(*)::int FROM "SiteAuditIssue" i WHERE i."auditId" = a.id AND i.severity = 'error' AND i.count > 0) AS errors
      FROM "SiteAudit" a
      WHERE a."clientId" = ANY(${ids}) AND a.status = 'completed'
      ORDER BY a."clientId", a."createdAt" DESC`,
    prisma.trackedKeyword.findMany({ where: { clientId: { in: ids }, archivedAt: null, active: true, asset: { kind: "RANK_PROJECT" } }, select: { id: true, clientId: true } }),
  ]);

  const goal = new Map(clients.map((c) => [c.id, c.goal]));
  const linked = new Map<string, boolean>();
  for (const a of callrail) {
    const ok = a.status === "ACTIVE" && (!a.connection || a.connection.status === "ACTIVE");
    linked.set(a.clientId, (linked.get(a.clientId) ?? false) || ok);
  }
  for (const id of ids) {
    const s = out.get(id)!;
    s.callrailMissing = linked.has(id) ? !linked.get(id) : goal.get(id) === "CALLS" && agencyCallrail > 0;
  }
  for (const a of audits) if (a.errors > 0) out.get(a.clientId)!.auditCritical = true;

  if (keywords.length) {
    // The last two weeks of checks are enough for a 7-day change from the latest check.
    const since = isoToDate(addDays(dateToIso(new Date()), -16));
    const ranks = await prisma.keywordRank.findMany({ where: { keywordId: { in: keywords.map((k) => k.id) }, date: { gte: since } }, select: { keywordId: true, date: true, position: true }, orderBy: { date: "asc" } });
    const byKeyword = new Map<string, { date: IsoDate; position: number | null }[]>();
    for (const r of ranks) byKeyword.set(r.keywordId, [...(byKeyword.get(r.keywordId) ?? []), { date: dateToIso(r.date), position: r.position }]);
    const rowsByClient = new Map<string, { change7: number | null; droppedOut: boolean }[]>();
    for (const k of keywords) {
      const pts = byKeyword.get(k.id) ?? [];
      const last = pts[pts.length - 1];
      if (!last) continue;
      const cutoff = addDays(last.date, -7);
      const before = [...pts].reverse().find((p) => p.date <= cutoff);
      const change7 = before && before.position !== null && last.position !== null ? last.position - before.position : null;
      const droppedOut = !!before && before.position !== null && last.position === null;
      rowsByClient.set(k.clientId, [...(rowsByClient.get(k.clientId) ?? []), { change7, droppedOut }]);
    }
    for (const [id, rows] of rowsByClient) out.get(id)!.rankingsDown = rankingsDeclined(rows);
  }
  return out;
}
