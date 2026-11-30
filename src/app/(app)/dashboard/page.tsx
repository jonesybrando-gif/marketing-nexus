import { redirect } from "next/navigation";
import { requireAgencyStaff } from "@/server/access";

/**
 * Home is part of Client Overview (/clients) now: the daily briefing is in a
 * drawer there, the month's figures under "This month". Client logins are sent
 * to their own report by requireAgencyStaff, exactly as before.
 */
export default async function DashboardRedirect({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAgencyStaff();
  const { status } = await searchParams;
  // The full pacing table is Budgets; old links with a status filter still land on it.
  redirect(status ? "/budget-pacing" : "/clients");
}
