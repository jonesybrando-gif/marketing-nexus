// The client header's sync line, split in two: a quiet summary for the header's
// info tip ("Data synced 42 min ago · complete through Nov 29"), and whether a
// data-freshness warning must stay visible (a disconnected, failing, stale or
// never-synced account, or no ad account linked). Same rules as DataFreshness
// (components/reports/report-sections.tsx), which still draws the visible warning.

import { isAccountDisconnected, isAccountRetired } from "@/lib/account-health";
import { formatDate, relativeTime } from "@/lib/time";
import type { ClientReportHead } from "@/server/client-report";

export interface SyncSummary {
  /** One line for the info tip; null when no ad account is linked. */
  text: string | null;
  /** True when the visible warning (DataFreshness) should show in the header. */
  warn: boolean;
}

export function syncSummary(rep: Pick<ClientReportHead, "client" | "pacing">): SyncSummary {
  const metas = rep.pacing.accounts;
  if (metas.length === 0) return { text: null, warn: true };
  const syncs = metas.map((a) => a.lastSuccessfulSyncAt).filter((s): s is string => !!s).sort();
  const through = metas.map((a) => a.dataCompleteThrough).filter((d): d is string => !!d).sort();
  const problems = rep.client.accounts.filter((a) => {
    const m = metas.find((x) => x.id === a.id);
    if (isAccountRetired(a)) return false;
    return isAccountDisconnected(a) || a.syncRuns[0]?.status === "FAILED" || (m && !m.isDemo && (m.stale || !m.lastSuccessfulSyncAt));
  });
  const text = [syncs.length ? `Data synced ${relativeTime(syncs[0]).toLowerCase()}` : "Data not synced yet", through.length ? `complete through ${formatDate(through[0])}` : null].filter(Boolean).join(" · ");
  return { text, warn: problems.length > 0 };
}
