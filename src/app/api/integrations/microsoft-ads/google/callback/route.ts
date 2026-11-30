import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { getAdapter, MICROSOFT_GOOGLE_CALLBACK_PATH } from "@/server/integrations/registry";
import { IdentityTypeMismatchError, MICROSOFT_GOOGLE_STATE, noMicrosoftAdsAccessMessage } from "@/server/integrations/microsoft-ads/adapter";
import { OAUTH_NONCE_COOKIE, peekOAuthReturn, peekOAuthReturnPath, publicUrl, redirectUri, verifyOAuthState } from "@/server/integrations/oauth-state";
import { completeConnection, connectError as back } from "@/server/integrations/connect-flow";
import { IntegrationError } from "@/server/integrations/errors";

// Google sign-in for Microsoft Ads: exchange the code at Google, check with
// Microsoft Advertising (GetUser, then the user's accounts) that this Google
// login can reach Microsoft Ads, then save it like the Microsoft flow does
// (identityProvider "google") and land on "Choose accounts".

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "AGENCY_ADMIN") return NextResponse.redirect(publicUrl("/login", req.url));
  const q = req.nextUrl.searchParams;
  const providerError = q.get("error");
  const code = q.get("code");
  const state = q.get("state");
  let ret = await peekOAuthReturn(state);
  let returnPath = await peekOAuthReturnPath(state);
  const fail = (error: string) => back(req, error, ret, returnPath);
  if (providerError) {
    return fail(providerError === "access_denied" ? "Google sign-in for Microsoft Ads was cancelled" : `Google returned: ${q.get("error_description") ?? providerError}`);
  }
  if (!code || !state) return fail("Missing authorization code");
  let clientId: string | null;
  try {
    let rp: string | undefined;
    ({ clientId, ret, returnPath: rp } = await verifyOAuthState(state, req.cookies.get(OAUTH_NONCE_COOKIE)?.value, user.id, MICROSOFT_GOOGLE_STATE));
    returnPath = rp ?? null;
  } catch (e) {
    return fail((e as Error).message);
  }
  const client = clientId ? await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { id: true, name: true } }) : null;
  if (!client) returnPath = null;

  const adapter = getAdapter("MICROSOFT_ADS", "google");
  try {
    const tokens = await adapter.exchangeCode(code, redirectUri(MICROSOFT_GOOGLE_CALLBACK_PATH, req.url));
    if (!tokens.refreshToken) {
      return fail("Google did not return a refresh token. Remove Marketing Nexus's access at myaccount.google.com › Security › Third-party connections, then connect again.");
    }
    // Check the Google login works with Microsoft Advertising before saving it.
    let accounts;
    try {
      accounts = await adapter.listAccounts(tokens.accessToken);
    } catch (e) {
      if (e instanceof IdentityTypeMismatchError) return fail(e.message);
      if (e instanceof IntegrationError && (e.kind === "AUTH_REVOKED" || e.kind === "PERMISSION_DENIED")) return fail(noMicrosoftAdsAccessMessage("google", `Microsoft Advertising said: ${e.message}`));
      throw e;
    }
    if (!accounts.length) return fail(noMicrosoftAdsAccessMessage("google"));
    const { res } = await completeConnection(req, {
      agencyId: user.agencyId, userId: user.id, platform: "MICROSOFT_ADS", slug: "microsoft-ads", tokens, client, ret, returnPath, identityProvider: "google",
      label: client ? `Microsoft Ads — ${client.name} (Google sign-in)` : `Microsoft Ads — connected by ${user.name} (Google sign-in)`,
    });
    return res;
  } catch (e) {
    return fail(e instanceof IntegrationError ? e.message : "Could not complete Google sign-in for Microsoft Ads");
  }
}
