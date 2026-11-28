import "server-only";
import type { FetchLike, LighthouseResult } from "../dataforseo/api";

// Google PageSpeed Insights API v5: Lighthouse run from Google's own servers.
// Used by the Site Auditor for page speed when GOOGLE_PAGESPEED_API_KEY is set
// (free; the key only needs the PageSpeed Insights API). The key is sent in the
// X-Goog-Api-Key header, never in the URL, and never appears in messages.

export const PAGESPEED_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

/** The API key, or null when unset (the Site Auditor then uses DataForSEO's Lighthouse). */
export const pagespeedKey = (): string | null => process.env.GOOGLE_PAGESPEED_API_KEY?.trim() || null;

export type PageSpeedResponse =
  | { ok: true; result: LighthouseResult }
  /** status 0 = no response (timeout, network). reason = Google's error reason, e.g. API_KEY_INVALID, RATE_LIMIT_EXCEEDED. */
  | { ok: false; status: number; reason: string | null; message: string };

interface GoogleError { error?: { code?: number; message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } }

/** GET runPagespeed (mobile, performance only). Never throws. */
export async function runPageSpeed(key: string, url: string, fetchImpl: FetchLike = fetch): Promise<PageSpeedResponse> {
  const q = new URLSearchParams({ url, strategy: "mobile", category: "performance" });
  let res: Response;
  try {
    res = await fetchImpl(`${PAGESPEED_ENDPOINT}?${q}`, {
      headers: { "X-Goog-Api-Key": key, Accept: "application/json" },
      // A test usually takes 10–40 s; Google gives up on the page after about 60 s.
      signal: AbortSignal.timeout(120_000),
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, status: 0, reason: null, message: `Could not reach Google PageSpeed Insights (${(e as Error).name === "TimeoutError" ? "timed out" : "network error"}).` };
  }
  const body = (await res.json().catch(() => null)) as (GoogleError & { lighthouseResult?: LighthouseResult }) | null;
  if (res.ok && body?.lighthouseResult) return { ok: true, result: body.lighthouseResult };
  const err = body?.error;
  const reason = err?.details?.find((d) => d.reason)?.reason ?? err?.errors?.find((d) => d.reason)?.reason ?? null;
  return { ok: false, status: res.status, reason, message: (err?.message ?? (res.ok ? "Google returned no Lighthouse result." : `HTTP ${res.status}`)).slice(0, 500) };
}
