import "server-only";
import type { Platform } from "@prisma/client";
import { prisma } from "./db";
import type { RemoteAccount } from "./integrations/types";

// Linking an account to a client replaces whatever that client tracked for the
// platform, unless the caller asks to keep the others (a business can run ads
// from two accounts, e.g. the agency's and its own). A replaced account stops
// syncing; its history is kept. Re-linking an account the client already tracks
// (say, with a new login) never touches its other accounts.
//
// One ad account can be shared by several clients (e.g. an agency account that
// holds campaigns for several practices). Each client gets its own record and
// its own campaign selection. When a client joins an account another client
// already tracks, every campaign starts out left out of the new client's
// reports, so no spend is counted twice until its own campaigns are added.

export type LinkResult =
  | { ok: true; accountIds: string[]; replaced: number; /** Other clients already tracking this account. */ sharedWith: string[] }
  | { ok: false; error: string };

export async function linkAccountToClient(opts: {
  agencyId: string;
  clientId: string;
  connectionId: string;
  remote: RemoteAccount;
  /** GOOGLE_ADS and/or GOOGLE_LSA for Google; the connection's platform otherwise. */
  platforms: Platform[];
  /** Track this account alongside the client's others on the platform instead of replacing them. */
  keepOthers?: boolean;
}): Promise<LinkResult> {
  const { agencyId, clientId, connectionId, remote, platforms, keepOthers = false } = opts;
  if (remote.isManager) return { ok: false, error: "That's a manager account. Choose the client's own advertising account." };

  return prisma.$transaction(async (tx) => {
    const accountIds: string[] = [];
    const sharedWith = new Set<string>();
    let replaced = 0;
    for (const platform of platforms) {
      const elsewhere = await tx.adAccount.findMany({
        where: { platform, externalId: remote.externalId, isDemo: false, status: { not: "DISCONNECTED" }, clientId: { not: clientId }, client: { agencyId } },
        select: { client: { select: { name: true } } },
      });
      for (const e of elsewhere) sharedWith.add(e.client.name);
      const alreadyTracked = await tx.adAccount.count({ where: { clientId, platform, isDemo: false, status: { not: "DISCONNECTED" }, externalId: remote.externalId } });
      if (!keepOthers && !alreadyTracked) {
        const { count } = await tx.adAccount.updateMany({
          where: { clientId, platform, isDemo: false, status: { not: "DISCONNECTED" }, externalId: { not: remote.externalId } },
          data: { status: "DISCONNECTED", connectionId: null },
        });
        replaced += count;
      }
      const data = {
        connectionId,
        name: platform === "GOOGLE_LSA" ? `${remote.name} — Local Services` : remote.name,
        currency: remote.currency,
        timezone: remote.timezone || null,
        loginCustomerId: remote.loginCustomerId ?? null,
        isDemo: false,
        status: "ACTIVE" as const,
      };
      const row = await tx.adAccount.upsert({
        where: { platform_externalId_clientId: { platform, externalId: remote.externalId, clientId } },
        update: data,
        // Shared with another client: start with every campaign left out.
        create: { ...data, clientId, platform, externalId: remote.externalId, includeNewCampaigns: elsewhere.length === 0 },
      });
      accountIds.push(row.id);
    }
    return { ok: true as const, accountIds, replaced, sharedWith: [...sharedWith].sort() };
  });
}

/** Stop syncing one of a client's accounts; its history stays. */
export async function stopTrackingAccount(agencyId: string, clientId: string, accountId: string): Promise<boolean> {
  const { count } = await prisma.adAccount.updateMany({
    where: { id: accountId, clientId, isDemo: false, client: { agencyId } },
    data: { status: "DISCONNECTED", connectionId: null },
  });
  return count > 0;
}

export type RemoveResult =
  | { ok: true; name: string; externalId: string; platform: Platform; dayRowsDeleted: number }
  | { ok: false; error: string };

/**
 * Permanently remove an ad account the client no longer tracks, with its stored
 * history. Only accounts that already stopped tracking (DISCONNECTED, no login)
 * qualify, and only when no budget targets the account itself.
 */
export async function removeStoppedAccount(agencyId: string, clientId: string, accountId: string): Promise<RemoveResult> {
  const a = await prisma.adAccount.findFirst({
    where: { id: accountId, clientId, isDemo: false, client: { agencyId } },
    select: { id: true, name: true, externalId: true, platform: true, status: true, connectionId: true },
  });
  if (!a) return { ok: false, error: "That account no longer exists." };
  if (a.status !== "DISCONNECTED" || a.connectionId) return { ok: false, error: `${a.name} is still being tracked. Stop tracking it first, then remove it.` };
  const budgets = await prisma.budget.count({ where: { accountId: a.id } });
  if (budgets > 0) return { ok: false, error: `${a.name} has ${budgets} budget(s) of its own. Delete them on the Budgets page first.` };
  const dayRows = await prisma.dailyPerformance.count({ where: { accountId: a.id } });
  await prisma.adAccount.delete({ where: { id: a.id } });
  return { ok: true, name: a.name, externalId: a.externalId, platform: a.platform, dayRowsDeleted: dayRows };
}
