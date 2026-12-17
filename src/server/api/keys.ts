// Data API keys: generation, hashing and the per-key rate limit. Pure (no
// database), so tests can check them directly. Only the SHA-256 hash of a key
// is stored; the key itself is shown once, when it is created.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const API_KEY_PREFIX = "mnx_";
const BODY_LENGTH = 40;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** Characters of the key kept (in clear) to tell keys apart in the app: "mnx_" + 8. */
export const DISPLAY_PREFIX_LENGTH = 12;

/** A new key: "mnx_" + 40 base62 characters (~238 bits). */
export function generateApiKey(): string {
  let out = "";
  while (out.length < BODY_LENGTH) {
    for (const b of randomBytes(64)) {
      // 248 = 4 × 62: rejection sampling keeps every character equally likely.
      if (b < 248 && out.length < BODY_LENGTH) out += ALPHABET[b % 62];
    }
  }
  return API_KEY_PREFIX + out;
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function displayPrefix(key: string): string {
  return key.slice(0, DISPLAY_PREFIX_LENGTH);
}

/** Cheap shape check before any database lookup. */
export function looksLikeApiKey(key: string): boolean {
  return key.length === API_KEY_PREFIX.length + BODY_LENGTH && key.startsWith(API_KEY_PREFIX) && /^[0-9A-Za-z]+$/.test(key.slice(API_KEY_PREFIX.length));
}

export function hashesEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** The key from an "Authorization: Bearer <key>" header, or null. Keys are never accepted in the URL. */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return m ? m[1] : null;
}

export const RATE_LIMIT_PER_MINUTE = 120;

/** Fixed one-minute window per key, in memory (the app runs as one instance). */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();
  constructor(private readonly limit = RATE_LIMIT_PER_MINUTE, private readonly windowMs = 60_000) {}

  /** null = allowed; otherwise seconds until the next window. */
  hit(id: string, now = Date.now()): number | null {
    const w = this.windows.get(id);
    if (!w || now - w.start >= this.windowMs) {
      this.windows.set(id, { start: now, count: 1 });
      if (this.windows.size > 10_000) this.prune(now);
      return null;
    }
    if (w.count >= this.limit) return Math.max(1, Math.ceil((w.start + this.windowMs - now) / 1000));
    w.count++;
    return null;
  }

  private prune(now: number) {
    for (const [k, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(k);
  }
}
