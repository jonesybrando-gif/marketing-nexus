import "server-only";
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { safeClientReturn } from "@/lib/client-tabs";

// CSRF protection for OAuth: the `state` parameter is a short-lived signed
// token bound to the signed-in user and to a nonce kept in an HttpOnly cookie.

export const OAUTH_NONCE_COOKIE = "pm_oauth_nonce";
const TTL_SECONDS = 600;

const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET!);

/** Pages a connect flow can return to instead of the default (only these, so `return` can't redirect anywhere else). */
export const OAUTH_RETURNS = { onboarding: "/onboarding" } as const;
export type OAuthReturn = keyof typeof OAUTH_RETURNS;
export const isOAuthReturn = (v: unknown): v is OAuthReturn => typeof v === "string" && Object.hasOwn(OAUTH_RETURNS, v);

export async function createOAuthState(userId: string, agencyId: string, platform: string, clientId?: string, ret?: OAuthReturn, returnPath?: string | null) {
  const nonce = randomBytes(16).toString("base64url");
  // `cid`: the client record the connection was started from, if any. `ret`: where to land afterwards.
  // `rp`: the client page (tab) a client-level setup started from; only a safe path for that same client.
  const rp = clientId ? safeClientReturn(returnPath, clientId) : null;
  const state = await new SignJWT({ nonce, aid: agencyId, p: platform, ...(clientId ? { cid: clientId } : {}), ...(ret ? { ret } : {}), ...(rp ? { rp } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${TTL_SECONDS}s`)
    .sign(secret());
  return { state, nonce, maxAge: TTL_SECONDS };
}

export async function verifyOAuthState(state: string, nonceCookie: string | undefined, userId: string, platform: string) {
  const { payload } = await jwtVerify(state, secret());
  if (!nonceCookie || payload.nonce !== nonceCookie) throw new Error("OAuth state does not match this browser session");
  if (payload.sub !== userId) throw new Error("OAuth flow was started by a different user");
  if (payload.p !== platform) throw new Error("OAuth state is for a different platform");
  const clientId = typeof payload.cid === "string" ? payload.cid : null;
  const returnPath = clientId ? safeClientReturn(payload.rp, clientId) : null;
  return { agencyId: String(payload.aid), clientId, ret: isOAuthReturn(payload.ret) ? payload.ret : null, ...(returnPath ? { returnPath } : {}) } as { agencyId: string; clientId: string | null; ret: OAuthReturn | null; returnPath?: string };
}

/**
 * Where a connect flow asked to return, read from a validly signed state even
 * when the flow failed (e.g. the user cancelled), so errors land on the page
 * the flow started from. Only for choosing an error page; never trust it for more.
 */
export async function peekOAuthReturn(state: string | null): Promise<OAuthReturn | null> {
  if (!state) return null;
  try {
    const { payload } = await jwtVerify(state, secret());
    return isOAuthReturn(payload.ret) ? payload.ret : null;
  } catch {
    return null;
  }
}

/**
 * The client page a flow asked to return to, read from a validly signed state
 * even when the flow failed, so errors land back on that client's tab. Only
 * for choosing where to show an error; the path is re-checked as safe.
 */
export async function peekOAuthReturnPath(state: string | null): Promise<string | null> {
  if (!state) return null;
  try {
    const { payload } = await jwtVerify(state, secret());
    return typeof payload.cid === "string" ? safeClientReturn(payload.rp, payload.cid) : null;
  } catch {
    return null;
  }
}

/**
 * Public URL for a path. Behind a proxy (Railway) the request URL is the
 * internal address (e.g. localhost:8080), so APP_URL comes first.
 */
export function publicUrl(path: string, requestUrl: string): URL {
  return new URL(path, process.env.APP_URL ?? new URL(requestUrl).origin);
}

/** Redirect URI registered with the OAuth client. APP_URL must match it exactly in production. */
export function redirectUri(path: string, requestUrl: string): string {
  const base = process.env.APP_URL ?? new URL(requestUrl).origin;
  return new URL(path, base).toString();
}
