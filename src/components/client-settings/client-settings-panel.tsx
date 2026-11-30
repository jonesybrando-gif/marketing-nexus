import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { DataAssetKind } from "@prisma/client";
import { prisma } from "@/server/db";
import type { ClientReportHead } from "@/server/client-report";
import { getClientSchedule } from "@/server/scheduled-reports";
import { describeSchedule } from "@/lib/report-schedule";
import { isAccountDisconnected, isAccountRetired } from "@/lib/account-health";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { relativeTime, formatDate } from "@/lib/time";
import { PlatformIcon } from "@/components/platform-badge";
import { RefreshAccountButton } from "@/components/refresh-account-button";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { EmptyState } from "@/components/ui/empty-state";
import { DATA_ASSET_KIND_LABEL } from "@/components/data-sources/labels";
import { cn } from "@/components/ui/cn";

/** Where each part of a client's settings lives. Built by the client page, so links keep the current range. */
export interface ClientSettingsLinks {
  accounts: string;
  connections: string;
  campaigns: string;
  budgets: string;
  rankings: string;
  audit: string;
  report: string;
  dashboards: string;
  insights: string;
  share: string;
  schedule: string;
  portal: string;
  email: string;
  manage: string;
  /** Performance tabs, for "View data" links (settings show no metrics themselves). */
  tabs: { paid: string; gsc: string; rankings: string; analytics: string; callrail: string; report: string };
}

/** The client tab where each linked data source's figures appear. */
const KIND_TAB: Record<DataAssetKind, keyof ClientSettingsLinks["tabs"]> = {
  GA4_PROPERTY: "analytics",
  GSC_SITE: "gsc",
  RANK_PROJECT: "rankings",
  CALLRAIL_COMPANY: "callrail",
  GBP_LOCATION: "report",
  FB_PAGE: "report",
  IG_ACCOUNT: "report",
};

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * A client's configuration in groups (brief section 20): Connected accounts,
 * Campaigns to track, Budgets, Keyword tracking, Website audits, Reports and
 * dashboards, Client access, Email settings and Other. Each group says what is
 * set up and links to where it's changed. No performance figures: those are
 * on the client's tabs. Rendered by the client page wherever it shows settings.
 */
export async function ClientSettingsPanel({ rep, links, staff = true }: { rep: Pick<ClientReportHead, "client" | "pacing">; links: ClientSettingsLinks; staff?: boolean }) {
  const { client, pacing } = rep;
  const clientId = client.id;
  const [assets, campaigns, keywords, audit, schedule, logins, activeLinks, dashboards] = await Promise.all([
    prisma.dataAsset.findMany({ where: { clientId, status: { not: "DISCONNECTED" } }, select: { id: true, kind: true, name: true, lastSuccessfulSyncAt: true, lastError: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    prisma.campaign.groupBy({ by: ["excludedAt"], where: { account: { clientId, status: { not: "DISCONNECTED" } } }, _count: true }).catch(() => []),
    prisma.trackedKeyword.count({ where: { clientId, active: true, archivedAt: null } }),
    prisma.siteAuditConfig.findUnique({ where: { clientId }, select: { targetUrl: true, schedule: true } }),
    getClientSchedule(clientId),
    prisma.user.count({ where: { clientId, deactivatedAt: null } }),
    prisma.reportShareLink.count({ where: { clientId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
    prisma.dashboard.count({ where: { clientId, isTemplate: false } }),
  ]);
  const totalCampaigns = campaigns.reduce((s, g) => s + g._count, 0);
  const tracked = campaigns.filter((g) => g.excludedAt === null).reduce((s, g) => s + g._count, 0);
  const accounts = client.accounts.filter((a) => !isAccountRetired(a));
  const budgets = pacing.rows.length;

  return (
    <div className="flex flex-col gap-4">
      <Group title="Connected accounts" action={{ label: "Ad accounts", href: links.accounts }} secondary={{ label: "Connections", href: links.connections }}>
        {accounts.length === 0 && assets.length === 0 ? (
          <EmptyState kind="not-connected" size="sm" message="No accounts linked to this client yet." action={{ href: links.accounts, label: "Link accounts" }} />
        ) : (
          <ul className="divide-y divide-border">
            {accounts.map((a) => {
              const meta = pacing.accounts.find((p) => p.id === a.id);
              const failed = a.syncRuns[0]?.status === "FAILED";
              const state: { tone: StatusTone; label: string } = a.isDemo
                ? { tone: "info", label: "Demo data" }
                : isAccountDisconnected(a)
                ? { tone: "attention", label: "Disconnected" }
                : failed
                ? { tone: "attention", label: "Sync failed" }
                : !meta?.lastSuccessfulSyncAt
                ? { tone: "info", label: "Syncing" }
                : meta.stale
                ? { tone: "warning", label: "Out of date" }
                : { tone: "ok", label: "Connected" };
              return (
                <Item
                  key={a.id}
                  icon={<PlatformIcon platform={a.platform} size="md" />}
                  name={a.name}
                  sub={[
                    PLATFORM_LABEL[a.platform],
                    meta?.lastSuccessfulSyncAt ? `synced ${relativeTime(meta.lastSuccessfulSyncAt).toLowerCase()}` : null,
                    meta?.dataCompleteThrough ? `complete through ${formatDate(meta.dataCompleteThrough)}` : null,
                    a.timezone && a.timezone !== client.timezone ? `account time zone ${a.timezone}` : null,
                  ].filter(Boolean).join(" · ")}
                  status={<StatusLabel tone={state.tone}>{state.label}</StatusLabel>}
                  error={failed && staff ? a.syncRuns[0]?.error ?? null : null}
                  extra={staff && !a.isDemo && a.connectionId ? <RefreshAccountButton accountId={a.id} /> : null}
                  view={{ href: links.tabs.paid, label: "View data" }}
                />
              );
            })}
            {assets.map((a) => (
              <Item
                key={a.id}
                icon={<span aria-hidden className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-xs font-bold text-text-2">{DATA_ASSET_KIND_LABEL[a.kind].one.slice(0, 1)}</span>}
                name={a.name}
                sub={[DATA_ASSET_KIND_LABEL[a.kind].one, a.lastSuccessfulSyncAt ? `synced ${relativeTime(a.lastSuccessfulSyncAt.toISOString()).toLowerCase()}` : null].filter(Boolean).join(" · ")}
                status={a.lastError ? <StatusLabel tone="attention">Sync failed</StatusLabel> : !a.lastSuccessfulSyncAt ? <StatusLabel tone="info">Syncing</StatusLabel> : <StatusLabel tone="ok">Connected</StatusLabel>}
                error={staff ? a.lastError : null}
                view={{ href: links.tabs[KIND_TAB[a.kind]], label: "View data" }}
              />
            ))}
          </ul>
        )}
      </Group>

      <div className="grid gap-4 md:grid-cols-2">
        <Summary
          title="Campaigns to track"
          value={totalCampaigns ? `${tracked} of ${n(totalCampaigns, "campaign")} tracked` : null}
          empty="No campaigns synced yet"
          action={{ label: "Choose", href: links.campaigns }}
        />
        <Summary title="Budgets" value={budgets ? `${n(budgets, "budget")} this month` : null} empty="No budget set" action={{ label: budgets ? "Edit" : "Set budget", href: links.budgets }} />
        <Summary title="Keyword tracking" value={keywords ? `${n(keywords, "keyword")} tracked daily` : null} empty="Not set up" action={{ label: keywords ? "Edit" : "Set up", href: links.rankings }} />
        <Summary
          title="Website audits"
          value={audit ? `${audit.schedule === "manual" ? "On request" : audit.schedule === "monthly" ? "Monthly" : "Weekly"} · ${audit.targetUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}` : null}
          empty="Not set up"
          action={{ label: audit ? "Edit" : "Set up", href: links.audit }}
        />
      </div>

      <Group title="Reports and dashboards">
        <ul className="divide-y divide-border">
          <LinkRow label="Report layout, logo and goal" href={links.report} />
          <LinkRow label="Next steps and extra dashboards" hint={dashboards ? n(dashboards, "dashboard") : undefined} href={links.dashboards} />
          <LinkRow label="Insights" href={links.insights} />
        </ul>
      </Group>

      <div className="grid gap-4 md:grid-cols-2">
        <Group title="Client access">
          <ul className="divide-y divide-border">
            <LinkRow label="Client portal logins" hint={logins ? n(logins, "login") : "None"} href={links.portal} />
            <LinkRow label="Report links" hint={activeLinks ? `${activeLinks} active` : "None"} href={links.share} />
          </ul>
        </Group>
        <Group title="Email settings">
          <ul className="divide-y divide-border">
            <LinkRow label="Automatic reports" hint={schedule ? (schedule.enabled ? describeSchedule(schedule) : "Paused") : "Off"} href={links.schedule} />
            <LinkRow label="Email the client" href={links.email} />
          </ul>
        </Group>
      </div>

      <Group title="Other">
        <ul className="divide-y divide-border">
          <LinkRow label="Manager, labels and removal" href={links.manage} />
        </ul>
      </Group>
    </div>
  );
}

function Group({ title, children, action, secondary }: { title: string; children: ReactNode; action?: { label: string; href: string }; secondary?: { label: string; href: string } }) {
  return (
    <section aria-label={title} className="card-frame">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 md:px-5">
        <h2 className="type-section-title text-text">{title}</h2>
        {(action || secondary) && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {secondary && <Link href={secondary.href} className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text hover:underline md:min-h-8">{secondary.label}</Link>}
            {action && <Link href={action.href} className="inline-flex min-h-11 min-w-11 items-center justify-end text-sm font-medium text-brand-text hover:underline md:min-h-8 md:min-w-0">{action.label}</Link>}
          </span>
        )}
      </div>
      <div className="px-4 md:px-5">{children}</div>
    </section>
  );
}

function Summary({ title, value, empty, action }: { title: string; value: string | null; empty: string; action: { label: string; href: string } }) {
  return (
    <section aria-label={title} className="card-frame flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 md:px-5">
      <div className="min-w-0">
        <h2 className="type-section-title text-text">{title}</h2>
        {value ? <p className="type-small text-text-2">{value}</p> : <StatusLabel tone="setup" className="type-small">{empty}</StatusLabel>}
      </div>
      <Link href={action.href} className="inline-flex min-h-11 min-w-11 items-center justify-end text-sm font-medium text-brand-text hover:underline md:min-h-8 md:min-w-0">
        {action.label}<span className="sr-only"> {title.toLowerCase()}</span>
      </Link>
    </section>
  );
}

function LinkRow({ label, hint, href }: { label: string; hint?: string; href: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
        <span className="font-medium">{label}</span>
        <span className="flex items-center gap-1 text-text-3">
          {hint && <span className="type-small">{hint}</span>}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </span>
      </Link>
    </li>
  );
}

function Item({ icon, name, sub, status, error, extra, view }: { icon: ReactNode; name: string; sub: string; status: ReactNode; error?: string | null; extra?: ReactNode; view: { href: string; label: string } }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3">
      {icon}
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="type-small text-text-3">{sub}</p>
        {error && <p className="type-small text-critical-ink">{error}</p>}
      </div>
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1")}>
        {status}
        {extra}
        <Link href={view.href} className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text hover:underline md:min-h-8">{view.label}</Link>
      </div>
    </li>
  );
}
