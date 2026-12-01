import "server-only";
import type { ClientReport } from "../client-report";
import type { ExecSummary } from "../exec-summary";
import { loadReportDocument, loadSharedDashboardSections } from "../report-document";
import { renderReportPdf } from "./report-layout";
import type { Brand } from "./primitives";
import type { ReportView } from "@/lib/report-view";

/**
 * The one way to make a client report PDF (download, shared link, scheduled and
 * send-now emails). It draws the same document the client sees on the page: the
 * saved Report layout in the chosen view, then the client-visible dashboards.
 */
export async function buildClientReportPdf(
  rep: ClientReport,
  brand: Brand,
  opts: { view: ReportView; internal: boolean; executiveSummary?: ExecSummary; clientNextSteps?: string[]; generatedAt?: Date; compress?: boolean },
): Promise<Buffer> {
  // The internal copy reads like the staff page (figures staff can see); every other copy like the client's.
  const document = await loadReportDocument(rep, { staff: opts.internal, view: opts.view });
  const extraSections = opts.view === "detailed" ? await loadSharedDashboardSections(rep, document.linked) : [];
  return renderReportPdf(rep, document, brand, { ...opts, extraSections });
}
