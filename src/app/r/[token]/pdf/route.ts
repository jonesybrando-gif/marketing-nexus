import { NextResponse, type NextRequest } from "next/server";
import { loadClientReport } from "@/server/client-report";
import { buildClientReportPdf } from "@/server/pdf/client-report-pdf";
import { clientFacingSummary } from "@/server/exec-summary";
import { clientReportBrand } from "@/server/pdf/brand";
import { resolveShareToken, shareAccessGranted, shareCookieName } from "@/server/share-links";
import { slug } from "@/lib/csv";
import { clientNextStepLines } from "@/server/next-steps";
import { resolveReportView } from "@/lib/report-view";

export const maxDuration = 60;

/** Client-facing PDF for a shared link. Never includes internal recommendations. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await resolveShareToken(token);
  // A dead link goes to the branded "this link no longer works" page.
  if (!link) return NextResponse.redirect(new URL(`/r/${token}`, process.env.APP_URL || req.url));
  if (!shareAccessGranted(link, req.cookies.get(shareCookieName(link.id))?.value)) return NextResponse.redirect(new URL(`/r/${token}`, process.env.APP_URL || req.url));
  const report = await loadClientReport(link.clientId, { range: link.range ?? undefined, compare: link.compare ?? undefined });
  const pdf = await buildClientReportPdf(report, await clientReportBrand(link.client.agencyId, report.client), { internal: false, executiveSummary: await clientFacingSummary(report), clientNextSteps: await clientNextStepLines(report.client.id, report.client.timezone), view: resolveReportView(req.nextUrl.searchParams.get("view") ?? undefined, report.client.reportFirstView) });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${slug(report.client.name)}-report-${report.range.from}-to-${report.range.to}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
