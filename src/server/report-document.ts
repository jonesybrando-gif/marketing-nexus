import "server-only";
import type { ClientReport } from "./client-report";
import { contextFromReport, resolveWidgets, scopeToPlatform } from "./dashboards/data";
import { linkedSources } from "./dashboards/sources";
import { loadClientReportLayout, type ClientReportLayout } from "./dashboards/report";
import { sharedReportDashboards } from "./dashboards/access";
import { readWidgets } from "@/lib/dashboards/parse";
import { SECTION_TYPE, type SectionType } from "@/lib/dashboards/report-sections";
import { headlineCandidates, pickHeadline, summarizeSection } from "@/lib/dashboards/report-summary";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { DashboardData } from "@/lib/dashboards/widget-data";
import type { MetricSource } from "@/lib/metrics-registry";
import type { PlatformKey } from "@/lib/platforms";
import type { ReportView } from "@/lib/report-view";
import { formatMoney } from "@/lib/money";

/**
 * What a client report contains, worked out once and drawn twice: on screen
 * (ClientReportTab) and on paper (renderReportPdf). Both read the client's saved
 * Report layout (Edit report) and the same widget data, so the PDF shows exactly
 * the sections, figures, wording and rounding the page shows, in the same order.
 */
export interface ReportDocumentSection {
  id: string;
  type: SectionType;
  title: string;
  /** The ad platform a platform section (Google Ads, Meta Ads…) is scoped to. */
  platform: PlatformKey | undefined;
  widgets: DashboardWidget[];
  /** The one line shown while the section is closed (the Summary view). */
  line: string;
  /** Every widget is empty; `reason` says why. */
  empty: boolean;
  reason?: string;
  /** Saved as closed in the Detailed view. */
  collapsed: boolean;
}

export interface ReportDocument {
  view: ReportView;
  layout: ClientReportLayout;
  linked: MetricSource[];
  platforms: PlatformKey[];
  /** Widget data for every widget below, by widget id. */
  data: DashboardData;
  /** Summary view: the 3 or 4 headline figures above the summary. Empty in the Detailed view. */
  headline: DashboardWidget[];
  /** Sections with at least one widget, in the saved order. */
  sections: ReportDocumentSection[];
  /** "Spent $3,250 of $3,300" for the budget section's closed line. */
  pacingLine: string | undefined;
}

export async function loadReportDocument(rep: ClientReport, opts: { staff: boolean; view: ReportView; editing?: boolean }): Promise<ReportDocument> {
  const clientId = rep.client.id;
  const linked = await linkedSources(clientId);
  const platforms = [...new Set(rep.client.accounts.map((a) => a.platform as PlatformKey))];
  const layout = await loadClientReportLayout(clientId, linked, platforms);
  // Widgets of all-platform sections resolve in one pass (shared queries); each ad platform section
  // (Google Ads, Meta Ads…) resolves against that platform's accounts only.
  const base = contextFromReport(rep, linked, opts.staff);
  const platformOf = (type: SectionType) => SECTION_TYPE[type].platform;
  const shown = layout.layout.sections;
  const summaryView = opts.view === "summary" && !opts.editing;
  const headCands = summaryView ? headlineCandidates(rep.template.kpis, linked, rep.client.accounts.length > 0) : [];
  const shared = [...shown.filter((s) => !platformOf(s.type)).flatMap((s) => s.widgets), ...headCands];
  const byPlatform = new Map<PlatformKey, DashboardWidget[]>();
  for (const s of shown) {
    const pl = platformOf(s.type);
    if (pl) byPlatform.set(pl, [...(byPlatform.get(pl) ?? []), ...s.widgets]);
  }
  const parts = await Promise.all([
    resolveWidgets(shared, base),
    ...[...byPlatform].map(async ([pl, ws]) => resolveWidgets(ws, await scopeToPlatform(base, pl))),
  ]);
  const data: DashboardData = Object.assign({}, ...parts);
  const currency = rep.client.currency;
  const pacingLine = rep.pacing.total ? `Spent ${formatMoney(rep.pacing.total.actualToDateMinor, currency, { whole: true })} of ${formatMoney(rep.pacing.total.budgetMinor, currency, { whole: true })}` : undefined;
  const sections = shown
    .filter((s) => s.widgets.length > 0)
    .map((s): ReportDocumentSection => {
      const sum = summarizeSection(s.widgets, data, currency, s.type === "pacing" ? pacingLine : undefined);
      return { id: s.id, type: s.type, title: s.title, platform: platformOf(s.type), widgets: s.widgets, line: sum.line, empty: sum.empty, reason: sum.empty ? sum.reason : undefined, collapsed: !!s.collapsed };
    });
  return {
    view: summaryView ? "summary" : "detailed",
    layout,
    linked,
    platforms,
    data,
    headline: summaryView ? pickHeadline(headCands, data) : [],
    sections,
    pacingLine,
  };
}

/**
 * The client-visible dashboards that follow the report (as on client logins, shared links and
 * "Preview as client"), each as one more section with its own data.
 */
export async function loadSharedDashboardSections(rep: ClientReport, linked: MetricSource[]): Promise<{ title: string; widgets: DashboardWidget[]; data: DashboardData }[]> {
  const rows = (await sharedReportDashboards(rep.client.id)).map((d) => ({ name: d.name, widgets: readWidgets(d.widgets) })).filter((x) => x.widgets.length > 0);
  if (!rows.length) return [];
  const ctx = contextFromReport(rep, linked, false);
  return Promise.all(rows.map(async (r) => ({ title: r.name, widgets: r.widgets, data: await resolveWidgets(r.widgets, ctx) })));
}
