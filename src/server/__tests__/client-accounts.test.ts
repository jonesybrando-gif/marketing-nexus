import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { linkAccountToClient, stopTrackingAccount } from "../client-accounts";
import { createOAuthState, verifyOAuthState } from "../integrations/oauth-state";
import type { RemoteAccount } from "../integrations/types";

const hasDb = !!process.env.DATABASE_URL;
const prisma = new PrismaClient();
const SLUG = "client-accounts-test";
let agencyId = "";
let acme = "";
let beta = "";
let connectionId = "";

const remote = (externalId: string, name = `Account ${externalId}`): RemoteAccount => ({ externalId, name, currency: "USD", timezone: "America/Los_Angeles", isManager: false, loginCustomerId: "9999999999" });

describe.skipIf(!hasDb)("per-client ad accounts (database)", () => {
  beforeAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    agencyId = (await prisma.agency.create({ data: { name: "Accounts Test", slug: SLUG } })).id;
    acme = (await prisma.client.create({ data: { agencyId, name: "Acme", timezone: "UTC" } })).id;
    beta = (await prisma.client.create({ data: { agencyId, name: "Beta Co", timezone: "UTC" } })).id;
    connectionId = (await prisma.platformConnection.create({ data: { agencyId, platform: "GOOGLE_ADS", label: "Google Ads — Acme" } })).id;
  });
  afterAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: SLUG } });
    await prisma.$disconnect();
  });

  it("links one Google Ads account, with Local Services from the same account", async () => {
    const r = await linkAccountToClient({ agencyId, clientId: acme, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS", "GOOGLE_LSA"] });
    expect(r).toMatchObject({ ok: true, replaced: 0 });
    const rows = await prisma.adAccount.findMany({ where: { clientId: acme }, orderBy: { platform: "asc" } });
    expect(rows.map((a) => [a.platform, a.name, a.loginCustomerId, a.status])).toEqual([
      ["GOOGLE_ADS", "Acme Search", "9999999999", "ACTIVE"],
      ["GOOGLE_LSA", "Acme Search — Local Services", "9999999999", "ACTIVE"],
    ]);
  });

  it("replaces the client's account for that platform and keeps the old one's history", async () => {
    const old = await prisma.adAccount.findFirstOrThrow({ where: { clientId: acme, platform: "GOOGLE_ADS" } });
    const r = await linkAccountToClient({ agencyId, clientId: acme, connectionId, remote: remote("2222222222"), platforms: ["GOOGLE_ADS"] });
    expect(r).toMatchObject({ ok: true, replaced: 1 });
    const active = await prisma.adAccount.findMany({ where: { clientId: acme, platform: "GOOGLE_ADS", status: "ACTIVE" } });
    expect(active.map((a) => a.externalId)).toEqual(["2222222222"]);
    expect((await prisma.adAccount.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("DISCONNECTED");
    // LSA wasn't part of this change, so it stays as it was.
    expect(await prisma.adAccount.count({ where: { clientId: acme, platform: "GOOGLE_LSA", status: "ACTIVE" } })).toBe(1);
  });

  it("re-linking a previously replaced account reactivates the same record", async () => {
    const r = await linkAccountToClient({ agencyId, clientId: acme, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS"] });
    expect(r).toMatchObject({ ok: true, replaced: 1 });
    expect(await prisma.adAccount.count({ where: { clientId: acme, platform: "GOOGLE_ADS" } })).toBe(2); // no duplicate rows
  });

  it("shares an account another client tracks, with every campaign starting out left out for the new client", async () => {
    const r = await linkAccountToClient({ agencyId, clientId: beta, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS"] });
    expect(r).toMatchObject({ ok: true, replaced: 0, sharedWith: ["Acme"] });
    const rows = await prisma.adAccount.findMany({ where: { externalId: "1111111111", platform: "GOOGLE_ADS", status: "ACTIVE" }, orderBy: { clientId: "asc" } });
    expect(rows.map((a) => [a.clientId, a.includeNewCampaigns]).sort()).toEqual([[acme, true], [beta, false]].sort());
    // Re-linking keeps the client's own campaign choice.
    await prisma.adAccount.updateMany({ where: { clientId: beta, externalId: "1111111111" }, data: { includeNewCampaigns: true } });
    await linkAccountToClient({ agencyId, clientId: beta, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS"] });
    expect((await prisma.adAccount.findFirstOrThrow({ where: { clientId: beta, externalId: "1111111111" } })).includeNewCampaigns).toBe(true);
  });

  it("tracks a second account alongside the first when asked, and re-linking either keeps both", async () => {
    const both = async () => (await prisma.adAccount.findMany({ where: { clientId: acme, platform: "GOOGLE_ADS", status: "ACTIVE" }, orderBy: { externalId: "asc" } })).map((a) => a.externalId);
    const r = await linkAccountToClient({ agencyId, clientId: acme, connectionId, remote: remote("4444444444"), platforms: ["GOOGLE_ADS"], keepOthers: true });
    expect(r).toMatchObject({ ok: true, replaced: 0 });
    expect(await both()).toEqual(["1111111111", "4444444444"]);
    expect(await linkAccountToClient({ agencyId, clientId: acme, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS"] })).toMatchObject({ ok: true, replaced: 0 });
    expect(await both()).toEqual(["1111111111", "4444444444"]);
    const second = await prisma.adAccount.findFirstOrThrow({ where: { clientId: acme, externalId: "4444444444" } });
    await stopTrackingAccount(agencyId, acme, second.id);
  });

  it("won't link a manager account", async () => {
    const m = await linkAccountToClient({ agencyId, clientId: beta, connectionId, remote: { ...remote("3333333333"), isManager: true }, platforms: ["GOOGLE_ADS"] });
    expect(m.ok).toBe(false);
  });

  it("stop tracking only works within the agency, and the other client keeps the account", async () => {
    const acc = await prisma.adAccount.findFirstOrThrow({ where: { clientId: acme, platform: "GOOGLE_ADS", status: "ACTIVE" } });
    expect(await stopTrackingAccount("other-agency", acme, acc.id)).toBe(false);
    expect(await stopTrackingAccount(agencyId, acme, acc.id)).toBe(true);
    const r = await linkAccountToClient({ agencyId, clientId: beta, connectionId, remote: remote("1111111111", "Acme Search"), platforms: ["GOOGLE_ADS"] });
    expect(r).toMatchObject({ ok: true, sharedWith: [] });
  });

  it("carries the client through the OAuth state", async () => {
    process.env.AUTH_SECRET ??= "test-secret-for-oauth-state-0123456789";
    const { state, nonce } = await createOAuthState("u1", agencyId, "GOOGLE_ADS", acme);
    expect(await verifyOAuthState(state, nonce, "u1", "GOOGLE_ADS")).toEqual({ agencyId, clientId: acme, ret: null });
    const plain = await createOAuthState("u1", agencyId, "GOOGLE_ADS");
    expect((await verifyOAuthState(plain.state, plain.nonce, "u1", "GOOGLE_ADS")).clientId).toBeNull();
  });
});

describe("public URLs behind a proxy", () => {
  it("uses APP_URL rather than the internal request address", async () => {
    const { publicUrl } = await import("../integrations/oauth-state");
    const saved = process.env.APP_URL;
    process.env.APP_URL = "https://app.marketingnexus.us";
    expect(publicUrl("/integrations/google-ads/abc", "http://localhost:8080/api/integrations/google-ads/callback?code=x").toString()).toBe("https://app.marketingnexus.us/integrations/google-ads/abc");
    delete process.env.APP_URL;
    expect(publicUrl("/login", "http://localhost:3000/x").toString()).toBe("http://localhost:3000/login");
    if (saved !== undefined) process.env.APP_URL = saved;
  });
});
