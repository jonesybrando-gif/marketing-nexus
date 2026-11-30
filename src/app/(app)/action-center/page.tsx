import { redirect } from "next/navigation";
import { requireAgencyStaff } from "@/server/access";
import { overviewRedirect } from "@/lib/app-nav";

// The Action Center is now Client Overview's Issues and Suggestions views (/clients?view=…).
// Old links, emails and Slack posts keep working with their filters. Client logins go to their own report.
export default async function ActionCenterRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAgencyStaff();
  redirect(overviewRedirect("/action-center", await searchParams));
}
