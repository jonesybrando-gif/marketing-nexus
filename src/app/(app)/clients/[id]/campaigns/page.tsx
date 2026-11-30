import Link from "next/link";
import { clientBackHref } from "@/lib/client-nav";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { isoToDate, todayInTimeZone } from "@/lib/pacing/dates";
import { PRESET_LABEL, resolveRange, type RangePreset } from "@/lib/date-ranges";
import { formatDate } from "@/lib/time";
import { getClientTemplate } from "@/server/report-templates";
import { formatMoney } from "@/lib/money";
import { PlatformLabel } from "@/components/platform-badge";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { setAllCampaignsIncludedAction, setCampaignIncludedAction, setIncludeNewCampaignsAction } from "./actions";
import { ActionButton } from "@/components/action-button";

export const dynamic = "force-dynamic";

export default async function ClientCampaignsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string; error?: string; range?: string; from?: string; to?: string } & Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireClientEdit(id);
  const client = await prisma.client.findUniqueOrThrow({
    where: { id },
    select: {
      name: true,
      timezone: true,
      currency: true,
      accounts: {
        orderBy: [{ platform: "asc" }, { name: "asc" }],
        select: {
          id: true, name: true, platform: true, currency: true, status: true, includeNewCampaigns: true,
          campaigns: { select: { id: true, name: true, status: true, excludedAt: true, _count: { select: { budgets: true } } } },
        },
      },
    },
  });
  const today = todayInTimeZone(client.timezone);
  // Spend covers the same dates as the report the user came from (else the report's default range).
  const { template } = await getClientTemplate(user.agencyId, id);
  const preset: RangePreset = sp.range && sp.range in PRESET_LABEL ? (sp.range as RangePreset) : template.defaultRange;
  let range;
  try {
    range = resolveRange(preset, today, { from: sp.from, to: sp.to });
  } catch {
    range = resolveRange(template.defaultRange, today);
  }
  const rangeQuery = `range=${preset}${preset === "custom" ? `&from=${range.from}&to=${range.to}` : ""}`;
  const rangeText = `${PRESET_LABEL[preset]}: ${formatDate(range.from)} – ${formatDate(range.to, { month: "short", day: "numeric", year: "numeric" })}`;
  const accountIds = client.accounts.map((a) => a.id);
  const spend = accountIds.length
    ? await prisma.dailyPerformance.groupBy({
        by: ["campaignId"],
        where: { accountId: { in: accountIds }, campaignId: { not: null }, date: { gte: isoToDate(range.from), lte: isoToDate(range.to) } },
        _sum: { costMinor: true },
      })
    : [];
  const spendIn = new Map(spend.map((s) => [s.campaignId!, Number(s._sum.costMinor ?? 0)]));
  const includedSpend = (a: (typeof client.accounts)[number]) => a.campaigns.filter((c) => !c.excludedAt).reduce((sum, c) => sum + (spendIn.get(c.id) ?? 0), 0);
  // One total for the page, when every account reports in the same currency.
  const includedTotal = client.accounts.length && new Set(client.accounts.map((a) => a.currency)).size === 1 ? client.accounts.reduce((sum, a) => sum + includedSpend(a), 0) : null;

  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-6">
      <div>
        <Link href={clientBackHref(id, { ...sp, range: preset }, "settings")} className="inline-flex items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" /> {client.name}</Link>
        <h1 className="mt-1 type-page-title">Campaigns</h1>
        <p className="text-sm text-text-2">
          Choose which campaigns count for {client.name}. Nothing changes in the ad account.{" "}
          <InfoTip label="About campaigns to track" text="A removed campaign is left out of the dashboard, reports, share links, exports, budgets and alerts. Its data keeps syncing, so you can add it back at any time." />
        </p>
        <p className="mt-1 text-sm text-text-3">
          Spend shown for {rangeText}, the same dates as the report.
          {includedTotal !== null && <> Included campaigns spent <strong className="font-medium text-text-2">{formatMoney(includedTotal, client.accounts[0].currency, { whole: true })}</strong>.</>}
        </p>
      </div>
      {sp.notice && <p className="rounded-lg border border-border bg-good-bg px-4 py-3 text-sm text-good-ink" role="status">{sp.notice}</p>}
      {sp.error && <p className="rounded-lg border border-border bg-critical-bg px-4 py-3 text-sm text-critical-ink" role="alert">{sp.error}</p>}

      {client.accounts.length === 0 && (
        <Card>
          <CardContent className="py-6 text-sm text-text-2">
            No ad accounts are linked yet. <Link href={`/clients/${id}/accounts`} className="font-medium text-brand-text underline">Link an ad account</Link> and its campaigns appear here after the first sync.
          </CardContent>
        </Card>
      )}

      {client.accounts.map((a) => {
        // Included first, then by spend in the period, so the campaigns that matter are on top.
        const campaigns = [...a.campaigns].sort((x, y) => Number(!!x.excludedAt) - Number(!!y.excludedAt) || (spendIn.get(y.id) ?? 0) - (spendIn.get(x.id) ?? 0) || x.name.localeCompare(y.name));
        const removed = campaigns.filter((c) => c.excludedAt).length;
        // Included campaigns with no spend in the period are folded away; removed ones stay visible.
        const active = campaigns.filter((c) => c.excludedAt || (spendIn.get(c.id) ?? 0) > 0);
        const idle = campaigns.filter((c) => !active.includes(c));
        const table = (rows: typeof campaigns) => (
          // relative: the visually hidden "Action" header stays inside the scroll area on phones.
          <div className="relative">
          <Table>
            <THead>
              <tr><TH className="pl-5">Campaign</TH><TH className="hidden md:table-cell">Status</TH><TH className="hidden text-right md:table-cell">Spend</TH><TH className="hidden md:table-cell">In reports</TH><TH className="pr-5 text-right"><span className="sr-only">Action</span></TH></tr>
            </THead>
            <TBody>
              {rows.map((c) => {
                const budgeted = c._count.budgets > 0;
                return (
                  <TR key={c.id} className={c.excludedAt ? "text-text-3" : undefined}>
                    <TD className="pl-5 font-medium">
                      {c.name}
                      {/* Phones: status, spend and inclusion under the name instead of three more columns. */}
                      <span className="mt-0.5 block text-xs font-normal text-text-2 md:hidden">
                        {c.status.toLowerCase()} · {formatMoney(spendIn.get(c.id) ?? 0, a.currency, { whole: true })} · {c.excludedAt ? "Removed" : "Included"}
                      </span>
                    </TD>
                    <TD className="hidden text-xs md:table-cell">{c.status.toLowerCase()}</TD>
                    <TD className="hidden text-right md:table-cell">{formatMoney(spendIn.get(c.id) ?? 0, a.currency, { whole: true })}</TD>
                    <TD className="hidden md:table-cell">{c.excludedAt ? <Badge>Removed</Badge> : <Badge variant="good">Included</Badge>}</TD>
                    <TD className="pr-5">
                      <div className="flex justify-end">
                        {c.excludedAt ? (
                          <ActionButton action={setCampaignIncludedAction.bind(null, id, c.id, true, rangeQuery)} label="Add back" />
                        ) : (
                          <ActionButton
                            action={setCampaignIncludedAction.bind(null, id, c.id, false, rangeQuery)}
                            label="Remove"
                            variant="ghost"
                            disabled={budgeted}
                            title={budgeted ? "This campaign has its own budget. Delete that budget first." : undefined}
                            confirm={`Remove ${c.name} from ${client.name}'s reports? You can add it back later.`}
                          />
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          </div>
        );
        return (
          <Card key={a.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <CardTitle className="flex flex-wrap items-center gap-2"><PlatformLabel platform={a.platform} /> <span>{a.name}</span>{a.status === "DISCONNECTED" && <Badge>No longer synced</Badge>}</CardTitle>
                  <CardDescription>
                    {campaigns.length - removed} of {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"} in reports, spending {formatMoney(includedSpend(a), a.currency, { whole: true })}
                    {" · "}New campaigns: {a.includeNewCampaigns ? "added automatically" : "start out removed"}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton
                    action={setIncludeNewCampaignsAction.bind(null, id, a.id, !a.includeNewCampaigns, rangeQuery)}
                    label={a.includeNewCampaigns ? "Don't add new campaigns automatically" : "Add new campaigns automatically"}
                    variant="ghost"
                  />
                  {removed > 0 && <ActionButton action={setAllCampaignsIncludedAction.bind(null, id, a.id, true, rangeQuery)} label="Add all back" />}
                  {removed < campaigns.length && (
                    <ActionButton action={setAllCampaignsIncludedAction.bind(null, id, a.id, false, rangeQuery)} label="Remove all" confirm={`Remove every campaign in ${a.name} from ${client.name}'s reports? Campaigns with their own budget are kept.`} />
                  )}
                </div>
              </div>
            </CardHeader>
            {campaigns.length === 0 ? (
              <CardContent><EmptyState kind="syncing" size="sm" message="No campaigns yet. They appear after the account's next sync." /></CardContent>
            ) : (
              <>
                {active.length > 0 && table(active)}
                {idle.length > 0 && (
                  <details className="group border-t border-border">
                    <summary className="cursor-pointer px-5 py-3 text-sm text-text-2 hover:text-text">
                      {idle.length} campaign{idle.length === 1 ? "" : "s"} with no spend in this period
                    </summary>
                    {table(idle)}
                  </details>
                )}
                <div className="h-4" />
              </>
            )}
          </Card>
        );
      })}
      <p className="text-xs text-text-3">New campaigns appear after the next hourly sync. Create or delete campaigns in the ad platform.</p>
    </div>
  );
}
