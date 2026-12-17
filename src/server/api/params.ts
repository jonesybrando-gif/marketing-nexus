// Query parameter parsing for the Data API. Pure, so tests can check it.
import { addDays, diffDays, todayInTimeZone, type IsoDate } from "@/lib/pacing/dates";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly headers: Record<string, string> = {}) {
    super(message);
  }
}

export const badRequest = (message: string) => new ApiError(400, "bad_request", message);
export const notFound = (what = "Client") => new ApiError(404, "not_found", `${what} not found.`);

export const MAX_RANGE_DAYS = 400;
export const DEFAULT_RANGE_DAYS = 30;

const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function isoParam(v: string | null, name: string): IsoDate | null {
  if (v === null || v === "") return null;
  if (!ISO.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) {
    throw badRequest(`${name} must be a date like 2026-12-01.`);
  }
  return v;
}

/**
 * start/end in the client's time zone. Defaults: the last 30 complete days
 * (end = yesterday). Missing start = 30 days ending at end; missing end = yesterday.
 */
export function parseRange(q: URLSearchParams, timeZone: string, now = new Date()): { start: IsoDate; end: IsoDate } {
  const yesterday = addDays(todayInTimeZone(timeZone, now), -1);
  const start0 = isoParam(q.get("start"), "start");
  const end = isoParam(q.get("end"), "end") ?? (start0 && start0 > yesterday ? start0 : yesterday);
  const start = start0 ?? addDays(end, -(DEFAULT_RANGE_DAYS - 1));
  if (start > end) throw badRequest("start must be on or before end.");
  if (diffDays(start, end) + 1 > MAX_RANGE_DAYS) throw badRequest(`The range can be at most ${MAX_RANGE_DAYS} days.`);
  return { start, end };
}

/** The period of the same length just before a range. */
export function previousPeriod(r: { start: IsoDate; end: IsoDate }): { start: IsoDate; end: IsoDate } {
  const days = diffDays(r.start, r.end) + 1;
  return { start: addDays(r.start, -days), end: addDays(r.start, -1) };
}

export function enumParam<T extends string>(q: URLSearchParams, name: string, allowed: readonly T[], fallback: T): T {
  const v = q.get(name);
  if (v === null || v === "") return fallback;
  const hit = allowed.find((a) => a === v.toLowerCase());
  if (!hit) throw badRequest(`${name} must be one of: ${allowed.join(", ")}.`);
  return hit;
}

export function boolParam(q: URLSearchParams, name: string): boolean {
  const v = q.get(name)?.toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

/** "YYYY-MM" → first day of that month, or undefined for the current month. */
export function monthParam(q: URLSearchParams): IsoDate | undefined {
  const v = q.get("month");
  if (!v) return undefined;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw badRequest('month must look like "2026-12".');
  return `${v}-01`;
}

export type Format = "json" | "csv";
export const formatParam = (q: URLSearchParams): Format => enumParam(q, "format", ["json", "csv"] as const, "json");
