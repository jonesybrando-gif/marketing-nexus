import "server-only";
import type { ClientReport } from "../client-report";
import type { ExecSummary } from "../exec-summary";
import type { ReportDocument } from "../report-document";
import { drawClientHeader, drawBand } from "./client-dashboard";
import { drawPacingChart } from "./reports";
import { C, contentWidth, decoratePages, ensureSpace, fetchLogo, newDoc, paragraph, pdfText, sectionTitle, table, tiles, toBuffer, type Brand, type Column, type Doc, type Tile } from "./primitives";
import { rangeLabel } from "@/lib/date-ranges";
import { formatDate } from "@/lib/time";
import { formatMoney, formatMoneyCompact, formatNumber } from "@/lib/money";
import { formatKpi, KPI_BY_KEY, type KpiKey } from "@/lib/kpis";
import { emptyTotals } from "@/lib/metrics";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { displayCampaignName } from "@/lib/campaign-name";
import { pacingHeadline } from "@/lib/at-a-glance";
import { displayPacingStatus } from "@/lib/pacing/display-status";
import { SUMMARY_TITLES, summaryOutline, supportingAnalysis } from "@/lib/exec-summary";
import { shortChangeWords } from "@/lib/change";
import { formatMetric, type MetricInfo } from "@/lib/dashboards/metrics";
import { sortByPosition } from "@/lib/dashboards/layout";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { DashboardData, WidgetData } from "@/lib/dashboards/widget-data";
import { campaignRows, type ReportCampaignRow } from "@/lib/report-campaigns";
import type { ReportView } from "@/lib/report-view";

// The client report on paper, drawn from the same ReportDocument as the page
// (src/server/report-document.ts): the client's saved sections in their saved
// order, each widget with the page's own labels, change wording and rounding.
// Nothing here works out a figure the page doesn't show.

const TONE_INK = { good: C.good, bad: C.critical, neutral: C.text2 } as const;

type Kpi = Extract<WidgetData, { kind: "kpi" }>;

export interface ReportPdfOptions {
  view: ReportView;
  /** Staff copy with the AI's recommendations and draft next steps, marked as not for the client. */
  internal: boolean;
  executiveSummary?: ExecSummary;
  /** Client copies: the agency-approved next steps only. */
  clientNextSteps?: string[];
  /** Client-visible dashboards that follow the report on the page. */
  extraSections?: { title: string; widgets: DashboardWidget[]; data: DashboardData }[];
  generatedAt?: Date;
  compress?: boolean;
}

export async function renderReportPdf(rep: ClientReport, document: ReportDocument, brand: Brand, opts: ReportPdfOptions): Promise<Buffer> {
  const { client, range, cmpRange, preset, template } = rep;
  const c = client.currency;
  const doc = newDoc({ title: `${client.name} · ${template.title}`, author: brand.name, compress: opts.compress });
  const isDemo = client.accounts.some((a) => a.isDemo);

  // Same header as the client's page: logo, report title, name, period and comparison.
  drawClientHeader(doc, {
    name: client.name,
    logo: await fetchLogo(client.logoUrl),
    kicker: opts.internal ? `${template.title} · internal copy, not for the client` : template.title,
    period: `${rangeLabel(preset, range)}: ${formatDate(range.from)} - ${formatDate(range.to, { month: "short", day: "numeric", year: "numeric" })}` + (cmpRange ? ` · compared with ${formatDate(cmpRange.from)} - ${formatDate(cmpRange.to, { month: "short", day: "numeric", year: "numeric" })}` : ""),
    demo: isDemo,
  });

  const summaryView = opts.view === "summary";
  // Summary view: the headline figures come first, then what they mean.
  if (summaryView && document.headline.length) drawKpiRow(doc, document.headline, document.data, c);

  // The Performance Summary, as the page shows it (clients see it only when it's switched on for them).
  if ((opts.internal || template.sections.executive) && opts.executiveSummary) drawPerformanceSummary(doc, opts.executiveSummary, { internal: opts.internal, clientNextSteps: opts.clientNextSteps });

  const sections = [
    ...document.sections.map((s) => ({ title: s.title, widgets: s.widgets, data: document.data, line: s.line, empty: s.empty ? s.reason : undefined, platform: s.platform, isPacing: s.type === "pacing" })),
    ...(opts.extraSections ?? []).map((x) => ({ title: x.title, widgets: x.widgets, data: x.data, line: "", empty: undefined, platform: undefined, isPacing: false })),
  ];

  if (summaryView) {
    // Each section as its one line, exactly as on the page's Summary view.
    if (sections.length) {
      sectionTitle(doc, "In this report");
      table(
        doc,
        [{ header: "Section", width: 0.32 }, { header: "", width: 0.68 }],
        sections.map((s) => [s.title, s.empty ?? (s.line || "See the detailed report")]),
        { noHeader: true },
      );
      doc.moveDown(0.6);
      paragraph(doc, "This is the summary. Every chart and table is in the detailed report.", { size: 8.5 });
    }
  } else {
    for (const s of sections) {
      // Keep a section's band with its first content: the budget card needs most of a page.
      ensureSpace(doc, s.isPacing ? 320 : 160);
      drawBand(doc, s.title, s.isPacing ? undefined : s.line || undefined);
      drawWidgets(doc, rep, s.widgets, s.data, s.platform);
    }
  }

  const generatedAt = (opts.generatedAt ?? new Date()).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: client.timezone });
  decoratePages(doc, brand, `${client.name} · generated ${generatedAt}${isDemo ? " · demo data" : ""}${opts.internal ? " · internal" : ""}`, { firstPageHeader: false });
  return toBuffer(doc);
}

/** The Performance Summary: the opening, the team's updates, What Happened / What This Means / What We're Working On Next. */
export function drawPerformanceSummary(doc: Doc, summary: ExecSummary, opts: { internal: boolean; clientNextSteps?: string[] }) {
  sectionTitle(doc, "Performance Summary");
  // The client's copy lists only next steps a person approved, never the AI's drafts.
  const es = opts.internal ? summary : { ...summary, nextSteps: opts.clientNextSteps ?? [] };
  if (es.takeaway.trim()) {
    paragraph(doc, es.takeaway, { size: 10.5, color: C.text });
    doc.moveDown(0.5);
  }
  const heading = (t: string) => {
    doc.moveDown(0.3);
    ensureSpace(doc, 40);
    doc.font("Helvetica-Bold").fontSize(10).fillColor(C.text).text(pdfText(t), doc.page.margins.left, doc.y);
    doc.moveDown(0.2);
  };
  if (es.notes?.trim()) {
    heading(SUMMARY_TITLES.notes);
    for (const para of es.notes.trim().split(/\n{2,}/)) {
      paragraph(doc, para, { size: 9.5, color: C.text });
      doc.moveDown(0.25);
    }
  }
  for (const sec of summaryOutline(es, !opts.internal)) {
    if (sec.text) {
      heading(sec.title);
      paragraph(doc, sec.text, { size: 9.5, color: C.text });
      doc.moveDown(0.25);
    } else if (sec.items.length) {
      heading(opts.internal && sec.title !== SUMMARY_TITLES.next ? `${sec.title} (suggestions, not shown to the client)` : sec.title);
      sec.items.forEach((x, n) => {
        paragraph(doc, `${sec.numbered ? `${n + 1}.` : "•"}  ${x}`, { size: 9.5, color: C.text });
        doc.moveDown(0.25);
      });
    }
  }
  // The page keeps the supporting analysis behind "View supporting analysis"; only the internal copy prints it.
  const analysis = opts.internal ? supportingAnalysis(es) : null;
  if (analysis) {
    heading(SUMMARY_TITLES.analysis);
    for (const para of analysis.paragraphs) {
      paragraph(doc, para, { size: 8.5 });
      doc.moveDown(0.2);
    }
    for (const l of analysis.channels) {
      paragraph(doc, `${l.label}: ${l.text}`, { size: 8.5 });
      doc.moveDown(0.2);
    }
  }
  doc.moveDown(0.3);
  // The page's own footer line under the summary.
  const source = es.source === "ai" ? (es.edited ? "Written by AI from this report's figures, edited by your team." : "Written by AI from this report's figures.") : es.source === "edited" ? "Written by your team from this report's figures." : "Worked out automatically from this report's figures.";
  paragraph(doc, `${source}${opts.internal ? " Nothing has been changed in the ad accounts." : " Calls, ad results and website goals are counted separately, so the same customer can appear in more than one."}`, { size: 7.5 });
  doc.moveDown(1);
}

/** A section's widgets in the page's reading order: number tiles in rows, then charts and tables. Empty widgets fold into one line, as on the page. */
function drawWidgets(doc: Doc, rep: ClientReport, widgets: DashboardWidget[], data: DashboardData, platform: ReportCampaignRow["platform"] | undefined) {
  const c = rep.client.currency;
  const isEmpty = (w: DashboardWidget) => w.kind !== "text" && data[w.id]?.kind === "empty";
  const notTracked = (w: DashboardWidget) => w.kind === "kpi" && (data[w.id] as Kpi | undefined)?.notTracked === true;
  const shown = sortByPosition(widgets.filter((w) => !isEmpty(w) && !notTracked(w)));
  const empties = widgets.filter(isEmpty).map((w) => widgetTitle(w, data[w.id])).filter(Boolean);
  let kpis: DashboardWidget[] = [];
  const flush = () => {
    if (kpis.length) drawKpiRow(doc, kpis, data, c);
    kpis = [];
  };
  for (const w of shown) {
    if (w.kind === "kpi" && data[w.id]?.kind === "kpi") {
      kpis.push(w);
      continue;
    }
    flush();
    drawWidget(doc, rep, w, data[w.id], platform);
  }
  flush();
  if (empties.length) {
    paragraph(doc, `No data for this period: ${empties.join(", ")}.`, { size: 8 });
    doc.moveDown(0.5);
  }
}

function widgetTitle(w: DashboardWidget, d: WidgetData | undefined): string {
  if (w.title) return w.title;
  if (d?.kind === "kpi") return d.metric.label;
  if (d?.kind === "series" || d?.kind === "breakdown") return d.metrics.map((m) => m.label).join(", ");
  return "";
}

/** Number tiles, four to a row: the title, the figure and the page's short change wording ("↓ 9% vs. previous month"). */
function drawKpiRow(doc: Doc, widgets: DashboardWidget[], data: DashboardData, currency: string) {
  const items: Tile[] = widgets.flatMap((w) => {
    const d = data[w.id];
    if (d?.kind !== "kpi") return [];
    const verdict = d.verdict ?? (d.tone === "good" ? "better" : d.tone === "bad" ? "worse" : d.metric.better === "neutral" ? "neutral" : "same");
    const change = w.hideChange
      ? undefined
      : d.changePct === null
        ? d.notTracked ? "Not tracked for this client" : d.value === null ? "Not reported" : d.hasComparison ? "No comparison data" : undefined
        : shortChangeWords(verdict, d.changePct, d.vsLabel ?? "previous period").replace(/^↑ /, "+").replace(/^↓ /, "-");
    const grey = verdict === "few" || verdict === "same" || d.changePct === null;
    return [{ label: w.title || d.metric.label, value: formatMetric(d.metric, d.value, currency), sub: change || undefined, subColor: grey ? C.text3 : TONE_INK[d.tone ?? "neutral"] }];
  });
  if (items.length) tiles(doc, items, Math.min(4, Math.max(2, items.length)));
  doc.moveDown(0.3);
}

function drawWidget(doc: Doc, rep: ClientReport, w: DashboardWidget, d: WidgetData | undefined, platform: ReportCampaignRow["platform"] | undefined) {
  const c = rep.client.currency;
  if (w.kind === "pacing") return drawBudget(doc, rep);
  if (w.kind === "campaigns") return drawCampaigns(doc, rep, platform);
  if (w.kind === "text") {
    const text = (w.text ?? "").replace(/^#+\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").trim();
    if (text) {
      paragraph(doc, text, { size: 9.5, color: C.text });
      doc.moveDown(0.5);
    }
    return;
  }
  if (!d) return;
  const title = widgetTitle(w, d);
  switch (d.kind) {
    case "series":
      for (const m of d.metrics) drawSeriesChart(doc, w.title && d.metrics.length === 1 ? w.title : m.label, m, d, c);
      return;
    case "breakdown": {
      const rows = d.rows.slice(0, 15);
      if (!rows.length) return;
      sectionTitle(doc, title);
      const metricW = Math.min(0.2, 0.6 / Math.max(1, d.metrics.length));
      table(
        doc,
        [{ header: d.dimensionLabel, width: 1 - metricW * d.metrics.length }, ...d.metrics.map((m): Column => ({ header: m.label, width: metricW, align: "right" }))],
        rows.map((r) => [r.label, ...d.metrics.map((m) => formatMetric(m, r.values[m.key], c))]),
      );
      if (d.rows.length > rows.length) paragraph(doc, `Top ${rows.length} of ${d.rows.length}.`, { size: 7.5 });
      doc.moveDown(0.6);
      return;
    }
    case "rankings": {
      if (!d.rows.length) return;
      sectionTitle(doc, title || "Keyword rankings");
      const pos = (p: number | null) => (p === null ? "Not in top 100" : String(p));
      table(
        doc,
        [{ header: "Keyword", width: 0.4 }, { header: "Location", width: 0.24 }, { header: "Position", width: 0.12, align: "right" }, ...(d.hasComparison ? [{ header: "Before", width: 0.12, align: "right" } as Column, { header: "Change", width: 0.12, align: "right" } as Column] : [])],
        d.rows.slice(0, 25).map((r) => {
          const change = r.position !== null && r.previous !== null ? r.previous - r.position : null;
          return [r.keyword, r.location ?? "", pos(r.position), ...(d.hasComparison ? [pos(r.previous), change === null ? "" : change === 0 ? "No change" : change > 0 ? `Up ${change}` : `Down ${-change}`] : [])];
        }),
      );
      doc.moveDown(0.6);
      return;
    }
    case "calllog": {
      if (!d.rows.length) return;
      sectionTitle(doc, title || "Recent calls", `${formatNumber(d.total)} in this period${d.total > 15 ? "; the latest 15" : ""}.`);
      const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: d.timeZone ?? rep.client.timezone });
      table(
        doc,
        [{ header: "When", width: 0.2 }, { header: "Caller", width: 0.24 }, { header: "Source", width: 0.24 }, { header: "Length", width: 0.12, align: "right" }, { header: "Status", width: 0.2 }],
        d.rows.slice(0, 15).map((r) => [when(r.startedAt), r.callerName ?? r.callerNumber ?? "Unknown", r.source ?? "", `${Math.floor(r.durationSec / 60)}m ${String(r.durationSec % 60).padStart(2, "0")}s`, `${r.status.charAt(0).toUpperCase()}${r.status.slice(1)}${r.firstCall ? " · first call" : ""}`]),
      );
      doc.moveDown(0.6);
      return;
    }
    case "formlog": {
      if (!d.rows.length) return;
      sectionTitle(doc, title || "Form submissions", `${formatNumber(d.total)} in this period${d.total > 15 ? "; the latest 15" : ""}.`);
      table(
        doc,
        [{ header: "When", width: 0.22 }, { header: "Name", width: 0.28 }, { header: "Form page", width: 0.5 }],
        d.rows.slice(0, 15).map((r) => [new Date(r.submittedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: d.timeZone ?? rep.client.timezone }), r.name ?? "", r.formUrl ?? ""]),
      );
      doc.moveDown(0.6);
      return;
    }
    case "audit_score": {
      const items: Tile[] = [{ label: title || "Site health score", value: d.score === null ? "—" : String(Math.round(d.score)), sub: d.previous !== null && d.score !== null ? `${d.score - d.previous >= 0 ? "+" : ""}${Math.round(d.score - d.previous)} since ${d.comparedAt ? formatDate(d.comparedAt) : "the last crawl"}` : undefined }];
      if (d.pages !== null) items.push({ label: "Pages checked", value: formatNumber(d.pages) });
      if (d.errorPages !== null) items.push({ label: "Pages with errors", value: formatNumber(d.errorPages) });
      tiles(doc, items, 3);
      doc.moveDown(0.3);
      return;
    }
    case "audit_issues": {
      if (!d.rows.length) return;
      sectionTitle(doc, title || "Top site issues", `${formatNumber(d.total)} found in the crawl of ${formatDate(d.crawledAt)}.`);
      table(
        doc,
        [{ header: "Issue", width: 0.36 }, { header: "Severity", width: 0.12 }, { header: "Pages", width: 0.1, align: "right" }, { header: "How to fix", width: 0.42 }],
        d.rows.slice(0, 10).map((r) => [r.label, r.severity.charAt(0).toUpperCase() + r.severity.slice(1), formatNumber(r.count), r.fix]),
      );
      doc.moveDown(0.6);
      return;
    }
    case "audit_fixed": {
      if (!d.rows.length) return;
      sectionTitle(doc, title || "Fixed", d.since ? `Since ${formatDate(d.since)}.` : undefined);
      for (const r of d.rows.slice(0, 10)) paragraph(doc, `•  ${r.label}`, { size: 9 });
      doc.moveDown(0.6);
      return;
    }
    case "audit_summary": {
      sectionTitle(doc, title || "Site audit summary");
      if (d.overview) paragraph(doc, d.overview, { size: 9.5, color: C.text });
      for (const f of d.fixes) paragraph(doc, `•  ${f.title}: ${f.why}`, { size: 9 });
      doc.moveDown(0.6);
      return;
    }
    default:
      return;
  }
}

/** One metric by day, with the comparison period dashed and aligned day by day (as on the page's charts). */
function drawSeriesChart(doc: Doc, title: string, m: MetricInfo, d: Extract<WidgetData, { kind: "series" }>, currency: string, height = 95) {
  const cur = d.current[m.key] ?? [];
  const prev = d.previous?.[m.key] ?? null;
  if (!cur.some((v) => v !== null)) return;
  ensureSpace(doc, height + 46);
  const left = doc.page.margins.left;
  const axisW = 46;
  const x0 = left + axisW;
  const plotW = contentWidth(doc) - axisW - 8;
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.text).text(pdfText(title), left, doc.y, { lineBreak: false });
  if (prev) {
    doc.font("Helvetica").fontSize(7).fillColor(C.text2).text("  (dashed: comparison period)", { lineBreak: false });
  }
  const top = doc.y + 16;
  const bottom = top + height;
  const all = [...cur, ...(prev ?? [])].filter((v): v is number => v !== null && Number.isFinite(v));
  const maxY = Math.max(...all, 0) * 1.1 || 1;
  const n = Math.max(cur.length, prev?.length ?? 0);
  const xAt = (i: number) => x0 + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
  const yAt = (v: number) => bottom - (v / maxY) * height;
  doc.font("Helvetica").fontSize(7).fillColor(C.text3);
  for (let g = 0; g <= 3; g++) {
    const v = (maxY / 3) * g;
    doc.moveTo(x0, yAt(v)).lineTo(x0 + plotW, yAt(v)).lineWidth(0.4).strokeColor(C.border).stroke();
    const label = m.format === "money" ? formatMoneyCompact(v, currency) : formatMetric(m, v, currency, { axis: true });
    doc.text(pdfText(label), left, yAt(v) - 4, { width: axisW - 6, align: "right", lineBreak: false });
  }
  d.dates.forEach((date, i) => {
    if (i === 0 || i === d.dates.length - 1 || (i % 7 === 0 && d.dates.length - 1 - i > 3)) doc.fontSize(7).fillColor(C.text3).text(formatDate(date), xAt(i) - 20, bottom + 4, { width: 40, align: "center", lineBreak: false });
  });
  const line = (values: (number | null)[], color: string, dashed: boolean) => {
    let started = false;
    doc.save().lineWidth(1.4).strokeColor(color);
    if (dashed) doc.dash(3, { space: 2 });
    values.forEach((v, i) => {
      if (v === null) return;
      if (!started) {
        doc.moveTo(xAt(i), yAt(v));
        started = true;
      } else doc.lineTo(xAt(i), yAt(v));
    });
    if (started) doc.stroke();
    doc.restore();
  };
  if (prev) line(prev, C.planned, true);
  line(cur, C.actual, false);
  doc.x = left;
  doc.y = bottom + 20;
}

/** "Budgets · November 2026": the page's budget card — status, headline, chart and the four client figures. */
function drawBudget(doc: Doc, rep: ClientReport) {
  const total = rep.pacing.total;
  const c = rep.client.currency;
  const { start, end } = rep.pacing.period;
  const monthly = start.endsWith("-01") && formatDate(start, { month: "long", year: "numeric" }) === formatDate(end, { month: "long", year: "numeric" });
  const current = start <= rep.today && rep.today <= end;
  const label = monthly ? `${current ? "This month · " : ""}${formatDate(start, { month: "long", year: "numeric" })}` : `${current ? "Current period · " : ""}${formatDate(start)} – ${formatDate(end, { month: "short", day: "numeric", year: "numeric" })}`;
  if (!total) {
    sectionTitle(doc, `Budgets · ${label}`, "No budget is set for this period.");
    return;
  }
  const status = displayPacingStatus(total);
  sectionTitle(doc, `Budgets · ${label}`, `${status.label}${status.forecastNote ? ` · ${status.forecastNote}` : ""}. ${total.asOf ? `Complete data through ${formatDate(total.asOf)}.` : "No complete days of data in this period yet."}`);
  paragraph(doc, pacingHeadline(total, c, monthly ? formatDate(start, { month: "long" }) : "this budget period"), { size: 9.5, color: C.text });
  doc.moveDown(0.3);
  drawPacingChart(doc, total.series, total.budgetMinor, c);
  const m = (v: number) => formatMoney(v, c, { whole: true });
  const unit = monthly ? "month" : "period";
  table(doc, [{ header: "", width: 0.25 }, { header: "", width: 0.25, align: "right" }, { header: "", width: 0.27 }, { header: "", width: 0.23, align: "right" }], [
    ["Spent", m(total.actualToDateMinor), "Budget", m(total.budgetMinor)],
    ["Left", m(total.remainingBudgetMinor ?? Math.max(0, total.budgetMinor - total.actualToDateMinor)), `Estimated ${unit}-end`, m(total.projectedMinor)],
  ], { noHeader: true });
  doc.moveDown(0.6);
}

/** The page's campaign table with its default columns: Campaign, Platform, Status, Ad spend, Conversions, Cost per conversion. */
function drawCampaigns(doc: Doc, rep: ClientReport, platform: ReportCampaignRow["platform"] | undefined) {
  const c = rep.client.currency;
  const all = campaignRows(rep, platform);
  const active = all.filter((r) => r.costMinor !== 0 || r.clicks !== 0 || r.conversions !== 0).sort((a, b) => b.costMinor - a.costMinor);
  sectionTitle(doc, "Campaigns", `${rangeLabel(rep.preset, rep.range)} · sorted by spend · ${active.length} of ${all.length} campaigns${all.length > active.length ? ` (${all.length - active.length} inactive not shown)` : ""}.`);
  if (!active.length) {
    paragraph(doc, "No campaign ran in this period.", { size: 9 });
    doc.moveDown(0.6);
    return;
  }
  const kpis: KpiKey[] = ["spend", "conversions", "costPerConversion"];
  const value = (r: Pick<ReportCampaignRow, "costMinor" | "conversions" | "clicks" | "impressions" | "conversionValueMinor" | "leads">, k: KpiKey) =>
    formatKpi(k, KPI_BY_KEY[k].value({ ...emptyTotals(), costMinor: r.costMinor, conversions: r.conversions, clicks: r.clicks, impressions: r.impressions ?? 0, conversionValueMinor: r.conversionValueMinor, leads: r.leads ?? 0 }), c) || "—";
  const sum = active.reduce((a, r) => ({ costMinor: a.costMinor + r.costMinor, conversions: a.conversions + r.conversions, clicks: a.clicks + r.clicks, impressions: (a.impressions ?? 0) + (r.impressions ?? 0), conversionValueMinor: a.conversionValueMinor + r.conversionValueMinor, leads: (a.leads ?? 0) + (r.leads ?? 0) }), { costMinor: 0, conversions: 0, clicks: 0, impressions: 0, conversionValueMinor: 0, leads: 0 });
  const status = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
  table(
    doc,
    [{ header: "Campaign", width: 0.36 }, { header: "Platform", width: 0.14 }, { header: "Status", width: 0.1 }, ...kpis.map((k): Column => ({ header: KPI_BY_KEY[k].label, width: 0.4 / kpis.length, align: "right" }))],
    [
      ...active.map((r) => [displayCampaignName(r.name), PLATFORM_LABEL[r.platform], status(r.status), ...kpis.map((k) => value(r, k))]),
      [`Total (${active.length} shown)`, "", "", ...kpis.map((k) => value(sum, k))],
    ],
  );
  doc.moveDown(0.6);
}
