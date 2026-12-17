import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { toCsv, type Cell } from "@/lib/csv";
import { bearerToken, hashApiKey, hashesEqual, looksLikeApiKey, RateLimiter } from "./keys";
import { ApiError, formatParam } from "./params";

/** Who is calling: the agency and the clients the key may read (empty = all). */
export interface ApiContext {
  keyId: string;
  agencyId: string;
  clientIds: string[];
}

export interface ApiResult {
  data: unknown;
  meta?: Record<string, unknown>;
  /** Flat table for ?format=csv. Omitted = the endpoint has no CSV form. */
  csv?: { header: string[]; rows: Cell[][]; filename: string };
}

const limiter = new RateLimiter();
const LAST_USED_EVERY_MS = 60_000;

const unauthorized = () => new ApiError(401, "unauthorized", "Send a valid API key as \"Authorization: Bearer <key>\".", { "WWW-Authenticate": 'Bearer realm="marketing-nexus"' });

/** Checks the Bearer key. Revoked, expired and unknown keys all get the same 401. */
export async function authenticateApiKey(req: Request, now = new Date()): Promise<ApiContext> {
  const key = bearerToken(req.headers.get("authorization"));
  if (!key || !looksLikeApiKey(key)) throw unauthorized();
  const hash = hashApiKey(key);
  const row = await prisma.apiKey.findUnique({ where: { keyHash: hash }, select: { id: true, keyHash: true, agencyId: true, clientIds: true, revokedAt: true, expiresAt: true, lastUsedAt: true } });
  if (!row || !hashesEqual(row.keyHash, hash) || row.revokedAt || (row.expiresAt && row.expiresAt <= now)) throw unauthorized();
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() >= LAST_USED_EVERY_MS) {
    await prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: now } }).catch(() => undefined);
  }
  return { keyId: row.id, agencyId: row.agencyId, clientIds: row.clientIds };
}

/** Clients the key may read (never archived ones). */
export function scopedClients(ctx: ApiContext): Prisma.ClientWhereInput {
  return { agencyId: ctx.agencyId, archivedAt: null, ...(ctx.clientIds.length ? { id: { in: ctx.clientIds } } : {}) };
}

/** One client in the key's scope, or 404 (never 403, so other clients' ids aren't confirmed). */
export async function scopedClient(ctx: ApiContext, clientId: string) {
  const c = await prisma.client.findFirst({ where: { AND: [scopedClients(ctx), { id: clientId }] }, select: { id: true, name: true, timezone: true, currency: true } });
  if (!c) throw new ApiError(404, "not_found", "Client not found.");
  return c;
}

const BASE_HEADERS = { "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" };

function errorResponse(e: ApiError) {
  return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: { ...BASE_HEADERS, "Cache-Control": "no-store", ...e.headers } });
}

/**
 * Wraps a Data API route: key check, rate limit, JSON or CSV output, errors as
 * { error: { code, message } } and one log line per call. No CORS headers: the
 * API is for servers, so a key is never usable from browser JavaScript.
 */
export function apiRoute<P extends Record<string, string> = Record<string, never>>(run: (ctx: ApiContext, req: NextRequest, params: P) => Promise<ApiResult>) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    const t0 = Date.now();
    let status = 200;
    let keyId: string | null = null;
    try {
      const ctx = await authenticateApiKey(req);
      keyId = ctx.keyId;
      const wait = limiter.hit(ctx.keyId);
      if (wait !== null) throw new ApiError(429, "rate_limited", `Too many requests. Try again in ${wait} seconds.`, { "Retry-After": String(wait) });
      const format = formatParam(req.nextUrl.searchParams);
      const params = route?.params ? await route.params : ({} as P);
      const res = await run(ctx, req, params);
      if (format === "csv") {
        if (!res.csv) throw new ApiError(400, "bad_request", "This endpoint has no CSV form; use format=json.");
        return new NextResponse(toCsv(res.csv.header, res.csv.rows), {
          headers: { ...BASE_HEADERS, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `inline; filename="${res.csv.filename}.csv"` },
        });
      }
      return NextResponse.json({ data: res.data, meta: { ...res.meta, generated_at: new Date().toISOString() } }, { headers: BASE_HEADERS });
    } catch (e) {
      if (e instanceof ApiError) {
        status = e.status;
        return errorResponse(e);
      }
      status = 500;
      console.error("[api/v1] error", req.nextUrl.pathname, e instanceof Error ? e.message : e);
      return errorResponse(new ApiError(500, "internal_error", "Something went wrong. Try again shortly."));
    } finally {
      console.info(JSON.stringify({ api: "v1", key: keyId, path: req.nextUrl.pathname, status, ms: Date.now() - t0 }));
    }
  };
}
