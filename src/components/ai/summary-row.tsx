import Link from "next/link";
import { FileText } from "lucide-react";
import type { ClientReport } from "@/server/client-report";
import { getExecutiveSummary } from "@/server/exec-summary";
import { ClientVisibilityToggle } from "@/components/reports/visibility-toggle";

/**
 * The executive summary in one row: its headline, the "shown to client"
 * switch and a link to the full summary on the Report tab, where it is read,
 * edited and approved. Never asks the AI to write one (the Report tab does).
 */
export async function SummaryRow({ rep, reportHref }: { rep: ClientReport; reportHref: string }) {
  const s = await getExecutiveSummary(rep, { generate: false }).catch(() => null);
  const headline = s?.takeaway.trim() || s?.happened.trim() || "";
  const source = !s ? null : s.source === "ai" ? (s.edited ? "Written by AI, edited by your team" : "Written by AI") : s.source === "edited" ? "Written by your team" : "Worked out automatically";
  return (
    <section aria-labelledby="exec-row-heading" className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2/60 px-4 py-3 md:flex-row md:items-center md:gap-4">
      <div className="min-w-0 flex-1">
        <h3 id="exec-row-heading" className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-text-3 uppercase">
          <FileText className="h-3.5 w-3.5" aria-hidden /> Performance Summary{source && <span className="font-normal tracking-normal normal-case"> · {source}</span>}
        </h3>
        <p className="mt-0.5 line-clamp-2 text-sm font-medium text-text">{headline || "No summary for this period yet."}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <ClientVisibilityToggle clientId={rep.client.id} section="executive" visible={rep.template.sections.executive} label="Performance Summary" />
        <Link href={reportHref} className="text-sm font-medium text-brand-text hover:underline">Open on Report →</Link>
      </div>
    </section>
  );
}
