import { redirect } from "next/navigation";
import { requireAgencyStaff } from "@/server/access";
import { overviewRedirect } from "@/lib/app-nav";

// Alerts are Client Overview's Issues view (/clients?view=issues). Old links (emails, Slack, bookmarks) keep working.
export default async function AlertsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAgencyStaff();
  redirect(overviewRedirect("/alerts", await searchParams));
}
