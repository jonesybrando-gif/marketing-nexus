import { ScrollActiveTab } from "@/components/ui/scroll-active-tab";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { linkedSources } from "@/server/dashboards/sources";
import type { Metadata } from "next";
import { CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Eye, Gauge, LayoutDashboard, MoreHorizontal, Plug, Plus, Settings, StickyNote, Download, FileSliders, FileText, Mail, Share2, Wallet } from "lucide-react";
import { requireClientView, userCanEditClient, visibleClientsWhere } from "@/server/access";
import { withRememberedRange } from "@/server/remembered-range";
import { shortRangeLabel, withReportQuery } from "@/lib/client-nav";
import { ClientSwitcher } from "@/components/client-switcher";
import { LinkPending } from "@/components/link-pending";
import { loadOnHover } from "@/lib/link-hover";
import { prisma } from "@/server/db";
import { brandStyle } from "@/lib/brand-color";
import { completeClientReport, loadClientReportHead, type ClientReport } from "@/server/client-report";
import { rangeLabel } from "@/lib/date-ranges";
import { ClientAlertsStrip } from "@/components/alerts/client-alerts-strip";
import { formatDate } from "@/lib/time";
import { DemoBadge } from "@/components/status-badge";
import { CompactRangeControls, RangeControls } from "@/components/range-controls";
import { ExportButtons, exportHref } from "@/components/export-buttons";
import { Menu } from "@/components/ui/menu";
import { ClientReportHeader } from "@/components/reports/client-report-header";
import { buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/components/ui/cn";
import { ClientStatusBadge } from "@/components/client-header/client-status-badge";
import { syncSummary } from "@/components/client-header/freshness";
import { ClientInsightsPanel } from "@/components/ai/client-insights-panel";
import { ClientSettingsPanel } from "@/components/client-settings/client-settings-panel";
import { loadWorkflowFacts } from "@/server/report-workflow";
import type { WorkflowFacts } from "@/lib/report-workflow";
import { REPORT_VIEW_LABEL, resolveReportView, type ReportView } from "@/lib/report-view";
import { ActionButton } from "@/components/action-button";
import { ChartNoteForm } from "./notes-form";
import { deleteChartNoteAction } from "./notes-actions";
import { Card, CardContent } from "@/components/ui/card";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { ClientDashboardsTab } from "@/components/dashboards/client-dashboards-tab";
import { ClientReportTab } from "@/components/dashboards/client-report-tab";
import { ClientBudgetTable } from "./client-budget-table";
import { ClientFacingDashboards } from "@/components/dashboards/dashboard-section";
import { listClientDashboards } from "@/server/dashboards/access";
import { DataFreshness, HistorySection, NoAccountsState } from "@/components/reports/report-sections";
import { PaidMediaTab } from "@/components/reports/paid-media-tab";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { ClientLogo } from "@/components/client-logo";
import { SearchConsoleTab } from "@/components/seo/search-console-tab";
import { KeywordRankingsTab } from "@/components/rankings/keyword-rankings-tab";
import { CLIENT_TABS, STAFF_ONLY_VIEWS, isClientView, primaryActionFor, requestedView, tabOfView, type ClientTabKey, type ClientView, type PrimaryAction, type SetupPanel } from "@/lib/client-tabs";
import { budgetSetupState } from "@/lib/budget-setup";
import { SetupLink } from "@/components/client-setup/setup-panel";
import { adminNames } from "@/components/client-setup/source-setup";
import { GenerateInsightsButton } from "@/components/client-header/generate-insights-button";
import { Banner } from "@/components/ui/banner";
import { aiConfigured } from "@/server/ai/assistant";
import { agencyDataForSeoConnection } from "@/server/data-sources/dataforseo/account";
import { NextStepsSection } from "@/components/next-steps/next-steps-section";
import { AnalyticsTab } from "@/components/analytics/analytics-tab";
import { CallRailTab } from "@/components/callrail/callrail-tab";
import { SiteAuditTab } from "@/components/site-audit/site-audit-tab";
import { ReportWorkflow } from "@/components/reports/report-workflow";
import { ClientPreviewBanner } from "@/components/reports/client-preview-banner";
import { sharedReportDashboards } from "@/server/dashboards/access";

export const dynamic = "force-dynamic";

// Report · Advertising · Google Analytics · Google Search Console · Keyword Rankings · Site Audits · Calls ·
// Budgets · Insights (agency staff only). Dashboards (?tab=dashboards) sit under Report; client Settings
// (?tab=settings) opens from the Settings control in the header. Old ?tab= values (seo, traffic, …) and the
// old /rankings route map onto these (lib/client-tabs.ts), so links and bookmarks still land in the right place.
const TABS = CLIENT_TABS;
type TabKey = ClientTabKey;
type View = ClientView;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Same access check as the page, so the tab title never names a client the viewer can't open.
  await requireClientView(id);
  const c = await prisma.client.findUnique({ where: { id }, select: { name: true } });
  return { title: c?.name ?? "Client" };
}

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  // No range in the URL: use the last one chosen (cookie), so the dates stick between pages.
  const sp = await withRememberedRange(await searchParams);
  const user = await requireClientView(id);
  const staff = user.role !== "CLIENT_USER";

  // The header needs only the quick part of the report. The heavy figures load
  // in the background and stream into the in-page <Suspense> boundaries below
  // (not a route loading.tsx: those made value-returning server actions hang).
  // Independent lookups run together rather than one after another.
  const now = new Date();
  const [canEdit, rep, switchable] = await Promise.all([
    // Same rule as requireClientEdit, which the template save actions enforce.
    userCanEditClient(user, id),
    loadClientReportHead(id, sp, now),
    staff ? prisma.client.findMany({ where: visibleClientsWhere(user), select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  // The full figures are loaded only by tabs that show them (SEO and Analytics don't), once per page.
  let fullReport: Promise<ClientReport> | null = null;
  const loadFull = () => {
    if (!fullReport) {
      fullReport = completeClientReport(rep, now);
      fullReport.catch(() => {}); // Each <WithReport> awaits it and surfaces any error; this only avoids an unhandled rejection.
    }
    return fullReport;
  };
  // The report's workflow facts, shared by the header status and the Report tab (staff only).
  let facts: Promise<WorkflowFacts> | null = null;
  const loadFacts = () => {
    if (!facts) {
      facts = loadFull().then((r) => loadWorkflowFacts(r));
      facts.catch(() => {});
    }
    return facts;
  };
  const { client, preset, compareMode, range, cmpRange, pacing } = rep;
  const isDemo = client.accounts.some((a) => a.isDemo);
  // What's linked for this client: client logins see only views for connected services (never a
  // "not connected" page), and the old SEO tab opens on whichever of its parts the client has.
  const linked = new Set(await linkedSources(id));
  const asked = requestedView(sp.tab, { gsc: linked.has("gsc"), rank: linked.has("rank"), audit: linked.has("audit") });
  const CONNECTED: Partial<Record<string, (l: Set<string>) => boolean>> = {
    paid: () => client.accounts.length > 0,
    gsc: (l) => l.has("gsc"),
    rankings: (l) => l.has("rank"),
    audit: (l) => l.has("audit"),
    analytics: (l) => l.has("ga4"),
    callrail: (l) => l.has("callrail"),
    budgets: () => pacing.rows.length > 0,
  };
  const allowed = (v: string) => isClientView(v) && (staff || (!STAFF_ONLY_VIEWS.includes(v) && (CONNECTED[v]?.(linked) ?? true)));
  const view: View = allowed(asked) ? asked : "report";
  const tab: TabKey | null = tabOfView(view);
  const visibleTabs = TABS.filter((t) => allowed(t.key));
  const usesRange = !["budgets", "settings", "audit"].includes(view);
  const base = `/clients/${id}`;
  const DROP = ["tab", "line", "edit", "review", "preview", "view", "steps", "d", "setup", "error", "linked", "replaced", "calls", "budget", "findings", "campaign"];
  // ?setup=<panel>: open that tab's setup panel on arrival (e.g. back from Google's sign-in, or the header's action).
  const setupOpen = (panel: SetupPanel) => staff && sp.setup === panel;
  const tabHref = (t: View, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !DROP.includes(k)) as [string, string][]);
    if (t !== "report") q.set("tab", t);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const exportBase = `/api/reports/clients/${id}`;
  // The Report's view: staff open on the Summary (the Report tab's default layout); client logins, shared
  // links, the PDF and "Preview as client" open on the client's saved first view. ?view= switches.
  const clientView = resolveReportView(sp.view, client.reportFirstView);
  const staffView = resolveReportView(sp.view, "summary");
  const viewHref = (v: ReportView, extra: Record<string, string> = {}) => tabHref("report", { ...(sp.preview === "client" ? { preview: "client" } : {}), view: v, ...extra });

  // Sub-pages get the range and tab so their back links return to the same view.
  const keep = (href: string) => withReportQuery(href, { ...sp, tab: sp.tab ?? "report" });
  const editHref = tabHref("report", { edit: "1" });
  // Staff can open the Report exactly as the client sees it (same rendering as client logins and shared links).
  const previewing = staff && view === "report" && sp.preview === "client";
  const workflowHrefs = {
    findings: tabHref("insights"),
    summary: `${tabHref("report")}#report-summary`,
    nextSteps: `${tabHref("report", { steps: "open" })}#next-steps`,
    preview: tabHref("report", { preview: "client" }),
    send: keep(`${base}/share`),
  };
  const pdfQuery = { ...sp, view: clientView };

  const secondary = (
    <Menu
      label="More"
      compact
      icon={<MoreHorizontal className="h-4 w-4" aria-hidden />}
      sections={[
        {
          heading: "Download",
          items: [
            { href: exportHref(exportBase, pdfQuery, "pdf"), label: "PDF", hint: `What the client gets (${REPORT_VIEW_LABEL[clientView]})`, icon: <FileText className="h-4 w-4" />, download: true },
            { href: exportHref(exportBase, { ...sp, view: "detailed" }, "pdf", "internal=1"), label: "PDF + internal notes", hint: "Not for the client", icon: <FileText className="h-4 w-4" />, download: true },
            { href: exportHref(exportBase, sp, "csv"), label: "CSV", hint: "Every daily row", icon: <Download className="h-4 w-4" />, download: true },
          ],
        },
        {
          heading: "Send",
          items: [
            { href: keep(`${base}/share`), label: "Share", icon: <Share2 className="h-4 w-4" /> },
            { href: keep(`${base}/email`), label: "Email client", icon: <Mail className="h-4 w-4" /> },
            { href: keep(`${base}/share#schedule`), label: "Schedule email", icon: <CalendarClock className="h-4 w-4" /> },
          ],
        },
        {
          heading: "Report",
          items: [
            { href: workflowHrefs.preview, label: "Preview as client", icon: <Eye className="h-4 w-4" /> },
            { href: tabHref("dashboards"), label: "Dashboards", icon: <LayoutDashboard className="h-4 w-4" /> },
            { href: keep(`${base}/report`), label: "Report layout, logo & goal", icon: <FileSliders className="h-4 w-4" /> },
          ],
        },
      ]}
    />
  );

  // Sync details go in an info tip; a freshness problem (disconnected, failing, stale, nothing linked) stays visible.
  const sync = syncSummary(rep);
  const syncTip = [pacing.client.managerName ? `Manager: ${pacing.client.managerName}.` : null, sync.text ? `${sync.text}.` : null].filter(Boolean).join(" ");
  // The header's primary action follows the section on screen (brief: client refinement, section 12):
  // a setup action only when the section needs it and this user may do it; otherwise Share. Share,
  // Settings and More stay available beside it.
  const admin = user.role === "AGENCY_ADMIN";
  const [rankingsAvailable, insightsEmpty] = staff
    ? await Promise.all([
        view === "rankings" && canEdit ? agencyDataForSeoConnection(user.agencyId).then(Boolean) : Promise.resolve(false),
        view === "insights" && canEdit && aiConfigured() ? prisma.aiInsight.count({ where: { clientId: id, kind: "suggestions" } }).then((n) => n === 0) : Promise.resolve(false),
      ])
    : [false, false];
  const primaryFacts = {
    admin,
    canEdit,
    callsLinked: linked.has("callrail"),
    ga4Linked: linked.has("ga4"),
    gscLinked: linked.has("gsc"),
    budget: budgetSetupState([], pacing.rows).state,
    auditConfigured: linked.has("audit"),
    rankingsAvailable,
    insightsEmpty,
    reviewPending: false,
  };
  const primary: PrimaryAction = staff ? primaryActionFor(view, primaryFacts) : "share";
  const askAdmin = staff && !admin && view === "paid" && client.accounts.length === 0 ? await adminNames(user.agencyId) : "";
  // Beside a setup action Share is secondary (outline); on phones it then moves into More, so the row fits.
  const shareButton = (
    <Link href={keep(`${base}/share`)} className={buttonVariants({ variant: primary === "share" ? "default" : "outline", className: cn("max-md:min-h-11", primary !== "share" && "max-md:hidden max-xl:px-3") })}>
      <Share2 className="h-4 w-4" aria-hidden /> <span className={primary === "share" ? undefined : "max-xl:sr-only"}>Share</span>
    </Link>
  );
  const setupHref = (t: TabKey, panel: SetupPanel) => tabHref(t, { setup: panel });
  const primaryNode: ReactNode =
    primary === "connect-callrail" ? <SetupLink panel="callrail" href={setupHref("callrail", "callrail")}><Plug className="h-4 w-4" aria-hidden /> Connect CallRail</SetupLink>
    : primary === "connect-ga4" ? <SetupLink panel="ga4" href={setupHref("analytics", "ga4")}><Plug className="h-4 w-4" aria-hidden /> Connect Account</SetupLink>
    : primary === "connect-gsc" ? <SetupLink panel="gsc" href={setupHref("gsc", "gsc")}><Plug className="h-4 w-4" aria-hidden /> Connect Account</SetupLink>
    : primary === "set-budget" ? <SetupLink panel="budget" href={setupHref("budgets", "budget")}><Wallet className="h-4 w-4" aria-hidden /> Set budget</SetupLink>
    : primary === "setup-audit" ? <SetupLink panel="audit" href={setupHref("audit", "audit")}><Gauge className="h-4 w-4" aria-hidden /> Set up site audit</SetupLink>
    : primary === "add-keywords" ? <SetupLink panel="keywords" href={setupHref("rankings", "keywords")}><Plus className="h-4 w-4" aria-hidden /> Add keywords</SetupLink>
    : primary === "generate-insights" ? <GenerateInsightsButton clientId={id} query={sp} />
    : null;
  // On the Report: "Review" while the summary has a draft waiting for approval (needs the report's facts,
  // so it streams in; Share shows until then).
  const reportPrimary = view === "report" && staff && canEdit && sp.edit !== "1" ? (
    <Suspense fallback={shareButton}>
      <WithFacts facts={loadFacts()}>
        {(f) => (f.summary.unapprovedDraft && f.summary.shownToClient ? (
          <>
            <Link href={`${tabHref("report")}#report-summary`} className={buttonVariants({ className: "max-md:min-h-11" })}><CheckCircle2 className="h-4 w-4" aria-hidden /> Review</Link>
            <Link href={keep(`${base}/share`)} className={buttonVariants({ variant: "outline", className: "max-md:hidden max-xl:px-3" })}><Share2 className="h-4 w-4" aria-hidden /> <span className="max-xl:sr-only">Share</span></Link>
          </>
        ) : shareButton)}
      </WithFacts>
    </Suspense>
  ) : null;
  const actions = reportPrimary ?? (primaryNode ? <>{primaryNode}{shareButton}</> : shareButton);
  const settingsButton = (
    <Link
      href={tabHref("settings")}
      aria-current={view === "settings" ? "page" : undefined}
      className={buttonVariants({ variant: view === "settings" ? "default" : "outline", className: cn("max-md:min-h-11 max-md:min-w-11 max-md:px-3", primary !== "share" && "max-xl:px-3") })}
    >
      <Settings className="h-4 w-4" aria-hidden /> <span className={primary !== "share" ? "max-xl:sr-only" : "max-md:sr-only"}>Settings</span>
    </Link>
  );

  // Row 1: who this is, its status, the section's primary action (Share unless a setup step comes first), Settings and More.
  const header = (
    <div className="flex flex-col gap-1.5">
      {staff && (
        <nav aria-label="Breadcrumb" className="hidden md:block">
          <ol className="flex items-center gap-1 text-xs text-text-3">
            <li><Link href="/clients" className="hover:text-text hover:underline">Clients</Link></li>
            <li aria-hidden><ChevronRight className="h-3 w-3" /></li>
            <li aria-current="page" className="truncate text-text-2">{client.name}</li>
          </ol>
        </nav>
      )}
      <div className="flex items-center justify-between gap-x-3 gap-y-2 max-md:flex-wrap">
        <div className="flex min-w-0 items-center gap-1 max-md:w-full">
          <ClientLogo name={client.name} logoUrl={client.logoUrl} size="md" className="mr-2 max-md:hidden" />
          <h1 className="truncate type-page-title">{client.name}</h1>
          <ClientSwitcher clientId={id} clients={switchable.map((c) => ({ value: c.id, label: c.name }))} />
          <span className="ml-1 flex min-w-0 shrink-0 items-center gap-2">
            <Suspense fallback={null}>
              <ClientStatusBadge pacing={pacing} today={rep.today} />
            </Suspense>
            {isDemo && <span className="max-sm:hidden"><DemoBadge /></span>}
            {syncTip && <InfoTip label="About this client's data" text={syncTip} align="end" />}
          </span>
        </div>
        <span className="flex shrink-0 items-center gap-2 max-md:hidden">
          {actions}
          {settingsButton}
          {secondary}
        </span>
      </div>
      {/* Phones: the date range and the actions share one row. */}
      <div className="flex flex-wrap items-center gap-2 md:hidden">
        {usesRange ? <div className={cn("min-w-0 flex-1", primary !== "share" && "basis-full")}><CompactRangeControls label={shortRangeLabel(range.from, range.to)} preset={preset} compare={compareMode} from={range.from} to={range.to} /></div> : <span className="flex-1" />}
        {actions}
        {settingsButton}
        {secondary}
      </div>
    </div>
  );

  // Row 3: controls for the tab on screen (date range and comparison), plus any data-freshness warning.
  // Phones: the range sits with the header actions above the tabs (see header), so only a warning shows here.
  const toolbar = (
    <>
      {(usesRange || sync.warn) && (
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", !sync.warn && "max-md:hidden")}>
          {usesRange && <div className="max-md:hidden"><RangeControls preset={preset} compare={compareMode} from={range.from} to={range.to} /></div>}
          {usesRange && (
            <span className="type-small text-text-2 max-md:hidden">
              {formatDate(range.from)} – {formatDate(range.to, { month: "short", day: "numeric", year: "numeric" })}
              {cmpRange && <span className="text-text-3"> vs {formatDate(cmpRange.from)} – {formatDate(cmpRange.to)}</span>}
            </span>
          )}
          {sync.warn && <DataFreshness rep={rep} staff={staff} setupHref={tabHref("settings")} />}
        </div>
      )}
    </>
  );

  // Nine sections: one row that scrolls sideways when it doesn't fit (tablets, phones), never wrapping or
  // shrinking the labels; the current section is scrolled into view (ScrollActiveTab) and edge fades show
  // there's more (scroll-cue).
  const tabNav = (
    <nav className="sticky top-12 z-20 -mx-4 flex gap-1 overflow-x-auto border-b border-border bg-background/95 px-4 scroll-cue backdrop-blur [--cue-bg:var(--background)] max-md:-mt-3 md:top-0 md:-mx-10 md:gap-0 md:px-6 xl:gap-1 xl:px-10" aria-label="Client sections">
      {visibleTabs.map((t) => (
        <Link
          key={t.key}
          href={tabHref(t.key)}
          scroll={false}
          {...loadOnHover}
          aria-current={tab === t.key ? "page" : undefined}
          className={`relative inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 py-2 text-sm whitespace-nowrap md:px-2.5 xl:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring ${tab === t.key ? "border-brand font-medium text-text" : "border-transparent text-text-2 hover:text-text"}`}
        >
          {t.label}
          {/* Takes no room, so the tabs fit at tablet widths. */}
          <LinkPending className="absolute top-1/2 right-0 -translate-y-1/2" />
        </Link>
      ))}
      <ScrollActiveTab />
    </nav>
  );

  // Staff: other dashboards for this client (view, create, edit), from the Report's toolbar.
  const dashboardsMenu = staff ? (
    <Suspense fallback={null}>
      <DashboardsMenu list={listClientDashboards(user, id)} viewHref={(d) => tabHref("dashboards", { d })} allHref={tabHref("dashboards")} newHref={canEdit ? keep(`${base}/dashboards/new`) : null} />
    </Suspense>
  ) : null;

  // Back from a setup flow: what happened (an OAuth error, or accounts just linked), on the tab it started from.
  const notices = (
    <>
      {staff && sp.error && (
        <Banner tone="critical" role="alert">
          Setup didn&apos;t finish: {sp.error.endsWith("_not_configured") ? "that platform can't be connected yet; it isn't set up on the server." : sp.error.slice(0, 300)}
        </Banner>
      )}
      {staff && sp.linked && Number(sp.linked) > 0 && (
        <Banner tone="info" role="status">Linked. About 13 months of history is importing in the background; refresh in a few minutes.{Number(sp.replaced) > 0 && " The previously linked account stopped syncing; its history is kept."}</Banner>
      )}
    </>
  );

  const content = (
    <>
      {notices}
      {staff && (
        <Suspense fallback={null}>
          {/* Critical alerts only, so they're never missed; the full list is in the Action Center. */}
          <ClientAlertsStrip clientId={id} user={user} criticalOnly />
        </Suspense>
      )}

      {view === "report" && staff && (
        <Suspense fallback={<SectionSkeleton tiles={4} cards={1} tallFirst={false} />}>
          <WithReport report={loadFull()}>
            {(rep) => (
              <>
                {sp.edit !== "1" && <ReportWorkflow rep={rep} hrefs={workflowHrefs} facts={loadFacts()} />}
                <ClientReportTab
                  rep={rep}
                  staff
                  canEdit={canEdit}
                  editing={sp.edit === "1"}
                  basePath={base}
                  query={sp}
                  editHref={editHref}
                  doneHref={tabHref("report", sp.view ? { view: sp.view } : {})}
                  view={staffView}
                  viewHref={viewHref}
                  toolbar={dashboardsMenu}
                  afterSummary={
                    <WithFacts facts={loadFacts()}>
                      {(f) => (
                        <Disclosure summary="Next steps" hint={`${f.nextSteps.clientVisible} approved${f.nextSteps.drafts ? ` · ${f.nextSteps.drafts} draft${f.nextSteps.drafts === 1 ? "" : "s"}` : ""}`} defaultOpen={sp.steps === "open"} className="-my-1">
                          <div className="mt-2"><NextStepsSection rep={rep} canEdit={canEdit} /></div>
                        </Disclosure>
                      )}
                    </WithFacts>
                  }
                />
              </>
            )}
          </WithReport>
        </Suspense>
      )}

      {view === "report" && !staff && (
        <Suspense fallback={<SectionSkeleton tiles={4} cards={2} />}>
          <WithReport report={loadFull()}>
            {(rep) => (
              // The finished Report (no editing), then any other dashboards shared with the client.
              <>
                <ClientReportTab rep={rep} staff={false} canEdit={false} editing={false} basePath={base} query={sp} editHref={base} doneHref={base} view={clientView} viewHref={viewHref} />
                <ClientFacingDashboards dashboards={listClientDashboards(user, id)} rep={rep} staff={false} basePath={base} query={sp} view={clientView} />
              </>
            )}
          </WithReport>
        </Suspense>
      )}

      {view === "paid" && client.accounts.length === 0 && (
        <>
          <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
            <WithReport report={loadFull()}>{(rep) => <NoAccountsState rep={rep} staff={staff} admin={admin} ask={staff && !admin ? askAdmin : undefined} />}</WithReport>
          </Suspense>
          {/* Notes on the data work without ad accounts too (SEO- or analytics-only clients). */}
          {staff && <Annotations clientId={id} agencyId={user.agencyId} defaultDate={rep.range.to} range={rep.range} card />}
        </>
      )}

      {view === "paid" && client.accounts.length > 0 && (
        <Suspense fallback={<SectionSkeleton tiles={3} cards={1} />}>
          <WithReport report={loadFull()}>
            {(rep) => (
              <PaidMediaTab
                rep={rep}
                basePath={base}
                params={sp}
                staff={staff}
                annotations={staff ? <Annotations clientId={id} agencyId={user.agencyId} defaultDate={rep.range.to} range={rep.range} /> : null}
              />
            )}
          </WithReport>
        </Suspense>
      )}

      {view === "gsc" && <SearchConsoleTab clientId={id} range={range} cmpRange={cmpRange} today={rep.today} compareMode={compareMode} staff={staff} user={user} clientName={client.name} setupOpen={setupOpen("gsc")} />}

      {view === "rankings" && <KeywordRankingsTab clientId={id} range={range} cmpRange={cmpRange} today={rep.today} compareMode={compareMode} staff={staff} canEdit={canEdit} user={user} addOpen={setupOpen("keywords")} />}

      {view === "audit" && (
        <Suspense fallback={<SectionSkeleton cards={2} tallFirst />}>
          <SiteAuditTab clientId={id} agencyId={user.agencyId} canEdit={canEdit} isAdmin={user.role === "AGENCY_ADMIN"} staff={staff} setupOpen={setupOpen("audit")} findings={sp.findings === "critical" ? "critical" : null} />
        </Suspense>
      )}

      {view === "analytics" && <AnalyticsTab clientId={id} range={range} cmpRange={cmpRange} canEdit={canEdit} today={rep.today} compareMode={compareMode} staff={staff} user={user} clientName={client.name} setupOpen={setupOpen("ga4")} />}

      {view === "callrail" && <CallRailTab clientId={id} currency={client.currency} today={rep.today} range={range} cmpRange={cmpRange} compareMode={compareMode} canEdit={canEdit} staff={staff} sub={sp.calls} subHref={(s) => tabHref("callrail", s === "overview" ? {} : { calls: s })} user={user} clientName={client.name} setupOpen={setupOpen("callrail")} />}

      {view === "budgets" && (
        <>
          <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
            <ClientBudgetTable clientId={id} user={user} canEdit={canEdit} range={range} setupOpen={setupOpen("budget")} focusBudget={staff ? sp.budget?.slice(0, 80) ?? null : null} />
          </Suspense>
          <CollapsibleSection storageKey="budget-history" title="View budget history" hint="Previous months" defaultOpen={false}>
            <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
              <WithReport report={loadFull()}>{(rep) => <HistorySection rep={rep} hideEmpty bare />}</WithReport>
            </Suspense>
          </CollapsibleSection>
          {staff && <Link href={keep(`${base}/budgets`)} className="flex min-h-10 flex-col gap-1 self-start rounded-xl border border-border bg-surface px-5 py-4 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
            <span className="flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4 text-text-2" aria-hidden /> Budget settings</span>
            <span className="text-xs text-text-3">Splits, campaign budgets and pacing alerts.</span>
          </Link>}
        </>
      )}

      {view === "dashboards" && staff && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={tabHref("report")} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline">
              <ChevronLeft className="h-4 w-4" aria-hidden /> Report
            </Link>
            <h2 className="text-base font-semibold">Dashboards</h2>
          </div>
          <Suspense fallback={<SectionSkeleton tiles={6} cards={2} tallFirst={false} />}>
            <WithReport report={loadFull()}>{(rep) => <ClientDashboardsTab rep={rep} user={user} canEdit={canEdit} query={sp} />}</WithReport>
          </Suspense>
        </>
      )}

      {view === "insights" && staff && (
        // One place for every AI-written insight (content: components/ai/client-insights-panel.tsx).
        <ClientInsightsPanel user={user} clientId={id} query={sp} status={sp.status} reviewId={sp.review} report={loadFull()} hrefs={{ report: tabHref("report"), email: keep(`${base}/email`), share: keep(`${base}/share`) }} />
      )}

      {view === "settings" && staff && (
        // Opened from the Settings control in the header (and old ?tab=settings links).
        // The one place to configure this client (content: components/client-settings/client-settings-panel.tsx).
        <>
        <h2 className="flex items-center gap-2 text-base font-semibold"><Settings className="h-4 w-4 text-text-2" aria-hidden /> Client settings</h2>
        <ClientSettingsPanel
          rep={rep}
          staff={staff}
          links={{
            accounts: keep(`${base}/accounts`),
            connections: "/integrations",
            campaigns: keep(`${base}/campaigns`),
            budgets: keep(`${base}/budgets`),
            rankings: tabHref("rankings"),
            audit: tabHref("audit"),
            report: keep(`${base}/report`),
            dashboards: tabHref("dashboards"),
            insights: tabHref("insights"),
            share: keep(`${base}/share#links`),
            schedule: keep(`${base}/share#schedule`),
            portal: keep(`${base}/share#portal`),
            email: keep(`${base}/email`),
            manage: "/clients?view=manage",
            tabs: { paid: tabHref("paid"), gsc: tabHref("gsc"), rankings: tabHref("rankings"), analytics: tabHref("analytics"), callrail: tabHref("callrail"), report: tabHref("report") },
          }}
        />
        </>
      )}
    </>
  );

  // The client's own header, as client logins see it above their tabs.
  const clientHeader = (
    <ClientReportHeader
      name={client.name}
      logoUrl={client.logoUrl}
      kicker={rep.template.title}
      isDemo={isDemo}
      period={
        <>
          {rangeLabel(preset, range)}: {formatDate(range.from)} – {formatDate(range.to, { month: "short", day: "numeric", year: "numeric" })}
          {cmpRange && <> · compared with {formatDate(cmpRange.from)} – {formatDate(cmpRange.to)}</>}
        </>
      }
      below={<DataFreshness rep={rep} staff={false} />}
      actions={
        <>
          <div className="hidden md:block"><RangeControls preset={preset} compare={compareMode} from={range.from} to={range.to} /></div>
          <div className="md:hidden"><CompactRangeControls label={shortRangeLabel(range.from, range.to)} preset={preset} compare={compareMode} from={range.from} to={range.to} /></div>
          <ExportButtons base={exportBase} query={view === "report" ? { ...sp, view: clientView } : sp} />
        </>
      }
    />
  );

  if (previewing) {
    // Exactly the client-facing Report: the same component client logins and shared links render, with staff=false
    // (approved summary and next steps only, client sections only, no internal notes or AI suggestions).
    // The preview wears the agency's colour (brandStyle), exactly as client logins and shared links do;
    // the staff workspace around it keeps the Marketing Nexus palette.
    const { brandColor } = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { brandColor: true } });
    return (
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        <ClientPreviewBanner clientName={client.name} exitHref={tabHref("report")} />
        <div className="flex flex-col gap-4" style={brandStyle(brandColor)} data-client-preview>
        {clientHeader}
        <Suspense fallback={<SectionSkeleton tiles={4} cards={2} />}>
          <WithReport report={loadFull()}>
            {(rep) => (
              <>
                <ClientReportTab rep={rep} staff={false} canEdit={false} editing={false} basePath={base} query={sp} editHref={base} doneHref={base} view={clientView} viewHref={viewHref} />
                <ClientFacingDashboards dashboards={sharedReportDashboards(id)} rep={rep} staff={false} basePath={base} query={sp} view={clientView} />
              </>
            )}
          </WithReport>
        </Suspense>
        </div>
      </div>
    );
  }

  if (!staff) {
    // Client logins: their own logo and name above the tabs (the agency's branding is in the page header).
    return (
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {clientHeader}
        {tabNav}
        {content}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      {/* The header scrolls away; only the tabs stay pinned, so the report gets the screen. */}
      {header}
      {tabNav}
      {toolbar}

      {content}
    </div>
  );
}

/** Dashboards under Report: view one, see them all, or start a new one. */
async function DashboardsMenu({ list, viewHref, allHref, newHref }: { list: Promise<{ id: string; name: string }[]>; viewHref: (id: string) => string; allHref: string; newHref: string | null }) {
  const ds = await list;
  return (
    <Menu
      label={`Dashboards${ds.length ? ` (${ds.length})` : ""}`}
      icon={<LayoutDashboard className="h-4 w-4" aria-hidden />}
      sections={[
        ...(ds.length ? [{ heading: "View", items: ds.slice(0, 8).map((d) => ({ href: viewHref(d.id), label: d.name })) }] : []),
        { items: [{ href: allHref, label: ds.length ? "All dashboards" : "Dashboards", hint: "View, edit and arrange", icon: <LayoutDashboard className="h-4 w-4" /> }, ...(newHref ? [{ href: newHref, label: "New dashboard", icon: <Plus className="h-4 w-4" /> }] : [])] },
      ]}
    />
  );
}

async function WithFacts({ facts, children }: { facts: Promise<WorkflowFacts>; children: (f: WorkflowFacts) => ReactNode }) {
  return <>{children(await facts)}</>;
}

/** Renders sections that need the full report once it has loaded; place inside a <Suspense> boundary. */
async function WithReport({ report, children }: { report: Promise<ClientReport>; children: (rep: ClientReport) => ReactNode }) {
  return <>{children(await report)}</>;
}

/**
 * Dated notes shown as ◆ markers on this client's charts: a short list (notes
 * in the page's range first) and a small "Add a note" form that stays closed
 * until needed. `card` gives it its own card (clients with no ad accounts).
 */
async function Annotations({ clientId, agencyId, defaultDate, range, card = false }: { clientId: string; agencyId: string; defaultDate: string; range: { from: string; to: string }; card?: boolean }) {
  const [notes, staff] = await Promise.all([
    prisma.chartNote.findMany({ where: { clientId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50 }),
    prisma.user.findMany({ where: { agencyId, deactivatedAt: null, role: { in: ["AGENCY_ADMIN", "ACCOUNT_MANAGER"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const name = new Map(staff.map((u) => [u.id, u.name]));
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const inRange = notes.filter((n) => day(n.date) >= range.from && day(n.date) <= range.to);
  const others = notes.filter((n) => !inRange.includes(n));
  const item = (n: (typeof notes)[number]) => (
    <li key={n.id} className="flex items-start justify-between gap-2 py-1.5">
      <div className="min-w-0">
        <p className="text-sm"><span aria-hidden className="text-text-3">◆ </span><span className="font-medium tabular">{formatDate(day(n.date), { month: "short", day: "numeric", year: "numeric" })}</span> · {n.text}</p>
        <p className="text-xs text-text-3">
          {n.authorId ? name.get(n.authorId) ?? "A former teammate" : "Someone"}
          {n.taggedUserId && <> · tagged {name.get(n.taggedUserId) ?? "a teammate"}</>}
          {n.clientVisible ? " · shown to the client" : " · team only"}
        </p>
      </div>
      <ActionButton action={deleteChartNoteAction.bind(null, clientId, n.id)} label="Delete" variant="ghost" confirm="Delete this note?" />
    </li>
  );
  const body = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium"><StickyNote className="h-4 w-4 text-text-2" aria-hidden /> Annotations{inRange.length > 0 && <span className="font-normal text-text-3">({inRange.length} in this period)</span>}</p>
      </div>
      {inRange.length > 0 ? <ul className="divide-y divide-border">{inRange.map(item)}</ul> : <p className="text-xs text-text-3">No notes for this period.</p>}
      {others.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-xs font-medium text-text-2 hover:text-text">Other notes ({others.length})</summary>
          <ul className="mt-1 divide-y divide-border">{others.slice(0, 20).map(item)}</ul>
        </details>
      )}
      <details className="rounded-lg border border-border px-3 py-2 open:pb-3">
        <summary className="cursor-pointer text-sm font-medium text-brand-text">+ Add a note</summary>
        <div className="mt-3"><ChartNoteForm clientId={clientId} defaultDate={defaultDate} teammates={staff} /></div>
      </details>
    </div>
  );
  if (!card) return <div className="border-t border-border pt-3">{body}</div>;
  return <Card><CardContent className="pt-5">{body}</CardContent></Card>;
}
