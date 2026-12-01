// The client page's sections (brief: client refinement, section 1) and the
// rules that keep old links working. Pure, so tests can check every old
// ?tab= value still lands somewhere sensible.

export const CLIENT_TABS = [
  { key: "report", label: "Report" },
  { key: "paid", label: "Advertising" },
  { key: "analytics", label: "Google Analytics" },
  { key: "gsc", label: "Google Search Console" },
  { key: "rankings", label: "Keyword Rankings" },
  { key: "audit", label: "Site Audits" },
  { key: "callrail", label: "Calls" },
  { key: "budgets", label: "Budgets" },
  { key: "insights", label: "Insights" },
  // Staff-only: custom dashboards are a different thing from the client's report, so they get their own tab
  // rather than a menu in the report's toolbar.
  { key: "dashboards", label: "Dashboards" },
] as const;

export type ClientTabKey = (typeof CLIENT_TABS)[number]["key"];
/** Views opened from inside a tab or the header rather than the tab bar. */
export type ClientView = ClientTabKey | "settings";

/** Views reached from the header rather than the tab bar (Settings: no tab highlighted). */
export const INNER_VIEWS: Record<"settings", ClientTabKey | null> = { settings: null };

/** Agency-only views: client logins see the reporting tabs only. */
export const STAFF_ONLY_VIEWS: readonly string[] = ["insights", "settings", "dashboards"];

/**
 * Old tab names, so old links and bookmarks still land in the right place.
 * "seo" is resolved separately (resolveLegacySeo): it held Search Console and keyword rankings.
 */
export const LEGACY_TABS: Record<string, ClientView> = {
  overview: "report",
  campaigns: "paid",
  trends: "paid",
  reports: "dashboards",
  setup: "settings",
  traffic: "analytics",
  "website-traffic": "analytics",
  "search-console": "gsc",
  "keyword-rankings": "rankings",
  "site-audit": "audit",
  "site-audits": "audit",
  calls: "callrail",
};

export const isClientTab = (v: string): v is ClientTabKey => CLIENT_TABS.some((t) => t.key === v);
export const isClientView = (v: string): v is ClientView => isClientTab(v) || v in INNER_VIEWS;

/**
 * The old SEO tab showed Search Console and tracked keywords together: open
 * Search Console when the client has it, else Keyword Rankings when only
 * keywords are tracked, else Site Audits when only an audit is set up (the old
 * SEO tab's Website Health view), else Search Console (its setup state).
 */
export function resolveLegacySeo(has: { gsc: boolean; rank: boolean; audit?: boolean }): ClientTabKey {
  if (has.gsc) return "gsc";
  if (has.rank) return "rankings";
  if (has.audit) return "audit";
  return "gsc";
}

/** The view a ?tab= value asks for (old names mapped), before permission checks. Unknown → report. */
export function requestedView(tab: string | undefined, has: { gsc: boolean; rank: boolean; audit?: boolean }): ClientView {
  if (!tab) return "report";
  if (tab === "seo") return resolveLegacySeo(has);
  const v = LEGACY_TABS[tab] ?? tab;
  return isClientView(v) ? v : "report";
}

/** The tab highlighted for a view (Settings highlights none). */
export function tabOfView(view: ClientView): ClientTabKey | null {
  return view in INNER_VIEWS ? INNER_VIEWS[view as keyof typeof INNER_VIEWS] : (view as ClientTabKey);
}

/** Setup panels a client tab can open from a link (?setup=…), e.g. after an OAuth round trip. */
export const SETUP_PANELS = ["callrail", "ga4", "gsc", "budget", "audit", "keywords"] as const;
export type SetupPanel = (typeof SETUP_PANELS)[number];
export const isSetupPanel = (v: unknown): v is SetupPanel => typeof v === "string" && (SETUP_PANELS as readonly string[]).includes(v);

const CUID = /^[a-z0-9]{8,40}$/i;

/**
 * A return path for a setup flow started on a client's page, made safe:
 * only `/clients/<id>` with an optional known `tab` and `setup` panel is
 * accepted, and the result is rebuilt from those parts (nothing else in the
 * input is passed through). With `clientId`, the path must be that client's.
 * Anything else → null, so a flow falls back to its usual page.
 */
export function safeClientReturn(input: unknown, clientId?: string | null): string | null {
  if (typeof input !== "string" || input.length > 300) return null;
  if (!input.startsWith("/clients/") || input.startsWith("//") || input.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(input, "http://x.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://x.invalid") return null;
  const m = url.pathname.match(/^\/clients\/([^/]+)$/);
  if (!m || !CUID.test(m[1])) return null;
  if (clientId && m[1] !== clientId) return null;
  const out = new URLSearchParams();
  const tab = url.searchParams.get("tab");
  if (tab) {
    if (!isClientTab(tab)) return null;
    if (tab !== "report") out.set("tab", tab);
  }
  const setup = url.searchParams.get("setup");
  if (setup) {
    if (!isSetupPanel(setup)) return null;
    out.set("setup", setup);
  }
  const qs = out.toString();
  return `/clients/${m[1]}${qs ? `?${qs}` : ""}`;
}

/** Adds `key=value` to a path that may already have a query string. */
export function withParam(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

/** The header's most prominent action for the section on screen (brief: client refinement, section 12). */
export type PrimaryAction = "share" | "review" | "connect-callrail" | "connect-ga4" | "connect-gsc" | "set-budget" | "setup-audit" | "add-keywords" | "generate-insights";

export interface PrimaryActionFacts {
  /** Agency admins connect and link data sources. */
  admin: boolean;
  /** May edit this client (budgets, audits, keywords, insights). */
  canEdit: boolean;
  callsLinked: boolean;
  ga4Linked: boolean;
  gscLinked: boolean;
  budget: "none" | "partial" | "full";
  auditConfigured: boolean;
  /** Keyword checks can run (the agency's DataForSEO account is connected). */
  rankingsAvailable: boolean;
  /** Insights has no suggestions yet and AI is available. */
  insightsEmpty: boolean;
  /** The Report's summary has a saved draft waiting for approval. */
  reviewPending: boolean;
}

/**
 * Setup actions only for people allowed to take them; otherwise (and on set-up
 * sections) Share stays the primary action, as before.
 */
export function primaryActionFor(view: ClientView, f: PrimaryActionFacts): PrimaryAction {
  switch (view) {
    case "report":
      return f.reviewPending && f.canEdit ? "review" : "share";
    case "callrail":
      return !f.callsLinked && f.admin ? "connect-callrail" : "share";
    case "analytics":
      return !f.ga4Linked && f.admin ? "connect-ga4" : "share";
    case "gsc":
      return !f.gscLinked && f.admin ? "connect-gsc" : "share";
    case "budgets":
      return f.budget !== "full" && f.canEdit ? "set-budget" : "share";
    case "audit":
      return !f.auditConfigured && f.canEdit ? "setup-audit" : "share";
    case "rankings":
      return f.canEdit && f.rankingsAvailable ? "add-keywords" : "share";
    case "insights":
      return f.insightsEmpty && f.canEdit ? "generate-insights" : "share";
    default:
      return "share";
  }
}
