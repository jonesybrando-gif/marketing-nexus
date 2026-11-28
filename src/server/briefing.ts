import "server-only";
import { prisma } from "@/server/db";
import { visibleClientsWhere } from "@/server/access";
import { loadPacing, summarize, type ClientPacing } from "@/server/pacing-service";
import { clientAttention, portfolioResults, portfolioResultsFor } from "@/server/portfolio";
import { attentionTier, attentionWeight, type AttentionReason } from "@/lib/portfolio";
import { comparisonRange, resolveRange } from "@/lib/date-ranges";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { formatMoney } from "@/lib/money";
import type { SessionUser } from "@/lib/access";
import { AI_MODEL, draftAgencyBriefing, type AgencyBriefingDraft } from "@/server/ai/assistant";

// Home's "Brief me": an AI briefing written only when a person clicks. The data
// block is built from the same figures as the rest of Home (pacing, attention
// rule, month-to-date results), so the briefing never disagrees with the page.

/** What each client's attention looked like when a briefing was written, to say what changed next time. */
export interface BriefingSnapshot {
  at: string;
  clients: { id: string; name: string; tier: "critical" | "watch" | null; reasons: string[] }[];
}

export interface StoredBriefing {
  briefing: AgencyBriefingDraft;
  snapshot: BriefingSnapshot;
}

export interface BriefingView extends StoredBriefing {
  createdAt: string;
  forDate: string;
}

/** Compares two snapshots: who is newly in need of attention, who got worse, who is clear now. */
export function briefingChanges(prev: BriefingSnapshot | null, now: BriefingSnapshot): { newly: string[]; worse: string[]; cleared: string[] } {
  if (!prev) return { newly: [], worse: [], cleared: [] };
  const before = new Map(prev.clients.map((c) => [c.id, c]));
  const newly: string[] = [];
  const worse: string[] = [];
  const cleared: string[] = [];
  for (const c of now.clients) {
    const b = before.get(c.id);
    if (c.tier && (!b || !b.tier)) newly.push(`${c.name}: ${c.reasons.join("; ")}`);
    else if (c.tier === "critical" && b?.tier === "watch") worse.push(`${c.name}: ${c.reasons.join("; ")}`);
  }
  for (const b of prev.clients) {
    const c = now.clients.find((x) => x.id === b.id);
    if (b.tier && c && !c.tier) cleared.push(b.name);
  }
  return { newly, worse, cleared };
}

/** The DATA block for the briefing, plus the snapshot to store with it. */
export async function briefingData(user: SessionUser, now = new Date()): Promise<{ data: string; snapshot: BriefingSnapshot; forDate: string; clientCount: number }> {
  const visible = visibleClientsWhere(user);
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { name: true, defaultTimezone: true } });
  const today = todayInTimeZone(agency.defaultTimezone, now);
  const month = resolveRange("mtd", today);
  const lastMonth = comparisonRange(month, "previous_month")!;
  const [clients, mtd, last30, previous] = await Promise.all([
    loadPacing(visible, now),
    portfolioResultsFor(visible, month, lastMonth),
    portfolioResults(visible, today),
    latestBriefing(user),
  ]);
  const reasons = await clientAttention(clients, last30, now);
  const snapshot: BriefingSnapshot = {
    at: now.toISOString(),
    clients: clients.map((c) => {
      const why = reasons.get(c.client.id) ?? [];
      return { id: c.client.id, name: c.client.name, tier: attentionTier(why), reasons: why.map((r) => r.label) };
    }),
  };
  const lines: string[] = [];
  lines.push(`Agency: ${agency.name}. Today: ${today}. ${clients.length} client${clients.length === 1 ? "" : "s"} visible to this person.`);
  if (clients.some((c) => c.accounts.some((a) => a.isDemo))) lines.push("Some clients use DEMO DATA (illustrative, not real).");

  const cur = mtd.currency;
  const money = (m: number) => formatMoney(m, cur, { whole: true });
  const t = mtd.totals;
  lines.push("", `MONTH SO FAR (${month.from} to ${month.to}) vs the same days last month, ${cur} clients only:`);
  lines.push(`- Ad spend ${money(t.current.spendMinor)} vs ${money(t.previous.spendMinor)}.`);
  lines.push(`- Results (each platform's own conversions or leads, not verified sales) ${Math.round(t.current.results)} vs ${Math.round(t.previous.results)}.`);
  if (mtd.otherCurrencyClients) lines.push(`- ${mtd.otherCurrencyClients} client(s) report in another currency and are left out of these totals.`);

  const s = summarize(clients.filter((c) => c.client.currency === cur));
  if (s.totalBudgetMinor > 0) {
    lines.push("", "BUDGETS (this month):", `- Budgeted ${money(s.totalBudgetMinor)}, spent ${money(s.actualToDateMinor)}, forecast month-end ${money(s.projectedMinor)} (forecast, not certain).`);
  }

  const ranked = rankAttention(clients, reasons);
  lines.push("", `CLIENTS NEEDING ATTENTION (${ranked.length}), most urgent first. Tier, reasons, month-end budget forecast, manager:`);
  for (const r of ranked.slice(0, 15)) {
    lines.push(`- ${r.name} [${r.tier}] ${r.reasons.map((x) => x.label).join("; ")}${r.varianceMinor !== null ? ` · forecast ${r.varianceMinor >= 0 ? "+" : "−"}${formatMoney(Math.abs(r.varianceMinor), r.currency, { whole: true })} vs budget` : ""}${r.manager ? ` · manager ${r.manager}` : ""}`);
  }
  if (ranked.length > 15) lines.push(`- …and ${ranked.length - 15} more with smaller issues.`);
  if (!ranked.length) lines.push("- None. Every client is clear.");

  const changes = briefingChanges(previous?.snapshot ?? null, snapshot);
  lines.push("", previous ? `CHANGES SINCE THE LAST BRIEFING (${previous.createdAt}):` : "CHANGES SINCE THE LAST BRIEFING: this is the first briefing, so there is nothing to compare with.");
  if (previous) {
    lines.push(`- Newly needing attention: ${changes.newly.length ? changes.newly.join(" | ") : "none"}`);
    lines.push(`- Got worse (watch → critical): ${changes.worse.length ? changes.worse.join(" | ") : "none"}`);
    lines.push(`- Now clear: ${changes.cleared.length ? changes.cleared.join(", ") : "none"}`);
  }
  return { data: lines.join("\n"), snapshot, forDate: today, clientCount: clients.length };
}

export interface RankedAttention {
  id: string;
  name: string;
  tier: "critical" | "watch";
  reasons: AttentionReason[];
  weight: number;
  manager: string | null;
  currency: string;
  /** Month-end forecast minus budget for the client's connected budget lines; null when none. */
  varianceMinor: number | null;
  /** Spent so far this month (connected lines); null when no budget. */
  budgetMinor: number | null;
}

/** Clients that need attention, Critical first, then by weight: the order of Home's action queue. */
export function rankAttention(clients: ClientPacing[], reasons: Map<string, AttentionReason[]>): RankedAttention[] {
  return clients
    .map((c) => {
      const why = reasons.get(c.client.id) ?? [];
      const t = c.connectedTotal;
      return {
        id: c.client.id,
        name: c.client.name,
        tier: attentionTier(why),
        reasons: why,
        weight: attentionWeight(why),
        manager: c.client.managerName,
        currency: c.client.currency,
        varianceMinor: t && t.phase === "ACTIVE" ? t.projectedVarianceMinor : null,
        budgetMinor: t ? t.budgetMinor : null,
      };
    })
    .filter((r): r is RankedAttention => r.tier !== null)
    .sort((a, b) => (a.tier === b.tier ? b.weight - a.weight : a.tier === "critical" ? -1 : 1) || a.name.localeCompare(b.name));
}

/** The person's latest briefing (any day), or null. */
export async function latestBriefing(user: SessionUser): Promise<BriefingView | null> {
  const row = await prisma.agencyBriefing.findFirst({ where: { agencyId: user.agencyId, userId: user.id }, orderBy: { createdAt: "desc" } });
  if (!row) return null;
  const c = row.content as unknown as StoredBriefing;
  if (!c?.briefing || !c?.snapshot) return null;
  return { ...c, createdAt: row.createdAt.toISOString(), forDate: row.forDate };
}

/** Writes a new briefing (one AI call) and stores it. Only called from the Brief me button. */
export async function writeBriefing(user: SessionUser, now = new Date()): Promise<BriefingView> {
  const { data, snapshot, forDate } = await briefingData(user, now);
  const briefing = await draftAgencyBriefing(data);
  const content: StoredBriefing = { briefing, snapshot };
  const row = await prisma.agencyBriefing.create({ data: { agencyId: user.agencyId, userId: user.id, forDate, content: content as never, model: AI_MODEL } });
  return { ...content, createdAt: row.createdAt.toISOString(), forDate };
}
