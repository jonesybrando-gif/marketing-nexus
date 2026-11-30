import { redirect } from "next/navigation";
import { requireAgencyStaff } from "@/server/access";
import { overviewRedirect } from "@/lib/app-nav";

// The Action Center moved into Client Overview: alerts are ?view=issues, Suggested Improvements ?view=suggestions.
// Every old /insights link (status tabs, filters, ?view=opportunities) keeps working. Client logins go to their own report.
export default async function InsightsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAgencyStaff();
  redirect(overviewRedirect("/insights", await searchParams));
}
