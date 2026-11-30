import Link from "next/link";
import { clientBackHref } from "@/lib/client-nav";
import { ChevronLeft, Plus, Search, Settings2 } from "lucide-react";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { agencyDataForSeoConnection, dataForSeoBalance, formatUsd } from "@/server/data-sources/dataforseo/account";
import { activeItemCount, clientRankProject } from "@/server/data-sources/dataforseo/projects";
import { serpCheckPriceUsd } from "@/server/data-sources/dataforseo/pricing";
import { keywordRankTable, type KeywordRankRow } from "@/server/metrics/rankings";
import { guessDefaultLocation, searchConsoleDomain } from "@/server/metrics/rank-suggestions";
import { DEFAULT_DEVICE, DEFAULT_LOCATION_CODE, DEFAULT_LOCATION_NAME, rankCostEstimate, rankCostLine, rankDefaultsSummary, readRankSettings, shortLocationName } from "@/lib/rankings";
import { relativeTime } from "@/lib/time";
import { Banner } from "@/components/ui/banner";
import { Disclosure } from "@/components/ui/disclosure";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusLabel } from "@/components/ui/status-label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { ActionButton } from "@/components/action-button";
import { setRankProjectPaused } from "./actions";
import { AddKeywordsPanel, RankProjectForm, SuggestionsPanel } from "./forms";
import { RankTable, type ArchivedItem } from "./rank-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Keyword rankings" };

export default async function RankingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const back = clientBackHref(id, await searchParams, "settings");
  const user = await requireClientEdit(id);
  const [client, connection, asset] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id }, select: { name: true } }),
    agencyDataForSeoConnection(user.agencyId),
    clientRankProject(id),
  ]);
  const price = serpCheckPriceUsd();
  const [rows, tracked, archivedRows, agencyItems, { balance, error: balanceError }, gscDomain, guessed] = await Promise.all([
    asset ? keywordRankTable(id, { days: 30 }) : Promise.resolve([] as KeywordRankRow[]),
    asset ? activeItemCount(asset.id) : Promise.resolve(0),
    asset ? prisma.trackedKeyword.findMany({ where: { assetId: asset.id, archivedAt: { not: null } }, orderBy: { archivedAt: "desc" }, take: 200, select: { id: true, keyword: true, locationCode: true, locationName: true, device: true, archivedAt: true } }) : Promise.resolve([]),
    connection ? prisma.trackedKeyword.count({ where: { active: true, asset: { connectionId: connection.id, status: { not: "DISCONNECTED" } } } }) : Promise.resolve(0),
    dataForSeoBalance(connection),
    asset ? Promise.resolve(null) : searchConsoleDomain(id),
    asset || !connection ? Promise.resolve(null) : guessDefaultLocation(id, user.agencyId).catch(() => null),
  ]);
  const settings = readRankSettings(asset?.settings);
  const defaultLocation = asset
    ? { code: settings.locationCode, name: settings.locationName ?? DEFAULT_LOCATION_NAME }
    : guessed ?? { code: DEFAULT_LOCATION_CODE, name: DEFAULT_LOCATION_NAME };
  const defaultDevice = asset ? settings.device : DEFAULT_DEVICE;
  const cost = rankCostEstimate(tracked, price);
  const paused = asset?.status === "DISCONNECTED";
  const lastRunAt = asset?.settings && typeof asset.settings === "object" && "lastRunAt" in asset.settings ? String((asset.settings as Record<string, unknown>).lastRunAt) : null;
  const archived: ArchivedItem[] = archivedRows.map((a) => ({ id: a.id, keyword: a.keyword, locationName: shortLocationName(a.locationName, a.locationCode), device: a.device, archivedAt: a.archivedAt!.toISOString() }));

  const lastCheckAt = asset?.lastSuccessfulSyncAt?.toISOString() ?? lastRunAt;
  const lastCheck = lastCheckAt ? `Last check ${relativeTime(lastCheckAt)}` : "No checks yet";
  const hasKeywords = rows.length > 0 || archived.length > 0;
  const isAdmin = user.role === "AGENCY_ADMIN";
  // Cost now and the agency's DataForSEO balance: shown where keywords are added and in the settings.
  const costLine = (
    <p className="type-small text-text-2">
      {rankCostLine(tracked, price)}{" "}
      Agency balance: <span className={`font-semibold tabular ${balance !== null && balance < 1 ? "text-critical-ink" : "text-text"}`}>{formatUsd(balance)}</span>
      {balance !== null && balance > 0 && cost.perDay > 0 && <> · covers this client for about {Math.floor(balance / cost.perDay).toLocaleString("en-US")} days</>}
      {balanceError && <span className="text-warning-ink" title={isAdmin ? balanceError : undefined}> · balance unavailable</span>}
    </p>
  );
  const addDrawer = (variant: "default" | "outline") => (
    <Drawer label="Add keywords" variant={variant} icon={<Plus className="h-4 w-4" aria-hidden />}>
      <div className="flex flex-col gap-4">
        <AddKeywordsPanel clientId={id} tracked={tracked} defaultLocation={defaultLocation} defaultDevice={defaultDevice} pricePerCheck={price} agencyItems={agencyItems} />
        {costLine}
      </div>
    </Drawer>
  );
  const discoverDrawer = (
    <Drawer label="Discover keywords" title="Discover keywords" icon={<Search className="h-4 w-4" aria-hidden />}>
      <SuggestionsPanel clientId={id} />
    </Drawer>
  );

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <div>
        <Link href={back} className="inline-flex min-h-11 items-center gap-1 text-sm text-text-2 hover:text-text md:min-h-0"><ChevronLeft className="h-4 w-4" aria-hidden /> {client.name}</Link>
        <h1 className="mt-1 type-page-title">Keyword rankings</h1>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-2">
          {asset ? (
            <>
              <span className="font-medium text-text">{asset.externalId}</span>
              <span aria-hidden>·</span>
              {paused ? <StatusLabel tone="warning">Checks paused</StatusLabel> : <span>{lastCheck}</span>}
              {settings.pendingTasks.length > 0 && <span>· {settings.pendingTasks.length} in progress</span>}
            </>
          ) : (
            <span>Daily Google positions for {client.name}.</span>
          )}
          <InfoTip label="About tracked keywords" text="Exact Google organic positions, checked once a day (top 100 results) through DataForSEO. Add the “Keyword rankings” dashboard template to show them to the client." />
        </p>
      </div>

      {!connection ? (
        <Card>
          <EmptyState
            kind="not-connected"
            headingLevel={2}
            title="Connect DataForSEO first"
            message={<>Rank checks run on your agency&apos;s DataForSEO account. {isAdmin ? "Add the API login in Connections." : "Ask an administrator to connect it."}</>}
            action={isAdmin ? { href: "/integrations", label: "Open Connections" } : undefined}
          />
        </Card>
      ) : !asset ? (
        <Card>
          <CardHeader>
            <CardTitle>Set up rank tracking</CardTitle>
            <CardDescription>Enter the website. Location and device are defaults for new keywords.</CardDescription>
          </CardHeader>
          <CardContent>
            <RankProjectForm clientId={id} domain={gscDomain ?? undefined} location={defaultLocation} device={defaultDevice} isNew />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Keyword actions">
            {hasKeywords && addDrawer("default")}
            {hasKeywords && discoverDrawer}
            <Drawer label="Tracking settings" icon={<Settings2 className="h-4 w-4" aria-hidden />}>
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 basis-60 type-small text-text-2">
                    {rankDefaultsSummary(asset.externalId, shortLocationName(defaultLocation.name, defaultLocation.code), defaultDevice)}{" "}
                    {paused ? "Paused." : `${lastCheck}.`}
                  </p>
                  <ActionButton action={setRankProjectPaused.bind(null, id, !paused)} label={paused ? "Resume checks" : "Pause checks"} variant="outline" />
                </div>
                <RankProjectForm clientId={id} domain={asset.externalId} location={defaultLocation} device={defaultDevice} isNew={false} />
                {costLine}
              </div>
            </Drawer>
          </div>

          {asset.lastError && <Banner tone="critical" role="alert">{asset.lastError}</Banner>}
          {connection.status !== "ACTIVE" && <Banner tone="critical">The agency&apos;s DataForSEO login needs reconnecting in Connections.</Banner>}

          {hasKeywords ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1">Positions <InfoTip label="About positions" text="Latest check for each keyword. Changes compare with 7 and 30 days earlier; ▲ means it moved up. “>100” means the site isn't in the top 100. Select items to change their location or device, pause, archive or delete them." /></CardTitle>
                {settings.taskErrors.length > 0 && (
                  <Disclosure summary={`${settings.taskErrors.length} check${settings.taskErrors.length === 1 ? "" : "s"} failed on the last run`} hint="retried automatically">
                    <ul className="list-disc pl-5 type-small text-warning-ink">{settings.taskErrors.map((e, i) => <li key={i}>{e.keyword}: {e.message}</li>)}</ul>
                  </Disclosure>
                )}
              </CardHeader>
              <CardContent>
                <RankTable clientId={id} rows={rows} archived={archived} defaultLocation={defaultLocation} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <EmptyState kind="not-configured" headingLevel={2} title="Add your first keywords" message="Paste your own or pick from Search Console searches.">
                <div className="flex flex-wrap justify-center gap-2">
                  {addDrawer("default")}
                  {discoverDrawer}
                </div>
              </EmptyState>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
