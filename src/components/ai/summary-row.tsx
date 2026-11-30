import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { getExecutiveSummary } from "@/server/exec-summary";
import { contextInput } from "@/server/ai/context";
import { analyzePerformance } from "@/lib/insights";
import { attentionLines } from "@/lib/at-a-glance";
import { SUMMARY_APPROVAL_LABEL, SUMMARY_TITLES, splitFirstSentence, summaryApprovalState, supportingAnalysis } from "@/lib/exec-summary";
import { formatDate } from "@/lib/time";
import { ClientVisibilityToggle } from "@/components/reports/visibility-toggle";
import { StatusLabel } from "@/components/ui/status-label";
import { Disclosure } from "@/components/ui/disclosure";

/**
 * Insights, Performance overview: what changed (the summary's opening), why it
 * matters (its first point on what this means) and what needs attention (the
 * same budget and campaign checks as the report), with the rest of the summary
 * and its supporting analysis behind "Evidence and analysis". It shows whether
 * clients get the summary and links to it on the Report tab, where it is read,
 * edited and approved. Never asks the AI to write one (the Report tab does).
 */
export async function PerformanceOverview({ rep, reportHref, tools }: { rep: ClientReport; reportHref: string; tools?: ReactNode }) {
  const s = await getExecutiveSummary(rep, { generate: false }).catch(() => null);
  const changed = s?.takeaway.trim() || "";
  const [matters, mattersRest] = s?.meaning.trim() ? splitFirstSentence(s.meaning) : ["", ""];
  const source = !s ? null : s.source === "ai" ? (s.edited ? "Written by AI, edited by your team" : "Written by AI") : s.source === "edited" ? "Written by your team" : "Worked out automatically";
  const state = s ? summaryApprovalState({ source: s.source, approved: s.approved, pending: s.pending, insightId: s.insightId }) : null;

  // What needs attention: the budget forecast and the campaigns not pulling their weight (as on the report).
  let attention: string[] = [];
  try {
    const { start, end } = rep.pacing.period;
    const monthly = start.endsWith("-01") && start.slice(0, 7) === end.slice(0, 7);
    attention = attentionLines(rep.pacing.total, analyzePerformance(contextInput(rep), { skipBudget: true }).notWorking, rep.client.currency, monthly ? formatDate(start, { month: "long" }) : "this budget period");
  } catch {
    attention = [];
  }
  const analysis = s ? supportingAnalysis(s) : null;
  const evidence = !!(s?.happened.trim() || mattersRest || analysis);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id="q-performance" className="type-card-title">Performance overview</h3>
        {state && state !== "automatic" && <StatusLabel tone={state === "approved" ? "ok" : state === "draft" ? "warning" : "info"} variant="soft">{SUMMARY_APPROVAL_LABEL[state]}</StatusLabel>}
      </div>
      {!s ? (
        <p className="text-sm text-text-2">No summary for this period yet.</p>
      ) : (
        <dl className="grid max-w-[90ch] gap-x-6 gap-y-3 text-sm md:grid-cols-[9rem_minmax(0,1fr)]">
          {changed && (
            <>
              <dt className="font-medium text-text-2">What changed</dt>
              <dd className="text-[15px] leading-snug font-medium text-text">{changed}</dd>
            </>
          )}
          {matters && (
            <>
              <dt className="font-medium text-text-2">Why it matters</dt>
              <dd className="leading-relaxed text-text">{matters}</dd>
            </>
          )}
          <dt className="font-medium text-text-2">Needs attention</dt>
          <dd className="text-text">
            {attention.length ? (
              <ul className="flex list-disc flex-col gap-1 pl-5 marker:text-text-3">{attention.map((x, i) => <li key={i}>{x}</li>)}</ul>
            ) : (
              "Nothing needs attention right now."
            )}
          </dd>
        </dl>
      )}
      {evidence && s && (
        <Disclosure summary="Evidence and analysis" className="max-md:[&>button]:min-h-11">
          <div className="flex max-w-[85ch] flex-col gap-2 text-sm leading-relaxed text-text-2">
            {s.happened.trim() && <p><span className="font-medium text-text">{SUMMARY_TITLES.happened}: </span>{s.happened.trim()}</p>}
            {mattersRest && <p><span className="font-medium text-text">{SUMMARY_TITLES.meaning}: </span>{mattersRest}</p>}
            {analysis?.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
            {analysis?.channels.map((c) => <p key={c.label}><span className="font-medium text-text">{c.label}: </span>{c.text}</p>)}
            {source && <p className="text-xs text-text-3">{source}.</p>}
          </div>
        </Disclosure>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={`${reportHref}#report-summary`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline md:min-h-0">
          View full summary <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <ClientVisibilityToggle clientId={rep.client.id} section="executive" visible={rep.template.sections.executive} label="Performance Summary" />
        {tools}
      </div>
    </div>
  );
}
