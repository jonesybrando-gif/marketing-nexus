import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { userCanViewClient } from "@/server/access";
import { loadClientReport } from "@/server/client-report";
import { buildClientReportPdf } from "@/server/pdf/client-report-pdf";
import { clientFacingSummary, getExecutiveSummary } from "@/server/exec-summary";
import { agencyBrand, clientReportBrand } from "@/server/pdf/brand";
import { slug } from "@/lib/csv";
import { clientNextStepLines } from "@/server/next-steps";
import { resolveReportView } from "@/lib/report-view";

export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!(await userCanViewClient(user, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = Object.fromEntries(req.nextUrl.searchParams);
  const report = await loadClientReport(id, q);
  // Internal recommendations only for agency staff who ask for them.
  const internal = user.role !== "CLIENT_USER" && q.internal === "1";
  // The client's copy carries the client's logo and name; the internal copy stays agency-branded.
  const brand = internal ? await agencyBrand(user.agencyId) : await clientReportBrand(user.agencyId, report.client);
  // The view on screen (?view=), else the client's first view: the PDF is what the page shows, in both copies.
  const pdf = await buildClientReportPdf(report, brand, { internal, executiveSummary: internal ? await getExecutiveSummary(report, { generate: true }) : await clientFacingSummary(report), clientNextSteps: internal ? undefined : await clientNextStepLines(report.client.id, report.client.timezone), view: resolveReportView(q.view, report.client.reportFirstView) });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${slug(report.client.name)}-report-${report.range.from}-to-${report.range.to}${internal ? "-internal" : ""}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
