import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import type { Platform } from "@prisma/client";
import { prisma } from "../db";
import { withParam } from "@/lib/client-tabs";
import { OAUTH_NONCE_COOKIE, OAUTH_RETURNS, publicUrl, type OAuthReturn } from "./oauth-state";
import { storeTokens } from "./tokens";
import { reattachAccounts } from "./reattach";
import { syncAccount } from "../sync/sync-account";
import type { OAuthTokens } from "./types";

// The end of every OAuth connect flow (the platform callbacks and the
// Microsoft Ads Google sign-in callback): save the login, re-adopt accounts
// left on a dead login, and land on the page to choose accounts.

/** Back to where the flow started (Connections, the guided setup or a client's tab) with an error. */
export function connectError(req: NextRequest, error: string, ret: OAuthReturn | null = null, returnPath: string | null = null) {
  const res = NextResponse.redirect(publicUrl(withParam(ret ? OAUTH_RETURNS[ret] : returnPath ?? "/integrations", "error", error), req.url));
  res.cookies.delete({ name: OAUTH_NONCE_COOKIE, path: "/api/integrations" });
  return res;
}

export async function completeConnection(req: NextRequest, opts: {
  agencyId: string;
  userId: string;
  platform: Platform;
  slug: string;
  label: string;
  tokens: OAuthTokens;
  client: { id: string } | null;
  ret: OAuthReturn | null;
  /** The client tab a client-level setup started from (already checked safe); the picker returns there. */
  returnPath?: string | null;
  identityProvider?: string;
}) {
  const connection = await prisma.platformConnection.create({
    data: { agencyId: opts.agencyId, platform: opts.platform, label: opts.label, status: "ACTIVE", createdById: opts.userId, ...(opts.identityProvider ? { identityProvider: opts.identityProvider } : {}) },
  });
  await storeTokens(connection.id, opts.tokens);
  // A reconnect: move accounts left on the old, dead connection onto this one.
  const moved = await reattachAccounts(opts.agencyId, connection.id);
  if (moved.length) {
    after(async () => {
      for (const id of moved) await syncAccount(id, "scheduled");
    });
  }
  // From a client: its account picker, which returns to the tab the setup started from (`back`).
  const next = opts.ret
    ? OAUTH_RETURNS[opts.ret]
    : opts.client
    ? `/clients/${opts.client.id}/accounts/${opts.slug}?connection=${connection.id}${opts.returnPath ? `&back=${encodeURIComponent(opts.returnPath)}` : ""}`
    : `/integrations/${opts.slug}/${connection.id}`;
  const res = NextResponse.redirect(publicUrl(next, req.url));
  res.cookies.delete({ name: OAUTH_NONCE_COOKIE, path: "/api/integrations" });
  return { res, connection };
}
