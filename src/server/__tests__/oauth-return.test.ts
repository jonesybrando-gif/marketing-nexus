import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { createOAuthState, isOAuthReturn, OAUTH_RETURNS, peekOAuthReturn, verifyOAuthState } from "../integrations/oauth-state";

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
});
