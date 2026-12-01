import type { PlatformKey } from "./platforms";

/** One campaign's figures for the report's range (the page's campaign table and the PDF's). */
export interface ReportCampaignRow {
  id: string;
  name: string;
  platform: PlatformKey;
  status: string;
  costMinor: number;
  clicks: number;
  conversions: number;
  conversionValueMinor: number;
  impressions: number;
  leads: number;
  accountId: string;
  accountName: string;
}

interface CampaignSource {
  accountScope?: { ids: string[] | null } | null;
  client: { accounts: { id: string; name: string; platform: string; campaigns: { id: string; name: string; status: string }[] }[] };
  perf: { byCampaign: Record<string, { costMinor: number; clicks: number; conversions: number; conversionValueMinor: number; impressions: number; leads: number } | undefined> };
}

/** Every campaign of the accounts the report adds up (the account selector, one currency), and one platform when asked. */
export function campaignRows(rep: CampaignSource, platform?: PlatformKey): ReportCampaignRow[] {
  const ids = rep.accountScope?.ids;
  return rep.client.accounts
    .filter((a) => (!ids || ids.includes(a.id)) && (!platform || a.platform === platform))
    .flatMap((a) =>
      a.campaigns.map((cmp) => {
        const m = rep.perf.byCampaign[cmp.id];
        return {
          id: cmp.id,
          name: cmp.name,
          platform: a.platform as PlatformKey,
          status: cmp.status,
          costMinor: m?.costMinor ?? 0,
          clicks: m?.clicks ?? 0,
          conversions: m?.conversions ?? 0,
          conversionValueMinor: m?.conversionValueMinor ?? 0,
          impressions: m?.impressions ?? 0,
          leads: m?.leads ?? 0,
          accountId: a.id,
          accountName: a.name,
        };
      }),
    );
}
