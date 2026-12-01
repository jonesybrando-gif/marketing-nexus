import { describe, expect, it, vi } from "vitest";

// Pure rendering: no database needed.
vi.mock("@/server/db", () => ({ prisma: {} }));
import { inflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { polishedOctoberReport } from "@/test/report-fixture";
import { renderReportPdf } from "../report-layout";
import type { ReportDocument } from "@/server/report-document";
import { metricInfo } from "@/lib/dashboards/metrics";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { DashboardData } from "@/lib/dashboards/widget-data";
import type { ExecSummary } from "@/server/exec-summary";

/** Text drawn into an uncompressed PDF (Helvetica writes it as hex strings inside TJ operators). */
function pdfStrings(buf: Buffer): string {
  const raw = buf.toString("latin1");
  const streams = [raw, ...[...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((m) => {
    try {
      return [inflateSync(Buffer.from(m[1], "latin1")).toString("latin1")];
    } catch {
      return [];
    }
  })];
  return streams.flatMap((s) => [...s.matchAll(/\[(.*?)\] TJ/g)].map((m) => [...m[1].matchAll(/<([0-9a-f]*)>/gi)].map((h) => Buffer.from(h[1], "hex").toString("latin1")).join(""))).join("\n");
}

const kpi = (id: string, key: string, value: number, previous: number, changePct: number, tone: "good" | "bad" | "neutral", verdict: "better" | "worse" | "same" | "neutral", y = 0, x = 0): [DashboardWidget, DashboardData[string]] => [
  { id, kind: "kpi", metrics: [key], x, y, w: 3, h: 2 },
  { kind: "kpi", metric: metricInfo(key)!, value, previous, changePct, tone, verdict, spark: [], hasComparison: true, vsLabel: "previous month" },
];

/** The Polished report as the page lays it out: a Meta Ads section (tiles + campaigns) and a Budgets section. */
function polishedDocument(view: "summary" | "detailed"): ReportDocument {
  const tiles = [
    kpi("w1", "ads.spend", 325_000, 356_500, -8.8, "neutral", "neutral", 0, 0),
    kpi("w2", "ads.conversions", 30, 28, 7.1, "good", "better", 0, 3),
    kpi("w3", "ads.costPerConversion", 10_833, 12_730, -14.9, "good", "better", 0, 6),
  ];
  const widgets: DashboardWidget[] = [...tiles.map(([w]) => w), { id: "w4", kind: "campaigns", x: 0, y: 2, w: 12, h: 6 }];
  const data: DashboardData = Object.fromEntries([...tiles.map(([w, d]) => [w.id, d]), ["w4", { kind: "campaigns" }], ["w5", { kind: "pacing" }]]);
  return {
    view,
    layout: {} as ReportDocument["layout"],
    linked: ["ads"],
    platforms: ["META_ADS"],
    data,
    headline: view === "summary" ? tiles.map(([w]) => w) : [],
    sections: [
      { id: "s1", type: "meta" as never, title: "Meta Ads", platform: undefined, widgets, line: "Ad spend $3,250 · Conversions 30 · Cost per conversion $108.33", empty: false, collapsed: false },
      { id: "s2", type: "pacing" as never, title: "Budgets", platform: undefined, widgets: [{ id: "w5", kind: "pacing", x: 0, y: 0, w: 12, h: 6 }], line: "Spent $3,250 of $3,300", empty: false, collapsed: false },
    ],
    pacingLine: "Spent $3,250 of $3,300",
  };
}

const summary: ExecSummary = {
  takeaway: "In November you spent $3,250 and got 30 results at about $108 each.",
  happened: "Brand Campaign Call only did best.",
  meaning: "Brand Campaign 2026 spent $301 without a conversion.",
  nextSteps: ["AI draft: pause Brand Campaign 2026"],
  recommendations: ["AI draft: pause Brand Campaign 2026"],
  source: "auto",
} as unknown as ExecSummary;

const brand = { name: "Catalyst Advisors", color: "#c2410c" };

describe("client report PDF drawn from the page's report document", () => {
  it("Detailed: the page's sections in order, with the page's labels, change wording and rounding", async () => {
    const rep = polishedOctoberReport({ pacing: true });
    rep.template.sections.executive = true;
    const buf = await renderReportPdf(rep, polishedDocument("detailed"), brand, { view: "detailed", internal: false, executiveSummary: summary, clientNextSteps: [], compress: false });
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, buf);
    const text = pdfStrings(buf);
    // The page's tile labels and short change wording, not the old PDF's "Spent / Results / so far".
    for (const s of ["Meta Ads", "Ad spend", "Conversions", "Cost per conversion", "$108.33", "-15% vs. previous month", "+7% vs. previous month", "Campaigns", "Budgets"]) expect(text).toContain(s);
    expect(text).not.toMatch(/% so far/);
    expect(text).not.toContain("Cost per result");
    // Things the page doesn't show are gone: the plain-words block with unapproved findings, the glossary, trends, history.
    for (const s of ["Needs your attention", "In plain words", "All figures", "Historical budget performance", "Notes"]) expect(text).not.toContain(s);
    // The campaign table has the page's default columns and per-campaign rounding.
    expect(text).toContain("Total (4 shown)");
    expect(text).not.toContain("Old campaign that never ran");
    // A client copy never prints the AI's draft next steps.
    expect(text).not.toContain("AI draft");
  });

  it("Summary: headline figures, the summary, then one line per section; no tables", async () => {
    const rep = polishedOctoberReport({ pacing: true });
    rep.template.sections.executive = true;
    const text = pdfStrings(await renderReportPdf(rep, polishedDocument("summary"), brand, { view: "summary", internal: false, executiveSummary: summary, clientNextSteps: ["We'll move budget toward Brand Campaign Call only."], compress: false }));
    for (const s of ["Ad spend", "$108.33", "Performance Summary", "We'll move budget toward Brand Campaign Call only.", "In this report", "Spent $3,250 of $3,300", "Ad spend $3,250 · Conversions 30 · Cost per conversion $108.33"]) expect(text).toContain(s);
    expect(text).not.toContain("Total (4 shown)");
  });

  it("internal copy marks draft next steps and says it isn't for the client", async () => {
    const rep = polishedOctoberReport();
    const text = pdfStrings(await renderReportPdf(rep, polishedDocument("detailed"), brand, { view: "detailed", internal: true, executiveSummary: summary, compress: false }));
    expect(text.toLowerCase()).toContain("not for the client");
    expect(text).toContain("AI draft: pause Brand Campaign 2026");
  });
});
