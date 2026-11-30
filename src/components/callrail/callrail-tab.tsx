import { Suspense } from "react";
import { prisma } from "@/server/db";
import { metricTotals } from "@/server/metrics/query";
import { linkedSources } from "@/server/dashboards/sources";
import { resolveWidgets } from "@/server/dashboards/data";
import { callrailTemplate } from "@/lib/dashboards/templates/callrail";
import type { DashboardWidget } from "@/lib/dashboards/types";
import { dateToIso, type IsoDate } from "@/lib/pacing/dates";
import type { CompareMode, DateRange } from "@/lib/date-ranges";
import { formatDate } from "@/lib/time";
import { formatPct } from "@/lib/money";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";
import { DashboardGrid } from "@/components/dashboards/dashboard-grid";
import type { SessionUser } from "@/lib/access";
import { sourceEmptyKind } from "@/lib/source-state";
import { SourceSetupState } from "@/components/client-setup/source-setup";
import { EmptyState } from "@/components/ui/empty-state";
import { SubNav } from "@/components/reports/sub-nav";
import { callLead } from "@/lib/callrail-lead";

// The client's Calls tab: the same CallRail metrics, widgets and call log as
// the Report builder's CallRail widgets (one metric registry, one widget
// system), for every CallRail company linked to this client. Each call belongs
// to exactly one CallRail company, so adding companies never counts a call twice.
// The template's widgets are split across four views (brief section 16) so
// nobody meets the whole dataset on one long page; every widget is still here.

const short = (d: IsoDate) => formatDate(d, { month: "short", day: "numeric" });

export type CallsView = "overview" | "log" | "sources" | "more";
export const CALLS_VIEWS: { key: CallsView; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "log", label: "Call log" },
  { key: "sources", label: "Sources" },
  { key: "more", label: "More" },
];
export const parseCallsView = (v: string | undefined): CallsView => (CALLS_VIEWS.some((x) => x.key === v) ? (v as CallsView) : "overview");

const byId = new Map(callrailTemplate.widgets.map((w) => [w.id, w]));
/** Template widgets by id, placed on a view's own grid (same metrics, titles and settings). */
const place = (id: string, x: number, y: number, w: number, h: number): DashboardWidget => ({ ...byId.get(id)!, x, y, w, h });

/** The overview: 4 headline tiles, one trend with a metric switch, calls by source. */
const OVERVIEW: DashboardWidget[] = [
  place("cr-calls", 0, 0, 3, 2),
  place("cr-answered", 3, 0, 3, 2),
  place("cr-missed", 6, 0, 3, 2),
  place("cr-first-time", 9, 0, 3, 2),
  { id: "cr-overview-trend", kind: "line", title: "Calls over time", metrics: ["callrail.calls", "callrail.answered", "callrail.missed"], x: 0, y: 2, w: 12, h: 4 },
  place("cr-source-table", 0, 6, 12, 5),
];
/** View all metrics on the overview: every other call tile, with its trend line. */
const ALL_METRICS: DashboardWidget[] = ["cr-answer-rate", "cr-leads", "cr-avg-duration", "cr-miss-rate", "cr-voicemails", "cr-new-rate", "cr-talk-time", "cr-value"].map((id, i) => place(id, (i % 4) * 3, Math.floor(i / 4) * 2, 3, 2));
const LOG: DashboardWidget[] = [place("cr-call-log", 0, 0, 12, 12)];
const SOURCES: DashboardWidget[] = [
  place("cr-top-sources", 0, 0, 6, 5),
  place("cr-medium-pie", 6, 0, 6, 5),
  place("cr-source-table", 0, 5, 12, 5),
  place("cr-campaign-table", 0, 10, 12, 5),
  place("cr-keyword-table", 0, 15, 6, 5),
  place("cr-landing-table", 6, 15, 6, 5),
  place("cr-tracking-table", 0, 20, 12, 5),
];
const MORE: DashboardWidget[] = [
  place("cr-status-pie", 0, 0, 4, 5),
  place("cr-calls-trend", 4, 0, 8, 5),
  place("cr-answered-missed-line", 0, 5, 12, 4),
  place("cr-city-table", 0, 9, 4, 5),
  place("cr-weekday-bar", 4, 9, 4, 5),
  place("cr-hour-bar", 8, 9, 4, 5),
];
const FORMS: DashboardWidget[] = [
  place("cr-first-forms", 0, 0, 3, 2),
  place("cr-forms", 3, 0, 3, 2),
  place("cr-form-leads", 6, 0, 3, 2),
  place("cr-quoted", 9, 0, 3, 2),
  place("cr-top-referrers", 0, 2, 4, 5),
  place("cr-submissions-trend", 4, 2, 8, 5),
  place("cr-form-log", 0, 7, 12, 6),
];

/** Every widget id each view shows; exported for the test that nothing from the template was dropped. */
export const CALLS_VIEW_WIDGETS: Record<CallsView, DashboardWidget[]> = { overview: [...OVERVIEW, ...ALL_METRICS], log: LOG, sources: SOURCES, more: [...MORE, ...FORMS] };

export interface CallRailTabProps {
  clientId: string;
  currency: string;
  today: IsoDate;
  range: DateRange;
  cmpRange: DateRange | null;
  compareMode: CompareMode;
  canEdit: boolean;
  /** Agency staff: call recordings are shown to staff only. */
  staff: boolean;
  /** ?calls=: overview (default), log, sources or more. */
  sub?: string;
  subHref?: (v: CallsView) => string;
  /** For the setup state: who's looking (admins can connect), the client's name and whether ?setup=callrail asked for the panel. */
  user: SessionUser;
  clientName: string;
  setupOpen?: boolean;
}

export function CallRailTab(props: CallRailTabProps) {
  return (
    <Suspense fallback={<SectionSkeleton tiles={4} cards={2} tallFirst={false} />}>
      <CallRailContent {...props} />
    </Suspense>
  );
}

async function CallRailContent({ clientId, currency, today, range, cmpRange, compareMode, staff, sub, subHref, user, clientName, setupOpen }: CallRailTabProps) {
  const [linked, companies] = await Promise.all([
    linkedSources(clientId),
    prisma.dataAsset.findMany({ where: { clientId, kind: "CALLRAIL_COMPANY" }, select: { name: true, status: true, lastError: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true }, orderBy: { name: "asc" } }),
  ]);
  // Not connected, importing for the first time, or stopped before any data: one state with one action,
  // never empty call charts (a company that hasn't synced yet isn't "0 calls").
  const empty = linked.includes("callrail") ? sourceEmptyKind(companies) : "not-connected";
  if (empty) {
    return <SourceSetupState kind="CALLRAIL_COMPANY" state={empty} clientId={clientId} clientName={clientName} user={user} setupOpen={setupOpen} error={companies.find((c) => c.lastError)?.lastError} />;
  }

  const view = parseCallsView(sub);
  const widgets = CALLS_VIEW_WIDGETS[view];
  const keys = ["callrail.calls", "callrail.firstTimeCallers", "callrail.missed", "callrail.answered"];
  const [data, now, before] = await Promise.all([
    resolveWidgets(widgets, { clientId, today, range, cmpRange, compareMode, ads: null, linked, staff }),
    view === "overview" ? metricTotals(clientId, keys, range.from, range.to) : Promise.resolve(null),
    view === "overview" && cmpRange ? metricTotals(clientId, keys, cmpRange.from, cmpRange.to) : Promise.resolve(null),
  ]);
  const through = companies.map((c) => (c.dataCompleteThrough ? dateToIso(c.dataCompleteThrough) : null)).filter((d): d is IsoDate => !!d).sort()[0];
  const nav = subHref && <SubNav label="Calls views" items={CALLS_VIEWS.map((v) => ({ href: subHref(v.key), label: v.label, current: v.key === view }))} />;
  const source = (
    <p className="flex flex-wrap items-center gap-1 text-xs text-text-3">
      CallRail · {companies.map((c) => c.name).join(", ")} · {through ? `through ${short(through)}` : "not synced yet"}
      <InfoTip
        label="About these figures"
        text={`${short(range.from)}–${short(range.to)}${cmpRange ? ` vs ${short(cmpRange.from)}–${short(cmpRange.to)}` : ""}. "Qualified calls" are calls marked as a good lead in CallRail; other calls aren't counted as leads. Ad platforms may also count some of these calls as conversions, so don't add the two together.`}
      />
    </p>
  );

  if (view === "overview") {
    const calls = now?.["callrail.calls"] ?? null;
    const answered = now?.["callrail.answered"] ?? null;
    if (calls === 0 && !(before?.["callrail.calls"])) {
      // Synced, but no calls in these dates (or the comparison): say so rather than draw empty charts.
      return (
        <div className="flex flex-col gap-4">
          {nav}
          {source}
          <div className="card-frame"><EmptyState kind="no-activity" headingLevel={2} title="No calls in this date range" message="Try a longer date range." /></div>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        {nav}
        <section aria-label="Summary" className="flex flex-col gap-1">
          <p className="max-w-[68ch] text-lg leading-snug font-medium tracking-[-0.01em]">
            {callLead(now ?? {}, before)}
            {calls ? <span className="text-text-2"> {formatPct(((answered ?? 0) / calls) * 100, 0)} answered.</span> : null}
          </p>
          {source}
        </section>
        {/* The four figures on their own (two per row on phones), then the trend and calls by source. */}
        <DashboardGrid widgets={OVERVIEW.filter((w) => w.kind === "kpi")} data={data} currency={currency} staff={staff} sparklines={false} hideEmpty />
        <DashboardGrid widgets={OVERVIEW.filter((w) => w.kind !== "kpi").map((w) => ({ ...w, y: w.y - 2 }))} data={data} currency={currency} staff={staff} hideEmpty />
        <Disclosure summary="View all metrics" hint={`${ALL_METRICS.length} more`}>
          <div className="mt-2">
            <DashboardGrid widgets={ALL_METRICS} data={data} currency={currency} staff={staff} />
          </div>
        </Disclosure>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {nav}
      {source}
      <DashboardGrid widgets={view === "more" ? MORE : widgets} data={data} currency={currency} staff={staff} hideEmpty />
      {view === "more" && (
        <section aria-labelledby="calls-forms" className="flex flex-col gap-3">
          <h2 id="calls-forms" className="text-[15px] font-semibold">Forms</h2>
          <DashboardGrid widgets={FORMS} data={data} currency={currency} staff={staff} hideEmpty />
        </section>
      )}
    </div>
  );
}
