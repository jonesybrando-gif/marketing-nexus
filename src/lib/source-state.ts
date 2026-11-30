// Which "nothing to show" state a client's linked data source is in (brief:
// client refinement, section 11), so a tab never shows empty charts for a
// source that is still importing or has stopped working. Pure, so tests can
// check that unavailable data is never shown as zero performance.

import type { EmptyKind } from "./empty-states";

export interface SourceAssetLite {
  status: "ACTIVE" | "NEEDS_REAUTH" | "DISCONNECTED" | "PENDING_APPROVAL";
  lastError: string | null;
  lastSuccessfulSyncAt: Date | string | null;
  dataCompleteThrough: Date | string | null;
}

/**
 * - not-connected: nothing linked to this client.
 * - connection-failed: every monitored asset needs reconnecting or its last sync failed, and none has data yet.
 * - syncing: linked, but no sync has finished and no data has arrived yet (the first import).
 * - null: there is data to show (any problem on top of it is shown as a note, not instead of the data).
 * Assets set to "Don't monitor" keep their history, so they still count as having data.
 */
export function sourceEmptyKind(assets: SourceAssetLite[]): Extract<EmptyKind, "not-connected" | "connection-failed" | "syncing"> | null {
  if (assets.length === 0) return "not-connected";
  if (assets.some((a) => a.dataCompleteThrough || a.lastSuccessfulSyncAt)) return null;
  const monitored = assets.filter((a) => a.status !== "DISCONNECTED");
  if (monitored.length === 0) return "not-connected";
  if (monitored.every((a) => a.status === "NEEDS_REAUTH" || !!a.lastError)) return "connection-failed";
  return "syncing";
}
