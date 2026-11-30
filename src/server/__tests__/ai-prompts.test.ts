// The AI's writing instructions: client-facing text is written in the agency's
// voice with length guidance; internal Insights stay direct. Checked on the
// prompt builders and on the requests the assistant actually sends (fake API).
import { afterEach, describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { CLIENT_VOICE, DATA_RULES, INTERNAL_VOICE, SUMMARY_LENGTH, clientEmailTask, execSummaryTask, reportSummaryTask, systemPrompt } from "../ai/prompts";
import { draftAgencyBriefing, draftClientEmail, draftExecutiveSummary, draftReportSummary, draftSiteAuditSummary, generateSuggestions, setAiClientForTests } from "../ai/assistant";
import { summaryOutline, wordCount } from "@/lib/exec-summary";

type Body = { system: unknown; messages: { content: string }[]; output_config?: { format?: { schema?: { properties?: Record<string, unknown>; required?: string[] } } } };

function fakeApi(reply: (body: Body) => unknown) {
  const calls: Body[] = [];
  setAiClientForTests(
    new Anthropic({
      apiKey: "test-key",
      maxRetries: 0,
      fetch: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Body;
        calls.push(body);
        const msg = { id: "m", type: "message", role: "assistant", model: "x", stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(reply(body)) }] };
        return new Response(JSON.stringify(msg), { status: 200, headers: { "content-type": "application/json" } });
      },
    }),
  );
  return calls;
}
afterEach(() => setAiClientForTests(null));

const system = (b: Body) => (typeof b.system === "string" ? b.system : JSON.stringify(b.system));

describe("writing instructions by audience", () => {
  it("gives client-facing text the agency's voice and internal text direct instructions", () => {
    const client = systemPrompt("client");
    const internal = systemPrompt("internal");
    // Same data rules for both.
    expect(client).toContain(DATA_RULES);
    expect(internal).toContain(DATA_RULES);
    expect(DATA_RULES).toMatch(/Never claim or imply that a change was made or that work is already done or under way/);
    // Client-facing: first-person plural, "We'll…" proposals, no instructions, never claims work done.
    expect(client).toContain(CLIENT_VOICE);
    expect(client).not.toContain(INTERNAL_VOICE);
    expect(client).toMatch(/first-person plural/);
    expect(client).toMatch(/each starting with "We'll"/);
    expect(client).toMatch(/We'll continue monitoring results as additional data becomes available/);
    for (const bad of ["Review the underperforming campaigns", "Consider reallocating the budget", "Investigate the decline", "Recheck the numbers next week", "Determine which conversions are most valuable"]) {
      expect(client).toContain(`"${bad}`); // listed as what NOT to write
    }
    expect(client).toMatch(/Propose, never claim/);
    expect(client).toMatch(/don't restate the headline figures/);
    // Internal: direct, for agency staff only.
    expect(internal).toContain(INTERNAL_VOICE);
    expect(internal).not.toContain(CLIENT_VOICE);
    expect(internal).toMatch(/never shown to clients/);
    expect(internal).toMatch(/"Review…", "Investigate…"/);
    expect(internal).not.toMatch(/first-person plural/);
  });

  it("asks the Performance Summary for the brief's lengths, a separate supporting analysis and 'We'll' next steps", () => {
    const task = execSummaryTask({ agencyName: "Northstar", channels: ["Google Ads", "Phone calls"] });
    expect(task).toContain("from Northstar to the business owner");
    expect(task).toMatch(/takeaway \(the opening executive summary\): at most 2 short sentences/);
    expect(task).toMatch(/happened \("What happened"\): 40 to 60 words/);
    expect(task).toMatch(/meaning \("What this means"\): 30 to 50 words/);
    expect(task).toMatch(/nextSteps \("What we're working on next"\): at most 3, .*starting with "We'll"/);
    expect(task).toMatch(/about 150 to 200 words or fewer/);
    expect(task).toMatch(/never say or imply that anything has been done or started/);
    expect(task).toMatch(/Don't repeat figures already given in "happened"|don't repeat figures already given in "happened"/);
    // Campaign detail goes to the supporting analysis, which keeps it all.
    expect(task).toMatch(/Detailed campaign-level analysis goes in "analysis" and "channels"/);
    expect(task).toMatch(/analysis \("Supporting analysis"/);
    expect(task).toContain('"Google Ads", "Phone calls"');
    // The internal recommendations are labelled internal and stay direct.
    expect(task).toMatch(/recommendations: the same points for the account manager only \(internal, never shown to the client\): at most 3 direct instructions/);
    expect(SUMMARY_LENGTH).toEqual({ takeawaySentences: 2, happened: [40, 60], meaning: [30, 50], steps: 3, total: [150, 200] });
  });

  it("writes other client communications in the agency's voice too", () => {
    expect(reportSummaryTask({ agencyName: "Northstar" })).toMatch(/in our voice.*starting with "We'll"/s);
    const email = clientEmailTask({ purpose: "Monthly performance update", notes: "", senderName: "Alex", agencyName: "Northstar", recipientName: null });
    expect(email).toMatch(/call them "What we're working on next" and write each as what we propose \("We'll…"\), never as done or under way/);
    expect(email).not.toContain("<NOTES>");
  });

  it("sends the client voice for summaries and emails, and the internal voice for Insights, briefings and audits", async () => {
    const calls = fakeApi((b) => {
      const task = b.messages[0].content;
      if (task.includes("Performance Summary")) return { takeaway: "T.", happened: "H.", meaning: "M.", recommendations: ["Review A."], nextSteps: ["We'll review A."], analysis: "" };
      if (task.includes("Draft an email")) return { subject: "S", body: "B" };
      if (task.includes("written summary that opens")) return { summary: "S" };
      if (task.includes("morning briefing")) return { headline: "H", changes: [], priorities: [], budgetRisk: "" };
      if (task.includes("technical SEO crawl")) return { overview: "O", fixes: [], regressions: [] };
      return { suggestions: [] };
    });
    const summary = await draftExecutiveSummary("x", { agencyName: "Northstar", days: 30 });
    await draftClientEmail("x", { purpose: "monthly_update", notes: "", senderName: "Alex", agencyName: "Northstar", recipientName: null });
    await draftReportSummary("x", { agencyName: "Northstar" });
    await generateSuggestions("x");
    await draftAgencyBriefing("x");
    await draftSiteAuditSummary("x");
    const [es, email, rs, sug, brief, audit] = calls;
    for (const b of [es, email, rs]) {
      expect(system(b)).toContain("first-person plural");
      expect(system(b)).not.toContain("never shown to clients");
    }
    for (const b of [sug, brief, audit]) {
      expect(system(b)).toContain("never shown to clients");
      expect(system(b)).not.toContain("first-person plural");
    }
    // The summary's structured output asks for the supporting analysis; an empty one is left out.
    const schema = es.output_config?.format?.schema;
    expect(Object.keys(schema?.properties ?? {})).toEqual(expect.arrayContaining(["takeaway", "happened", "meaning", "nextSteps", "recommendations", "analysis"]));
    expect(schema?.required).toContain("analysis");
    expect(summary).toEqual({ takeaway: "T.", happened: "H.", meaning: "M.", recommendations: ["Review A."], nextSteps: ["We'll review A."] });
    // Still one request per summary: no extra generation calls.
    expect(calls).toHaveLength(6);
  });
});

describe("length guidance", () => {
  // The brief's own example (s.8): illustrative only, never hard-coded in the app.
  const example = {
    takeaway: "Advertising costs decreased while clicks remained steady. Recorded conversions declined, although recent results are still being counted.",
    happened: "Google Ads spending decreased 19% to $1,772, while clicks remained steady at 9,947. The Value/Ingredients campaign continued generating cost-efficient conversions, while several other campaigns produced limited results.",
    meaning: "We're attracting traffic at a lower cost, but some campaigns need improvement to generate more meaningful results. The account is also projected to finish approximately $716 under budget.",
    recommendations: [],
    nextSteps: [
      "We'll review underperforming campaigns and evaluate opportunities to improve budget allocation.",
      "We'll review conversion tracking and values to better measure business outcomes.",
      "We'll monitor incoming conversion data before making further optimization decisions.",
    ],
  };

  it("matches the targets the instructions give", () => {
    const sentences = example.takeaway.split(/(?<=[.!?])\s+/).filter(Boolean);
    expect(sentences.length).toBeLessThanOrEqual(SUMMARY_LENGTH.takeawaySentences);
    // The ranges are targets; the brief's own example sits at or under them.
    expect(wordCount(example.happened)).toBeLessThanOrEqual(SUMMARY_LENGTH.happened[1]);
    expect(wordCount(example.meaning)).toBeLessThanOrEqual(SUMMARY_LENGTH.meaning[1]);
    expect(example.nextSteps.length).toBeLessThanOrEqual(SUMMARY_LENGTH.steps);
    const total = [example.takeaway, example.happened, example.meaning, ...example.nextSteps].reduce((n, t) => n + wordCount(t), 0);
    expect(total).toBeLessThanOrEqual(SUMMARY_LENGTH.total[1]);
    // Client copies list the steps, as written, under What We're Working On Next.
    const next = summaryOutline(example, true)[2];
    expect(next.title).toBe("What We're Working On Next");
    expect(next.items.every((x) => x.startsWith("We'll "))).toBe(true);
  });
});
