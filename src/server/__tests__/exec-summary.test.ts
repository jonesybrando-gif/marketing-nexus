// Executive summary caching and fallback, with a fake Anthropic API.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { PrismaClient, type Prisma } from "@prisma/client";
import { setAiClientForTests } from "../ai/assistant";
import { loadClientReport } from "../client-report";
import { clientFacingSummary, getExecutiveSummary, setSummaryApproval } from "../exec-summary";
import { saveTemplate } from "../report-templates";
import { DEFAULT_TEMPLATE } from "@/lib/report-template";
import { addDays, eachDay, isoToDate, todayInTimeZone } from "@/lib/pacing/dates";

const hasDb = !!process.env.DATABASE_URL;
const prisma = new PrismaClient();
const SLUG = "exec-summary-test";
let clientId = "";
let agencyId = "";
let calls = 0;
let fail = false;
const AI_REPLY = { takeaway: "AI wrote this.", happened: "Leads rose.", meaning: "Search works.", recommendations: ["1. Move budget to Search.", "2. b", "3. c", "4. d"], nextSteps: ["- We'll move budget to Search."], analysis: " Search brought 12 of 20 leads. " };

describe.skipIf(!hasDb)("executive summary (database)", () => {
  beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY ??= "test-key";
    setAiClientForTests(
      new Anthropic({
        apiKey: "test-key",
        maxRetries: 0,
        fetch: async () => {
          calls++;
          if (fail) return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "down" } }), { status: 500 });
          const msg = { id: "m", type: "message", role: "assistant", model: "x", stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(AI_REPLY) }] };
          return new Response(JSON.stringify(msg), { status: 200, headers: { "content-type": "application/json" } });
        },
      }),
    );
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    agencyId = (await prisma.agency.create({ data: { name: "Exec", slug: SLUG } })).id;
    clientId = (await prisma.client.create({ data: { agencyId, name: "Exec Client", timezone: "UTC" } })).id;
    const acct = await prisma.adAccount.create({ data: { clientId, platform: "GOOGLE_ADS", externalId: "1", name: "A", currency: "USD", isDemo: true } });
    const today = todayInTimeZone("UTC");
    await prisma.dailyPerformance.createMany({ data: eachDay(addDays(today, -60), addDays(today, -1)).map((d) => ({ accountId: acct.id, date: isoToDate(d), currency: "USD", costMinor: 10000n, impressions: 100n, clicks: 5n, conversions: 1, conversionValueMinor: 0n, isDemo: true })) });
  });
  afterAll(async () => {
    setAiClientForTests(null);
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    await prisma.$disconnect();
  });

  it("writes once per range, then serves the cached text", async () => {
    calls = 0;
    const rep = await loadClientReport(clientId, { range: "last_7", compare: "previous_period" });
    expect(await getExecutiveSummary(rep, { generate: false })).toMatchObject({ source: "auto" });
    expect(calls).toBe(0);
    const [a, b] = await Promise.all([getExecutiveSummary(rep, { generate: true }), getExecutiveSummary(rep, { generate: true })]);
    // List markers the model adds are stripped.
    // List markers the model adds are stripped, and there are never more than three steps.
    expect(a).toEqual({ takeaway: "AI wrote this.", happened: "Leads rose.", meaning: "Search works.", recommendations: ["Move budget to Search.", "b", "c"], nextSteps: ["We'll move budget to Search."], analysis: "Search brought 12 of 20 leads.", source: "ai" });
    expect(b.takeaway).toBe("AI wrote this.");
    expect(calls).toBe(1); // concurrent viewers share one request
    expect(await getExecutiveSummary(rep, { generate: true })).toMatchObject({ ...a, approved: false }); // served from the cache
    expect(calls).toBe(1);
    // A different comparison is a different summary.
    await getExecutiveSummary(await loadClientReport(clientId, { range: "last_7", compare: "none" }), { generate: true });
    expect(calls).toBe(2);
    // Older than a day: written again.
    const later = new Date(Date.now() + 25 * 3600_000);
    await getExecutiveSummary(rep, { generate: true, now: later });
    expect(calls).toBe(3);
  });
  it("shows clients AI-written text only after the agency approves it", async () => {
    const rep = await loadClientReport(clientId, { range: "last_month", compare: "previous_period" });
    const agency = await getExecutiveSummary(rep, { generate: true });
    expect(agency.source).toBe("ai");
    // Not approved yet: clients get the summary built from the figures, and no AI call is made for them.
    const before = calls;
    expect(await clientFacingSummary(rep)).toMatchObject({ source: "auto" });
    expect(calls).toBe(before);
    const saved = await getExecutiveSummary(rep, { generate: false });
    expect(saved).toMatchObject({ source: "ai", approved: false });
    const user = await prisma.user.create({ data: { agencyId, email: `approver-${Date.now()}@example.test`, name: "Approver", role: "AGENCY_ADMIN", passwordHash: "x" } });
    expect(await setSummaryApproval(clientId, saved.insightId!, user.id, true)).toBe(true);
    expect(await clientFacingSummary(rep)).toMatchObject({ source: "ai", takeaway: "AI wrote this." });
    // Still approved after the day-long cache has expired (a past month keeps its approved wording).
    expect(await getExecutiveSummary(rep, { generate: false })).toMatchObject({ approved: true });
    // Withdrawn: back to the automatic summary.
    await setSummaryApproval(clientId, saved.insightId!, user.id, false);
    expect(await clientFacingSummary(rep)).toMatchObject({ source: "auto" });
    // Another client's id can't be approved through this client.
    expect(await setSummaryApproval("someone-else", saved.insightId!, user.id, true)).toBe(false);
  });
  it("keeps showing clients the approved summary when a newer draft exists, and never the draft", async () => {
    const rep = await loadClientReport(clientId, { range: "last_90", compare: "none" });
    const user = await prisma.user.create({ data: { agencyId, email: `approver2-${Date.now()}@example.test`, name: "Approver", role: "AGENCY_ADMIN", passwordHash: "x" } });
    const row = (content: Record<string, unknown>, at: Date) =>
      prisma.aiInsight.create({ data: { clientId, kind: "exec_summary", model: "test", rangeFrom: rep.range.from, rangeTo: rep.range.to, createdById: user.id, createdAt: at, content: content as Prisma.InputJsonValue } });
    const body = (takeaway: string) => ({ takeaway, happened: "H.", meaning: "M.", recommendations: [], nextSteps: [] });
    const now = Date.now();
    await row({ v: 5, compare: "none", origin: "ai", summary: body("Approved wording."), approvedAt: new Date(now - 60_000).toISOString(), approvedById: user.id }, new Date(now - 120_000));
    await row({ v: 5, compare: "none", origin: "ai", summary: body("Newer draft.") }, new Date(now));
    const shown = await clientFacingSummary(rep);
    expect(shown.takeaway).toBe("Approved wording.");
    expect(shown.source).toBe("ai");
  });

  it("reads summaries saved before and after the supporting analysis, and never rewrites approved ones", async () => {
    const rep = await loadClientReport(clientId, { range: "custom", from: "2026-01-01", to: "2026-01-31", compare: "none" });
    const user = await prisma.user.create({ data: { agencyId, email: `approver3-${Date.now()}@example.test`, name: "Approver", role: "AGENCY_ADMIN", passwordHash: "x" } });
    const now = Date.now();
    // Saved before this change: no "analysis". Approved, so clients read it exactly as approved.
    const old = { v: 5, compare: "none", origin: "ai", summary: { takeaway: "Old wording.", happened: "H.", channels: [{ channel: "Google Ads", update: "G." }], meaning: "M.", recommendations: ["Review X."], nextSteps: ["We'll look at X."] }, approvedAt: new Date(now - 60_000).toISOString(), approvedById: user.id };
    const oldRow = await prisma.aiInsight.create({ data: { clientId, kind: "exec_summary", model: "test", rangeFrom: rep.range.from, rangeTo: rep.range.to, createdById: user.id, createdAt: new Date(now - 120_000), content: old as Prisma.InputJsonValue } });
    const shown = await clientFacingSummary(rep);
    expect(shown).toMatchObject({ takeaway: "Old wording.", channels: [{ channel: "Google Ads", update: "G." }], nextSteps: ["We'll look at X."] });
    expect(shown).not.toHaveProperty("analysis");
    // Reading it changes nothing: approved summaries are never rewritten, and no AI call is made.
    calls = 0;
    await getExecutiveSummary(rep, { generate: false });
    expect(calls).toBe(0);
    expect((await prisma.aiInsight.findUniqueOrThrow({ where: { id: oldRow.id } })).content).toEqual(old);
    // The new shape: the supporting analysis is read back (and capped), alongside everything else.
    const fresh = { ...old, summary: { ...old.summary, takeaway: "New wording.", analysis: "Campaign detail.\n\nMore detail." }, approvedAt: new Date(now).toISOString() };
    await prisma.aiInsight.create({ data: { clientId, kind: "exec_summary", model: "test", rangeFrom: rep.range.from, rangeTo: rep.range.to, createdById: user.id, createdAt: new Date(now), content: fresh as Prisma.InputJsonValue } });
    expect(await clientFacingSummary(rep)).toMatchObject({ takeaway: "New wording.", analysis: "Campaign detail.\n\nMore detail." });
    // A non-string analysis (corrupt or future shape) is ignored rather than breaking the summary.
    await prisma.aiInsight.create({ data: { clientId, kind: "exec_summary", model: "test", rangeFrom: rep.range.from, rangeTo: rep.range.to, createdById: user.id, createdAt: new Date(now + 1000), content: { ...fresh, summary: { ...fresh.summary, takeaway: "Odd.", analysis: 42 } } as Prisma.InputJsonValue } });
    const odd = await clientFacingSummary(rep);
    expect(odd.takeaway).toBe("Odd.");
    expect(odd).not.toHaveProperty("analysis");
  });

  it("rewrites an AI summary when a data source is linked or finishes importing, keeping edited text", async () => {
    const rep = await loadClientReport(clientId, { range: "last_30", compare: "none" });
    calls = 0;
    await getExecutiveSummary(rep, { generate: true });
    await getExecutiveSummary(rep, { generate: true });
    expect(calls).toBe(1); // cached while nothing changes

    // GA4 linked after the summary was written, its first import still running: written again.
    const ga4 = await prisma.dataAsset.create({ data: { clientId, kind: "GA4_PROPERTY", externalId: "517982070", name: "GA4" } });
    await getExecutiveSummary(rep, { generate: true });
    expect(calls).toBe(2);
    await getExecutiveSummary(rep, { generate: true });
    expect(calls).toBe(2);

    // The import finishes (data now covers the period): written again, once.
    await prisma.dataAsset.update({ where: { id: ga4.id }, data: { dataCompleteThrough: isoToDate(rep.range.to) } });
    await getExecutiveSummary(rep, { generate: true });
    expect(calls).toBe(3);
    const row = await prisma.aiInsight.findFirstOrThrow({ where: { clientId, kind: "exec_summary", rangeFrom: rep.range.from, rangeTo: rep.range.to }, orderBy: { createdAt: "desc" } });
    expect((row.content as { sources?: string }).sources).toBe("GA4_PROPERTY:ready");

    // A summary saved before sources were recorded is written again (fixes summaries already cached in production).
    const legacy = { ...(row.content as object) } as Record<string, unknown>;
    delete legacy.sources;
    await prisma.aiInsight.update({ where: { id: row.id }, data: { content: legacy as Prisma.InputJsonValue } });
    await getExecutiveSummary(rep, { generate: true });
    expect(calls).toBe(4);

    // Text a person edited is kept even when the sources change.
    const latest = await prisma.aiInsight.findFirstOrThrow({ where: { clientId, kind: "exec_summary", rangeFrom: rep.range.from, rangeTo: rep.range.to }, orderBy: { createdAt: "desc" } });
    await prisma.aiInsight.update({ where: { id: latest.id }, data: { content: { ...(latest.content as object), editedAt: new Date().toISOString(), summary: { ...((latest.content as { summary: object }).summary), takeaway: "Edited by hand." } } } });
    await prisma.dataAsset.create({ data: { clientId, kind: "GSC_SITE", externalId: "sc-domain:galaxyparties.biz", name: "GSC" } });
    expect(await getExecutiveSummary(rep, { generate: true })).toMatchObject({ takeaway: "Edited by hand." });
    expect(calls).toBe(4);
    await prisma.dataAsset.deleteMany({ where: { clientId } });
  });

  it("falls back to the automatic summary when the AI fails or the layout says so", async () => {
    fail = true;
    const rep = await loadClientReport(clientId, { range: "last_30" });
    const s = await getExecutiveSummary(rep, { generate: true });
    expect(s.source).toBe("auto");
    expect(s.happened).toContain("Exec Client's ads were shown");
    expect(s.recommendations.length).toBeGreaterThan(0);
    fail = false;
    await saveTemplate(agencyId, clientId, { ...DEFAULT_TEMPLATE, executiveAi: false });
    calls = 0;
    const manual = await getExecutiveSummary(await loadClientReport(clientId, { range: "last_90" }), { generate: true });
    expect(manual.source).toBe("auto");
    expect(calls).toBe(0);
  });
});
