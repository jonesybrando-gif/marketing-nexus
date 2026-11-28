// One sample agency, used by every product picture on the homepage so the
// figures agree with each other wherever they appear. All of it is invented
// and labelled "Sample data" on the page. Pacing figures are worked out here
// with the same arithmetic the app uses, never typed in by hand:
//   forecast       = spent so far + (spent so far ÷ days gone) × days left
//   required daily = (budget − spent so far) ÷ days left

export const MONTH = "October";
export const DAY = 14;
export const DAYS_IN_MONTH = 31;
export const DAYS_LEFT = DAYS_IN_MONTH - DAY;

export const PORTFOLIO = { monitored: 32, attention: 5, onTrack: 27 } as const;

export function forecast(spent: number, day = DAY, days = DAYS_IN_MONTH) {
  return Math.round(spent + (spent / day) * (days - day));
}
export function requiredDaily(budget: number, spent: number, day = DAY, days = DAYS_IN_MONTH) {
  return Math.round((budget - spent) / (days - day));
}
export function currentDaily(spent: number, day = DAY) {
  return Math.round(spent / day);
}

export type PaceTone = "over" | "under" | "ok";
export type PacedClient = { name: string; platforms: string; budget: number; spent: number };

/** Budget pacing, agency view. Day 14 of 31 for everyone. */
export const PACED: PacedClient[] = [
  { name: "Harbor Dental", platforms: "Google Ads", budget: 12_000, spent: 5_990 },
  { name: "Northgate Orthodontics", platforms: "Google Ads, LSA", budget: 5_000, spent: 1_820 },
  { name: "Summit Heating & Air", platforms: "Google Ads, LSA", budget: 8_000, spent: 3_620 },
  { name: "Elm Street Law", platforms: "Google Ads", budget: 6_500, spent: 2_940 },
  { name: "Bayview Pet Clinic", platforms: "Google Ads", budget: 4_000, spent: 1_780 },
];

/** Within 5% of budget counts as on pace in these pictures. */
export function paceOf(c: PacedClient) {
  const f = forecast(c.spent);
  const variance = f - c.budget;
  const pct = Math.round((variance / c.budget) * 100);
  const tone: PaceTone = pct > 5 ? "over" : pct < -5 ? "under" : "ok";
  return { forecast: f, variance, pct, tone, required: requiredDaily(c.budget, c.spent) };
}

export const HARBOR = PACED[0];
export const HARBOR_PACE = paceOf(HARBOR); // forecast 13,264 · +1,264 · required 354 a day
export const NORTHGATE_PACE = paceOf(PACED[1]); // forecast 4,030 · −970

/** Cumulative Harbor Dental spend for days 1–14. Ends at HARBOR.spent. */
export const HARBOR_DAILY_CUMULATIVE = [388, 790, 1161, 1616, 2063, 2475, 2895, 3331, 3732, 4184, 4652, 5097, 5527, 5990];

export const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US")}`;
export const signedUsd = (n: number) => `${n < 0 ? "−" : "+"}$${Math.abs(n).toLocaleString("en-US")}`;

export type Tier = "critical" | "watch";
export type QueueRow = { tier: Tier; client: string; platforms: string; issue: string; also?: string; impact?: string; next: string };

/** The Home action queue. Same rules and wording as the app: Critical first, then Watch. */
export const QUEUE: QueueRow[] = [
  {
    tier: "critical",
    client: "Harbor Dental",
    platforms: "Google Ads",
    issue: `Forecast ${usd(HARBOR_PACE.variance)} over budget`,
    also: "Cost per lead up 15%",
    impact: `${signedUsd(HARBOR_PACE.variance)} over by month-end`,
    next: "Review budget",
  },
  { tier: "critical", client: "Lakeside Auto Glass", platforms: "Google Ads", issue: "Google Ads disconnected, no new data since Oct 12", next: "Reconnect" },
  { tier: "watch", client: "Summit Heating & Air", platforms: "Google Ads, LSA", issue: "Cost per lead up 28%", also: "$88.32 vs $69.00", next: "Investigate" },
  { tier: "watch", client: "Elm Street Law", platforms: "Google Ads", issue: "Leads down 31% (22 vs 32)", next: "Investigate" },
  {
    tier: "watch",
    client: "Northgate Orthodontics",
    platforms: "Google Ads, LSA",
    issue: `Forecast ${usd(-NORTHGATE_PACE.variance)} under budget`,
    impact: `${signedUsd(NORTHGATE_PACE.variance)} under by month-end`,
    next: "Review budget",
  },
];

export const EXCEPTIONS = {
  critical: QUEUE.filter((r) => r.tier === "critical").length,
  over: PACED.filter((c) => paceOf(c).tone === "over").length,
  under: PACED.filter((c) => paceOf(c).tone === "under").length,
  connection: 1,
};

/** What the AI briefing on Home says when someone clicks "Brief me". Taken from the queue above. */
export const BRIEFING = {
  writtenAt: "8:02 am",
  headline: `${PORTFOLIO.attention} clients need you today. Harbor Dental is the one budget heading over.`,
  priorities: [
    { client: "Harbor Dental", action: "Review the budget before it overspends.", why: `Forecast ${usd(HARBOR_PACE.forecast)} against ${usd(HARBOR.budget)}, ${usd(HARBOR_PACE.variance)} over by Oct 31.` },
    { client: "Lakeside Auto Glass", action: "Reconnect Google Ads.", why: "No new data since Oct 12." },
    { client: "Summit Heating & Air", action: "Investigate the rise in cost per lead.", why: "$88.32 per lead vs $69.00 last month (+28%)." },
    { client: "Elm Street Law", action: "Check conversion tracking.", why: "22 leads vs 32 (−31%) with spend steady." },
  ],
};
