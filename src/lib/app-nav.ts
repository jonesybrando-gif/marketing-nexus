// The agency app's navigation, in one place (brief section 6 and 26).
// Pure data, so the sidebar, the phone bottom bar, the More sheet and the
// search palette all agree, and tests can check that nothing goes missing.
// Labels only: every href is an existing route.

export type NavIcon = "home" | "clients" | "reports" | "report" | "insights" | "pacing" | "audit" | "alerts" | "integrations" | "settings";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the phone bottom bar ("Actions"). */
  shortLabel?: string;
  icon: NavIcon;
  /** Unresolved issue count shown beside the item (Action Center). */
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

/**
 * Sidebar sections for agency staff: Home, Clients, Action Center, Budgets,
 * Reports; Tools: Site Audits; Administration: Settings. Account managers
 * can't change agency settings but manage connections, so their Settings
 * goes to Connections (as before).
 */
export function staffNavSections(role: StaffRole, actionCount: number): NavSection[] {
  const admin = role === "AGENCY_ADMIN";
  return [
    {
      items: [
        { href: "/dashboard", label: "Home", icon: "home", match: ["/home"] },
        { href: "/clients", label: "Clients", icon: "clients" },
        { href: "/insights", label: "Action Center", shortLabel: "Actions", icon: "insights", count: actionCount, match: ["/alerts", "/action-center"] },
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

/** The phone bottom bar's four destinations (the fifth slot is More). */
export const BOTTOM_NAV_HREFS = ["/dashboard", "/clients", "/insights", "/budget-pacing"] as const;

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
  { href: "/budget-pacing", label: "Budget Pacing", hint: "Now called Budgets" },
  { href: "/insights", label: "AI Insights", hint: "Now part of the Action Center" },
  { href: "/insights", label: "Alerts", hint: "Action Center" },
  { href: "/insights?view=opportunities", label: "Opportunities", hint: "Action Center: Suggested Improvements" },
  { href: "/insights?view=opportunities", label: "AI Opportunities", hint: "Now called Suggested Improvements" },
  { href: "/integrations", label: "Data Sources", hint: "Now called Connected Accounts" },
  { href: "/settings", label: "White-label branding", hint: "Now called Agency branding" },
];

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
