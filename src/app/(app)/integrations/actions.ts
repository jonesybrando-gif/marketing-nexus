"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAdmin, requireClientEdit } from "@/server/access";
import { disconnectPlatformConnection } from "@/server/integrations/disconnect";
import { RenameConnectionError, renamePlatformConnection } from "@/server/integrations/rename";
import { getAdapter } from "@/server/integrations/registry";
import { storeTokens, withAccessToken } from "@/server/integrations/tokens";
import { IntegrationError } from "@/server/integrations/errors";
import { syncAccount, type SyncResult } from "@/server/sync/sync-account";
import { PLATFORM_LABEL } from "@/lib/platforms";
import type { Platform } from "@prisma/client";

export type LinkState = { ok?: string; errors?: string[] } | undefined;

async function loadConnection(connectionId: string, agencyId: string) {
  const c = await prisma.platformConnection.findFirst({ where: { id: connectionId, agencyId } });
  if (!c) throw new Error("Connection not found");
  return c;
}

/**
 * Link selected platform accounts to clients. Form fields:
 * `client:<PLATFORM>:<externalId>` = clientId, or "" to leave/stop monitoring.
 * Only accounts the connection can actually reach (re-listed from the API) are accepted.
 */
export async function linkAccounts(connectionId: string, _prev: LinkState, form: FormData): Promise<LinkState> {
  const user = await requireAdmin();
  const connection = await loadConnection(connectionId, user.agencyId);
  const adapter = getAdapter(connection.platform, connection.identityProvider);

  let remote;
  try {
    remote = await withAccessToken(connection.id, adapter, (t) => adapter.listAccounts(t));
  } catch (e) {
    return { errors: [e instanceof IntegrationError ? e.message : "Could not list accounts from the platform."] };
  }
  const clients = new Set((await prisma.client.findMany({ where: { agencyId: user.agencyId }, select: { id: true } })).map((c) => c.id));

  const linked: string[] = [];
  let unlinked = 0;
  for (const platform of adapter.linkablePlatforms as Platform[]) {
    for (const acc of remote.filter((a) => !a.isManager)) {
      const field = form.get(`client:${platform}:${acc.externalId}`);
      if (field === null) continue; // not on the form
      const clientId = String(field);
      const rows = await prisma.adAccount.findMany({
        where: { platform, externalId: acc.externalId, isDemo: false, client: { agencyId: user.agencyId } },
        orderBy: { updatedAt: "desc" },
      });
      const live = rows.filter((r) => r.status !== "DISCONNECTED");
      // Shared by several clients: managed on each client's Ad accounts page, never moved from here.
      if (live.length > 1) continue;
      const existing = live[0] ?? rows.find((r) => r.clientId === clientId) ?? rows[0] ?? null;
      if (!clientId) {
        // Stop monitoring: keep history, stop syncing.
        if (existing && existing.status !== "DISCONNECTED") {
          await prisma.adAccount.update({ where: { id: existing.id }, data: { status: "DISCONNECTED", connectionId: null } });
          unlinked++;
        }
        continue;
      }
      if (!clients.has(clientId)) return { errors: ["Unknown client selected."] };
      const data = {
        clientId,
        connectionId: connection.id,
        name: platform === "GOOGLE_LSA" ? `${acc.name} — Local Services` : acc.name,
        currency: acc.currency,
        timezone: acc.timezone || null, // unmapped → client time zone
        loginCustomerId: acc.loginCustomerId ?? null,
        isDemo: false,
        status: "ACTIVE" as const,
      };
      const row = existing
        ? await prisma.adAccount.update({ where: { id: existing.id }, data })
        : await prisma.adAccount.create({ data: { ...data, platform, externalId: acc.externalId } });
      linked.push(row.id);
    }
  }
  // Initial history import runs after the response is sent.
  after(async () => {
    for (const id of linked) await syncAccount(id, "scheduled");
  });
  revalidatePath("/integrations", "layout");
  revalidatePath("/clients");
  const parts = [
    linked.length ? `Linked ${linked.length} account${linked.length === 1 ? "" : "s"}; historical data is importing in the background, so refresh in a few minutes.` : "",
    unlinked ? `Stopped monitoring ${unlinked}; their history is kept.` : "",
  ].filter(Boolean);
  return { ok: parts.join(" ") || "No changes." };
}

/** Connect with a pasted long-lived token (Meta Business Manager system user). */
export async function connectWithToken(platform: Platform, _prev: LinkState, form: FormData): Promise<LinkState> {
  const user = await requireAdmin();
  const adapter = getAdapter(platform);
  if (!adapter.connectWithToken) return { errors: [`${PLATFORM_LABEL[platform]} does not support token connections.`] };
  const token = String(form.get("token") ?? "").trim();
  if (token.length < 20) return { errors: ["Paste the full access token."] };
  try {
    const { label, tokens } = await adapter.connectWithToken(token);
    const connection = await prisma.platformConnection.create({ data: { agencyId: user.agencyId, platform, label, status: "ACTIVE", createdById: user.id } });
    await storeTokens(connection.id, tokens);
    revalidatePath("/integrations", "layout");
    return { ok: `Connected as ${label}. Choose accounts to monitor below.` };
  } catch (e) {
    return { errors: [e instanceof IntegrationError ? e.message : "Could not validate the token."] };
  }
}

export async function disconnectConnection(connectionId: string): Promise<void> {
  const user = await requireAdmin();
  const connection = await loadConnection(connectionId, user.agencyId);
  await disconnectPlatformConnection(user.agencyId, connection.id);
  revalidatePath("/integrations", "layout");
  revalidatePath("/clients");
}

/** Change the name a login is shown under (admins only). */
export async function renameConnection(connectionId: string, _prev: LinkState, form: FormData): Promise<LinkState> {
  const user = await requireAdmin();
  try {
    await renamePlatformConnection(user.agencyId, connectionId, String(form.get("label") ?? ""));
  } catch (e) {
    if (e instanceof RenameConnectionError) return { errors: [e.message] };
    throw e;
  }
  revalidatePath("/integrations", "layout");
  return { ok: "Name saved." };
}

/** Manual "Refresh now" for one live account. */
export async function refreshAccount(accountId: string): Promise<SyncResult> {
  const account = await prisma.adAccount.findUnique({ where: { id: accountId }, select: { clientId: true } });
  if (!account) throw new Error("Account not found");
  await requireClientEdit(account.clientId);
  const result = await syncAccount(accountId, "manual");
  revalidatePath(`/clients/${account.clientId}`);
  revalidatePath("/clients");
  return result;
}
