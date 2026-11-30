/**
 * Whether an ad account counts as disconnected. An account someone stopped
 * tracking, or replaced with another account on the client's Ad accounts page,
 * keeps its history but has no connection: it is retired, not broken, so it
 * must not raise "Ad account disconnected".
 */
export function isAccountDisconnected(a: { status: string; connectionId?: string | null; isDemo?: boolean; monitored?: boolean }): boolean {
  if (a.status !== "DISCONNECTED" && a.status !== "NEEDS_REAUTH") return false;
  const monitored = a.monitored ?? (!!a.isDemo || !!a.connectionId);
  return monitored;
}

/** Retired: kept for history only, no longer synced (stopped tracking or replaced). */
export function isAccountRetired(a: { status: string; connectionId?: string | null; isDemo?: boolean }): boolean {
  return !a.isDemo && !a.connectionId && a.status === "DISCONNECTED";
}

/**
 * The status to show for a linked ad account on the client's Ad accounts page:
 * the account's own problem (NEEDS_REAUTH, PENDING_APPROVAL) wins over a
 * healthy login, so an account that lost access never reads "Syncing".
 * Otherwise the login's status, then the account's.
 */
export function accountDisplayStatus(account: string, connection?: string | null): string {
  if (account === "NEEDS_REAUTH" || account === "PENDING_APPROVAL") return account;
  return connection ?? account;
}
