"use server";

import { revalidatePath } from "next/cache";
import type { DataAssetKind, DataSourceProvider } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { getDataSourceAdapter } from "@/server/data-sources/registry";
import { dataSourceAccessToken, readSecret } from "@/server/data-sources/credentials";
import { linkDataAssets } from "@/app/(app)/integrations/data-sources/actions";

// Client-scoped setup for non-ad data sources (CallRail, Google Analytics,
// Search Console): list what the agency's EXISTING connections can see, and
// link a choice to ONE client through the shared mapping action
// (linkDataAssets), so the mapping rules, admin-only permission and agency
// isolation are exactly those of Settings › Connections. Nothing here creates
// a connection: a new CallRail key goes through saveCallRailKey and a Google
// login through the usual OAuth flow.

export type ClientSourceKind = Extract<DataAssetKind, "CALLRAIL_COMPANY" | "GA4_PROPERTY" | "GSC_SITE">;
const PROVIDER: Record<ClientSourceKind, DataSourceProvider> = { CALLRAIL_COMPANY: "CALLRAIL", GA4_PROPERTY: "GOOGLE", GSC_SITE: "GOOGLE" };
const isKind = (k: unknown): k is ClientSourceKind => typeof k === "string" && Object.hasOwn(PROVIDER, k);

export interface ClientSourceOption {
  connectionId: string;
  externalId: string;
  name: string;
  /** e.g. the CallRail or Google Analytics account. */
  group: string | null;
  /** Linked to this client now. */
  current: boolean;
  /** Another client it's linked to now (linking here moves it, as in Settings › Connections). */
  linkedTo: string | null;
}

export interface ClientSourceOptions {
  /** The agency's usable connections for this provider (not disconnected). */
  connections: { id: string; label: string; error: string | null }[];
  options: ClientSourceOption[];
}

async function clientFor(agencyId: string, clientId: string) {
  return prisma.client.findFirst({ where: { id: clientId, agencyId, archivedAt: null }, select: { id: true, name: true } });
}

/** What this client could be linked to, from the agency's existing connections (admins only). */
export async function listClientSourceOptions(clientId: string, kind: ClientSourceKind): Promise<ClientSourceOptions | { error: string }> {
  const user = await requireAdmin();
  if (!isKind(kind)) return { error: "Unknown data source." };
  const client = await clientFor(user.agencyId, clientId);
  if (!client) return { error: "Client not found." };
  const provider = PROVIDER[kind];
  const adapter = getDataSourceAdapter(provider);
  if (!adapter) return { error: "This data source is not available yet." };
  const connections = await prisma.dataSourceConnection.findMany({ where: { agencyId: user.agencyId, provider, status: { not: "DISCONNECTED" } }, orderBy: { createdAt: "asc" } });

  const linked = await prisma.dataAsset.findMany({
    where: { kind, status: { not: "DISCONNECTED" }, client: { agencyId: user.agencyId, archivedAt: null } },
    select: { externalId: true, clientId: true, client: { select: { name: true } } },
  });
  const linkedTo = new Map<string, { clientId: string; name: string }[]>();
  for (const l of linked) linkedTo.set(l.externalId, [...(linkedTo.get(l.externalId) ?? []), { clientId: l.clientId, name: l.client.name }]);

  const out: ClientSourceOptions = { connections: [], options: [] };
  const seen = new Set<string>();
  for (const c of connections) {
    let error: string | null = null;
    try {
      const accessToken = await dataSourceAccessToken(c, adapter);
      const remote = await adapter.listAssets({ connection: c, accessToken, secret: readSecret(c) });
      for (const a of remote) {
        if (a.kind !== kind || seen.has(a.externalId)) continue;
        seen.add(a.externalId);
        const here = linkedTo.get(a.externalId) ?? [];
        out.options.push({
          connectionId: c.id,
          externalId: a.externalId,
          name: a.name,
          group: a.group ?? null,
          current: here.some((h) => h.clientId === clientId),
          linkedTo: here.filter((h) => h.clientId !== clientId).map((h) => h.name).join(", ") || null,
        });
      }
    } catch (e) {
      error = (e as Error).message || "Couldn't load from this connection.";
    }
    out.connections.push({ id: c.id, label: c.label, error });
  }
  // Already linked to this client first, then unlinked ones, then ones another client uses.
  out.options.sort((x, y) => Number(y.current) - Number(x.current) || Number(!!x.linkedTo) - Number(!!y.linkedTo) || x.name.localeCompare(y.name));
  return out;
}

export type LinkClientSourceState = { ok?: string; error?: string };

/**
 * Link the chosen assets to this client, through the shared mapping action
 * (it re-lists from the provider, so only assets the connection can reach are
 * accepted, and starts the history import). Only this client's id is ever sent.
 */
export async function linkClientSource(clientId: string, kind: ClientSourceKind, picks: { connectionId: string; externalId: string }[]): Promise<LinkClientSourceState> {
  const user = await requireAdmin();
  if (!isKind(kind)) return { error: "Unknown data source." };
  const client = await clientFor(user.agencyId, clientId);
  if (!client) return { error: "Client not found." };
  if (!Array.isArray(picks) || picks.length === 0) return { error: "Choose at least one." };
  const byConnection = new Map<string, string[]>();
  for (const p of picks.slice(0, 50)) {
    if (typeof p?.connectionId !== "string" || typeof p?.externalId !== "string") return { error: "Choose at least one." };
    byConnection.set(p.connectionId, [...(byConnection.get(p.connectionId) ?? []), p.externalId]);
  }
  const messages: string[] = [];
  for (const [connectionId, ids] of byConnection) {
    const connection = await prisma.dataSourceConnection.findFirst({ where: { id: connectionId, agencyId: user.agencyId, provider: PROVIDER[kind] }, select: { id: true } });
    if (!connection) return { error: "That connection no longer exists." };
    const form = new FormData();
    for (const id of ids) form.set(`client:${kind}:${id}`, client.id);
    const r = await linkDataAssets(connection.id, undefined, form);
    if (r?.errors?.length) return { error: r.errors.join(" ") };
    if (r?.ok) messages.push(r.ok);
  }
  revalidatePath(`/clients/${client.id}`);
  return { ok: messages.join(" ") || "Linked." };
}
