import { describe, expect, it } from "vitest";
import { bearerToken, displayPrefix, generateApiKey, hashApiKey, hashesEqual, looksLikeApiKey, RateLimiter } from "../keys";
import { ApiError, parseRange, previousPeriod } from "../params";

describe("API keys", () => {
  it("makes long, unique, well-formed keys", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a).toMatch(/^mnx_[0-9A-Za-z]{40}$/);
    expect(a).not.toBe(b);
    expect(looksLikeApiKey(a)).toBe(true);
    expect(looksLikeApiKey("mnx_short")).toBe(false);
    expect(looksLikeApiKey(`xyz_${a.slice(4)}`)).toBe(false);
    expect(displayPrefix(a)).toHaveLength(12);
  });

  it("hashes with SHA-256 and compares safely", () => {
    const k = generateApiKey();
    const h = hashApiKey(k);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashesEqual(h, hashApiKey(k))).toBe(true);
    expect(hashesEqual(h, hashApiKey(generateApiKey()))).toBe(false);
    expect(hashesEqual("", "")).toBe(false);
  });

  it("reads only a Bearer header", () => {
    expect(bearerToken("Bearer mnx_abc")).toBe("mnx_abc");
    expect(bearerToken("bearer mnx_abc")).toBe("mnx_abc");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it("rate limits per key per minute", () => {
    const rl = new RateLimiter(3, 60_000);
    const t = 1_000_000;
    expect([rl.hit("a", t), rl.hit("a", t), rl.hit("a", t)]).toEqual([null, null, null]);
    expect(rl.hit("a", t + 1_000)).toBe(59);
    expect(rl.hit("b", t + 1_000)).toBeNull(); // other keys unaffected
    expect(rl.hit("a", t + 60_000)).toBeNull(); // new window
  });
});

describe("date ranges", () => {
  const now = new Date("2026-12-17T20:00:00Z"); // Dec 17 in Los Angeles
  const q = (s: string) => new URLSearchParams(s);

  it("defaults to the last 30 complete days in the client's time zone", () => {
    expect(parseRange(q(""), "America/Los_Angeles", now)).toEqual({ start: "2026-11-17", end: "2026-12-16" });
  });

  it("accepts an explicit range and rejects bad ones", () => {
    expect(parseRange(q("start=2026-12-01&end=2026-12-07"), "UTC", now)).toEqual({ start: "2026-12-01", end: "2026-12-07" });
    expect(parseRange(q("start=2026-12-01"), "UTC", now)).toEqual({ start: "2026-12-01", end: "2026-12-16" });
    const bad = (s: string) => {
      try {
        parseRange(q(s), "UTC", now);
        return null;
      } catch (e) {
        return e instanceof ApiError ? e.status : "other";
      }
    };
    expect(bad("start=2026-12-10&end=2026-12-01")).toBe(400);
    expect(bad("start=2026-02-30")).toBe(400);
    expect(bad("start=12/01/2026")).toBe(400);
    expect(bad("start=2024-01-01&end=2026-12-01")).toBe(400); // over 400 days
  });

  it("finds the previous period of the same length", () => {
    expect(previousPeriod({ start: "2026-12-01", end: "2026-12-07" })).toEqual({ start: "2026-11-24", end: "2026-11-30" });
  });
});
