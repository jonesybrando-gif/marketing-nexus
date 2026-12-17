// Settings navigation, grouped (brief section 20): Workspace, Marketing data
// and Client reporting. Labels only: every href is an existing route, so old
// links and bookmarks keep working. Pure, so tests can check nothing is lost.

export interface SettingsNavItem {
  href: string;
  label: string;
  /** Other path prefixes that belong to this item (nested pages). */
  match?: string[];
}

export interface SettingsNavGroup {
  label: string;
  items: SettingsNavItem[];
}

export const SETTINGS_NAV: SettingsNavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/settings", label: "Agency branding" },
      { href: "/settings/team", label: "Team and permissions" },
      { href: "/settings/api-keys", label: "API keys" },
      { href: "/account", label: "My account" },
    ],
  },
  {
    label: "Marketing data",
    items: [
      { href: "/integrations", label: "Connections" },
      { href: "/settings/pacing", label: "Budget rules" },
      { href: "/settings/alerts", label: "Alerts" },
    ],
  },
  {
    label: "Client reporting",
    items: [
      { href: "/settings/reports", label: "Report schedules" },
      { href: "/settings/dashboards", label: "Dashboard templates" },
      { href: "/settings/email", label: "Email history" },
    ],
  },
];

/** Every settings destination, in order. */
export const SETTINGS_HREFS = SETTINGS_NAV.flatMap((g) => g.items.map((i) => i.href));

/** The item a path belongs to: exact match, or a nested page under it (never "/settings" for its siblings). */
export function activeSettingsItem(path: string): SettingsNavItem | null {
  const items = SETTINGS_NAV.flatMap((g) => g.items);
  const exact = items.find((i) => i.href === path);
  if (exact) return exact;
  return items.find((i) => i.href !== "/settings" && (path.startsWith(`${i.href}/`) || i.match?.some((m) => path === m || path.startsWith(`${m}/`)))) ?? null;
}
