import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { AI_UNAVAILABLE, AI_UNAVAILABLE_DETAIL } from "@/lib/ai-status";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { clientEmailTask, execSummaryTask, reportSummaryTask, systemPrompt, type Audience } from "./prompts";

// The AI assistant drafts text from report data. It never acts on ad
// platforms; everything it writes is shown to a person to review first.

export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export function aiConfigured(): boolean {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
export function setAiClientForTests(c: Anthropic | null) {
  client = c;
}
function getClient(): Anthropic {
  return (client ??= new Anthropic());
}

/** An error whose message is safe and useful to show in the UI. */
/**
 * An AI failure with a message that is safe to show anyone. `detail` holds the
 * technical reason (missing or rejected key) for the server log; the screen
 * says only "AI insights are currently unavailable."
 */
export class AiError extends Error {
  readonly detail?: string;
  constructor(message: string, detail?: string) {
    super(message);
    this.detail = detail;
  }
}

const unavailable = (detail: string) => new AiError(AI_UNAVAILABLE, detail);

/** Maps SDK errors to messages that are safe to show in the UI. */
function toAiError(e: unknown): unknown {
  if (e instanceof Anthropic.AuthenticationError) return unavailable("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
  if (e instanceof Anthropic.PermissionDeniedError) return unavailable("The Anthropic API key doesn't have access to this model.");
  if (e instanceof Anthropic.RateLimitError) return new AiError("The AI service is busy or the usage limit was reached. Try again in a minute.");
  if (e instanceof Anthropic.APIConnectionError) return new AiError("Couldn't reach the AI service. Check the server's network access.");
  if (e instanceof Anthropic.APIError) return new AiError(`The AI service returned an error (${e.status ?? "unknown"}). Try again.`);
  // The SDK throws while parsing when the JSON is incomplete (e.g. the reply hit max_tokens).
  if (e instanceof Anthropic.AnthropicError) return new AiError("The AI response was cut off or couldn't be read. Try again.");
  return e;
}

/**
 * One structured AI call. `audience` picks the writing instructions: "client" for
 * text a client may read once the agency approves it, "internal" for staff.
 */
async function generate<T extends z.ZodType>(schema: T, task: string, data: string, audience: Audience, effort: "low" | "medium" | "high" = "medium"): Promise<z.infer<T>> {
  if (!aiConfigured() && !client) throw unavailable(AI_UNAVAILABLE_DETAIL);
  let res;
  try {
    res = await getClient().beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: systemPrompt(audience),
      output_config: { effort, format: betaZodOutputFormat(schema) },
      messages: [{ role: "user", content: `<DATA>\n${data}\n</DATA>\n\n${task}` }],
    });
  } catch (e) {
    throw toAiError(e);
  }
  if (res.stop_reason === "refusal") throw new AiError("The AI declined this request. Try rewording your notes.");
  if (res.stop_reason === "max_tokens") throw new AiError("The AI response was cut off. Try again with shorter notes.");
  if (!res.parsed_output) throw new AiError("The AI response couldn't be read. Try again.");
  return res.parsed_output;
}

// --- Suggestions ------------------------------------------------------------

export const SuggestionsSchema = z.object({
  suggestions: z.array(
    z.object({
      title: z.string().describe("Short imperative, e.g. 'Shift budget from X to Y'"),
      priority: z.enum(["high", "medium", "low"]),
      category: z.enum(["budget", "performance", "tracking", "data"]),
      observation: z.string().describe("One or two sentences: what the data shows, as fact, with its figures. No causes and no advice here"),
      whyItMatters: z.string().describe("One sentence: what this means for the client's results or budget"),
      evidence: z.string().describe("The specific figures from the data that support this, separated by semicolons, each saying which source it comes from"),
      explanations: z.array(z.string()).describe("Zero to three possible explanations, each one short sentence using 'may'. Never stated as fact; empty when the data gives no hint"),
      detail: z.string().describe("One or two sentences: the recommended next action for a person at the agency to take"),
      impact: z
        .string()
        .nullable()
        .describe("Expected impact only when the data supports a reasonable estimate, as a range with its assumption (e.g. 'about 4–5 more leads this month if spent at the current cost per lead'); null when it can't be estimated. Never a promise."),
      sources: z.array(z.string()).describe("The data sources this rests on, named as in the data, e.g. 'Google Ads', 'Google Analytics', 'Search Console', 'CallRail', 'Budget pacing'"),
      limitations: z.array(z.string()).describe("Zero to three short sentences on what the data can't show here: sources not connected, stale or estimated figures, too little data, conversions that are platform-reported rather than verified sales or qualified leads"),
    }),
  ),
});
export type Suggestions = z.infer<typeof SuggestionsSchema>;

/**
 * Reads stored suggestions, including ones saved before `impact` and before
 * the evidence-card fields (observation, whyItMatters, explanations, sources,
 * limitations) existed. Old rows render from title, detail and evidence.
 */
const stored = SuggestionsSchema.shape.suggestions.element;
export const StoredSuggestionsSchema = z.object({
  suggestions: z.array(
    stored.extend({
      impact: z.string().nullable().optional(),
      observation: z.string().optional(),
      whyItMatters: z.string().optional(),
      explanations: z.array(z.string()).optional(),
      sources: z.array(z.string()).optional(),
      limitations: z.array(z.string()).optional(),
    }),
  ),
});
export type StoredSuggestion = z.infer<typeof StoredSuggestionsSchema>["suggestions"][number];

export async function generateSuggestions(data: string): Promise<Suggestions> {
  const out = await generate(
    SuggestionsSchema,
    `Review this client's advertising data and give the account manager up to 6 proactive, specific recommendations, most important first.
Look for: budget pacing risks and how much to change daily spend; campaigns or platforms whose cost per result is clearly worse or better than the rest; meaningful changes against the comparison period; tracking gaps (spend with no conversions or leads); stale or estimated data that limits conclusions.
When website, organic search or keyword ranking data is present, also look across channels: organic clicks or rankings falling where paid search could cover the gap (or the reverse), paid traffic rising while website goals fall (a possible landing page or tracking issue), and keywords that moved in or out of the top 10.
Each recommendation is an evidence card that keeps facts, possibilities and advice apart:
- "observation": only what the data shows, with figures. "whyItMatters": the consequence for the client.
- "evidence": the figures it rests on, quoted exactly, separated by semicolons.
- "explanations": possible causes, each with "may"; never a cause the data doesn't show.
- "detail": the next action for a person to take. Never say or imply anything has already been changed in an ad account.
- "impact": only when the figures support an estimate (for example unspent budget at the current cost per result), as a range with the assumption; otherwise null.
- "sources": which data each card uses. "limitations": what the data can't tell here. Name any source the data says is not connected when it would change the conclusion, flag stale or estimated figures and small samples, and when a card rests on ad conversions, note that they are platform-reported, not verified sales or qualified leads.
Skip anything the data doesn't support. If nothing needs attention, return one low-priority suggestion saying so.`,
    data,
    "internal",
    "high",
  );
  return { suggestions: out.suggestions.slice(0, 6) };
}

// --- Report summary ---------------------------------------------------------

const SummarySchema = z.object({ summary: z.string() });

export async function draftReportSummary(data: string, opts: { agencyName: string }): Promise<string> {
  const out = await generate(SummarySchema, reportSummaryTask(opts), data, "client");
  return out.summary.trim();
}

// --- Executive summary ------------------------------------------------------

export const ExecSummarySchema = z.object({
  takeaway: z.string().describe("The opening executive summary: at most two short sentences with the most important point"),
  happened: z.string().describe("What happened: 40 to 60 words, overall"),
  channels: z.array(z.object({ channel: z.string(), update: z.string() })).optional().describe("By channel (supporting analysis): one short update per listed traffic source, in the listed order, named exactly as listed"),
  meaning: z.string().describe("What this means: 30 to 50 words, plain English, in the agency's voice"),
  recommendations: z.array(z.string()).describe("Internal, for the account manager only: at most three direct actions with their evidence, most important first"),
  nextSteps: z.array(z.string()).describe("What we're working on next, for the client: at most three proposals in the agency's voice, each starting \"We'll\"; never claims work is done"),
  analysis: z.string().describe("Supporting analysis: 60 to 180 words of campaign-level detail and data limitations, in short paragraphs"),
});
/** What the AI returns; `analysis` and `channels` are left out when empty. */
export type ExecSummaryDraft = Omit<z.infer<typeof ExecSummarySchema>, "analysis"> & { analysis?: string };

/**
 * The report's Performance Summary, written as the agency to its client: a
 * short opening, What happened, What this means and What we're working on
 * next, plus the supporting analysis (campaign detail, shown on request) and
 * the internal recommendations (agency only). One call, as before.
 */
export async function draftExecutiveSummary(data: string, opts: { agencyName: string; days: number; channels?: string[] }): Promise<ExecSummaryDraft> {
  const channels = opts.channels ?? [];
  const out = await generate(ExecSummarySchema, execSummaryTask({ agencyName: opts.agencyName, channels }), data, "client", "medium");
  const clean = (xs: string[]) => xs.map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean).slice(0, 3);
  // Keep only the listed channels, in the listed order.
  const byName = new Map((out.channels ?? []).map((c) => [c.channel.trim().toLowerCase(), c.update.trim()]));
  const channelUpdates = channels.map((c) => ({ channel: c, update: byName.get(c.toLowerCase()) ?? "" })).filter((c) => c.update);
  const analysis = (out.analysis ?? "").trim();
  // No channel updates or analysis: leave them out, as a summary read back from the cache does, so both look the same.
  return {
    takeaway: out.takeaway.trim(),
    happened: out.happened.trim(),
    ...(channelUpdates.length ? { channels: channelUpdates } : {}),
    meaning: out.meaning.trim(),
    recommendations: clean(out.recommendations),
    nextSteps: clean(out.nextSteps ?? []),
    ...(analysis ? { analysis } : {}),
  };
}

// --- Agency briefing (Home "Brief me") ---------------------------------------

export const AgencyBriefingSchema = z.object({
  headline: z.string().describe("One sentence: the single most important thing for the agency today"),
  changes: z.array(z.string()).describe("What changed since the last briefing, at most three items; empty when there is no earlier briefing or nothing changed"),
  priorities: z
    .array(z.object({ client: z.string().describe("Client name exactly as in the data"), action: z.string().describe("What to do, one short sentence"), why: z.string().describe("The evidence from the data, one short sentence") }))
    .describe("Today's priorities, most urgent first, at most five"),
  budgetRisk: z.string().describe("One or two sentences on the biggest budget risks this month, or an empty string when there are none"),
});
export type AgencyBriefingDraft = z.infer<typeof AgencyBriefingSchema>;

/**
 * Home's agency briefing for an owner or account manager starting the day: what
 * changed, who needs attention, budget risks and priorities. Only the figures and
 * reasons in the data; never claims anything was done.
 */
export async function draftAgencyBriefing(data: string): Promise<AgencyBriefingDraft> {
  const out = await generate(
    AgencyBriefingSchema,
    `Write a short morning briefing for the person running this agency's client accounts. They have five minutes. It is internal (never shown to clients), so client names and marketing terms like "cost per result" are fine, but keep it plain and specific.

headline: one sentence with the most important thing today (for example "Three clients have stopped spending and Bucy Law is forecast $1,200 over budget.").
changes: up to three items from "CHANGES SINCE THE LAST BRIEFING" (newly needing attention, got worse, now clear). Empty list if it is the first briefing or nothing changed. Don't invent changes.
priorities: up to five, most urgent first, taken from "CLIENTS NEEDING ATTENTION". Critical before watch. Each has the client name exactly as written, one action a person can take today (reconnect the account, check why spend stopped, review the budget, check conversion tracking…), and the evidence from the data. Don't list a client twice.
budgetRisk: the biggest month-end over- or under-spend risks with their forecast amounts, as forecasts (not certain), or an empty string if none.

Use only what is in the data. Results are each platform's own conversion counts, not verified sales or leads. If the data says demo data, say so in the headline. No greetings, no sign-off, plain text without bullets or numbering inside items.`,
    data,
    "internal",
    "low",
  );
  const clean = (x: string) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim();
  return {
    headline: out.headline.trim(),
    changes: out.changes.map(clean).filter(Boolean).slice(0, 3),
    priorities: out.priorities.map((p) => ({ client: p.client.trim(), action: clean(p.action), why: p.why.trim() })).filter((p) => p.client && p.action).slice(0, 5),
    budgetRisk: out.budgetRisk.trim(),
  };
}

// --- Client email -----------------------------------------------------------

export const EMAIL_PURPOSES = {
  monthly_update: "Monthly performance update",
  pacing_update: "Budget update",
  results_highlight: "Highlight a strong result",
  custom: "Something else (describe in notes)",
} as const;
export type EmailPurpose = keyof typeof EMAIL_PURPOSES;

const EmailSchema = z.object({ subject: z.string(), body: z.string() });
export type EmailDraft = z.infer<typeof EmailSchema>;

export async function draftClientEmail(
  data: string,
  opts: { purpose: EmailPurpose; notes: string; senderName: string; agencyName: string; recipientName: string | null },
): Promise<EmailDraft> {
  const out = await generate(EmailSchema, clientEmailTask({ ...opts, purpose: EMAIL_PURPOSES[opts.purpose] }), data, "client");
  return { subject: out.subject.trim().slice(0, 200), body: out.body.trim() };
}

// --- Questions --------------------------------------------------------------

export interface QaTurn {
  question: string;
  answer: string;
}

/**
 * Answers a specific question about one client's advertising. Claude gets the
 * report data up front and can call `tools` (read-only lookups such as ads,
 * headlines, keywords and search terms) when the question needs more detail.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tools of any input shape
export async function answerQuestion(data: string, question: string, history: QaTurn[], tools: BetaRunnableTool<any>[], opts: { periodLabel: string }): Promise<string> {
  if (!aiConfigured() && !client) throw unavailable(AI_UNAVAILABLE_DETAIL);
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  // Earlier questions in this session, so follow-ups ("and for Meta?") make sense.
  for (const t of history.slice(-4)) {
    messages.push({ role: "user", content: t.question }, { role: "assistant", content: t.answer });
  }
  messages.push({ role: "user", content: question });
  let final;
  try {
    final = await getClient().beta.messages.toolRunner({
      model: AI_MODEL,
      max_tokens: 16000,
      max_iterations: 8,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: systemPrompt("internal") },
        {
          type: "text",
          text: `You answer an account manager's specific questions about one client's advertising for ${opts.periodLabel}.
The report data is below. When a question needs detail below campaign level (ads, headlines and descriptions, keywords, search terms), call get_detail; it reads live, read-only data from the ad platforms for the same dates. Call it only for the kinds you need.
Answer the question directly first, then give the supporting figures, then 1 to 4 specific, actionable recommendations when they follow from the data (for example which headlines to keep, test or replace, which keywords to pause or bid up, which search terms to add as negatives or as keywords).
Rank "top performing" by results (conversions or leads) and cost per result, not by clicks alone, and say what you ranked by. Flag small samples (few impressions or clicks) instead of drawing conclusions from them.
Keep it under 300 words unless the question asks for a full list. Use short paragraphs and simple "- " bullet lists; no tables, headings or bold.

<DATA>
${data}
</DATA>`,
          cache_control: { type: "ephemeral" },
        },
      ],
      output_config: { effort: "medium" },
      tools,
      messages,
    });
  } catch (e) {
    throw toAiError(e);
  }
  if (final.stop_reason === "refusal") throw new AiError("The AI declined this question. Try rewording it.");
  if (final.stop_reason === "max_tokens") throw new AiError("The answer was cut off. Try a narrower question.");
  const text = final.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
  if (!text) throw new AiError("The AI didn't produce an answer. Try rewording the question.");
  return text;
}

// --- Site audit summary -------------------------------------------------------

export const SiteAuditSummarySchema = z.object({
  overview: z.string().describe("2 to 3 sentences: the health score and what changed since the previous crawl, in plain English"),
  fixes: z.array(z.object({
    title: z.string().describe("Short imperative, e.g. 'Fix the 12 pages that return errors'"),
    why: z.string().describe("One or two sentences: why it matters for visitors or Google, citing the counts from the data"),
  })).describe("The 3 to 5 highest-impact fixes, most important first"),
  regressions: z.array(z.string()).describe("Problems that are new or got worse since the previous crawl, one short sentence each; empty when none or on a first crawl"),
});
export type SiteAuditSummary = z.infer<typeof SiteAuditSummarySchema>;

/** Plain-language summary of a completed site audit for the account manager and the client report. */
export async function draftSiteAuditSummary(data: string): Promise<SiteAuditSummary> {
  const out = await generate(
    SiteAuditSummarySchema,
    `This DATA block is a technical SEO crawl of the client's website (not advertising data). Write a short summary for the client report.
In "overview", give the health score (0–100, ours) and, when there was a previous crawl, how it changed and the main reason in the issue counts.
In "fixes", pick the 3 to 5 fixes that would help most: errors before warnings, issues on many pages before issues on few, and anything that stops Google reading pages first. Use the issue's own fix guidance from the data, in plain English, with the page counts. No jargon: say "pages Google can't open" rather than "4xx".
In "regressions", list issues marked new or worse; leave it empty on a first crawl or when nothing got worse.
Never claim anything has been fixed except issues the data marks as fixed.`,
    data,
    "internal",
    "medium",
  );
  return { overview: out.overview.trim(), fixes: out.fixes.slice(0, 5), regressions: out.regressions.slice(0, 6) };
}
