import "server-only";
import type { PacingSeriesPoint } from "@/lib/pacing/engine";
import type { AgencySummary, ClientPacing } from "../pacing-service";
import { dailyKpiValue, KPI_BY_KEY, type KpiKey } from "@/lib/kpis";
import type { DailyMetrics } from "../reporting";
import { formatMoney, formatMoneyCompact, formatNumber, formatPct } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { STATUS_LABEL, type PacingStatus } from "@/lib/pacing/status";
import { C, contentWidth, decoratePages, ensureSpace, newDoc, pdfText, sectionTitle, table, tiles, toBuffer, type Brand, type Doc } from "./primitives";

const STATUS_COLOR: Record<PacingStatus, string> = {
  OVERSPENDING: C.critical,
  UNDERSPENDING: C.warning,
  SLIGHTLY_OVER: C.serious,
  SLIGHTLY_UNDER: C.warning,
  ON_TARGET: C.good,
  NOT_STARTED: C.text3,
  NO_BUDGET: C.text3,
};

const money = (m: number | null | undefined, c: string) => (m === null || m === undefined ? "—" : formatMoney(m, c, { whole: true }));
const signed = (m: number, c: string) => `${m > 0 ? "+" : m < 0 ? "-" : ""}${formatMoney(Math.abs(m), c, { whole: true })}`;
/** Cumulative planned vs actual vs projected spend, with the budget line. */
export function drawPacingChart(doc: Doc, series: PacingSeriesPoint[], budgetMinor: number, currency: string, height = 170) {
  ensureSpace(doc, height + 40);
  const left = doc.page.margins.left;
  const w = contentWidth(doc);
  const axisW = 46;
  const x0 = left + axisW;
  const plotW = w - axisW - 40;
  const top = doc.y + 18;
  const bottom = top + height;

  // Legend
  const legend: [string, string, boolean][] = [["Actual spend", C.actual, false], ["Planned", C.planned, true], ["Projected", C.projected, true]];
  let lx = left;
  for (const [label, color, dashed] of legend) {
    doc.save().moveTo(lx, doc.y + 5).lineTo(lx + 16, doc.y + 5).lineWidth(1.6).strokeColor(color);
    if (dashed) doc.dash(3, { space: 2 });
    doc.stroke().restore();
    doc.font("Helvetica").fontSize(7.5).fillColor(C.text2).text(label, lx + 20, doc.y + 1, { lineBreak: false });
    lx += 20 + doc.widthOfString(label) + 14;
  }
  doc.text(pdfText(`Budget ${money(budgetMinor, currency)}`), lx, doc.y, { lineBreak: false });

  const maxY = Math.max(budgetMinor, ...series.map((p) => Math.max(p.plannedCumulative, p.actualCumulative ?? 0, p.projectedCumulative ?? 0))) * 1.08 || 1;
  const xAt = (i: number) => x0 + (series.length <= 1 ? 0 : (i / (series.length - 1)) * plotW);
  const yAt = (v: number) => bottom - (v / maxY) * height;

  // Grid and y labels
  doc.font("Helvetica").fontSize(7).fillColor(C.text3);
  for (let g = 0; g <= 4; g++) {
    const v = (maxY / 4) * g;
    const y = yAt(v);
    doc.moveTo(x0, y).lineTo(x0 + plotW, y).lineWidth(0.4).strokeColor(C.border).stroke();
    doc.text(formatMoneyCompact(v, currency), left, y - 4, { width: axisW - 6, align: "right", lineBreak: false });
  }
  // Budget line
  doc.moveTo(x0, yAt(budgetMinor)).lineTo(x0 + plotW, yAt(budgetMinor)).lineWidth(0.8).strokeColor(C.text3).stroke();
  doc.fontSize(7).fillColor(C.text2).text("Budget", x0 + plotW + 4, yAt(budgetMinor) - 4, { lineBreak: false });
  // x labels: first, weekly, last
  series.forEach((p, i) => {
    if (i === 0 || i === series.length - 1 || (i + 1) % 7 === 0) {
      doc.fontSize(7).fillColor(C.text3).text(formatDate(p.date), xAt(i) - 20, bottom + 4, { width: 40, align: "center", lineBreak: false });
    }
  });

  const line = (values: (number | null)[], color: string, dashed: boolean) => {
    let started = false;
    doc.save().lineWidth(1.6).strokeColor(color);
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
  line(series.map((p) => p.plannedCumulative), C.planned, true);
  line(series.map((p) => p.projectedCumulative), C.projected, true);
  line(series.map((p) => p.actualCumulative), C.actual, false);

  doc.x = left;
  doc.y = bottom + 20;
}

/** Daily values of one KPI, with the comparison period (dashed) aligned day by day. */
export function drawTrendChart(doc: Doc, key: KpiKey, current: DailyMetrics[], comparison: DailyMetrics[] | null, currency: string, height = 95) {
  const def = KPI_BY_KEY[key];
  ensureSpace(doc, height + 46);
  const left = doc.page.margins.left;
  const w = contentWidth(doc);
  const axisW = 46;
  const x0 = left + axisW;
  const plotW = w - axisW - 8;
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.text).text(pdfText(def.label), left, doc.y, { lineBreak: false });
  if (comparison) {
    const lx = left + doc.widthOfString(pdfText(def.label)) + 14;
    const y = doc.y + 5;
    doc.save().moveTo(lx, y).lineTo(lx + 14, y).lineWidth(1.4).strokeColor(C.actual).stroke().restore();
    doc.font("Helvetica").fontSize(7).fillColor(C.text2).text("Selected period", lx + 18, doc.y + 1, { lineBreak: false });
    const lx2 = lx + 18 + doc.widthOfString("Selected period") + 12;
    doc.save().moveTo(lx2, y).lineTo(lx2 + 14, y).lineWidth(1.4).strokeColor(C.planned).dash(3, { space: 2 }).stroke().restore();
    doc.text("Comparison period", lx2 + 18, doc.y, { lineBreak: false });
  }
  const top = doc.y + 16;
  const bottom = top + height;
  const cur = current.map((d) => dailyKpiValue(d, key));
  const prev = comparison ? current.map((_, i) => (comparison[i] ? dailyKpiValue(comparison[i], key) : null)) : [];
  const nums = [...cur, ...prev].filter((v): v is number => v !== null && Number.isFinite(v));
  // Round the axis up to three "nice" steps (1, 2, 2.5 or 5 × a power of ten).
  const rawStep = (nums.length ? Math.max(...nums) : 0) / 3 || 1;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const n = rawStep / mag;
  const maxY = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag * 3;
  const xAt = (i: number) => x0 + (cur.length <= 1 ? 0 : (i / (cur.length - 1)) * plotW);
  const yAt = (v: number) => bottom - (v / maxY) * height;
  const axis = (v: number) => (def.kind === "money" ? (maxY < 100000 ? formatMoney(v, currency, { whole: true }) : formatMoneyCompact(v, currency)) : def.kind === "pct" ? formatPct(v, maxY < 3 ? 1 : 0) : def.kind === "ratio" ? `${v.toFixed(1)}x` : formatNumber(v, maxY < 3 ? 1 : 0));

  doc.font("Helvetica").fontSize(7).fillColor(C.text3);
  for (let g = 0; g <= 3; g++) {
    const v = (maxY / 3) * g;
    const y = yAt(v);
    doc.moveTo(x0, y).lineTo(x0 + plotW, y).lineWidth(0.4).strokeColor(C.border).stroke();
    doc.text(pdfText(axis(v)), left, y - 4, { width: axisW - 6, align: "right", lineBreak: false });
  }
  const step = Math.max(1, Math.ceil(current.length / 8));
  current.forEach((p, i) => {
    if (i === 0 || i === current.length - 1 || (i % step === 0 && current.length - 1 - i >= step / 2)) {
      doc.fontSize(7).fillColor(C.text3).text(formatDate(p.date), xAt(i) - 20, bottom + 4, { width: 40, align: "center", lineBreak: false });
    }
  });
  const line = (values: (number | null)[], color: string, dashed: boolean) => {
    let started = false;
    doc.save().lineWidth(1.4).strokeColor(color);
    if (dashed) doc.dash(3, { space: 2 });
    values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) return;
      if (!started) {
        doc.moveTo(xAt(i), yAt(v));
        started = true;
      } else doc.lineTo(xAt(i), yAt(v));
    });
    if (started) doc.stroke();
    doc.restore();
  };
  if (comparison) line(prev, C.planned, true);
  line(cur, C.actual, false);
  doc.x = left;
  doc.y = bottom + 22;
}

/** Pacing figures: four plain ones for the client; every figure, in plain words, for the internal PDF. */
export async function renderAgencyReportPdf(clients: ClientPacing[], s: AgencySummary, brand: Brand, opts: { compress?: boolean; generatedAt?: Date; timezone: string }) {
  const doc = newDoc({ title: "Budget pacing report", author: brand.name, compress: opts.compress, landscape: true });
  const rows = clients.flatMap((c) => c.rows);
  const c = s.currency;
  const isDemo = rows.some((r) => r.isDemo);
  doc.font("Helvetica-Bold").fontSize(20).fillColor(C.text).text("Budget pacing report", doc.page.margins.left, doc.page.margins.top);
  doc.font("Helvetica").fontSize(10).fillColor(C.text2).text(
    pdfText(`${s.combined ? formatDate(s.combined.periodStart, { month: "long", year: "numeric" }) : ""} · ${clients.length} clients · ${rows.length} budget lines${s.typicalAsOf ? ` · data through ${formatDate(s.typicalAsOf)}` : ""}`),
  );
  if (isDemo) doc.moveDown(0.3).font("Helvetica-Bold").fontSize(8.5).fillColor("#1c5cab").text("Includes illustrative demo data.");
  doc.moveDown(0.8);
  const variance = s.projectedMinor - s.totalBudgetMinor;
  tiles(
    doc,
    [
      { label: "Total monthly budget", value: money(s.totalBudgetMinor, c) },
      { label: "Month-to-date spend", value: money(s.actualToDateMinor, c), sub: `${formatPct(s.totalBudgetMinor ? (s.actualToDateMinor / s.totalBudgetMinor) * 100 : null, 0)} of budget used` },
      { label: "Expected to date", value: money(s.expectedToDateMinor, c), sub: `Agency pacing ${formatPct(s.expectedToDateMinor ? (s.actualToDateMinor / s.expectedToDateMinor) * 100 : null)}` },
      { label: "Projected month-end", value: money(s.projectedMinor, c), sub: `${signed(variance, c)} vs budget`, subColor: variance > 0 ? C.critical : C.text2 },
      { label: "Lines requiring attention", value: `${s.rowsNeedingAttention} of ${s.rowsTotal}`, subColor: C.critical, sub: s.staleRows ? `${s.staleRows} with stale data` : "all data current" },
    ],
    5,
  );
  if (s.combined) {
    sectionTitle(doc, "Agency pacing — cumulative spend");
    drawPacingChart(doc, s.combined.series, s.combined.budgetMinor, c, 150);
  }
  const order: Record<string, number> = { critical: 0, warning: 1, info: 2, ok: 3 };
  const sorted = [...rows].sort((a, b) => order[a.action.severity] - order[b.action.severity] || Math.abs(b.result?.projectedVarianceMinor ?? 0) - Math.abs(a.result?.projectedVarianceMinor ?? 0));
  sectionTitle(doc, "Client budget pacing", "Sorted by urgency. Pacing = actual spend / expected spend to date.");
  table(
    doc,
    [
      { header: "Client / line", width: 0.19 },
      { header: "Platform", width: 0.1 },
      { header: "Status", width: 0.1 },
      { header: "Budget", width: 0.07, align: "right" },
      { header: "Spent", width: 0.07, align: "right" },
      { header: "Pacing", width: 0.06, align: "right" },
      { header: "Projected", width: 0.08, align: "right" },
      { header: "Variance", width: 0.07, align: "right" },
      { header: "Recommendation", width: 0.26 },
    ],
    sorted.map((r) => [
      `${r.clientName}\n${r.level === "CLIENT" ? "Combined budget" : r.label}`,
      r.platforms.map((p) => PLATFORM_LABEL[p]).join(" + "),
      `${r.result ? STATUS_LABEL[r.result.status] : "No budget"}${r.disconnected ? "\nDisconnected" : r.stale ? "\nStale data" : ""}`,
      money(r.result?.budgetMinor, r.currency),
      money(r.result?.actualToDateMinor ?? r.unbudgetedSpendMinor, r.currency),
      r.result ? formatPct(r.result.pacingPct) : "—",
      money(r.result?.projectedMinor, r.currency),
      r.result ? signed(r.result.projectedVarianceMinor, r.currency) : "—",
      `${r.action.headline}. ${r.action.detail}`,
    ]),
    { fontSize: 7.5, colors: sorted.map((r) => [undefined, undefined, r.result ? STATUS_COLOR[r.result.status] : C.text3]) },
  );
  const generated = (opts.generatedAt ?? new Date()).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: opts.timezone });
  decoratePages(doc, brand, `Internal report · generated ${generated}${isDemo ? " · includes demo data" : ""}`);
  return toBuffer(doc);
}
