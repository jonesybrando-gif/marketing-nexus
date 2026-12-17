# Data API (read-only)

The Data API lets your own dashboards and tools read Marketing Nexus data: ad
performance, budget pacing, GA4, Search Console, Business Profile, CallRail and
rank tracking. It is **read-only**: no endpoint changes anything in Marketing
Nexus or in any ad platform.

Base URL: `https://app.marketingnexus.us/api/v1`

## Keys

An agency administrator creates keys in **Settings → API keys**.

- Give each key a name (the dashboard it's for) and limit it to the clients it needs. A key limited to one client can't see any other client; another client's id returns `404`.
- The full key (`mnx_` + 40 characters) is shown **once**. Marketing Nexus stores only a SHA-256 hash, so a lost key can't be recovered: revoke it and create a new one.
- Keys can expire after 90 days or a year, or never. Revoking takes effect immediately.

Send the key in a header. Keys in the URL are not accepted, because URLs end up in logs.

```
Authorization: Bearer mnx_…
```

The API sends no CORS headers. It's meant to be called from servers (a Vercel function, a script, a scheduled job), never from browser JavaScript, where the key would be visible to anyone.

Limits: 120 requests per minute per key (`429` with `Retry-After` beyond that). Date ranges can be up to 400 days.

## Conventions

- **Format:** JSON by default. Add `format=csv` for a CSV file (UTF-8, header row first).
- **Dates:** `start` and `end` as `YYYY-MM-DD`, in the client's time zone. The default is the last 30 complete days (ending yesterday).
- **Money:** major units (dollars, not cents), in the currency shown on each row.
- **Conversions:** as each platform reports them. Platforms count them differently, so they're given per platform and never added into one unlabelled total.
- **Excluded campaigns:** campaigns left out of a client's reports in Marketing Nexus are left out here too. Add `include_excluded=true` to get them, flagged `excluded: true`.
- **Demo data** is never returned.

Every JSON response looks like this:

```json
{
  "data": [ ... ],
  "meta": {
    "client": { "id": "…", "name": "Board and Brew" },
    "start": "2026-11-17",
    "end": "2026-12-16",
    "data_complete_through": "2026-12-16",
    "generated_at": "2026-12-17T15:00:02.123Z"
  }
}
```

`data_complete_through` is the last day for which every included account has complete data. Show it on dashboards ("Data through Dec 16").

Errors:

```json
{ "error": { "code": "bad_request", "message": "start must be on or before end." } }
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `bad_request` | A parameter is missing or invalid |
| 401 | `unauthorized` | No key, or the key is wrong, revoked or expired |
| 404 | `not_found` | The client doesn't exist or this key can't read it |
| 429 | `rate_limited` | Too many requests; wait `Retry-After` seconds |
| 500 | `internal_error` | Something went wrong on our side |

## Endpoints

### `GET /clients`
Clients the key can read, with their ad accounts and data sources. Use it to find client ids.

```json
{ "id": "cm…", "name": "Board and Brew", "timezone": "America/Los_Angeles", "currency": "USD", "labels": [],
  "ad_accounts": [{ "platform": "google_ads", "name": "Board and Brew", "external_id": "1234567890", "currency": "USD", "status": "ACTIVE", "last_successful_sync_at": "…", "data_complete_through": "2026-12-16" }],
  "data_sources": [{ "kind": "ga4", "name": "boardandbrew.com", "external_id": "properties/123", "status": "ACTIVE", "last_successful_sync_at": "…", "data_complete_through": "2026-12-16" }] }
```

### `GET /clients/{id}/performance`
Daily ad performance.

| Parameter | Values |
|---|---|
| `start`, `end` | dates (default: last 30 complete days) |
| `group` | `platform` (default), `account` or `campaign` |
| `platform` | optional filter: `google_ads`, `meta_ads`, `microsoft_ads`, `google_lsa` |
| `include_excluded` | `true` to include campaigns excluded in Nexus |

Each row: `date`, `platform`, `account` and `campaign` (when grouped by them), `currency`, `spend`, `spend_is_estimated`, `impressions`, `clicks`, `ctr` (%), `cpc`, `conversions`, `conversion_value`, `cost_per_conversion`, `leads` (null when the platform doesn't report leads), `roas` (null without conversion value).

### `GET /clients/{id}/totals`
The same metrics summed over the range, per platform, plus the previous period of the same length and the % change. This is what KPI tiles need. `overall` adds spend, clicks and impressions across platforms (conversions stay per platform). It is `null` if the accounts use different currencies.

### `GET /clients/{id}/pacing`
Budget pacing for `month=YYYY-MM` (default: the current month). The figures are the same as the app's Budget Pacing page and the MCP `get_budget_pacing` tool. `budget_lines[]` gives, for each line: label, level, platforms, accounts, and `pacing` (budget, spentToDate, expectedToDate, projectedMonthEnd, pacingPct, status, requiredDaily, currentDailyRate…), plus the current platform daily budget and the app's recommendation.

### `GET /clients/{id}/metrics`
Website, SEO and call data imported from connected sources.

| Parameter | Values |
|---|---|
| `source` | required: `ga4`, `gsc`, `gbp`, `callrail`, `facebook`, `instagram` |
| `start`, `end` | dates |
| `metric` | optional, repeatable or comma-separated (e.g. `metric=sessions,engagedSessions`) |
| `dimension` | optional breakdown (e.g. `channel`, `landingPage`, `query`). Omit it for daily totals |

Rows: `date`, `source`, `asset`, `metric`, `dimension`, `dimension_value`, `value`. `meta.available` lists every metric and dimension that has data in the range, so a dashboard can discover what's there.

### `GET /clients/{id}/rankings`
Rank tracking: one row per keyword per day checked, with `date`, `keyword`, `location`, `device`, `target_domain`, `position` (null = not found in the results checked) and `url`. Active keywords only; add `include_archived=true` for the rest.

### `GET /status`
Every ad account and data source the key can see, with `status`, `last_successful_sync_at` and `data_complete_through`. Use it to show a "data delayed" note.

## Example

```bash
curl -H "Authorization: Bearer $MNX_API_KEY" \
  "https://app.marketingnexus.us/api/v1/clients/$MNX_CLIENT_ID/totals?start=2026-12-01&end=2026-12-16"
```

## Using it from a dashboard hosted on Vercel

1. In Marketing Nexus, go to **Settings → API keys → Create key**. Name it after the dashboard and limit it to that one client.
2. In the Vercel project, go to **Settings → Environment Variables** and add `MNX_API_KEY` (the key) and `MNX_CLIENT_ID` (from `/clients`). Redeploy.
3. Call the API **only from server code**:
   - **Next.js:** fetch in a server component or route handler:
     ```ts
     const res = await fetch(`https://app.marketingnexus.us/api/v1/clients/${process.env.MNX_CLIENT_ID}/totals`, {
       headers: { Authorization: `Bearer ${process.env.MNX_API_KEY}` },
       next: { revalidate: 86400 },
     });
     ```
     To refresh at a set time, add a Vercel cron in `vercel.json`, for example `"crons": [{ "path": "/api/refresh", "schedule": "0 15 * * *" }]` (7 AM Pacific), with a route that calls `revalidatePath("/")`.
   - **Static HTML dashboard:** add one Vercel function, `api/data.js`, that calls Marketing Nexus with the key and returns the JSON with `Cache-Control: s-maxage=86400, stale-while-revalidate`. The page then fetches `/api/data`.
4. Show `meta.data_complete_through` on the dashboard.

Marketing Nexus syncs every hour, and yesterday's figures are usually complete by early morning Pacific. A refresh around 7 AM PT picks up the whole previous day.
