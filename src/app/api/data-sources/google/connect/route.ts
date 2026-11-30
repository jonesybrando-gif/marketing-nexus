import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { createOAuthState, OAUTH_NONCE_COOKIE, publicUrl, redirectUri } from "@/server/integrations/oauth-state";
import { GOOGLE_DS_CALLBACK_PATH, GOOGLE_DS_STATE_PLATFORM, googleAuthorizationUrl, googleOAuthClient } from "@/server/data-sources/google/oauth";
import { prisma } from "@/server/db";
import { safeClientReturn, withParam } from "@/lib/client-tabs";

// Start the Google data-source login (Analytics, Search Console, Business Profile).
// ?client=<id>&back=<that client's tab>: started from a client's page, so come back there
// (only a safe path for that same client is kept; see safeClientReturn).
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "AGENCY_ADMIN") return NextResponse.json({ error: "Only agency administrators can connect data sources" }, { status: 403 });
  const askedClient = req.nextUrl.searchParams.get("client");
  const client = askedClient ? await prisma.client.findFirst({ where: { id: askedClient, agencyId: user.agencyId }, select: { id: true } }) : null;
  if (askedClient && !client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  const back = client ? safeClientReturn(req.nextUrl.searchParams.get("back"), client.id) : null;
  const notConfigured = "Google OAuth is not configured on the server (GOOGLE_DATA_CLIENT_ID / GOOGLE_DATA_CLIENT_SECRET).";
  if (!googleOAuthClient()) return NextResponse.redirect(publicUrl(withParam(back ?? "/integrations", "error", notConfigured), req.url));
  const { state, nonce, maxAge } = await createOAuthState(user.id, user.agencyId, GOOGLE_DS_STATE_PLATFORM, client?.id, undefined, back);
  const res = NextResponse.redirect(googleAuthorizationUrl(state, redirectUri(GOOGLE_DS_CALLBACK_PATH, req.url)));
  res.cookies.set(OAUTH_NONCE_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge, path: "/api/data-sources/google" });
  return res;
}
