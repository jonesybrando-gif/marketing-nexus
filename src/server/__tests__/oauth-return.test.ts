import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { createOAuthState, isOAuthReturn, OAUTH_RETURNS, peekOAuthReturn, peekOAuthReturnPath, verifyOAuthState } from "../integrations/oauth-state";

process.env.AUTH_SECRET ??= "test-secret-for-oauth-state-0123456789";

describe("OAuth return page", () => {
  it("only accepts known return pages", () => {
    expect(isOAuthReturn("onboarding")).toBe(true);
    expect(isOAuthReturn("https://evil.example")).toBe(false);
    expect(isOAuthReturn("/onboarding")).toBe(false);
    expect(isOAuthReturn("toString")).toBe(false);
    expect(isOAuthReturn(null)).toBe(false);
    expect(OAUTH_RETURNS.onboarding).toBe("/onboarding");
  });

  it("carries the return page through the signed state", async () => {
    const { state, nonce } = await createOAuthState("u1", "a1", "GOOGLE_ADS", undefined, "onboarding");
    expect(await verifyOAuthState(state, nonce, "u1", "GOOGLE_ADS")).toEqual({ agencyId: "a1", clientId: null, ret: "onboarding" });
    expect(await peekOAuthReturn(state)).toBe("onboarding");
    const plain = await createOAuthState("u1", "a1", "GOOGLE_ADS");
    expect((await verifyOAuthState(plain.state, plain.nonce, "u1", "GOOGLE_ADS")).ret).toBeNull();
    expect(await peekOAuthReturn(plain.state)).toBeNull();
  });

  it("ignores a return page from an unsigned or tampered state", async () => {
    expect(await peekOAuthReturn(null)).toBeNull();
    expect(await peekOAuthReturn("not-a-jwt")).toBeNull();
    const forged = await new SignJWT({ ret: "onboarding" }).setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode("some-other-secret-0123456789abcdef"));
    expect(await peekOAuthReturn(forged)).toBeNull();
  });

  it("carries a client-level setup's return tab, only for that same client", async () => {
    const cid = "cmx3g71gl01577dojck2g79hq";
    const back = `/clients/${cid}?tab=analytics&setup=ga4`;
    const ok = await createOAuthState("u1", "a1", "GOOGLE_DS", cid, undefined, back);
    expect((await verifyOAuthState(ok.state, ok.nonce, "u1", "GOOGLE_DS")).returnPath).toBe(back);
    expect(await peekOAuthReturnPath(ok.state)).toBe(back);
    // Another client's page, another page, or no client: dropped, so the flow uses its usual landing page.
    for (const bad of [`/clients/other0000000001?tab=paid`, "/integrations", "https://evil.example/"]) {
      const s = await createOAuthState("u1", "a1", "GOOGLE_DS", cid, undefined, bad);
      expect((await verifyOAuthState(s.state, s.nonce, "u1", "GOOGLE_DS")).returnPath).toBeUndefined();
    }
    const noClient = await createOAuthState("u1", "a1", "GOOGLE_DS", undefined, undefined, back);
    expect(await peekOAuthReturnPath(noClient.state)).toBeNull();
    // A path smuggled into a forged state is ignored.
    const forged = await new SignJWT({ cid, rp: back }).setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode("some-other-secret-0123456789abcdef"));
    expect(await peekOAuthReturnPath(forged)).toBeNull();
  });
});
