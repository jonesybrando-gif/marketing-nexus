import type { Dashboard } from "@prisma/client";
import type { ClientReport } from "@/server/client-report";
import { contextFromReport, resolveWidgets } from "@/server/dashboards/data";
import { linkedSources } from "@/server/dashboards/sources";
import { readWidgets } from "@/lib/dashboards/parse";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { MetricSource } from "@/lib/metrics-registry";
import type { PlatformKey } from "@/lib/platforms";
import { CampaignsSection, PacingSection } from "@/components/reports/report-sections";
import { DashboardGrid } from "./dashboard-grid";
import type { AdSlots } from "./widget-view";
import { ReportSectionView } from "./report-section-view";
import { summarizeSection } from "@/lib/dashboards/report-summary";
import type { ReportView } from "@/lib/report-view";

export interface SlotOptions {
  rep: ClientReport;
  staff: boolean;
  basePath: string;
  query: Record<string, string | undefined>;
}

/** The existing pacing and campaign sections, rendered once for any widgets that show them. */
export function adSlots({ rep, staff, basePath, query }: SlotOptions, widgets: Pick<DashboardWidget, "kind">[] | "all", platform?: PlatformKey): AdSlots {
  const has = (k: DashboardWidget["kind"]) => widgets === "all" || widgets.some((w) => w.kind === k);
  return {
    pacing: has("pacing") ? <PacingSection rep={rep} staff={staff} basePath={basePath} query={query} showLines={false} /> : undefined,
    campaigns: has("campaigns") ? <CampaignsSection rep={rep} staff={staff} basePath={basePath} platform={platform} /> : undefined,
  };
}

/** One dashboard's widgets with their data for the report's range and comparison. */
export async function DashboardBody({ dashboard, linked, ...opts }: SlotOptions & { dashboard: Pick<Dashboard, "widgets">; linked?: MetricSource[] }) {
  const widgets = readWidgets(dashboard.widgets);
  if (widgets.length === 0) return null;
  const data = await resolveWidgets(widgets, contextFromReport(opts.rep, linked ?? (await linkedSources(opts.rep.client.id)), opts.staff));
  return <DashboardGrid widgets={widgets} data={data} currency={opts.rep.client.currency} slots={adSlots(opts, widgets)} staff={opts.staff} />;
}

type DashRow = Pick<Dashboard, "id" | "name" | "widgets">;

/**
 * Client-visible dashboards as extra report sections (client logins, shared
 * links and the staff preview). Callers pass only dashboards the viewer may
 * see. Like the report's own sections: one line while closed (the Summary view
 * starts them closed), and empty widgets folded into one line.
 */
export async function ClientFacingDashboards({ dashboards, view = "detailed", ...opts }: SlotOptions & { dashboards: DashRow[] | Promise<DashRow[]>; view?: ReportView }) {
  const shown = (await dashboards).map((d) => ({ d, widgets: readWidgets(d.widgets) })).filter((x) => x.widgets.length > 0);
  if (shown.length === 0) return null;
  const linked = await linkedSources(opts.rep.client.id);
  const ctx = contextFromReport(opts.rep, linked, opts.staff);
  const resolved = await Promise.all(shown.map(async (x) => ({ ...x, data: await resolveWidgets(x.widgets, ctx) })));
  const currency = opts.rep.client.currency;
  return (
    <div className={view === "summary" ? "-mt-3 flex flex-col gap-1" : "flex flex-col gap-5"}>
      {resolved.map(({ d, widgets, data }) => {
        const sum = summarizeSection(widgets, data, currency);
        return (
          <ReportSectionView key={d.id} anchor={`dashboard-${d.id}`} storageKey={`${view}:${opts.rep.client.id}:dash:${d.id}`} title={d.name} defaultCollapsed={view === "summary"} summary={sum.line} empty={sum.empty ? sum.reason : undefined}>
            <DashboardGrid widgets={widgets} data={data} currency={currency} slots={adSlots(opts, widgets)} staff={opts.staff} hideEmpty />
          </ReportSectionView>
        );
      })}
    </div>
  );
}
