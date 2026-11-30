import type { ReactNode } from "react";
import { LineChart } from "lucide-react";
import type { ClientReport, ReportParams } from "@/server/client-report";
import { ALL_KPI_KEYS, kpiValues, untrackedKpis, type KpiKey } from "@/lib/kpis";
import { stillCounting } from "@/lib/results";
import { KpiCard, kpiNote } from "@/components/kpi/kpi-card";
import { TrendChart } from "@/components/charts/trend-chart";
import { Disclosure } from "@/components/ui/disclosure";
import { AccountSelector } from "./account-filter";
import { CampaignsSection, noActivity, notesFor } from "./report-sections";

const CARDS: KpiKey[] = ["spend", "conversions", "costPerConversion"];
const TREND_METRICS: KpiKey[] = ["spend", "conversions", "costPerConversion", "clicks", "impressions", "ctr", "cpc", "conversionRate", "leads", "costPerLead"];

/**
 * Advertising: three headline figures, one trend chart with a metric switch
 * (and its dated notes), the campaign table, then View all metrics for every
 * figure the report tracks. Account selector on top when there's more than one.
 */
export function PaidMediaTab({ rep, basePath, params, annotations, staff = true }: { rep: ClientReport; basePath: string; params: ReportParams; annotations: ReactNode; staff?: boolean }) {
  const scope = rep.accountScope;
  const c = rep.client.currency;
  const prev = rep.cmpPerf?.totals ?? null;
  const counting = { stillCounting: stillCounting(rep.range.to, rep.today) };
  const kvs = kpiValues(CARDS, rep.perf.totals, prev, counting);
  const hidden = untrackedKpis(rep.perf.totals, prev);
  const more = kpiValues([...new Set([...rep.template.kpis, ...ALL_KPI_KEYS])].filter((k) => !CARDS.includes(k) && !hidden.has(k)), rep.perf.totals, prev, counting);
  const detailParams: ReportParams = { range: params.range, compare: params.compare, from: params.from, to: params.to };

  return (
    <div className="flex flex-col gap-4">
      {(scope.all.length > 1 || scope.otherCurrency.length > 0) && (
        <div className="flex flex-col gap-1">
          <AccountSelector accounts={scope.all} selected={scope.selected} size="md" />
          {scope.otherCurrency.length > 0 && (
            <p className="text-xs text-text-3">
              Not included: {scope.otherCurrency.map((a) => `${a.name} (${a.currency})`).join(", ")}. Amounts in different currencies aren&apos;t added together; pick the account to see it on its own.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {kvs.map((kv) => <KpiCard key={kv.key} kv={kv} currency={c} note={kpiNote(kv)} />)}
      </div>

      <section aria-labelledby="paid-trend" className="flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3 md:px-5">
        <h2 id="paid-trend" className="flex items-center gap-2 text-[15px] font-semibold"><LineChart className="h-4 w-4 text-text-2" aria-hidden /> Performance over time</h2>
        {noActivity(rep) ? (
          <p className="py-4 text-sm text-text-3">No activity in this period, so there is nothing to chart yet.</p>
        ) : (
          <TrendChart current={rep.perf.byDate} comparison={rep.cmpPerf?.byDate ?? null} currency={c} metrics={TREND_METRICS} notes={notesFor(rep, staff)} />
        )}
        {annotations}
      </section>

      <CampaignsSection
        rep={rep}
        staff={staff}
        basePath={basePath}
        detail={{ clientId: rep.client.id, params: detailParams }}
        description="Sorted by spend. Click a campaign for details; Columns adds figures."
      />

      {more.length > 0 && (
        <Disclosure summary="View all metrics" hint={`${more.length} more`}>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {more.map((kv) => <KpiCard key={kv.key} kv={kv} currency={c} note={kpiNote(kv)} />)}
          </div>
        </Disclosure>
      )}
    </div>
  );
}
