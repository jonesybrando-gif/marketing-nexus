import "server-only";
import type { Platform } from "@prisma/client";
import { prisma } from "@/server/db";
import { integrationStatus } from "./registry";
import { googleOAuthClient } from "@/server/data-sources/google/oauth";
import { GBP_ENABLED, GOOGLE_MODULES } from "@/server/data-sources/google/modules";
import { missingMetaOrganicEnv } from "@/server/data-sources/meta-organic/oauth";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { STUCK_SYNC_MS } from "@/lib/connection-state";
import { connectionRowStatus, type ConnectionRowStatus, type LoginStatus } from "@/lib/connection-row";

// The facts behind each row on Connections, read from the same records and the
// same availability checks the detailed cards use (registry, OAuth settings).

export type ConnectionKey = "google-ads" | "meta-ads" | "microsoft-ads" | "google-lsa" | "google" | "meta-organic" | "callrail" | "dataforseo";

export interface ConnectionRow {
  key: ConnectionKey;
  name: string;
  group: "ads" | "data";
  /** Letter tile: glyph and colour (no trademarked logos). */
  tile: { glyph: string; color: string };
  status: ConnectionRowStatus;
  available: boolean;
  /** Short facts for the row ("2 logins · 8 accounts"). */
  meta: string | null;
  /** Where Connect and Reconnect go: the platform's sign-in, or the management view for key-based logins. */
  connectHref: string;
}

export const CONNECTION_KEYS: ConnectionKey[] = ["google-ads", "meta-ads", "microsoft-ads", "google-lsa", "google", "meta-organic", "callrail", "dataforseo"];

const TILE: Record<ConnectionKey, { glyph: string; color: string }> = {
  "google-ads": { glyph: "G", color: "#2569c2" },
  "meta-ads": { glyph: "M", color: "#6250d6" },
  "microsoft-ads": { glyph: "Ms", color: "#0e7c56" },
  "google-lsa": { glyph: "L", color: "#9a6200" },
  google: { glyph: "GA", color: "#c2410c" },
  "meta-organic": { glyph: "FB", color: "#1d4ed8" },
  callrail: { glyph: "CR", color: "#0f766e" },
  dataforseo: { glyph: "DS", color: "#475569" },
};

/** The ad platform behind each ad key. */
export const AD_PLATFORM: Partial<Record<ConnectionKey, Platform>> = {
  "google-ads": "GOOGLE_ADS",
  "meta-ads": "META_ADS",
  "microsoft-ads": "MICROSOFT_ADS",
  "google-lsa": "GOOGLE_LSA",
};

export const isConnectionKey = (k: string): k is ConnectionKey => (CONNECTION_KEYS as string[]).includes(k);

/** Ad-platform logins without a refresh token expire; warn this many days ahead (as the detailed view does). */
const AD_EXPIRY_DAYS = 7;
/** Facebook page logins: same rule as the Facebook & Instagram card. */
const ORGANIC_EXPIRY_DAYS = 10;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function googleDataName(): string {
  return GBP_ENABLED ? "Google Analytics, Search Console, Business Profile" : "Google Analytics, Search Console";
}

export async function loadConnectionRows(agencyId: string, now = new Date()): Promise<ConnectionRow[]> {
  const [adLogins, sources] = await Promise.all([
    prisma.platformConnection.findMany({
      where: { agencyId, credential: { isNot: null } },
      select: {
        platform: true,
        status: true,
        credential: { select: { accessTokenExpiresAt: true, encryptedRefreshToken: true } },
        accounts: { select: { platform: true, lastSuccessfulSyncAt: true, syncRuns: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true, startedAt: true } } } },
      },
    }),
    prisma.dataSourceConnection.findMany({
      where: { agencyId, status: { not: "DISCONNECTED" } },
      select: {
        provider: true,
        status: true,
        scopes: true,
        accessTokenExpiresAt: true,
        assets: { where: { status: { not: "DISCONNECTED" } }, select: { lastError: true, lastSuccessfulSyncAt: true } },
      },
    }),
  ]);
  const days = (d: Date | null | undefined) => (d ? (d.getTime() - now.getTime()) / 86_400_000 : null);
  const rows: ConnectionRow[] = [];

  for (const i of integrationStatus()) {
    const key: ConnectionKey = i.slug ? (i.slug as ConnectionKey) : "google-lsa";
    const available = i.state !== "awaiting_credentials" && i.state !== "not_implemented";
    let logins = adLogins.filter((c) => c.platform === i.platform);
    let accounts = logins.flatMap((c) => c.accounts);
    if (!i.slug) {
      // Local Services rides on the Google Ads logins: it counts as connected once one of its accounts is linked.
      logins = adLogins.filter((c) => c.platform === i.connectVia && c.accounts.some((a) => a.platform === i.platform));
      accounts = logins.flatMap((c) => c.accounts.filter((a) => a.platform === i.platform));
    }
    const failing = accounts.filter((a) => a.syncRuns[0]?.status === "FAILED").length;
    const syncing = accounts.some((a) => {
      const run = a.syncRuns[0];
      return (run?.status === "RUNNING" && now.getTime() - run.startedAt.getTime() < STUCK_SYNC_MS) || (!a.lastSuccessfulSyncAt && run?.status !== "FAILED");
    });
    const status = connectionRowStatus({
      available,
      failing,
      syncing,
      logins: logins.map((c) => {
        const left = c.credential && !c.credential.encryptedRefreshToken ? days(c.credential.accessTokenExpiresAt) : null;
        return { status: c.status as LoginStatus, expiringSoon: left !== null && left <= AD_EXPIRY_DAYS };
      }),
    });
    const active = logins.filter((c) => c.status !== "DISCONNECTED");
    rows.push({
      key,
      name: PLATFORM_LABEL[i.platform],
      group: "ads",
      tile: TILE[key],
      status,
      available,
      meta: active.length ? (i.slug ? `${plural(active.length, "login")} · ${plural(accounts.length, "account")}` : plural(accounts.length, "account")) : null,
      // Meta (a system-user token) and Microsoft Ads with Google sign-in have a second way in, so their Connect opens the management view.
      connectHref: i.slug && key !== "meta-ads" && !i.googleSignIn ? `/api/integrations/${i.slug}/connect` : `/integrations/${key}`,
    });
  }

  const source = (provider: "GOOGLE" | "META_ORGANIC" | "CALLRAIL" | "DATAFORSEO") => sources.filter((s) => s.provider === provider);
  const dataRow = (key: ConnectionKey, name: string, conns: ReturnType<typeof source>, available: boolean, extra: (c: (typeof conns)[number]) => boolean, unit: [string, string?], connectHref: string): ConnectionRow => {
    const assets = conns.flatMap((c) => c.assets);
    return {
      key,
      name,
      group: "data",
      tile: TILE[key],
      available,
      status: connectionRowStatus({
        available,
        failing: assets.filter((a) => a.lastError).length,
        syncing: assets.some((a) => !a.lastSuccessfulSyncAt && !a.lastError),
        logins: conns.map((c) => ({ status: c.status as LoginStatus, expiringSoon: extra(c) })),
      }),
      meta: conns.length ? plural(assets.length, unit[0], unit[1]) : null,
      connectHref,
    };
  };

  const googleConfigured = !!googleOAuthClient();
  rows.push(
    dataRow("google", googleDataName(), source("GOOGLE"), googleConfigured, (c) => {
      // A login missing a product's permission needs reconnecting to add it (same check as the detailed card).
      const granted = c.scopes ? new Set(c.scopes.split(/\s+/)) : null;
      return !!granted && GOOGLE_MODULES.some((m) => !m.scopes.every((s) => granted.has(s)));
    }, ["linked property", "linked properties"], "/api/data-sources/google/connect"),
  );
  rows.push(
    dataRow("meta-organic", "Facebook & Instagram (organic)", source("META_ORGANIC"), missingMetaOrganicEnv().length === 0, (c) => {
      const left = days(c.accessTokenExpiresAt);
      return left !== null && left <= ORGANIC_EXPIRY_DAYS;
    }, ["linked page"], "/api/data-sources/meta-organic/connect"),
  );
  // Key-based logins: always available; connecting means pasting a key in the management view.
  rows.push(dataRow("callrail", "CallRail", source("CALLRAIL"), true, () => false, ["linked company", "linked companies"], "/integrations/callrail"));
  rows.push(dataRow("dataforseo", "Rank tracking & site audits (DataForSEO)", source("DATAFORSEO"), true, () => false, ["tracked client"], "/integrations/dataforseo"));
  return rows;
}
