import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { getExecutiveSummary } from "@/server/exec-summary";
import { SUMMARY_APPROVAL_LABEL, splitFirstSentence, summaryApprovalState } from "@/lib/exec-summary";
import { ClientVisibilityToggle } from "@/components/reports/visibility-toggle";
import { StatusLabel } from "@/components/ui/status-label";

/**
 * The executive summary, briefly: its headline and the first sentence of
 * What this means, whether clients get it, the "shown to client" switch and
 * a link to the full summary on the Report tab, where it is read, edited and
 * approved. Never asks the AI to write one (the Report tab does).
 */
export async function SummaryRow({ rep, reportHref }: { rep: ClientReport; reportHref: string }) {
  const s = await getExecutiveSummary(rep, { generate: false }).catch(() => null);
  const headline = s?.takeaway.trim() || s?.happened.trim() || "";
  const meaning = s?.meaning.trim() ? splitFirstSentence(s.meaning)[0] : "";
  const source = !s ? null : s.source === "ai" ? (s.edited ? "Written by AI, edited by your team" : "Written by AI") : s.source === "edited" ? "Written by your team" : "Worked out automatically";
  const state = s ? summaryApprovalState({ source: s.source, approved: s.approved, pending: s.pending, insightId: s.insightId }) : null;
  return (
    <section aria-labelledby="exec-row-heading" className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2/60 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 id="exec-row-heading" className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-text-3 uppercase">
          <FileText className="h-3.5 w-3.5" aria-hidden /> Performance Summary{source && <span className="font-normal tracking-normal normal-case"> · {source}</span>}
        </h4>
        {state && state !== "automatic" && <StatusLabel tone={state === "approved" ? "ok" : state === "draft" ? "warning" : "info"} variant="soft">{SUMMARY_APPROVAL_LABEL[state]}</StatusLabel>}
      </div>
      <div className="flex max-w-[90ch] flex-col gap-1">
        <p className="text-[15px] font-semibold text-text">{headline || "No summary for this period yet."}</p>
        {meaning && <p className="text-sm text-text-2">{meaning}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`${reportHref}#report-summary`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline md:min-h-0">
          View full summary <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <ClientVisibilityToggle clientId={rep.client.id} section="executive" visible={rep.template.sections.executive} label="Performance Summary" />
      </div>
    </section>
  );
}
