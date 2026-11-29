import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { getAdapter, MICROSOFT_GOOGLE_CALLBACK_PATH } from "@/server/integrations/registry";
import { MICROSOFT_GOOGLE_STATE } from "@/server/integrations/microsoft-ads/adapter";
import { createOAuthState, isOAuthReturn, OAUTH_NONCE_COOKIE, OAUTH_RETURNS, publicUrl, redirectUri } from "@/server/integrations/oauth-state";
import { safeClientReturn, withParam } from "@/lib/client-tabs";

// "Use Google sign-in instead": connect Microsoft Ads for users who sign in to
// Microsoft Advertising with Google. Same signed-state + nonce-cookie CSRF
// protection as the Microsoft flow; the state is tagged so neither flow's
// state is accepted by the other's callback.

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "AGENCY_ADMIN") return NextResponse.json({ error: "Only agency administrators can connect platforms" }, { status: 403 });
  const askedReturn = req.nextUrl.searchParams.get("return");
  const ret = isOAuthReturn(askedReturn) ? askedReturn : undefined;
  const adapter = getAdapter("MICROSOFT_ADS", "google");

  // ?client=<id>&back=<that client's tab>: as in the Microsoft flow, return to that client (safe paths only).
  const clientId = req.nextUrl.searchParams.get("client");
  if (clientId && !(await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }
  const back = clientId ? safeClientReturn(req.nextUrl.searchParams.get("back"), clientId) : null;
  if (!adapter.isConfigured()) return NextResponse.redirect(publicUrl(withParam(ret ? OAUTH_RETURNS[ret] : back ?? "/integrations", "error", "microsoft-ads-google_not_configured"), req.url));
  const { state, nonce, maxAge } = await createOAuthState(user.id, user.agencyId, MICROSOFT_GOOGLE_STATE, clientId ?? undefined, ret, back);
  const res = NextResponse.redirect(adapter.authorizationUrl(state, redirectUri(MICROSOFT_GOOGLE_CALLBACK_PATH, req.url)));
  res.cookies.set(OAUTH_NONCE_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge, path: "/api/integrations" });
  return res;
}
