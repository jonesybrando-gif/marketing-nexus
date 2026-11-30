import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Pencil } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { contextFromReport, resolveWidgets, scopeToPlatform } from "@/server/dashboards/data";
import { linkedSources } from "@/server/dashboards/sources";
import { loadClientReportLayout } from "@/server/dashboards/report";
import { saveClientReportAction } from "@/server/dashboards/report-actions";
import { wantsAiSummary } from "@/server/exec-summary";
import { ExecutiveSummary } from "@/components/reports/executive-summary";
import { AiSummarySection, RegenerateSummaryButton } from "@/components/reports/ai-summary-section";
import { AccountFilter } from "@/components/reports/account-filter";
import { ClientVisibilityToggle } from "@/components/reports/visibility-toggle";
import { HiddenFromClient } from "@/components/reports/report-sections";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { DashboardGrid } from "./dashboard-grid";
import { ReportEditor } from "./report-editor";
import { NewSectionsNotice, ReportSectionView } from "./report-section-view";
import { SECTION_TYPE, type SectionType } from "@/lib/dashboards/report-sections";
import { headlineCandidates, pickHeadline, summarizeSection } from "@/lib/dashboards/report-summary";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { PlatformKey } from "@/lib/platforms";
import { formatMoney } from "@/lib/money";
import { REPORT_VIEW_LABEL, REPORT_VIEWS, type ReportView } from "@/lib/report-view";
import { adSlots } from "./dashboard-section";

/** The Summary / Detailed switch: two links, so it works without JavaScript and in shared links. */
export function ReportViewSwitch({ view, hrefFor }: { view: ReportView; hrefFor: (v: ReportView) => string }) {
  return (
    <div role="group" aria-label="Report view" className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5">
      {REPORT_VIEWS.map((v) => (
        <Link
          key={v}
          href={hrefFor(v)}
          scroll={false}
          aria-current={v === view ? "true" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center rounded-md px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring max-md:min-h-11",
            v === view ? "bg-surface font-medium text-text shadow-sm ring-1 ring-border" : "text-text-2 hover:text-text",
          )}
        >
          {REPORT_VIEW_LABEL[v]}
        </Link>
      ))}
    </div>
  );
}

/**
 * A client's Report tab: the Performance Summary (fixed at the top, not a
 * removable section), then the report's sections (Advertising, Calls, SEO,
 * Website Traffic, Budgets…), each a grid of the shared widgets. Two views of
 * the same saved report:
 *  - Summary: 3 or 4 headline figures, the summary (What happened / What this
 *    means / What we're working on next, open), each section as one line that opens to its
 *    full charts and tables, then View detailed report;
 *  - Detailed: every section open (as the report's saved layout says), with
 *    empty widgets folded into one line.
 * Staff who may edit the client get Edit report (a separate mode); everyone
 * else (client logins, shared links, the PDF) sees the saved report. Everything
 * follows the page's date range, comparison and ad account filter.
 */
export async function ClientReportTab({
  rep,
  staff,
  canEdit,
  editing,
  basePath,
  query,
  editHref,
  doneHref,
  view = "detailed",
  viewHref,
  toolbar,
  afterSummary,
  showAccountFilter = true,
}: {
  rep: ClientReport;
  staff: boolean;
  canEdit: boolean;
  editing: boolean;
  basePath: string;
  query: Record<string, string | undefined>;
  editHref: string;
  doneHref: string;
  view?: ReportView;
  /** Where each view's link goes; without it there's no switch. */
  viewHref?: (v: ReportView) => string;
  /** Extra controls for the report's toolbar (the Dashboards menu). */
  toolbar?: ReactNode;
  /** Shown under the summary (staff: next steps). */
  afterSummary?: ReactNode;
  /** Shared links have no account picker. */
  showAccountFilter?: boolean;
}) {
  const clientId = rep.client.id;
  const linked = await linkedSources(clientId);
  const platforms = [...new Set(rep.client.accounts.map((a) => a.platform as PlatformKey))];
  const layout = await loadClientReportLayout(clientId, linked, platforms);
  // Widgets of all-platform sections resolve in one pass (shared queries); each ad platform section
  // (Google Ads, Meta Ads…) resolves against that platform's accounts only.
  const base = contextFromReport(rep, linked, staff);
  const platformOf = (type: SectionType) => SECTION_TYPE[type].platform;
  const shown = layout.layout.sections;
  const summaryView = view === "summary" && !editing;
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
  const data = Object.assign({}, ...parts);
  const slotOpts = { rep, staff, basePath, query };
  const params = { range: query.range, compare: query.compare, from: query.from, to: query.to, accounts: query.accounts };
  const scope = rep.accountScope;
  const currency = rep.client.currency;

  // Staff always see the summary (marked when it's hidden from the client); clients only when it's switched on for them.
  const showSummary = staff || rep.template.sections.executive;
  // The summary's controls: in the report editor's Settings panel (reading view looks like what the client gets).
  const summaryControls =
    staff && canEdit && editing ? (
      <>
        {wantsAiSummary(rep) && <RegenerateSummaryButton clientId={clientId} params={params} />}
        <ClientVisibilityToggle clientId={clientId} section="executive" visible={rep.template.sections.executive} label="Performance Summary" />
      </>
    ) : undefined;
  const summary = showSummary ? (
    // The anchor the Report tab's "Approve summary" step jumps to.
    <div id="report-summary" className="scroll-mt-28">
      <AiSummarySection title="Performance Summary" marker={staff && !rep.template.sections.executive ? <HiddenFromClient /> : undefined}>
        <ExecutiveSummary rep={rep} copyable={staff} compact bare clientFacing={!staff} />
      </AiSummarySection>
    </div>
  ) : null;

  const otherCurrency = scope.otherCurrency.length > 0 && (
    <p className="text-xs text-text-3">
      Not included: {scope.otherCurrency.map((a) => `${a.name} (${a.currency})`).join(", ")}. Amounts in different currencies aren&apos;t added together; pick the account to see it on its own.
    </p>
  );

  if (editing && canEdit) {
    return (
      <div className="flex flex-col gap-3">
        <ReportEditor
          layout={layout.layout}
          defaults={layout.defaults}
          data={data}
          currency={currency}
          slots={adSlots(slotOpts, "all")}
          slotsByPlatform={Object.fromEntries(platforms.map((pl) => [pl, adSlots(slotOpts, [{ kind: "campaigns" }], pl)]))}
          clientId={clientId}
          linked={linked}
          rangeParams={{ range: query.range, compare: query.compare, from: query.from, to: query.to }}
          doneHref={doneHref}
          saveAction={saveClientReportAction.bind(null, clientId)}
          summary={summary}
          summaryControls={summaryControls}
          firstView={rep.client.reportFirstView === "summary" ? "summary" : "detailed"}
        />
      </div>
    );
  }

  const headline = summaryView ? pickHeadline(headCands, data) : [];
  const pacingLine = rep.pacing.total ? `Spent ${formatMoney(rep.pacing.total.actualToDateMinor, currency, { whole: true })} of ${formatMoney(rep.pacing.total.budgetMinor, currency, { whole: true })}` : undefined;
  const sections = layout.layout.sections.filter((s) => s.widgets.length > 0);
  const hasToolbar = !!viewHref || (showAccountFilter && scope.all.length > 1) || canEdit || !!toolbar;
  return (
    <div className="flex flex-col gap-4">
      {hasToolbar && (
        // The report's own toolbar: the view, which accounts it adds up, other dashboards and editing.
        <div className="flex flex-wrap items-center gap-2">
          {viewHref && <ReportViewSwitch view={view} hrefFor={viewHref} />}
          {showAccountFilter && scope.all.length > 1 && <AccountFilter accounts={scope.all} selected={scope.selected} />}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {toolbar}
            {canEdit && (
              <Link href={editHref} scroll={false} className={buttonVariants({ variant: "outline", size: "sm", className: "max-md:min-h-11" })}>
                <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit report
              </Link>
            )}
          </span>
        </div>
      )}
      {/* Summary: the key figures first, then what they mean (open by default), then the supporting sections. */}
      {headline.length > 0 && (
        <section aria-label="Key figures">
          <DashboardGrid widgets={headline} data={data} currency={currency} staff={staff} sparklines={false} />
        </section>
      )}
      {summary}
      {afterSummary}
      {canEdit && layout.newlyAvailable.length > 0 && <NewSectionsNotice clientId={clientId} types={layout.newlyAvailable} />}
      {otherCurrency}
      {sections.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-text-2">
            {canEdit ? "This report has no sections yet. Use Edit report to add them." : "This report has no figures yet."}
          </CardContent>
        </Card>
      ) : (
        <div className={cn("flex flex-col", summaryView ? "gap-1" : "gap-5")}>
          {sections.map((s) => {
            const sum = summarizeSection(s.widgets, data, currency, s.type === "pacing" ? pacingLine : undefined);
            return (
              <ReportSectionView
                key={s.id}
                anchor={`section-${s.id}`}
                storageKey={`${view}:${clientId}:${s.id}`}
                title={s.title}
                defaultCollapsed={summaryView || !!s.collapsed}
                summary={sum.line}
                empty={sum.empty ? sum.reason : undefined}
              >
                <DashboardGrid widgets={s.widgets} data={data} currency={currency} slots={adSlots(slotOpts, s.widgets, platformOf(s.type))} staff={staff} hideEmpty />
              </ReportSectionView>
            );
          })}
        </div>
      )}
      {summaryView && viewHref && sections.length > 0 && (
        <Link href={viewHref("detailed")} scroll={false} className={buttonVariants({ variant: "outline", className: "self-start max-md:min-h-11" })}>
          View detailed report <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
