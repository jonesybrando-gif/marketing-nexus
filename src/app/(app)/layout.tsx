import { Toaster } from "@/components/ui/toast";
import { openAlertIssueCount } from "@/server/alerts";
import { brandStyle } from "@/lib/brand-color";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { cookies } from "next/headers";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { visibleClientsWhere } from "@/server/access";
import { logout } from "@/app/login/actions";
import { CommandPalette, type PaletteItem } from "@/components/command-palette";
import { DesktopSidebar, MobileShell, SIDEBAR_COOKIE } from "@/components/app-nav";
import { CLIENT_TAB_ALIASES, mobileNav, RENAMED_PAGE_ALIASES, staffNavSections, type NavItem, type NavSection, type StaffRole } from "@/lib/app-nav";
import { NavigationProgress } from "@/components/navigation-progress";
import { Suspense } from "react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [agency, clients, actionCount, jar] = await Promise.all([
    prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { name: true, brandColor: true, logoUrl: true } }),
    prisma.client.findMany({ where: visibleClientsWhere(user), select: { id: true, name: true }, orderBy: { name: "asc" } }),
    user.role === "CLIENT_USER" ? Promise.resolve(0) : openAlertIssueCount(user.agencyId, user.id).then((r) => r.issues).catch(() => 0),
    cookies(),
  ]);
  const staff = user.role !== "CLIENT_USER";
  const admin = user.role === "AGENCY_ADMIN";
  // Nov 30 nav brief: Client Overview, Budgets, Reports; Tools: Site Audits; Administration: Settings.
  // Client Overview carries the unresolved issue count: open (not acknowledged), not snoozed, not muted, grouped by cause.
  const sections: NavSection[] = staff ? staffNavSections(user.role as StaffRole, actionCount) : [];
  const nav: NavItem[] = sections.flatMap((s) => s.items);
  const phone = mobileNav(sections);

  // Search / Cmd-K: every visible client (and its main sub-pages) plus the main pages.
  const paletteEntries: PaletteItem[] = staff
    ? [
        { href: "/clients?new=1", label: "New client", kind: "Action" as const },
        ...nav.map((n) => ({ href: n.href, label: n.label, kind: "Page" as const })),
        { href: "/clients?view=issues", label: "Issues", kind: "Page" as const, hint: "Client Overview" },
        { href: "/clients?view=suggestions", label: "Suggested Improvements", kind: "Page" as const, hint: "Client Overview: Suggestions" },
        { href: "/clients?view=issues&owner=me", label: "Assigned to me", kind: "Page" as const, hint: "Client Overview: Issues", searchOnly: true },
        // Former names (Home, Clients, Action Center, Alerts, ...) still find their new place.
        ...RENAMED_PAGE_ALIASES.filter((a) => admin || !a.href.startsWith("/settings")).map((a) => ({ ...a, kind: "Page" as const, searchOnly: true })),
        { href: "/clients?view=performance", label: "Compare performance", kind: "Page" as const, hint: "Client Overview" },
        { href: "/clients?briefing=1", label: "Daily briefing", kind: "Page" as const, hint: "Client Overview" },
        { href: "/clients?month=1", label: "This month", kind: "Page" as const, hint: "Results, budget health and exports" },
        ...(admin ? [{ href: "/onboarding", label: "Setup checklist", kind: "Page" as const, hint: "Guided setup" }] : []),
        { href: "/clients?view=manage", label: "Manage clients", kind: "Page" as const, hint: "Clients" },
        ...(admin
          ? [
              { href: "/settings/team", label: "Team", kind: "Page" as const, hint: "Settings" },
              { href: "/settings/reports", label: "Reports and schedules", kind: "Page" as const, hint: "Settings" },
              { href: "/settings/alerts", label: "Alert settings and Slack", kind: "Page" as const, hint: "Settings" },
              { href: "/integrations", label: "Connections", kind: "Page" as const, hint: "Settings" },
              { href: "/settings", label: "Agency branding", kind: "Page" as const, hint: "Settings", searchOnly: true },
            ]
          : []),
        { href: "/account", label: "Your account", kind: "Page" as const },
        ...clients.flatMap((c) => [
          { href: `/clients/${c.id}`, label: c.name, kind: "Client" as const },
          { href: `/clients/${c.id}?tab=settings`, label: `${c.name} — Settings`, kind: "Client" as const, searchOnly: true },
          { href: `/clients/${c.id}/budgets`, label: `${c.name} — Budgets`, kind: "Client" as const, searchOnly: true },
          { href: `/clients/${c.id}/share`, label: `${c.name} — Share`, kind: "Client" as const, searchOnly: true },
          ...CLIENT_TAB_ALIASES.flatMap((t) => [
            { href: `/clients/${c.id}?tab=${t.tab}`, label: `${c.name} — ${t.label}`, kind: "Client" as const, searchOnly: true },
            ...(t.old ? [{ href: `/clients/${c.id}?tab=${t.tab}`, label: `${c.name} — ${t.old}`, kind: "Client" as const, searchOnly: true }] : []),
          ]),
        ]),
      ]
    : [];
  // One entry per address and label: two former tab names share "ABC — Google Analytics", and duplicate keys left stale rows in the list.
  const seen = new Set<string>();
  const paletteItems = paletteEntries.filter((item) => !seen.has(`${item.href}|${item.label}`) && !!seen.add(`${item.href}|${item.label}`));

  // The agency's own branding (white-label settings): its logo, or its name when there is none.
  const agencyMark = agency.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={agency.logoUrl} alt={staff ? "" : agency.name} className="h-8 w-8 shrink-0 rounded-md object-contain" />
  ) : (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand text-xs font-bold text-brand-ink" aria-hidden>
      {agency.name.slice(0, 1)}
    </div>
  );
  const brand = (
    <>
      {agencyMark}
      <span className="truncate text-sm font-semibold">{agency.name}</span>
    </>
  );
  // Sign out: quiet (12–13px, muted, small icon) but still a 44px-high target.
  const signOut = (compact: boolean) => (
    <form action={logout}>
      <button
        title={compact ? "Sign out" : undefined}
        className={`inline-flex min-h-11 w-full cursor-pointer items-center gap-1.5 rounded-md text-[13px] text-text-3 hover:bg-surface-2 hover:text-text-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${compact ? "justify-center px-0" : "px-3"}`}
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden /> <span className={compact ? "sr-only" : undefined}>Sign out</span>
      </button>
    </form>
  );
  const account = (
    <div className="flex flex-col">
      <Link href="/account" className="flex min-h-10 flex-col justify-center rounded-md px-3 py-1 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
        <span className="truncate text-sm font-medium">{user.name}</span>
        <span className="truncate text-xs text-text-3">{user.role.replace("_", " ").toLowerCase()}</span>
      </Link>
      {signOut(false)}
    </div>
  );
  const initials = user.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
  const accountCompact = (
    <div className="flex flex-col items-stretch">
      <Link href="/account" title={`${user.name} (your account)`} className="flex min-h-10 items-center justify-center rounded-md hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-text-2">{initials}</span>
        <span className="sr-only">Your account: {user.name}</span>
      </Link>
      {signOut(true)}
    </div>
  );

  // Client logins: a full-width reporting portal, in the agency's colour (brandStyle). No agency sidebar or tools; the agency's
  // branding in the header (the reporting provider), the client's own logo on its dashboard.
  // Access is enforced on the server as well (requireAgencyStaff / requireClientView).
  if (!staff) {
    return (
      <div className="min-h-screen" style={brandStyle(agency.brandColor)}>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 md:px-10">
            <Link href={user.clientId ? `/clients/${user.clientId}` : "/"} className="flex min-w-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
              {brand}
            </Link>
            <div className="ml-auto flex items-center gap-1">
              <Link href="/account" className="hidden min-h-10 items-center rounded-md px-3 text-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:inline-flex">
                {user.name}
              </Link>
              {signOut(false)}
            </div>
          </div>
        </header>
        <main className="min-w-0 px-4 py-6 md:px-10 md:py-8">{children}</main>
        <Toaster />
      </div>
    );
  }

  // Staff workspace: always the Marketing Nexus palette (globals.css), whatever the agency's colour.
  // The agency's colour and logo apply to what clients see: the client-login branch above, share links
  // (src/app/r), PDFs and emails, and "Preview as client" (clients/[id]/page.tsx).
  return (
    <div className="min-h-screen md:flex">
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <MobileShell brand={brand} search={<CommandPalette items={paletteItems} variant="icon" />} bar={phone.bar} more={phone.more} account={account} />
      <DesktopSidebar
        brand={brand}
        brandMark={agencyMark}
        search={<CommandPalette items={paletteItems} variant="shortcut" />}
        sections={sections}
        account={account}
        accountCompact={accountCompact}
        initialCollapsed={jar.get(SIDEBAR_COOKIE)?.value === "collapsed"}
      />
      {/* pb-bottom-nav: room for the phone bottom bar, so it never covers the end of a page. */}
      <main className="min-w-0 flex-1 px-4 pt-6 pb-bottom-nav md:px-10 md:pt-8">
        {/* One content width for every agency page, so pages don't jump when you switch. */}
        <div className="mx-auto w-full max-w-[1400px]">{children}</div>
      </main>
      <Toaster />
    </div>
  );
}
