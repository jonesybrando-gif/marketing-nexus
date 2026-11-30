import { after, NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { getAdapter, platformForSlug } from "@/server/integrations/registry";
import { OAUTH_NONCE_COOKIE, OAUTH_RETURNS, peekOAuthReturn, peekOAuthReturnPath, publicUrl, redirectUri, verifyOAuthState, type OAuthReturn } from "@/server/integrations/oauth-state";
import { withParam } from "@/lib/client-tabs";
import { storeTokens } from "@/server/integrations/tokens";
import { reattachAccounts } from "@/server/integrations/reattach";
import { syncAccount } from "@/server/sync/sync-account";
import { IntegrationError } from "@/server/integrations/errors";
import { PLATFORM_LABEL } from "@/lib/platforms";

function back(req: NextRequest, error: string, ret: OAuthReturn | null = null, returnPath: string | null = null) {
  const res = NextResponse.redirect(publicUrl(withParam(ret ? OAUTH_RETURNS[ret] : returnPath ?? "/integrations", "error", error), req.url));
  res.cookies.delete({ name: OAUTH_NONCE_COOKIE, path: "/api/integrations" });
  return res;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const platform = platformForSlug(slug);
  if (!platform) return NextResponse.json({ error: "Unknown platform" }, { status: 404 });
  const user = await getCurrentUser();
  if (!user || user.role !== "AGENCY_ADMIN") return NextResponse.redirect(publicUrl("/login", req.url));
  const label = PLATFORM_LABEL[platform];
  const q = req.nextUrl.searchParams;
  const providerError = q.get("error");
  const code = q.get("code");
  const state = q.get("state");
  // Errors go back to the page the flow started from (the guided setup or Connections).
  let ret = await peekOAuthReturn(state);
  let returnPath = await peekOAuthReturnPath(state);
  if (providerError) {
    const cancelled = providerError === "access_denied" || q.get("error_reason") === "user_denied";
    return back(req, cancelled ? `${label} authorization was cancelled` : `${label} returned: ${q.get("error_description") ?? providerError}`, ret, returnPath);
  }
  if (!code || !state) return back(req, "Missing authorization code", ret, returnPath);
  let clientId: string | null;
  try {
    let rp: string | undefined;
    ({ clientId, ret, returnPath: rp } = await verifyOAuthState(state, req.cookies.get(OAUTH_NONCE_COOKIE)?.value, user.id, platform));
    returnPath = rp ?? null;
  } catch (e) {
    return back(req, (e as Error).message, ret, returnPath);
  }
  const client = clientId ? await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { id: true, name: true } }) : null;
  if (!client) returnPath = null;

  const adapter = getAdapter(platform);
  try {
    const tokens = await adapter.exchangeCode(code, redirectUri(`/api/integrations/${slug}/callback`, req.url));
    if (adapter.refresh && !tokens.refreshToken) {
      return back(req, `${label} did not return a refresh token. Remove this app's access in your account's security settings and connect again.`, ret, returnPath);
    }
    const connection = await prisma.platformConnection.create({
      data: { agencyId: user.agencyId, platform, label: client ? `${label} — ${client.name}` : `${label} — connected by ${user.name}`, status: "ACTIVE", createdById: user.id },
    });
    await storeTokens(connection.id, tokens);
    // A reconnect: move accounts left on the old, dead connection onto this one.
    const moved = await reattachAccounts(user.agencyId, connection.id);
    if (moved.length) {
      after(async () => {
        for (const id of moved) await syncAccount(id, "scheduled");
      });
    }
    // From a client: its account picker, which returns to the tab the setup started from (`back`).
    const next = ret ? OAUTH_RETURNS[ret] : client ? `/clients/${client.id}/accounts/${slug}?connection=${connection.id}${returnPath ? `&back=${encodeURIComponent(returnPath)}` : ""}` : `/integrations/${slug}/${connection.id}`;
    const res = NextResponse.redirect(publicUrl(next, req.url));
    res.cookies.delete({ name: OAUTH_NONCE_COOKIE, path: "/api/integrations" });
    return res;
  } catch (e) {
    return back(req, e instanceof IntegrationError ? e.message : `Could not complete ${label} authorization`, ret, returnPath);
  }
}
