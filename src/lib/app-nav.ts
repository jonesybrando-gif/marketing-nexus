// The agency app's navigation, in one place (brief section 6 and 26).
// Pure data, so the sidebar, the phone bottom bar, the More sheet and the
// search palette all agree, and tests can check that nothing goes missing.
// Labels only: every href is an existing route.

export type NavIcon = "home" | "clients" | "reports" | "report" | "insights" | "pacing" | "audit" | "alerts" | "integrations" | "settings";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the phone bottom bar ("Overview"). */
  shortLabel?: string;
  icon: NavIcon;
  /** Unresolved issue count shown beside the item (Client Overview). */
  count?: number;
  /** Other path prefixes that belong to this section (e.g. /integrations under Settings). */
  match?: string[];
}

export interface NavSection {
  /** Group heading ("Tools", "Administration"); none for the primary group. */
  label?: string;
  items: NavItem[];
}

export type StaffRole = "AGENCY_ADMIN" | "ACCOUNT_MANAGER";

/** Former top-level pages that now live inside Client Overview (/clients). */
export const OVERVIEW_ALIASES = ["/dashboard", "/home", "/insights", "/action-center", "/alerts"];

/**
 * Sidebar sections for agency staff (Nov 30 nav brief), exactly five
 * destinations: Client Overview, Budgets, Reports; Tools: Site Audits;
 * Administration: Settings. Home, Clients and the Action Center are one page,
 * Client Overview at /clients, carrying the unresolved issue count. Account
 * managers can't change agency settings but manage connections, so their
 * Settings goes to Connections (as before).
 */
export function staffNavSections(role: StaffRole, actionCount: number): NavSection[] {
  const admin = role === "AGENCY_ADMIN";
  return [
    {
      items: [
        { href: "/clients", label: "Client Overview", shortLabel: "Overview", icon: "clients", count: actionCount, match: OVERVIEW_ALIASES },
        { href: "/budget-pacing", label: "Budgets", icon: "pacing" },
        { href: "/reports", label: "Reports", icon: "report" },
      ],
    },
    { label: "Tools", items: [{ href: "/site-audits", label: "Site Audits", icon: "audit" }] },
    {
      label: "Administration",
      items: [{ href: admin ? "/settings" : "/integrations", label: "Settings", icon: "settings", match: ["/settings", "/integrations"] }],
    },
  ];
}

/** The phone and tablet bottom bar's destinations (the last slot is More). */
export const BOTTOM_NAV_HREFS = ["/clients", "/budget-pacing", "/reports"] as const;

/** Splits the staff nav into the bottom bar items and the ones listed under More. */
export function mobileNav(sections: NavSection[]): { bar: NavItem[]; more: NavItem[] } {
  const all = sections.flatMap((s) => s.items);
  const bar = BOTTOM_NAV_HREFS.map((h) => all.find((i) => i.href === h)).filter((i): i is NavItem => !!i);
  const more = all.filter((i) => !bar.includes(i));
  return { bar, more };
}

/** Is `href` the current section? Prefix match, so /clients/abc/budgets highlights Clients. */
export function isActive(pathname: string, href: string): boolean {
  const path = href.split("?")[0];
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** The most specific item matching the current path (its href), if any. */
export function currentNavHref(pathname: string, items: NavItem[]): string | undefined {
  const hit = (i: NavItem) => [i.href, ...(i.match ?? [])].some((h) => isActive(pathname, h));
  return items.filter(hit).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * Former names, kept as search-only entries in the palette so people who
 * remember the old labels still find the page.
 */
export const RENAMED_PAGE_ALIASES: { href: string; label: string; hint: string }[] = [
  { href: "/clients", label: "Home", hint: "Now part of Client Overview" },
  { href: "/clients", label: "Clients", hint: "Now called Client Overview" },
  { href: "/clients", label: "Agency overview", hint: "Client Overview: This month" },
  { href: "/clients?view=issues", label: "Action Center", hint: "Client Overview: Issues" },
  { href: "/clients?view=issues", label: "Alerts", hint: "Client Overview: Issues" },
  { href: "/clients?view=issues", label: "AI Insights", hint: "Client Overview: Issues" },
  { href: "/clients?view=suggestions", label: "Opportunities", hint: "Client Overview: Suggestions" },
  { href: "/clients?view=suggestions", label: "AI Opportunities", hint: "Now called Suggested Improvements" },
  { href: "/budget-pacing", label: "Budget Pacing", hint: "Now called Budgets" },
  { href: "/integrations", label: "Data Sources", hint: "Now called Connected Accounts" },
  { href: "/settings", label: "White-label branding", hint: "Now called Agency branding" },
];

/**
 * Where an old Home / Action Center / Alerts URL now lives: Client Overview
 * (/clients) with the same query. ?view=opportunities becomes
 * ?view=suggestions; every other Action Center URL opens ?view=issues with
 * its filters (tab, status, type, client, label, owner, due) unchanged.
 */
export function overviewRedirect(from: "/dashboard" | "/insights" | "/action-center" | "/alerts", sp: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val) q.set(k, val);
  }
  if (from === "/dashboard") return "/clients";
  q.set("view", q.get("view") === "opportunities" || q.get("view") === "suggestions" ? "suggestions" : "issues");
  // view first, so the address reads /clients?view=issues&...
  const view = q.get("view")!;
  q.delete("view");
  return `/clients?view=${view}${q.size ? `&${q}` : ""}`;
}


/** Former client tab names, for the per-client search entries ("Summit HVAC — Paid Media"). */
export const CLIENT_TAB_ALIASES: { tab: string; label: string; old?: string }[] = [
  { tab: "paid", label: "Advertising", old: "Paid Media" },
  { tab: "analytics", label: "Google Analytics", old: "Website Traffic" },
  { tab: "analytics", label: "Google Analytics", old: "Analytics" },
  { tab: "gsc", label: "Google Search Console", old: "SEO" },
  { tab: "rankings", label: "Keyword Rankings" },
  { tab: "insights", label: "Insights", old: "AI Insights" },
  { tab: "audit", label: "Site Audits", old: "Website Health" },
];
