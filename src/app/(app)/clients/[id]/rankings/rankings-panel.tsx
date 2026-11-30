import { Search, Settings2 } from "lucide-react";
import { prisma } from "@/server/db";
import type { SessionUser } from "@/lib/access";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { ActionButton } from "@/components/action-button";
import { SetupDrawer } from "@/components/client-setup/setup-panel";
import { adminNames } from "@/components/client-setup/source-setup";
import { setRankProjectPaused } from "./actions";
import { AddKeywordsPanel, RankProjectForm, SuggestionsPanel } from "./forms";
import { RankTable, type ArchivedItem } from "./rank-table";
import { Plus } from "lucide-react";

/**
 * Keyword tracking for one client (staff who can edit it): set-up, Add and
 * Discover keywords, tracking settings and the positions table. Rendered in the
 * client's Keyword Rankings tab (formerly the /clients/[id]/rankings page,
 * which now opens that tab). `addOpen`: ?setup=keywords asked for the Add panel.
 */
export async function RankingsPanel({ clientId, user, addOpen = false, summary }: { clientId: string; user: SessionUser; addOpen?: boolean; summary?: React.ReactNode }) {
  const [client, connection, asset] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { name: true } }),
    agencyDataForSeoConnection(user.agencyId),
    clientRankProject(clientId),
  ]);
  const price = serpCheckPriceUsd();
  const [rows, tracked, archivedRows, agencyItems, { balance, error: balanceError }, gscDomain, guessed] = await Promise.all([
    asset ? keywordRankTable(clientId, { days: 30 }) : Promise.resolve([] as KeywordRankRow[]),
    asset ? activeItemCount(asset.id) : Promise.resolve(0),
    asset ? prisma.trackedKeyword.findMany({ where: { assetId: asset.id, archivedAt: { not: null } }, orderBy: { archivedAt: "desc" }, take: 200, select: { id: true, keyword: true, locationCode: true, locationName: true, device: true, archivedAt: true } }) : Promise.resolve([]),
    connection ? prisma.trackedKeyword.count({ where: { active: true, asset: { connectionId: connection.id, status: { not: "DISCONNECTED" } } } }) : Promise.resolve(0),
    dataForSeoBalance(connection),
    asset ? Promise.resolve(null) : searchConsoleDomain(clientId),
    asset || !connection ? Promise.resolve(null) : guessDefaultLocation(clientId, user.agencyId).catch(() => null),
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
    <SetupDrawer panel="keywords" label="Add keywords" variant={variant} defaultOpen={addOpen} icon={<Plus className="h-4 w-4" aria-hidden />}>
      <div className="flex flex-col gap-4">
        <AddKeywordsPanel clientId={clientId} tracked={tracked} defaultLocation={defaultLocation} defaultDevice={defaultDevice} pricePerCheck={price} agencyItems={agencyItems} />
        {costLine}
      </div>
    </SetupDrawer>
  );
  const discoverDrawer = (
    <Drawer label="Discover keywords" title="Discover keywords" icon={<Search className="h-4 w-4" aria-hidden />}>
      <SuggestionsPanel clientId={clientId} />
    </Drawer>
  );

  // Rank checks run on the agency's DataForSEO account: without it, only an admin can do anything.
  if (!connection) {
    return (
      <Card>
        <EmptyState
          kind="not-connected"
          headingLevel={2}
          title="Track your first keywords"
          message={isAdmin ? "Rank checks run on your agency's DataForSEO account. Connect it once, then add keywords here." : `Rank checks run on your agency's DataForSEO account. Ask ${await adminNames(user.agencyId)} to connect it.`}
          action={isAdmin ? { href: "/integrations/dataforseo", label: "Connect DataForSEO" } : undefined}
        />
      </Card>
    );
  }
  // No project yet: the website and defaults first (the site from Search Console when linked), then keywords.
  if (!asset) {
    return (
      <Card>
        <EmptyState kind="not-configured" headingLevel={2} title="Track your first keywords" message="Follow daily Google positions for the searches that matter most.">
          <SetupDrawer panel="keywords" label="Add keywords" title="Track keywords" defaultOpen={addOpen} icon={<Plus className="h-4 w-4" aria-hidden />}>
            <div className="flex flex-col gap-3">
              <p className="type-small text-text-2">First, the website and where to check from. You add keywords next.</p>
              <RankProjectForm clientId={clientId} domain={gscDomain ?? undefined} location={defaultLocation} device={defaultDevice} isNew stacked />
            </div>
          </SetupDrawer>
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-1.5 type-small text-text-2">
          <span className="font-medium text-text">{asset.externalId}</span>
          <span aria-hidden>·</span>
          {paused ? <StatusLabel tone="warning">Checks paused</StatusLabel> : <span>{lastCheck}</span>}
          {settings.pendingTasks.length > 0 && <span>· {settings.pendingTasks.length} in progress</span>}
          <InfoTip label="About tracked keywords" text={`Exact Google organic positions for ${client.name}, checked once a day (top 100 results) through DataForSEO. Add the “Keyword rankings” dashboard template to show them to the client.`} />
        </p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Keyword actions">
          {hasKeywords && addDrawer("outline")}
          {hasKeywords && discoverDrawer}
          <Drawer label="Tracking settings" icon={<Settings2 className="h-4 w-4" aria-hidden />}>
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="min-w-0 flex-1 basis-60 type-small text-text-2">
                  {rankDefaultsSummary(asset.externalId, shortLocationName(defaultLocation.name, defaultLocation.code), defaultDevice)}{" "}
                  {paused ? "Paused." : `${lastCheck}.`}
                </p>
                <ActionButton action={setRankProjectPaused.bind(null, clientId, !paused)} label={paused ? "Resume checks" : "Pause checks"} variant="outline" />
              </div>
              <RankProjectForm clientId={clientId} domain={asset.externalId} location={defaultLocation} device={defaultDevice} isNew={false} />
              {costLine}
            </div>
          </Drawer>
        </div>
      </div>

      {asset.lastError && <Banner tone="critical" role="alert">{asset.lastError}</Banner>}
      {connection.status !== "ACTIVE" && <Banner tone="critical">The agency&apos;s DataForSEO login needs reconnecting in Connections.</Banner>}

      {hasKeywords ? (
        <>
          {summary}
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
              <RankTable clientId={clientId} rows={rows} archived={archived} defaultLocation={defaultLocation} />
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <EmptyState kind="not-configured" headingLevel={2} title="Track your first keywords" message="Paste your own or pick from Search Console searches.">
            <div className="flex flex-wrap justify-center gap-2">
              {addDrawer("default")}
              {discoverDrawer}
            </div>
          </EmptyState>
        </Card>
      )}
    </div>
  );
}
