// Summary or Detailed: the two presentations of the same client report.
// The client's saved first view (Client.reportFirstView) decides what client
// logins, shared links, the staff "preview as client" and the PDF open on;
// ?view= switches for one visit. Nothing about the saved layout changes.

export type ReportView = "summary" | "detailed";
export const REPORT_VIEWS: ReportView[] = ["summary", "detailed"];
export const REPORT_VIEW_LABEL: Record<ReportView, string> = { summary: "Summary", detailed: "Detailed" };

export const isReportView = (v: unknown): v is ReportView => v === "summary" || v === "detailed";

/** The saved setting, read safely: anything unexpected is the full report (today's behaviour). */
export const firstView = (saved: string | null | undefined): ReportView => (saved === "summary" ? "summary" : "detailed");

/** The view on screen: ?view= when it's valid, else the client's first view. */
export const resolveReportView = (asked: string | undefined, saved: string | null | undefined): ReportView => (isReportView(asked) ? asked : firstView(saved));
