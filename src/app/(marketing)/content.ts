// Homepage copy that is used in more than one place (the page and its
// structured data), or that may need editing on its own. Plain strings only,
// so the FAQ structured data matches the visible answers exactly.

export const TITLE = "Marketing Nexus | Marketing Intelligence for Digital Agencies";
export const DESCRIPTION =
  "Marketing Nexus helps digital marketing agencies monitor client performance, pace advertising budgets, uncover actionable insights and simplify client reporting.";

export const FAQ: { q: string; a: string }[] = [
  {
    q: "What is Marketing Nexus?",
    a: "Marketing Nexus is a command center for digital marketing agencies. It brings each client's advertising, website analytics, search and ranking data into one place, checks it every hour, and shows which clients need attention, why, and what to do next. It also paces budgets and produces branded client reports.",
  },
  {
    q: "Who is Marketing Nexus designed for?",
    a: "Agencies and independent marketers who manage several client accounts, especially teams running Google Ads, Local Services Ads and SEO for roughly 10 to 50 clients. Account managers use it day to day; owners use it to see the whole portfolio at once.",
  },
  {
    q: "How is it different from traditional reporting tools?",
    a: "Traditional reporting workflows show what happened, usually once a month. Marketing Nexus is built for the days in between: it ranks the clients that need attention, forecasts where each budget will land, helps explain changes across channels with the figures behind them, and turns the insights you approve into the client report.",
  },
  {
    q: "Which marketing platforms can I connect?",
    a: "Available now: Google Ads, Google Local Services Ads, Google Analytics 4, Google Search Console, CallRail, and keyword rank tracking and technical site audits, both run on your own DataForSEO account. Site audits run on a schedule and give each site a health score, with how to fix each issue. Meta Ads is built and waiting on Meta's app review, so agencies can't connect it on their own yet. Microsoft Advertising is coming soon.",
  },
  {
    q: "Does Marketing Nexus change my campaigns or budgets?",
    a: "No. Marketing Nexus only reads reporting data. It never creates, edits or pauses campaigns, ads, budgets or website settings. Recommendations are for your team to act on in each platform, and you can disconnect any source at any time.",
  },
  {
    q: "How does budget pacing work?",
    a: "Set a budget for a client, a platform account or a single campaign, either repeating every month or for a custom date range. Every hour Marketing Nexus compares spend with the budget, forecasts where the period will land and shows the daily spend that lands on target. It alerts you to overspending, underspending, sudden spikes and stalled spend, and keeps a history of budget changes.",
  },
  {
    q: "What does the AI actually do?",
    a: "When you ask about a client, it reads that client's figures across every connected source and answers in three parts: what the data shows, with the numbers it used; what may explain it, offered as a possibility rather than a proven cause; and what to do next. On your home screen it writes a briefing across all your clients when you click Brief me. The action queue, budget forecasts and alerts don't depend on AI: they are calculated from your data every hour.",
  },
  {
    q: "How much does Marketing Nexus cost?",
    a: "Pricing isn't published yet. Marketing Nexus is in early access while we onboard agencies one at a time, and we'll walk you through pricing on your setup call before you commit to anything.",
  },
  {
    q: "How frequently is my data updated?",
    a: "Every connected source is checked every hour, and keyword positions update daily. Google and Meta can take a day or two to finish counting recent conversions, and Search Console's own data runs about two days behind, so the most recent days are marked as still counting.",
  },
  {
    q: "Can my clients access their reports?",
    a: "Yes. Share a report by link, with an optional password and expiry date, give each client a login to their own portal, or email a branded PDF weekly or monthly. Reports carry your logo and colors. AI summaries and next steps start as drafts only your team sees, and appear in the client's report only after your team approves them.",
  },
  {
    q: "Can I use Marketing Nexus alongside my existing reporting software?",
    a: "Yes. It only reads data, so it doesn't interfere with other tools connected to the same accounts. You can start with daily monitoring and budget pacing and move client reporting over later, or keep your current reports.",
  },
  {
    q: "What happens after I request early access?",
    a: "We email you an invitation to book a setup call. On the call we connect your first client's ad accounts, Google Analytics, Search Console and rankings together, so you start with your own data. There's nothing to install and no card to enter.",
  },
];

/** How many FAQ questions show before "More questions". The most decision-relevant come first. */
export const FAQ_SHOWN = 8;

/** The comparison near the top of the page. Against traditional workflows, never named products. */
export const COMPARISON: { before: string; after: string }[] = [
  { before: "Show what happened", after: "Show what needs attention" },
  { before: "Require manual investigation", after: "Help explain why" },
  { before: "Report historical spend", after: "Forecast future spend" },
  { before: "Summarize performance", after: "Recommend next steps" },
];

export type Integration = { name: string; glyph: string; color: string; ink?: string; status?: string };

/** Production availability verified against the code and the integrations status doc. Monograms, not trademarked logos. */
export const INTEGRATIONS: Integration[] = [
  { name: "Google Ads", glyph: "G", color: "#2368c4" },
  { name: "Local Services Ads", glyph: "L", color: "#eda100", ink: "#111110" },
  { name: "Google Analytics 4", glyph: "GA", color: "#b4570f" },
  { name: "Search Console", glyph: "SC", color: "#1f7a3a" },
  { name: "CallRail", glyph: "CR", color: "#0f6e6e" },
  { name: "Keyword rankings", glyph: "KR", color: "#6941c6" },
  { name: "Site audits", glyph: "SA", color: "#55544f" },
  { name: "Meta Ads", glyph: "M", color: "#6250d6", status: "Coming soon" },
  { name: "Microsoft Advertising", glyph: "Ms", color: "#1b8a62", status: "Coming soon" },
];

/** Product sections, used by the header menu and the footer. */
export const PRODUCT_LINKS = [
  { href: "#command-center", label: "Agency Command Center", note: "Every client that needs attention, ranked" },
  { href: "#budget-pacing", label: "Budget Pacing", note: "Forecasts and the daily spend that lands on budget" },
  { href: "#intelligence", label: "Marketing Intelligence", note: "Answers across ads, analytics and search" },
  { href: "#seo", label: "SEO & Rankings", note: "Rankings, Search Console and site audits" },
  { href: "#reporting", label: "Client Reporting", note: "Branded reports with approved insights" },
] as const;
