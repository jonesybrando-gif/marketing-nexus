import type { ReactNode } from "react";
import type { ClientReport } from "@/server/client-report";
import { clientFacingSummary, getExecutiveSummary, summaryKey, type ExecSummary } from "@/server/exec-summary";
import { SUMMARY_APPROVAL_LABEL, SUMMARY_TITLES, summaryApprovalState, summaryAsHtml, summaryAsText, summaryOutline, type SummaryApprovalState, type SummarySection } from "@/lib/exec-summary";
import { SummaryEditor } from "./summary-editor";
import { formatDate } from "@/lib/time";
import { clientNextStepLines } from "@/server/next-steps";
import { summaryChannels } from "@/server/ai/context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { CopySummaryButton } from "./copy-summary-button";
import { RefreshWhenReady } from "./refresh-when-ready";
import { SummaryApproval } from "./summary-approval";

/** The three questions: What happened?, What does this mean?, What should we do next? */
function Sections({ summary, clientFacing }: { summary: ExecSummary; clientFacing: boolean }) {
  const outline = summaryOutline(summary, clientFacing);
  if (!outline.length) return null;
  // "By channel" belongs to What happened: shown inside it, so the summary reads as three answers.
  const groups: { main: SummarySection; extra?: SummarySection }[] = [];
  for (const sec of outline) {
    const prev = groups[groups.length - 1];
    if (sec.labelled && prev && !prev.extra && prev.main.title === SUMMARY_TITLES.happened) prev.extra = sec;
    else groups.push({ main: sec });
  }
  // Side by side on wide screens so the summary scans as three answers, not one wall of text.
  return (
    <article className={`grid gap-3 text-sm leading-relaxed text-text ${groups.length === 3 ? "xl:grid-cols-3" : groups.length >= 2 ? "lg:grid-cols-2" : ""}`}>
      {groups.map(({ main, extra }, n) => (
        <section key={main.title} className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2/60 p-4">
          <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-text-2 uppercase">
            <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] text-brand-ink">{n + 1}</span>
            {main.title}
          </h3>
          <SectionBody sec={main} />
          {extra && (
            <div className="flex flex-col gap-2 border-t border-border pt-2">
              <h4 className="text-xs font-semibold text-text-2">{extra.title}</h4>
              <SectionBody sec={extra} />
            </div>
          )}
        </section>
      ))}
    </article>
  );
}

function SectionBody({ sec }: { sec: SummarySection }) {
  return (
    <>
      {sec.text && <p>{sec.text}</p>}
      {sec.labelled && (
        <dl className="flex flex-col gap-2">
          {sec.labelled.map((l) => (
            <div key={l.label}>
              <dt className="text-xs font-semibold text-text-2">{l.label}</dt>
              <dd>{l.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {sec.items.length > 0 && (
        <ol className="flex flex-col gap-2">
          {sec.items.map((x, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden className="mt-0.5 shrink-0 text-xs font-semibold text-brand-text tabular">{i + 1}.</span>
              <span>{x}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * One summary: the takeaway, the agency's own updates, then What happened /
 * What this means / What's next, all visible (the answers clients need are
 * never folded away). `compact` (the Report tab) only tightens the layout.
 */
function SummaryText({ summary, heading, pending, copyable, clientFacing = false }: { summary: ExecSummary; heading: string; pending?: boolean; copyable: boolean; compact?: boolean; clientFacing?: boolean }) {
  const takeaway = summary.takeaway.trim() && <p className="max-w-[90ch] text-lg leading-snug font-semibold tracking-tight text-text">{summary.takeaway.trim()}</p>;
  // The agency's own updates, in their words, right under the takeaway (also while collapsed).
  const notes = summary.notes?.trim() && (
    <section className="max-w-[85ch] rounded-lg border-l-2 border-brand bg-surface-2 px-3 py-2">
      <h3 className="mb-0.5 text-xs font-semibold tracking-wide text-text-2 uppercase">{SUMMARY_TITLES.notes}</h3>
      {summary.notes.trim().split(/\n{2,}/).map((p, i) => <p key={i} className="text-sm leading-relaxed whitespace-pre-line text-text">{p}</p>)}
    </section>
  );
  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
      <p className="text-xs text-text-3" aria-live="polite">
        {pending
          ? "An AI-written summary is on its way and will replace this in a moment."
          : summary.source === "ai"
            ? summary.edited ? "Written by AI from the figures in this report, edited by your team." : "Written by AI from the figures in this report."
            : summary.source === "edited"
              ? "Written by your team from the figures in this report."
              : "Worked out automatically from the figures in this report."}
        {clientFacing ? " Calls, ad results and website goals are counted separately, so the same customer can appear in more than one." : " Recommendations are suggestions; nothing has been changed in the ad accounts."}
      </p>
      {copyable && !pending && <CopySummaryButton html={summaryAsHtml(summary, heading, { clientFacing })} text={summaryAsText(summary, heading, { clientFacing })} />}
    </div>
  );
  return (
    <div className="flex flex-col gap-3" aria-busy={pending || undefined}>
      {takeaway}
      {notes}
      <Sections summary={summary} clientFacing={clientFacing} />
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

/** For client-facing copies, "What we're doing next" is the agency's approved steps, never the AI's drafts. */
function withSteps(s: ExecSummary, steps: string[] | undefined): ExecSummary {
  return steps === undefined ? s : { ...s, nextSteps: steps };
}

/**
 * The executive summary for the selected date range: a one-line takeaway and
 * What happened?, What does this mean?, What should we do next?. Shows the saved AI-written summary when
 * there is one; otherwise the automatic version at once while the AI writes
 * one in the background, which then replaces it without a reload. The page
 * never waits on the AI.
 */
/** `clientFacing` (client logins, shared links): "What we're doing next" in agency voice replaces Recommendations. */
export async function ExecutiveSummary({ rep, marker, copyable = false, compact = false, title = "Performance Summary", actions, bare = false, clientFacing = false }: { rep: ClientReport; marker?: ReactNode; copyable?: boolean; compact?: boolean; title?: string; actions?: ReactNode; bare?: boolean; clientFacing?: boolean }) {
  // Clients only ever read next steps a person approved; AI-drafted ones stay with the agency.
  const steps = clientFacing ? await clientNextStepLines(rep.client.id, rep.client.timezone) : undefined;
  // Clients only ever read AI-written text the agency approved; otherwise the automatic summary.
  const shown: ExecSummary & { pending?: boolean; insightId?: string; approved?: boolean } = clientFacing ? await clientFacingSummary(rep) : await getExecutiveSummary(rep, { generate: "background" });
  const { pending, insightId, approved, ...summary } = shown;
  const heading = `${rep.client.name}: performance summary, ${formatDate(rep.range.from)} – ${formatDate(rep.range.to, { month: "short", day: "numeric", year: "numeric" })}`;
  // Agency views say plainly whether clients get this text: only approved AI-written or edited text reaches them.
  const state = clientFacing ? null : summaryApprovalState({ source: summary.source, approved, pending, insightId });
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
          <SummaryText summary={summary} heading={heading} copyable={copyable} compact={compact} clientFacing={false} pending={pending} />
        </SummaryEditor>
      ) : (
        <SummaryText summary={withSteps(summary, steps)} heading={heading} copyable={copyable} compact={compact} clientFacing={clientFacing} pending={pending} />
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
