import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { classifyMicrosoftError, createMicrosoftAdsAdapter, IdentityTypeMismatchError, MICROSOFT_GOOGLE_STATE, microsoftAuthHeaders } from "../adapter";
import { microsoftGoogleConfig } from "../config";

// "Sign in with Google" for Microsoft Ads: the provider-aware header builder,
// the Google consent URL, code exchange and refresh at Google, GetUser with
// the IdentityProvider: Google header, error 126, and the start/callback
// routes against the database with Google and Microsoft mocked.

const googleConfig = { developerToken: "dev", clientId: "g-client", clientSecret: "g-secret" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("auth headers by identity provider", () => {
  it("Microsoft sign-in: bearer token and developer token, no IdentityProvider", () => {
    expect(microsoftAuthHeaders("TOK", "dev", "microsoft")).toEqual({ Authorization: "Bearer TOK", DeveloperToken: "dev", "Content-Type": "application/json", Accept: "application/json" });
  });
  it("Google sign-in: the same headers plus IdentityProvider: Google; customer and account ids unchanged", () => {
    expect(microsoftAuthHeaders("GTOK", "dev", "google", { customerId: "999", accountId: "111" })).toEqual({
      Authorization: "Bearer GTOK", DeveloperToken: "dev", "Content-Type": "application/json", Accept: "application/json", IdentityProvider: "Google", CustomerId: "999", CustomerAccountId: "111",
    });
  });
});

describe("Microsoft Ads adapter with Google sign-in (mocked HTTP)", () => {
  it("builds Google's consent URL: openid email profile, offline, consent", () => {
    const url = new URL(createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig }).authorizationUrl("st", "https://app/cb"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: "g-client", redirect_uri: "https://app/cb", response_type: "code", scope: "openid email profile", access_type: "offline", prompt: "consent", state: "st" });
  });

  it("exchanges the code at Google's token endpoint", async () => {
    const calls: { url: string; body: URLSearchParams }[] = [];
    const fn = async (url: string, init?: RequestInit) => {
      calls.push({ url, body: new URLSearchParams(String(init?.body)) });
      return json({ access_token: "ya29.A", refresh_token: "1//R", expires_in: 3599, scope: "openid email profile", token_type: "Bearer" });
    };
    const t = await createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig, fetch: fn }).exchangeCode("CODE", "https://app/cb");
    expect(calls[0].url).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(calls[0].body)).toEqual({ client_id: "g-client", client_secret: "g-secret", code: "CODE", redirect_uri: "https://app/cb", grant_type: "authorization_code" });
    expect(t).toMatchObject({ accessToken: "ya29.A", refreshToken: "1//R" });
    expect(t.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 3500_000);
  });

  it("refreshes at Google; a response without a refresh token leaves it unset (the stored one is kept)", async () => {
    let body: URLSearchParams | null = null;
    const fn = async (_url: string, init?: RequestInit) => {
      body = new URLSearchParams(String(init?.body));
      return json({ access_token: "ya29.B", expires_in: 3599 });
    };
    const t = await createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig, fetch: fn }).refresh!("1//R");
    expect(Object.fromEntries(body!)).toEqual({ client_id: "g-client", client_secret: "g-secret", refresh_token: "1//R", grant_type: "refresh_token" });
    expect(t.accessToken).toBe("ya29.B");
    expect(t.refreshToken).toBeUndefined();
  });

  it("a revoked Google grant asks for a reconnect with Google sign-in; a bad code is not 'revoked'", async () => {
    const fn = async () => json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400);
    const a = createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig, fetch: fn });
    await expect(a.refresh!("r")).rejects.toMatchObject({ kind: "AUTH_REVOKED", message: expect.stringMatching(/Use Google sign-in instead/) });
    await expect(a.exchangeCode("bad", "https://app/cb")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    const badClient = createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig, fetch: async () => json({ error: "invalid_client" }, 401) });
    await expect(badClient.refresh!("r")).rejects.toMatchObject({ kind: "NOT_CONFIGURED", message: expect.stringMatching(/GOOGLE_DATA_CLIENT_ID/) });
  });

  it("GetUser and the account search carry the Google token and IdentityProvider: Google", async () => {
    const headers: Record<string, string>[] = [];
    const fn = async (url: string, init?: RequestInit) => {
      headers.push(init!.headers as Record<string, string>);
      if (url.endsWith("/User/Query")) return json({ User: { Id: 42 } });
      return json({ Accounts: [{ Id: 111, Name: "Arctic Compressor", Number: "B0111", CurrencyCode: "USD", TimeZone: "CentralTimeUSCanada", ParentCustomerId: 999 }] });
    };
    const accounts = await createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig, fetch: fn }).listAccounts("ya29.A");
    expect(accounts.map((a) => a.name)).toEqual(["Arctic Compressor"]);
    for (const h of headers) expect(h).toMatchObject({ Authorization: "Bearer ya29.A", IdentityProvider: "Google", DeveloperToken: "dev" });
  });

  it("is configured only with the developer token and the Google OAuth client", () => {
    expect(microsoftGoogleConfig({ MICROSOFT_ADS_DEVELOPER_TOKEN: "d", GOOGLE_DATA_CLIENT_ID: "c", GOOGLE_DATA_CLIENT_SECRET: "s" } as unknown as NodeJS.ProcessEnv)).toEqual({ developerToken: "d", clientId: "c", clientSecret: "s" });
    expect(microsoftGoogleConfig({ MICROSOFT_ADS_DEVELOPER_TOKEN: "d", GOOGLE_DATA_CLIENT_ID: "c" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(createMicrosoftAdsAdapter({ identityProvider: "google", googleConfig: null }).isConfigured()).toBe(false);
  });
});

describe("error 126 IdentityTypeMismatch", () => {
  const fault = (reason: string) => ({ Errors: [{ Code: 126, ErrorCode: "IdentityTypeMismatch", Message: `The identity type you used doesn't match. ${reason}` }] });
  it("tells the user which button to use, and isn't treated as an expired token", () => {
    const google = classifyMicrosoftError(401, fault("GoogleAccountIsRequired"));
    expect(google).toBeInstanceOf(IdentityTypeMismatchError);
    expect(google).toMatchObject({ kind: "PERMISSION_DENIED", status: 403 });
    expect(google.message).toMatch(/signs in with Google.*Use Google sign-in instead/);
    expect(classifyMicrosoftError(400, fault("WorkAccountIsRequired")).message).toMatch(/Microsoft account, not Google.*Connect Microsoft Ads/);
    expect(classifyMicrosoftError(400, fault("")).message).toMatch(/the other option/);
    expect(classifyMicrosoftError(400, { Errors: [{ Code: 126, Message: "x" }] })).toBeInstanceOf(IdentityTypeMismatchError);
  });
});

// --- Routes and token refresh (database) ----------------------------------------------

const hasDb = !!process.env.DATABASE_URL;
const prisma = new PrismaClient();
const SLUG = "ms-google-signin-test";
const current: { user: { id: string; agencyId: string; role: string; name: string } | null } = { user: null };
vi.mock("@/server/auth", () => ({ getCurrentUser: async () => current.user }));

describe.skipIf(!hasDb)("Google sign-in routes (database, mocked Google and Microsoft)", () => {
  const env = { ...process.env };
  let agencyId = "";
  let admin = { id: "", agencyId: "", role: "AGENCY_ADMIN", name: "Pat Admin" };
  beforeAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    const agency = await prisma.agency.create({ data: { name: "MS Google", slug: SLUG } });
    agencyId = agency.id;
    const u = await prisma.user.create({ data: { agencyId, email: `${SLUG}@example.test`, name: "Pat Admin", role: "AGENCY_ADMIN", passwordHash: "x" } });
    admin = { id: u.id, agencyId, role: "AGENCY_ADMIN", name: "Pat Admin" };
  });
  beforeEach(() => {
    Object.assign(process.env, { APP_URL: "https://app.example.test", MICROSOFT_ADS_DEVELOPER_TOKEN: "dev", GOOGLE_DATA_CLIENT_ID: "g-client", GOOGLE_DATA_CLIENT_SECRET: "g-secret" });
    current.user = admin;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of ["APP_URL", "MICROSOFT_ADS_DEVELOPER_TOKEN", "GOOGLE_DATA_CLIENT_ID", "GOOGLE_DATA_CLIENT_SECRET"]) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
  });
  afterAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    await prisma.$disconnect();
  });

  async function start(query = "") {
    const { GET } = await import("@/app/api/integrations/microsoft-ads/google/start/route");
    return GET(new NextRequest(`https://app.example.test/api/integrations/microsoft-ads/google/start${query}`));
  }
  /** Runs start, then the callback with Google's code and the cookie start set. */
  async function connect(microsoft: (url: string, init?: RequestInit) => Response, tokenBody: Record<string, unknown> = { access_token: "ya29.A", refresh_token: "1//R", expires_in: 3599 }) {
    const started = await start();
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    const nonce = started.cookies.get("pm_oauth_nonce")!.value;
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return String(url) === "https://oauth2.googleapis.com/token" ? json(tokenBody) : microsoft(String(url), init);
    });
    const { GET } = await import("@/app/api/integrations/microsoft-ads/google/callback/route");
    const req = new NextRequest(`https://app.example.test/api/integrations/microsoft-ads/google/callback?code=CODE&state=${encodeURIComponent(state)}`, { headers: { cookie: `pm_oauth_nonce=${nonce}` } });
    return { res: await GET(req), calls };
  }
  const msOk = (url: string) => (url.endsWith("/User/Query") ? json({ User: { Id: 42 } }) : json({ Accounts: [{ Id: 111, Name: "Arctic Compressor", Number: "B0111", CurrencyCode: "USD", TimeZone: "CentralTimeUSCanada", ParentCustomerId: 999 }] }));

  it("start redirects to Google with the right parameters, a signed state and a nonce cookie", async () => {
    const res = await start();
    expect(res.status).toBe(307);
    const url = new URL(res.headers.get("location")!);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("client_id")).toBe("g-client");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example.test/api/integrations/microsoft-ads/google/callback");
    const { payload } = await jwtVerify(url.searchParams.get("state")!, new TextEncoder().encode(process.env.AUTH_SECRET!));
    expect(payload).toMatchObject({ sub: admin.id, p: MICROSOFT_GOOGLE_STATE, aid: agencyId });
    const cookie = res.cookies.get("pm_oauth_nonce")!;
    expect(payload.nonce).toBe(cookie.value);
    expect(cookie).toMatchObject({ httpOnly: true, path: "/api/integrations" });
  });

  it("start: admins only, and a clear error when Google sign-in isn't configured", async () => {
    current.user = { ...admin, role: "ACCOUNT_MANAGER" };
    expect((await start()).status).toBe(403);
    current.user = admin;
    delete process.env.GOOGLE_DATA_CLIENT_SECRET;
    const res = await start();
    expect(res.headers.get("location")).toBe("https://app.example.test/integrations?error=microsoft-ads-google_not_configured");
  });

  it("callback saves the login (identityProvider google, encrypted tokens, label) and lands on Choose accounts", async () => {
    const { res, calls } = await connect(msOk);
    const conn = await prisma.platformConnection.findFirstOrThrow({ where: { agencyId, identityProvider: "google" }, include: { credential: true }, orderBy: { createdAt: "desc" } });
    expect(res.headers.get("location")).toBe(`https://app.example.test/integrations/microsoft-ads/${conn.id}`);
    expect(conn).toMatchObject({ platform: "MICROSOFT_ADS", status: "ACTIVE", label: "Microsoft Ads — connected by Pat Admin (Google sign-in)" });
    expect(conn.credential!.encryptedAccessToken).not.toContain("ya29.A");
    expect(conn.credential!.encryptedRefreshToken).not.toContain("1//R");
    const code = new URLSearchParams(String(calls[0].init!.body));
    expect(code.get("redirect_uri")).toBe("https://app.example.test/api/integrations/microsoft-ads/google/callback");
    const getUser = calls.find((c) => c.url.endsWith("/User/Query"))!;
    expect(getUser.init!.headers).toMatchObject({ Authorization: "Bearer ya29.A", IdentityProvider: "Google", DeveloperToken: "dev" });
    expect(res.cookies.get("pm_oauth_nonce")?.value).toBe(""); // nonce cookie cleared
  });

  it("then syncs with Google: an expired token refreshes at Google and keeps the stored refresh token", async () => {
    const { getAccessToken } = await import("@/server/integrations/tokens");
    const { getAdapter } = await import("@/server/integrations/registry");
    const { decryptSecret } = await import("@/server/crypto");
    const conn = await prisma.platformConnection.findFirstOrThrow({ where: { agencyId, identityProvider: "google" }, include: { credential: true } });
    await prisma.oAuthCredential.update({ where: { connectionId: conn.id }, data: { accessTokenExpiresAt: new Date(Date.now() - 1000) } });
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      seen.push(String(url));
      expect(new URLSearchParams(String(init?.body)).get("grant_type")).toBe("refresh_token");
      return json({ access_token: "ya29.NEW", expires_in: 3599 });
    });
    const token = await getAccessToken(conn.id, getAdapter("MICROSOFT_ADS", conn.identityProvider));
    expect(token).toBe("ya29.NEW");
    expect(seen).toEqual(["https://oauth2.googleapis.com/token"]);
    const cred = await prisma.oAuthCredential.findUniqueOrThrow({ where: { connectionId: conn.id } });
    expect(decryptSecret(cred.encryptedRefreshToken!)).toBe("1//R");
    expect(decryptSecret(cred.encryptedAccessToken!)).toBe("ya29.NEW");
  });

  it("callback: error 126 shows which button to use and saves nothing", async () => {
    const before = await prisma.platformConnection.count({ where: { agencyId } });
    const { res } = await connect(() => json({ Errors: [{ Code: 126, ErrorCode: "IdentityTypeMismatch", Message: "PersonalAccountIsRequired" }] }, 400));
    const err = new URL(res.headers.get("location")!).searchParams.get("error");
    expect(err).toMatch(/signs in with a Microsoft account, not Google.*Connect Microsoft Ads/);
    expect(await prisma.platformConnection.count({ where: { agencyId } })).toBe(before);
  });

  it("callback: a Google account with no Microsoft Ads access (or no accounts) is told to try the other button", async () => {
    const notFound = await connect(() => json({ Errors: [{ Code: 105, ErrorCode: "InvalidCredentials", Message: "UserNotFound" }] }, 401));
    expect(new URL(notFound.res.headers.get("location")!).searchParams.get("error")).toMatch(/This Google account doesn't have access to any Microsoft Advertising accounts.*Connect Microsoft Ads/);
    const empty = await connect((url) => (url.endsWith("/User/Query") ? json({ User: { Id: 42 } }) : json({ Accounts: [] })));
    expect(new URL(empty.res.headers.get("location")!).searchParams.get("error")).toMatch(/doesn't have access to any Microsoft Advertising accounts/);
  });

  it("callback: no refresh token from Google is refused", async () => {
    const { res } = await connect(msOk, { access_token: "ya29.A", expires_in: 3599 });
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toMatch(/did not return a refresh token/);
  });

  it("callback rejects a state from the Microsoft flow or another user, and a missing cookie", async () => {
    const { createOAuthState } = await import("@/server/integrations/oauth-state");
    const { GET } = await import("@/app/api/integrations/microsoft-ads/google/callback/route");
    const call = (state: string, nonce?: string) => GET(new NextRequest(`https://app.example.test/api/integrations/microsoft-ads/google/callback?code=C&state=${encodeURIComponent(state)}`, nonce ? { headers: { cookie: `pm_oauth_nonce=${nonce}` } } : {}));
    const ms = await createOAuthState(admin.id, agencyId, "MICROSOFT_ADS");
    expect(new URL((await call(ms.state, ms.nonce)).headers.get("location")!).searchParams.get("error")).toBe("OAuth state is for a different platform");
    const other = await createOAuthState("someone-else", agencyId, MICROSOFT_GOOGLE_STATE);
    expect(new URL((await call(other.state, other.nonce)).headers.get("location")!).searchParams.get("error")).toBe("OAuth flow was started by a different user");
    const mine = await createOAuthState(admin.id, agencyId, MICROSOFT_GOOGLE_STATE);
    expect(new URL((await call(mine.state)).headers.get("location")!).searchParams.get("error")).toBe("OAuth state does not match this browser session");
  });

  it("from a client: lands on that client's account picker and keeps the tab to return to", async () => {
    const client = await prisma.client.create({ data: { agencyId, name: "Arctic Compressor", currency: "USD", timezone: "America/Chicago" } });
    const back = `/clients/${client.id}?tab=paid`;
    const started = await start(`?client=${client.id}&back=${encodeURIComponent(back)}`);
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    const nonce = started.cookies.get("pm_oauth_nonce")!.value;
    vi.stubGlobal("fetch", async (url: string) => (String(url) === "https://oauth2.googleapis.com/token" ? json({ access_token: "ya29.A", refresh_token: "1//R", expires_in: 3599 }) : msOk(String(url))));
    const { GET } = await import("@/app/api/integrations/microsoft-ads/google/callback/route");
    const res = await GET(new NextRequest(`https://app.example.test/api/integrations/microsoft-ads/google/callback?code=CODE&state=${encodeURIComponent(state)}`, { headers: { cookie: `pm_oauth_nonce=${nonce}` } }));
    const conn = await prisma.platformConnection.findFirstOrThrow({ where: { agencyId, label: "Microsoft Ads — Arctic Compressor (Google sign-in)" } });
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe(`/clients/${client.id}/accounts/microsoft-ads`);
    expect(loc.searchParams.get("connection")).toBe(conn.id);
    expect(loc.searchParams.get("back")).toBe(back);
    // A failure returns to the client's tab, not Connections.
    const s2 = await start(`?client=${client.id}&back=${encodeURIComponent(back)}`);
    const cancelled = await GET(new NextRequest(`https://app.example.test/api/integrations/microsoft-ads/google/callback?error=access_denied&state=${encodeURIComponent(new URL(s2.headers.get("location")!).searchParams.get("state")!)}`));
    const lost = new URL(cancelled.headers.get("location")!);
    expect(lost.pathname + "?tab=" + lost.searchParams.get("tab")).toBe(back);
    expect(lost.searchParams.get("error")).toBe("Google sign-in for Microsoft Ads was cancelled");
  });

  it("callback: cancelling at Google says so", async () => {
    const { GET } = await import("@/app/api/integrations/microsoft-ads/google/callback/route");
    const res = await GET(new NextRequest("https://app.example.test/api/integrations/microsoft-ads/google/callback?error=access_denied"));
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("Google sign-in for Microsoft Ads was cancelled");
  });
});
