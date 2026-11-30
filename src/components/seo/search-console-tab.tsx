import { Suspense } from "react";
import { prisma } from "@/server/db";
import { metricBreakdown, metricTotals } from "@/server/metrics/query";
import { addDays, dateToIso, diffDays, minDate, type IsoDate } from "@/lib/pacing/dates";
import type { CompareMode, DateRange } from "@/lib/date-ranges";
import type { SessionUser } from "@/lib/access";
import { sourceEmptyKind } from "@/lib/source-state";
import { formatDate } from "@/lib/time";
import { formatNumber, formatPct } from "@/lib/money";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { InfoTip } from "@/components/ui/info-tip";
import { DashboardGrid } from "@/components/dashboards/dashboard-grid";
import { resolveWidgets } from "@/server/dashboards/data";
import type { DashboardWidget } from "@/lib/dashboards/types";
import { change, ChangeText, Figure, FigureRow, ResponsiveRows, Section } from "@/components/channel/parts";
import { SourceSetupState } from "@/components/client-setup/source-setup";
import { DeltaCount, pathOf } from "./seo-parts";

// The client's Google Search Console tab: what people searched, clicks, times
// shown and the pages they landed on. (Tracked keyword positions have their
// own tab, Keyword Rankings.) Every sentence is built from the figures shown;
// nothing here is AI-written.

const n0 = (n: number | null) => (n === null ? "—" : formatNumber(n, 0));
const pos = (n: number | null) => (n === null ? "—" : formatNumber(n, 1));
const short = (d: IsoDate) => formatDate(d, { month: "short", day: "numeric" });

type SearchConsoleTabProps = { clientId: string; range: DateRange; cmpRange: DateRange | null; today?: IsoDate; compareMode?: CompareMode; staff?: boolean; user: SessionUser; clientName: string; setupOpen?: boolean };

export function SearchConsoleTab(props: SearchConsoleTabProps) {
  return (
    <Suspense fallback={<SectionSkeleton tiles={4} cards={2} tallFirst={false} />}>
      <SearchConsoleContent {...props} />
    </Suspense>
  );
}

async function SearchConsoleContent({ clientId, range, cmpRange, today, compareMode = "previous_period", staff = true, user, clientName, setupOpen }: SearchConsoleTabProps) {
  const gsc = await prisma.dataAsset.findFirst({ where: { clientId, kind: "GSC_SITE" }, select: { name: true, status: true, lastError: true, lastSuccessfulSyncAt: true, dataCompleteThrough: true } });
  const empty = sourceEmptyKind(gsc ? [gsc] : []);
  if (!gsc || empty) {
    return <SourceSetupState kind="GSC_SITE" state={empty ?? "not-connected"} clientId={clientId} clientName={clientName} user={user} setupOpen={setupOpen} error={gsc?.lastError} />;
  }

  // Search Console publishes data 2–3 days late: end at its last complete day and compare the same number of days.
  const gscThrough = gsc.dataCompleteThrough ? dateToIso(gsc.dataCompleteThrough) : null;
  const to = gscThrough ? minDate(range.to, gscThrough) : range.to;
  const days = diffDays(range.from, to) + 1;
  const cur = { from: range.from, to };
  // Same number of days as the current window, never past the comparison range's own end.
  const prev = cmpRange ? { from: cmpRange.from, to: minDate(addDays(cmpRange.from, days - 1), cmpRange.to) } : null;

  if (days < 1) {
    return <div className="card-frame"><EmptyState kind="insufficient-data" headingLevel={2} title="No complete days in this range yet" message={`Google publishes Search Console data 2–3 days late${gscThrough ? `; the latest complete day is ${short(gscThrough)}` : ""}. Choose a longer date range.`} /></div>;
  }
  const keys = ["gsc.clicks", "gsc.impressions", "gsc.ctr", "gsc.position"];
  const [now, before, queriesNow, queriesBefore, pagesNow, pagesBefore] = await Promise.all([
    metricTotals(clientId, keys, cur.from, cur.to),
    prev ? metricTotals(clientId, keys, prev.from, prev.to) : null,
    metricBreakdown(clientId, "query", ["gsc.clicks", "gsc.impressions", "gsc.position"], cur.from, cur.to, 200),
    prev ? metricBreakdown(clientId, "query", ["gsc.clicks", "gsc.position"], prev.from, prev.to, 400) : [],
    metricBreakdown(clientId, "page", ["gsc.clicks", "gsc.impressions"], cur.from, cur.to, 10),
    prev ? metricBreakdown(clientId, "page", ["gsc.clicks"], prev.from, prev.to, 200) : [],
  ]);
  // One trend with a metric switch: clicks and times shown.
  const trend: DashboardWidget = { id: "seo-trend", kind: "line", title: "Search over time", metrics: ["gsc.clicks", "gsc.impressions"], x: 0, y: 0, w: 12, h: 4 };
  const trendData = await resolveWidgets([trend], { clientId, today: today ?? range.to, range, cmpRange, compareMode, ads: null, linked: ["gsc"], staff });

  const qBefore = new Map(queriesBefore.map((q) => [q.value, q.metrics]));
  const pBefore = new Map(pagesBefore.map((p) => [p.value, p.metrics]));
  const clicks = now?.["gsc.clicks"] ?? null;
  const clicksBefore = before?.["gsc.clicks"] ?? null;

  // The query behind most of the change in clicks, when one stands out. Only queries in this period's
  // list count (one missing from it isn't necessarily at zero), and only when clicks really moved.
  const net = clicks !== null && clicksBefore !== null ? clicks - clicksBefore : null;
  const changed = net !== null && clicksBefore ? Math.abs(net / clicksBefore) >= 0.05 : false;
  const movers = queriesNow.map((q) => ({ query: q.value, now: q.metrics["gsc.clicks"] ?? 0, before: qBefore.get(q.value)?.["gsc.clicks"] ?? 0 })).map((q) => ({ ...q, delta: q.now - q.before }));
  const driver = changed && net ? movers.filter((m) => Math.sign(m.delta) === Math.sign(net)).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0] : undefined;
  const driverShare = driver && net ? Math.min(driver.delta / net, 1) : 0;

  const lead: string[] = [];
  if (clicks !== null && clicksBefore !== null && clicksBefore > 0) {
    const pct = ((clicks - clicksBefore) / clicksBefore) * 100;
    lead.push(Math.abs(pct) < 5 ? `Clicks from Google search held steady at ${n0(clicks)}.` : `Clicks from Google search ${pct < 0 ? "fell" : "rose"} ${Math.round(Math.abs(pct))}%, from ${n0(clicksBefore)} to ${n0(clicks)}.`);
    if (driver && driverShare >= 0.3 && Math.abs(driver.delta) >= 10) {
      lead.push(`${driverShare >= 0.5 ? "Most of that" : "The biggest part"} is one search, “${driver.query}”: ${n0(driver.before)} → ${n0(driver.now)} clicks.`);
    }
  } else if (clicks !== null) {
    lead.push(`${n0(clicks)} clicks from Google search ${short(cur.from)}–${short(cur.to)}.`);
  }

  const cmp = prev ? `vs ${short(prev.from)}–${short(prev.to)}` : null;
  const ctrNow = now?.["gsc.ctr"] ?? null;
  const ctrBefore = before?.["gsc.ctr"] ?? null;
  const topQueries = queriesNow.slice(0, 10);

  if (!clicks && !now?.["gsc.impressions"] && topQueries.length === 0) {
    return <div className="card-frame"><EmptyState kind="no-activity" headingLevel={2} title="No search activity in this date range" message="Google reported no clicks or times shown. Try a longer date range." /></div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Summary" className="flex flex-col gap-1">
        <p className="max-w-[68ch] text-lg leading-snug font-medium tracking-[-0.01em]">{lead.join(" ") || "No search data for this period yet."}</p>
        <span className="flex flex-wrap items-center gap-1 text-xs text-text-3">
          Search Console · {gsc.name} · {gscThrough ? `through ${short(gscThrough)}` : "not synced yet"}
          <InfoTip label="About these figures" text={`${short(cur.from)}–${short(cur.to)}${cmp ? `, ${cmp}` : ""}. Google publishes Search Console data 2–3 days late, so the comparison covers the same number of days.`} />
        </span>
      </section>

      {now && (
        <FigureRow>
          <Figure label="Clicks from Google" info="Times someone clicked through to the site from regular (not paid) Google search results, as reported by Search Console." value={n0(clicks)} sub={<ChangeText c={change(clicks, clicksBefore, "up", (x) => formatNumber(x, 0))} />} />
          <Figure label="Times shown in Google" info="Impressions: how often the site appeared in Google search results." value={n0(now["gsc.impressions"])} sub={<ChangeText c={change(now["gsc.impressions"], before?.["gsc.impressions"] ?? null, "up", (x) => formatNumber(x, 0))} />} />
          <Figure label="Click rate" info="Clicks ÷ times shown." value={ctrNow === null ? "—" : formatPct(ctrNow)} sub={ctrBefore !== null && <span className="text-[13px] text-text-2">was {formatPct(ctrBefore)}</span>} />
          <Figure label="Average position" info="Average Search Console position across all searches, weighted by times shown. Lower is better." value={pos(now["gsc.position"])} sub={before?.["gsc.position"] != null && <span className="text-[13px] text-text-2">was {pos(before["gsc.position"])} · lower is better</span>} />
        </FigureRow>
      )}

      <DashboardGrid widgets={[trend]} data={trendData} currency="USD" staff={staff} hideEmpty />

      {topQueries.length > 0 && (
        <Section title="What people searched" aside={<span className="flex items-center gap-1">Top {topQueries.length} by clicks<InfoTip label="About searches" align="end" text="Every search Google reports for the site, including ones you don't track. Average position here covers all locations and devices, so it won't match a tracked keyword's position." /></span>}>
          <ResponsiveRows
            rows={topQueries}
            rowKey={(q) => q.value}
            head={[{ label: "Search" }, { label: "Clicks", align: "right" }, { label: "Change", align: "right" }, { label: "Times shown", align: "right" }, { label: "Avg. position", align: "right" }]}
            cells={(q) => {
              const b = qBefore.get(q.value);
              return [
                <span key="q" className="font-medium">{q.value}</span>,
                n0(q.metrics["gsc.clicks"]),
                prev ? <DeltaCount key="d" now={q.metrics["gsc.clicks"]} before={b?.["gsc.clicks"] ?? 0} /> : "—",
                n0(q.metrics["gsc.impressions"]),
                pos(q.metrics["gsc.position"]),
              ];
            }}
            mobile={(q) => (
              <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 [&>*:nth-child(even)]:text-right">
                <span className="text-sm font-medium">{q.value}</span>
                <span className="text-sm font-semibold tabular">{n0(q.metrics["gsc.clicks"])} clicks</span>
                <span className="text-[13px] text-text-2">Position {pos(q.metrics["gsc.position"])} · shown {n0(q.metrics["gsc.impressions"])} times</span>
                {prev ? <DeltaCount now={q.metrics["gsc.clicks"]} before={qBefore.get(q.value)?.["gsc.clicks"] ?? 0} /> : <span />}
              </div>
            )}
          />
        </Section>
      )}

      {pagesNow.length > 0 && (
        <Disclosure summary="View all metrics" hint="pages">
          <div className="mt-2 flex flex-col gap-4">
            <Section title="Pages people landed on from Google" aside="From Search Console">
              <ResponsiveRows
                rows={pagesNow}
                rowKey={(p) => p.value}
                head={[{ label: "Page" }, { label: "Clicks", align: "right" }, { label: "Change", align: "right" }, { label: "Times shown", align: "right" }]}
                cells={(p) => [
                  <span key="p" className="block max-w-[28rem] truncate font-medium" title={p.value}>{pathOf(p.value)}</span>,
                  n0(p.metrics["gsc.clicks"]),
                  prev ? <DeltaCount key="d" now={p.metrics["gsc.clicks"]} before={pBefore.get(p.value)?.["gsc.clicks"] ?? 0} /> : "—",
                  n0(p.metrics["gsc.impressions"]),
                ]}
                mobile={(p) => (
                  <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 [&>*:nth-child(even)]:text-right">
                    <span className="truncate text-sm font-medium">{pathOf(p.value)}</span>
                    <span className="text-sm font-semibold tabular">{n0(p.metrics["gsc.clicks"])} clicks</span>
                    <span />
                    {prev ? <DeltaCount now={p.metrics["gsc.clicks"]} before={pBefore.get(p.value)?.["gsc.clicks"] ?? 0} /> : <span />}
                  </div>
                )}
              />
            </Section>
          </div>
        </Disclosure>
      )}
    </div>
  );
}
