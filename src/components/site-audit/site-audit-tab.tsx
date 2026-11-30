import Link from "next/link";
import { Gauge } from "lucide-react";
import { prisma } from "@/server/db";
import { siteAuditView } from "@/server/site-audit/queries";
import { ANALYSIS_VERSION, auditEstimate, monthSpend } from "@/server/site-audit/jobs";
import { ERROR_HELP, type AuditErrorCode } from "@/server/site-audit/engine";
import { agencyDataForSeoConnection } from "@/server/data-sources/dataforseo/account";
import { onPageRates } from "@/server/data-sources/dataforseo/pricing";
import { describeAuditSchedule } from "@/lib/site-audit/schedule";
import { formatDate, relativeTime } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuditScoreBody, AuditSummaryBody, type AuditTarget } from "./audit-widgets";
import { AuditAutoRefresh, AuditIssueTable, AuditSettingsDrawer, AuditSettingsForm, ReanalyzeButton, RunAuditButton, StopCrawlButton } from "./site-audit-controls";
import { SCORE_EXPLANATION, scoreBand } from "@/lib/site-audit/score";
import { Disclosure } from "@/components/ui/disclosure";
import { ScrollTarget } from "@/components/scroll-target";
import { ScrollArea } from "@/components/ui/scroll-area";
import { InfoTip } from "@/components/ui/info-tip";
import { Figure, FigureRow } from "@/components/channel/parts";
import { AiUnavailable } from "@/components/ai/ai-unavailable";
import { AI_UNAVAILABLE } from "@/lib/ai-status";
import { EmptyState } from "@/components/ui/empty-state";
import { SetupDrawer } from "@/components/client-setup/setup-panel";
import { adminNames } from "@/components/client-setup/source-setup";
import { searchConsoleDomain } from "@/server/metrics/rank-suggestions";

/** The client's website as far as we know it (Search Console site, else the keyword-tracking domain), to prefill the audit. */
async function clientWebsite(clientId: string): Promise<string | null> {
  const fromGsc = await searchConsoleDomain(clientId);
  if (fromGsc) return fromGsc;
  const rank = await prisma.dataAsset.findFirst({ where: { clientId, kind: "RANK_PROJECT" }, select: { externalId: true } });
  return rank?.externalId.replace(/^https?:\/\//, "").replace(/\/.*$/, "") || null;
}

const when = (d: Date | null | undefined) => (d ? formatDate(d.toISOString().slice(0, 10), { month: "short", day: "numeric", year: "numeric" }) : "—");
const fmtMs = (ms: number | null) => (ms === null ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

/**
 * Client → Site Audits: the answer first (health score, critical issues,
 * warnings, the most important fixes and when the last audit ran), with the
 * full issue list, score history, page speed and settings one tap away.
 * Not set up: one heading, one sentence and "Set up site audit" (staff who can
 * edit the client), which opens this client's audit settings with the website
 * filled in when it's known. The agency-wide Site Audits page is unchanged.
 */
export async function SiteAuditTab({ clientId, agencyId, canEdit, isAdmin, staff, setupOpen = false, findings = null }: { clientId: string; agencyId: string; canEdit: boolean; isAdmin: boolean; staff: boolean; /** ?setup=audit asked for the settings panel. */ setupOpen?: boolean; /** ?findings=critical (an issue link from Clients): open the issue list, critical first, and scroll to it. */ findings?: "critical" | null }) {
  const [view, connection] = await Promise.all([
    siteAuditView(clientId),
    staff ? agencyDataForSeoConnection(agencyId) : Promise.resolve(null),
  ]);
  const rates = onPageRates();
  const { config, latest, running, lastAttempt } = view;

  if (!config) {
    if (!staff) return <div className="card-frame"><EmptyState kind="not-configured" headingLevel={2} title="Website health isn't set up yet" message="Your agency can set it up." /></div>;
    const website = canEdit ? await clientWebsite(clientId) : null;
    return (
      <div className="card-frame">
        <EmptyState kind="not-configured" headingLevel={2} title="Check your website's health" message={<>Find technical issues that can hurt how the site performs and shows up in search.{!canEdit && " Someone who manages this client can set it up."}</>}>
          {canEdit && (
            <SetupDrawer panel="audit" label="Set up site audit" title="Set up site audit" defaultOpen={setupOpen} icon={<Gauge className="h-4 w-4" aria-hidden />}>
              <div className="flex flex-col gap-4">
                {!connection && (
                  <p className="rounded-md bg-surface-2 px-3 py-2 type-small text-text-2">
                    Crawls run on your agency&apos;s DataForSEO account, which isn&apos;t connected yet.{" "}
                    {isAdmin ? <Link href="/integrations/dataforseo" className="font-medium text-brand-text underline">Connect DataForSEO</Link> : `Ask ${await adminNames(agencyId)} to connect it.`} You can save these settings now.
                  </p>
                )}
                <AuditSettingsForm clientId={clientId} rates={rates} value={{ targetUrl: website ?? "", schedule: "weekly", dayOfWeek: 1, dayOfMonth: 1, maxPages: 500, enableJs: false, lighthouse: "homepage", active: true, ignorePatterns: [] }} />
              </div>
            </SetupDrawer>
          )}
        </EmptyState>
      </div>
    );
  }

  const estimate = auditEstimate(config);
  const agency = staff ? await prisma.agency.findUniqueOrThrow({ where: { id: agencyId }, select: { siteAuditMonthlyCapUsd: true } }) : null;
  const spent = staff ? await monthSpend(agencyId) : 0;
  const capLeft = (agency?.siteAuditMonthlyCapUsd ?? 0) - spent;
  const failedSince = lastAttempt && (lastAttempt.status === "failed" || lastAttempt.status === "skipped") && (!latest || lastAttempt.createdAt > latest.createdAt) ? lastAttempt : null;
  const issueDetail = latest ? await prisma.siteAuditIssue.findMany({ where: { auditId: latest.id }, select: { issueKey: true, sampleUrls: true, targets: true } }) : [];
  const samples = Object.fromEntries(issueDetail.map((i) => [i.issueKey, Array.isArray(i.sampleUrls) ? (i.sampleUrls as string[]).filter(Boolean) : []]));
  const targets = Object.fromEntries(issueDetail.filter((i) => Array.isArray(i.targets)).map((i) => [i.issueKey, i.targets as unknown as AuditTarget[]]));
  const settingsValue = { targetUrl: config.targetUrl, schedule: config.schedule, dayOfWeek: config.dayOfWeek ?? 1, dayOfMonth: config.dayOfMonth ?? 1, maxPages: config.maxPages, enableJs: config.enableJs, lighthouse: config.lighthouse, active: config.active, ignorePatterns: config.ignorePatterns };
  // The latest results predate the current rules, or the ignore patterns changed since: offer a free re-check.
  const samePatterns = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const outdated = !!latest && (latest.analysisVersion < ANALYSIS_VERSION || !samePatterns(latest.ignorePatterns, config.ignorePatterns));

  // Is the site healthy, what needs fixing, what improved: the answer first, in plain words.
  const critical = view.issues.filter((i) => i.severity === "error" && i.count > 0).length;
  const warnings = view.issues.filter((i) => i.severity === "warning" && i.count > 0).length;
  const band = latest ? scoreBand(latest.healthScore) : null;
  const lead = latest
    ? `Health score ${latest.healthScore ?? "—"}${band && latest.healthScore !== null ? ` (${band.label.toLowerCase()})` : ""}: ${critical ? `${critical} critical issue${critical === 1 ? "" : "s"} to fix` : "no critical issues"}${warnings ? `, ${warnings} warning${warnings === 1 ? "" : "s"}` : ""}.${view.previous && view.changes.fixed ? ` ${view.changes.fixed} fixed since the last crawl.` : ""}`
    : null;

  // The most important fixes: the AI's list when there is one, else the biggest critical issues, then warnings.
  const topIssues = [...view.issues].filter((i) => i.count > 0 && i.severity !== "notice").sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === "error" ? -1 : 1)).slice(0, 3);
  const lastAuditAt = latest ? (latest.finishedAt ?? latest.createdAt) : null;
  const controls = staff && (
    <div className="flex flex-wrap items-start gap-2">
      {canEdit && <AuditSettingsDrawer clientId={clientId} value={settingsValue} rates={rates} />}
      {isAdmin && <RunAuditButton clientId={clientId} estimate={estimate} capLeft={capLeft} disabled={!!running || !connection} disabledReason={running ? "A crawl is already running." : "Connect DataForSEO first."} />}
    </div>
  );
  const site = (
    <>
      <a href={config.targetUrl} target="_blank" rel="noreferrer noopener" className="text-brand-text underline">{config.targetUrl.replace(/^https?:\/\//, "")}</a>
      {" · "}{config.active ? describeAuditSchedule(config) : "Scheduled crawls off"}
      {config.active && config.nextRunAt && <> · next crawl {when(config.nextRunAt)}</>}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <AuditAutoRefresh active={!!running} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
          {lead && <p className="max-w-[68ch] text-lg leading-snug font-medium tracking-[-0.01em]">{lead}</p>}
          <p className="type-small text-text-2">
            {lastAuditAt ? <>Last audit <span className="font-medium text-text">{when(lastAuditAt)}</span> · </> : null}
            {site}
          </p>
        </div>
        {controls}
      </div>

      {running && (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-info-bg px-3 py-2 text-sm text-info-ink" role="status">
          <p>
            {running.status === "processing" ? "Crawl finished; analysing the results…" : running.stopRequestedAt ? `Stopping after ${running.pagesCrawled ?? 0} pages; analysing what was crawled…` : `Crawling… ${running.pagesCrawled ?? 0} of up to ${running.maxPages} pages so far`} (started {relativeTime(running.startedAt?.toISOString() ?? running.createdAt.toISOString())}). This page updates on its own.
          </p>
          {isAdmin && running.status === "crawling" && <StopCrawlButton clientId={clientId} stopping={!!running.stopRequestedAt} />}
        </div>
      )}
      {latest?.stopRequestedAt && latest.errorMessage && staff && <p className="text-xs text-text-2">{latest.errorMessage}</p>}
      {failedSince && staff && (
        <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning-ink" role="alert">
          {failedSince.status === "skipped" ? "Last crawl skipped" : "Last crawl failed"} on {when(failedSince.createdAt)}: {failedSince.errorMessage ?? ERROR_HELP[failedSince.errorCode as AuditErrorCode] ?? "unknown error"}
        </p>
      )}

      {!latest && !running && (
        <div className="card-frame">
          {staff && !connection ? (
            <EmptyState kind="not-connected" headingLevel={2} title="Connect DataForSEO to start crawling" message={isAdmin ? "Crawls run on your agency's DataForSEO account." : `Crawls run on your agency's DataForSEO account. Ask ${await adminNames(agencyId)} to connect it.`} action={isAdmin ? { href: "/integrations/dataforseo", label: "Connect DataForSEO" } : undefined} />
          ) : (
            <EmptyState kind="insufficient-data" headingLevel={2} title="No audit has finished yet" message={isAdmin ? "Run one now, or wait for the schedule." : "The first one runs on the schedule above."} />
          )}
        </div>
      )}

      {latest && (
        <FigureRow>
          <Figure label="Health score" info={SCORE_EXPLANATION} value={<>{latest.healthScore ?? "—"}<span className="text-base font-medium text-text-3">/100</span></>} sub={view.previous?.healthScore != null && latest.healthScore != null && <span className="text-[13px] text-text-2">was {view.previous.healthScore}</span>} />
          <Figure label="Critical issues" info="Issue types marked as errors in the latest crawl." value={critical} />
          <Figure label="Warnings" info="Issue types marked as warnings in the latest crawl." value={warnings} />
          <Figure label="Fixed" info="Issue types fixed since the previous crawl." value={view.previous ? view.changes.fixed : "—"} sub={!view.previous && <span className="text-[13px] text-text-3">After the next crawl</span>} />
        </FigureRow>
      )}

      {latest && (view.aiSummary || topIssues.length > 0 || (staff && latest.aiSummaryError)) && (
        <Card>
          <CardHeader><CardTitle>Top fixes</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {view.aiSummary ? (
              <AuditSummaryBody {...view.aiSummary} />
            ) : (
              <>
                {topIssues.length > 0 && (
                  <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
                    {topIssues.map((i) => (
                      <li key={i.key}>
                        <span className="font-medium">{i.label}</span>{" "}
                        <span className="text-text-2">({i.count.toLocaleString("en-US")} {i.count === 1 ? "page" : "pages"}, {i.severity === "error" ? "critical" : "warning"})</span>
                      </li>
                    ))}
                  </ol>
                )}
                {staff && latest.aiSummaryError && (latest.aiSummaryError.startsWith(AI_UNAVAILABLE)
                  ? <AiUnavailable admin={isAdmin} detail={latest.aiSummaryError.slice(AI_UNAVAILABLE.length).trim() || undefined} />
                  : <p className="text-xs text-text-3">AI summary not available: {latest.aiSummaryError}</p>)}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {latest && (
        <div id="audit-findings" tabIndex={-1} className="scroll-mt-24 rounded-lg focus:outline-none">
        {findings === "critical" && <ScrollTarget targetId="audit-findings" />}
        <Disclosure summary="All issues" hint={`${view.issues.length} type${view.issues.length === 1 ? "" : "s"}`} defaultOpen={findings === "critical"}>
          <Card className="mt-2">
            <CardContent className="pt-5">
              {latest.detailPrunedAt && <p className="mb-2 text-xs text-text-3">Example pages are kept for the last 6 crawls.</p>}
              {view.issues.length ? <AuditIssueTable rows={view.issues} sampleUrls={samples} targets={targets} hasPrevious={!!view.previous} /> : <p className="text-sm text-text-2">No issues found in the latest crawl.</p>}
            </CardContent>
          </Card>
        </Disclosure>
        </div>
      )}

      {(latest || staff) && (
        <Disclosure summary="Score history" hint="and crawl costs">
          <Card className="mt-2">
            <CardContent className="flex flex-col gap-3 pt-5">
              {latest && (
                <AuditScoreBody
                  score={latest.healthScore}
                  previous={view.previous?.healthScore ?? null}
                  comparedAt={view.previous ? (view.previous.finishedAt ?? view.previous.createdAt).toISOString() : null}
                  pages={latest.pagesCrawled}
                  errorPages={latest.errorPages}
                  crawledAt={(latest.finishedAt ?? latest.createdAt).toISOString()}
                  trend={{ dates: view.trend.map((t) => t.date.slice(0, 10)), scores: view.trend.map((t) => t.score) }}
                  chartClassName="h-56"
                />
              )}
              {latest && isAdmin && !running && (
                <div className="flex flex-col gap-1">
                  {outdated && <p className="text-xs text-warning-ink">These results were analysed with older rules or before the current ignore patterns. Re-check them for free (no new crawl).</p>}
                  <ReanalyzeButton clientId={clientId} outdated={outdated} />
                </div>
              )}
              {latest && view.previous && (
                <p className="text-xs text-text-2">
                  Since {when(view.previous.finishedAt ?? view.previous.createdAt)}: <span className="font-medium text-critical-ink">{view.changes.new} new</span>, <span className="font-medium text-warning-ink">{view.changes.worse} worse</span>, <span className="font-medium text-good-ink">{view.changes.fixed} fixed</span>, {view.changes.better} better.
                </p>
              )}
              {staff && (
                <p className="flex items-center gap-1 text-xs text-text-3">
                  This month: ${spent.toFixed(2)} of ${(agency?.siteAuditMonthlyCapUsd ?? 0).toFixed(2)} cap
                  {isAdmin && <> (<Link href="/integrations" className="tap-expand underline hover:text-text">change</Link>)</>}
                  <InfoTip label="Crawl cost" text={`Each crawl costs up to about $${estimate.toFixed(2)} (DataForSEO)${latest?.actualCost != null ? `; the last one cost $${latest.actualCost.toFixed(3)}` : ""}.`} />
                </p>
              )}
            </CardContent>
          </Card>
        </Disclosure>
      )}

      {latest && view.lighthouse.length > 0 && (
        <Disclosure summary="Page speed" hint="mobile">
        <Card className="mt-2">
          <CardHeader>
            <CardTitle>Page speed</CardTitle>
            <CardDescription>{view.lighthouse.some((r) => r.tester === "pagespeed") ? "Google PageSpeed Insights (Lighthouse) on mobile." : "Google Lighthouse on mobile, run by DataForSEO."} {" "}<InfoTip label="What these mean" text="Performance 0–100 (90+ is good); LCP = when the main content shows (under 2.5 s is good); CLS = how much the layout jumps (under 0.1); TBT = time the page is unresponsive (under 200 ms)." /></CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea label="Page speed">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-text-2"><th className="py-1 pr-3 font-medium">Page</th><th className="py-1 pr-3 text-right font-medium">Performance</th><th className="py-1 pr-3 text-right font-medium">LCP</th><th className="py-1 pr-3 text-right font-medium">CLS</th><th className="py-1 text-right font-medium">TBT</th></tr></thead>
              <tbody className="divide-y divide-border">
                {view.lighthouse.map((r) => (
                  <tr key={r.url}>
                    <td className="max-w-[320px] truncate py-1.5 pr-3"><a href={r.url} target="_blank" rel="noreferrer noopener" className="text-brand-text hover:underline">{r.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</a></td>
                    {r.error ? <td colSpan={4} className="max-w-[520px] py-1.5 text-right text-xs text-warning-ink">Not measured: {r.error}</td> : (
                      <>
                        <td className={`py-1.5 pr-3 text-right font-semibold tabular ${r.performance === null ? "" : r.performance >= 90 ? "text-good-ink" : r.performance >= 50 ? "text-warning-ink" : "text-critical-ink"}`}>{r.performance ?? "—"}</td>
                        <td className="py-1.5 pr-3 text-right tabular">{fmtMs(r.lcpMs)}</td>
                        <td className="py-1.5 pr-3 text-right tabular">{r.cls === null ? "—" : r.cls.toFixed(3)}</td>
                        <td className="py-1.5 text-right tabular">{fmtMs(r.tbtMs)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </ScrollArea>
          </CardContent>
        </Card>
        </Disclosure>
      )}
    </div>
  );
}
