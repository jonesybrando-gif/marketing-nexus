import { Suspense } from "react";
import { prisma } from "@/server/db";
import { metricBreakdown } from "@/server/metrics/query";
import { keywordRankTable, type KeywordRankRow } from "@/server/metrics/rankings";
import { dateToIso, diffDays, type IsoDate } from "@/lib/pacing/dates";
import type { CompareMode, DateRange } from "@/lib/date-ranges";
import type { SessionUser } from "@/lib/access";
import { formatDate } from "@/lib/time";
import { formatNumber } from "@/lib/money";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { InfoTip } from "@/components/ui/info-tip";
import { DashboardGrid } from "@/components/dashboards/dashboard-grid";
import { resolveWidgets } from "@/server/dashboards/data";
import type { DashboardWidget } from "@/lib/dashboards/types";
import { Figure, FigureRow, ResponsiveRows, Section } from "@/components/channel/parts";
import { PositionChange, pathOf } from "@/components/seo/seo-parts";
import { RankingsPanel } from "@/app/(app)/clients/[id]/rankings/rankings-panel";

// The client's Keyword Rankings tab: how tracked keywords moved over the
// page's date range (lead sentence, first-page count, trend, biggest moves
// with Search Console clicks), then, for staff who can edit the client, the
// full tracking tools (formerly the /rankings page). Client logins and
// read-only staff see the summary and every tracked keyword's move.

const n0 = (n: number | null) => (n === null ? "—" : formatNumber(n, 0));
const pos = (n: number | null) => (n === null ? "—" : formatNumber(n, 1));
const short = (d: IsoDate) => formatDate(d, { month: "short", day: "numeric" });

type Props = { clientId: string; range: DateRange; cmpRange: DateRange | null; today?: IsoDate; compareMode?: CompareMode; staff: boolean; canEdit: boolean; user: SessionUser; addOpen?: boolean };

export function KeywordRankingsTab(props: Props) {
  return (
    <Suspense fallback={<SectionSkeleton tiles={2} cards={2} tallFirst={false} />}>
      <KeywordRankingsContent {...props} />
    </Suspense>
  );
}

async function KeywordRankingsContent(props: Props) {
  const { clientId, staff, canEdit, user, addOpen } = props;
  if (staff && canEdit) {
    // The tracking tools, with this range's summary above the positions table once there are keywords.
    return <RankingsPanel clientId={clientId} user={user} addOpen={addOpen} summary={<RankingsSummary {...props} />} />;
  }
  const rank = await prisma.dataAsset.findFirst({ where: { clientId, kind: "RANK_PROJECT" }, select: { id: true } });
  if (!rank) {
    return <div className="card-frame"><EmptyState kind="not-configured" headingLevel={2} title="Keyword tracking isn't set up yet" message={staff ? "Someone who manages this client can add keywords." : "Your agency can set it up."} /></div>;
  }
  return <RankingsSummary {...props} all />;
}

/** This range's movement for tracked keywords. `all`: list every keyword (read-only views), else the 10 biggest moves in a disclosure. */
async function RankingsSummary({ clientId, range, cmpRange, today, compareMode = "previous_period", staff, all = false }: Props & { all?: boolean }) {
  const rangeDays = Math.max(diffDays(range.from, range.to) + 1, 1);
  const [rank, gsc] = await Promise.all([
    prisma.dataAsset.findFirst({ where: { clientId, kind: "RANK_PROJECT" }, select: { dataCompleteThrough: true } }),
    prisma.dataAsset.findFirst({ where: { clientId, kind: "GSC_SITE" }, select: { id: true } }),
  ]);
  if (!rank) return null;
  const [keywords, queriesNow] = await Promise.all([
    // Change is measured from the day before the range starts, so "was" and "now" share one baseline.
    keywordRankTable(clientId, { to: range.to, days: rangeDays, changeDays: rangeDays }),
    gsc ? metricBreakdown(clientId, "query", ["gsc.clicks"], range.from, range.to, 400) : Promise.resolve([]),
  ]);
  if (keywords.length === 0) {
    return all ? <div className="card-frame"><EmptyState kind="no-activity" headingLevel={2} title="No keyword positions in this date range" message="Try a longer date range." /></div> : null;
  }
  const trend: DashboardWidget = { id: "rank-trend", kind: "line", title: "Keywords on Google's first page", metrics: ["rank.top10"], x: 0, y: 0, w: 12, h: 4 };
  const trendData = await resolveWidgets([trend], { clientId, today: today ?? range.to, range, cmpRange, compareMode, ads: null, linked: ["rank"], staff });

  // Where keywords rank now vs just before the period. A keyword that dropped out of the top 100 keeps its last known position as its start.
  const lastKnown = (k: KeywordRankRow) => [...k.history].reverse().find((h) => h.position !== null)?.position ?? null;
  const ranked = keywords.map((k) => ({ ...k, start: k.position !== null && k.change !== null ? k.position - k.change : k.position === null ? lastKnown(k) : null }));
  const inTop = (p: number | null, n: number) => p !== null && p <= n;
  const top3 = ranked.filter((k) => inTop(k.position, 3)).length;
  const top10 = ranked.filter((k) => inTop(k.position, 10)).length;
  const comparable = ranked.filter((k) => k.start !== null || k.position === null);
  const top10Before = ranked.filter((k) => inTop(k.start, 10)).length;
  const drop = (k: (typeof ranked)[number]) => (k.start === null ? 0 : (k.position ?? 101) - k.start);
  const biggestDrop = [...ranked].sort((a, b) => drop(b) - drop(a))[0];
  const lead = [`${top10} of ${ranked.length} tracked keywords are on Google's first page${comparable.length === ranked.length && top10 !== top10Before ? ` (${top10Before} just before this period)` : ""}.`];
  if (biggestDrop && drop(biggestDrop) >= 3) lead.push(`“${biggestDrop.keyword}” moved from ${pos(biggestDrop.start)} to ${biggestDrop.position === null ? "outside the top 100" : pos(biggestDrop.position)}.`);

  const multiLocation = new Set(ranked.map((k) => k.locationCode)).size > 1;
  const moved = [...ranked].sort((a, b) => Math.abs(drop(b)) - Math.abs(drop(a)) || (a.position ?? 999) - (b.position ?? 999));
  const shown = all ? moved.slice(0, 100) : moved.slice(0, 10);
  const clicksFor = (k: KeywordRankRow) => queriesNow.find((q) => q.value.toLowerCase() === k.keyword.toLowerCase())?.metrics["gsc.clicks"] ?? null;
  const through = rank.dataCompleteThrough ? dateToIso(rank.dataCompleteThrough) : null;

  const movesTable = (
    <Section
      title={all ? "Tracked keywords" : "Biggest moves"}
      aside={<span className="flex items-center gap-1">{all ? "Biggest moves first" : `Top ${shown.length} of ${ranked.length}`}<InfoTip label="About these moves" align="end" text="Change over the page's date range. Positions are checked daily for each keyword's location and device. Clicks come from Search Console when Google reports that exact search." /></span>}
    >
      <ResponsiveRows
        rows={shown}
        rowKey={(k) => k.keywordId}
        head={[{ label: "Keyword" }, { label: "Position", align: "right" }, { label: "Change", align: "right" }, { label: "Clicks", align: "right" }, { label: "Ranking page" }]}
        cells={(k) => [
          <span key="k" className="font-medium">{k.keyword}{multiLocation && <span className="block text-xs font-normal text-text-3">{k.locationName} · {k.device}</span>}</span>,
          k.position === null ? <span key="p" className="text-text-3">Not in top 100</span> : formatNumber(k.position, 0),
          <PositionChange key="c" change={k.change} out={k.position === null && k.start !== null} />,
          n0(clicksFor(k)),
          <span key="u" className="block max-w-64 truncate text-text-2" title={k.url ?? undefined}>{k.url ? pathOf(k.url) : "—"}</span>,
        ]}
        mobile={(k) => (
          <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 [&>*:nth-child(even)]:text-right">
            <span className="text-sm font-medium">{k.keyword}{multiLocation && <span className="block text-xs font-normal text-text-3">{k.locationName}</span>}</span>
            <span className="text-lg font-semibold tabular">{k.position ?? "—"}</span>
            <span className="text-[13px] text-text-2">{clicksFor(k) !== null ? `${n0(clicksFor(k))} clicks` : k.url ? pathOf(k.url) : ""}</span>
            <PositionChange change={k.change} out={k.position === null && k.start !== null} />
          </div>
        )}
      />
    </Section>
  );

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Summary" className="flex flex-col gap-1">
        <p className="max-w-[68ch] text-lg leading-snug font-medium tracking-[-0.01em]">{lead.join(" ")}</p>
        <span className="flex flex-wrap items-center gap-1 text-xs text-text-3">
          Keywords checked daily{through ? `, last ${short(through)}` : ""}
          <InfoTip label="About these figures" text={`${short(range.from)}–${short(range.to)}. Each keyword's change is measured from the day before the range starts.`} />
        </span>
      </section>
      <FigureRow>
        <Figure label="Tracked keywords in top 10" info="Keywords you track whose latest daily check is on Google's first page." value={<>{top10} <span className="text-base font-medium text-text-3">of {ranked.length}</span></>} sub={comparable.length === ranked.length && <span className="text-[13px] text-text-2">was {top10Before}</span>} />
        <Figure label="In the top 3" info="Keywords whose latest daily check is in Google's first three results." value={top3} />
      </FigureRow>
      <DashboardGrid widgets={[trend]} data={trendData} currency="USD" staff={staff} hideEmpty />
      {all ? movesTable : (
        <Disclosure summary="Biggest moves in this date range" hint={`${shown.length} keywords`}>
          <div className="mt-2">{movesTable}</div>
        </Disclosure>
      )}
    </div>
  );
}
