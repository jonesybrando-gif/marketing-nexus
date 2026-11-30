import type { ReactNode } from "react";
import type { ClientReport } from "@/server/client-report";
import { clientFacingSummary, getExecutiveSummary, summaryKey, type ExecSummary } from "@/server/exec-summary";
import Link from "next/link";
import { SUMMARY_APPROVAL_LABEL, SUMMARY_TITLES, summaryApprovalState, summaryAsHtml, summaryAsText, summaryOutline, supportingAnalysis, type SummaryApprovalState, type SummarySection } from "@/lib/exec-summary";
import { reportQuery } from "@/lib/client-nav";
import { Disclosure } from "@/components/ui/disclosure";
import { SummaryEditor } from "./summary-editor";
import { formatDate } from "@/lib/time";
import { clientNextStepLines } from "@/server/next-steps";
import { summaryChannels } from "@/server/ai/context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { CopySummaryButton } from "./copy-summary-button";
import { RefreshWhenReady } from "./refresh-when-ready";
import { SummaryApproval } from "./summary-approval";

/**
 * What Happened, What This Means and What We're Working On Next: light
 * sections (a thin accent rule and a heading, no boxes), side by side on wide
 * screens and stacked on phones, each only as tall as its own text.
 */
function Sections({ outline, stepsNote }: { outline: SummarySection[]; stepsNote?: ReactNode }) {
  if (!outline.length) return null;
  return (
    <div className={`grid items-start gap-x-8 gap-y-5 text-sm leading-relaxed text-text ${outline.length === 3 ? "xl:grid-cols-3" : outline.length === 2 ? "lg:grid-cols-2" : ""}`}>
      {outline.map((sec) => (
        <section key={sec.title} className="flex max-w-[75ch] flex-col gap-1.5 border-t-2 border-brand pt-2.5">
          <h3 className="type-card-title text-text">{sec.title}</h3>
          {sec.text && <p>{sec.text}</p>}
          {sec.items.length > 0 &&
            (sec.numbered ? (
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:text-text-3">{sec.items.map((x, i) => <li key={i}>{x}</li>)}</ol>
            ) : (
              <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-brand">{sec.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
            ))}
          {sec.title === SUMMARY_TITLES.next && stepsNote}
        </section>
      ))}
    </div>
  );
}

/** "View supporting analysis": the campaign detail behind the summary, closed until asked for. */
function SupportingAnalysis({ summary }: { summary: ExecSummary }) {
  const a = supportingAnalysis(summary);
  if (!a) return null;
  return (
    <Disclosure summary={SUMMARY_TITLES.viewAnalysis} className="max-md:[&>button]:min-h-11">
      <div className="flex max-w-[85ch] flex-col gap-2 text-sm leading-relaxed text-text-2">
        {a.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        {a.channels.length > 0 && (
          <dl className="flex flex-col gap-1.5">
            {a.channels.map((c) => (
              <div key={c.label}>
                <dt className="font-medium text-text">{c.label}</dt>
                <dd>{c.text}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Disclosure>
  );
}

/**
 * One summary: the opening (takeaway), the agency's own updates, the three
 * sections and the supporting analysis on request. The same on the Report
 * tab, the client preview, client logins and shared links.
 */
function SummaryText({ summary, steps, stepsNote, heading, pending, copy, clientFacing = false }: { summary: ExecSummary; steps: string[]; stepsNote?: ReactNode; heading: string; pending?: boolean; copy?: ExecSummary; compact?: boolean; clientFacing?: boolean }) {
  const takeaway = summary.takeaway.trim() && <p className="max-w-[80ch] text-[17px] leading-snug font-medium text-text">{summary.takeaway.trim()}</p>;
  // The agency's own updates, in their words, right under the takeaway.
  const notes = summary.notes?.trim() && (
    <section className="max-w-[85ch] rounded-lg border-l-2 border-brand bg-surface-2 px-3 py-2">
      <h3 className="mb-0.5 text-xs font-semibold text-text-2">{SUMMARY_TITLES.notes}</h3>
      {summary.notes.trim().split(/\n{2,}/).map((p, i) => <p key={i} className="text-sm leading-relaxed whitespace-pre-line text-text">{p}</p>)}
    </section>
  );
  const source = pending
    ? "An AI-written summary is on its way and will replace this in a moment."
    : summary.source === "ai"
      ? summary.edited ? "Written by AI from this report's figures, edited by your team." : "Written by AI from this report's figures."
      : summary.source === "edited"
        ? "Written by your team from this report's figures."
        : "Worked out automatically from this report's figures.";
  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
      <p className="text-xs text-text-3" aria-live="polite">
        {source}
        {clientFacing ? " Calls, ad results and website goals are counted separately, so the same customer can appear in more than one." : " Nothing has been changed in the ad accounts."}
      </p>
      {copy && !pending && <CopySummaryButton html={summaryAsHtml(copy, heading, { clientFacing: true })} text={summaryAsText(copy, heading, { clientFacing: true })} />}
    </div>
  );
  return (
    <div className="flex flex-col gap-4" aria-busy={pending || undefined}>
      {takeaway}
      {notes}
      <Sections outline={summaryOutline({ ...summary, nextSteps: steps }, true)} stepsNote={stepsNote} />
      <SupportingAnalysis summary={summary} />
      {footer}
    </div>
  );
}

const STATE_TONE: Record<SummaryApprovalState, StatusTone> = { approved: "ok", draft: "warning", automatic: "unavailable", writing: "info" };

/** The page's range, comparison and account filter, so an edit saves to the summary on screen. */
const reportParams = (rep: ClientReport) => ({
  range: rep.preset,
  compare: rep.compareMode,
  from: rep.range.from,
  to: rep.range.to,
  accounts: rep.accountScope?.selected?.length ? rep.accountScope.selected.join(",") : undefined,
});

/**
 * The Performance Summary for the selected date range. Clients (client logins,
 * shared links, "Preview as client") read only text the agency approved, or the
 * automatic summary, and under What We're Working On Next only the next steps a
 * person approved. Staff see the newest summary with its approval state; until
 * next steps are approved, the AI's proposed steps show there marked as drafts.
 * The page never waits on the AI: an AI summary on its way replaces the
 * automatic one without a reload.
 */
export async function ExecutiveSummary({ rep, marker, copyable = false, compact = false, title = "Performance Summary", actions, bare = false, clientFacing = false }: { rep: ClientReport; marker?: ReactNode; copyable?: boolean; compact?: boolean; title?: string; actions?: ReactNode; bare?: boolean; clientFacing?: boolean }) {
  // Clients only ever read next steps a person approved; AI-drafted ones stay with the agency.
  const approvedSteps = await clientNextStepLines(rep.client.id, rep.client.timezone);
  // Clients only ever read AI-written text the agency approved; otherwise the automatic summary.
  const shown: ExecSummary & { pending?: boolean; insightId?: string; approved?: boolean } = clientFacing ? await clientFacingSummary(rep) : await getExecutiveSummary(rep, { generate: "background" });
  const { pending, insightId, approved, ...summary } = shown;
  const heading = `${rep.client.name}: performance summary, ${formatDate(rep.range.from)} – ${formatDate(rep.range.to, { month: "short", day: "numeric", year: "numeric" })}`;
  // Agency views say plainly whether clients get this text: only approved AI-written or edited text reaches them.
  const state = clientFacing ? null : summaryApprovalState({ source: summary.source, approved, pending, insightId });
  // Staff: the approved steps clients read, or (none approved yet) the summary's proposed steps, marked as drafts.
  const drafts = !clientFacing && approvedSteps.length === 0 ? summary.nextSteps.filter((x) => x.trim()) : [];
  const steps = clientFacing || approvedSteps.length ? approvedSteps : drafts;
  const rq = reportQuery(reportParams(rep), { tab: false });
  const stepsHref = `/clients/${rep.client.id}?${rq ? `${rq}&` : ""}steps=open#next-steps`;
  const stepsNote = drafts.length ? (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-text-3">
      Drafts · not shown to clients.
      <Link href={stepsHref} className="inline-flex min-h-11 items-center font-medium text-brand-text hover:underline md:min-h-0">Approve next steps</Link>
    </p>
  ) : undefined;
  // "Copy for email" copies what clients read: approved next steps only.
  const copy = copyable && !clientFacing ? { ...summary, nextSteps: approvedSteps } : undefined;
  const text = <SummaryText summary={summary} steps={steps} stepsNote={stepsNote} heading={heading} copy={copy} compact={compact} clientFacing={clientFacing} pending={pending} />;
  const body = (
    <div className="flex flex-col gap-3">
      {state && (
        <StatusLabel tone={STATE_TONE[state]} variant="soft" className="self-start" detail={state === "draft" ? "Clients see the last approved summary for this period, or the automatic one." : undefined}>
          {SUMMARY_APPROVAL_LABEL[state]}
        </StatusLabel>
      )}
      {copyable && !clientFacing && !pending ? (
        // Staff who see the copy controls can also edit the wording and add their own updates.
        <SummaryEditor clientId={rep.client.id} params={reportParams(rep)} insightId={insightId ?? null} summary={summary} approved={!!approved} channelNames={await summaryChannels(rep).catch(() => [])}>
          {text}
        </SummaryEditor>
      ) : (
        text
      )}
      {pending && <RefreshWhenReady summaryKey={summaryKey(rep)} />}
      {!clientFacing && insightId && <SummaryApproval clientId={rep.client.id} insightId={insightId} approved={!!approved} />}
    </div>
  );
  if (bare) return body;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2"><CardTitle>{title}</CardTitle>{marker}</div>
          {actions}
        </div>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
