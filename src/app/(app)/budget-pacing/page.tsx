import { Suspense } from "react";
import { prisma } from "@/server/db";
import { requireAgencyStaff } from "@/server/access";
import { resolveMonth } from "@/server/budget-pacing";
import { todayInTimeZone } from "@/lib/pacing/dates";
import { PageSkeleton } from "@/components/ui/skeleton";
import { BudgetRolloverBanner } from "@/components/dashboard/budget-rollover-banner";
import { BudgetsView, monthLabel } from "../clients/budgets-view";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Budgets" };

/** Budgets (formerly Budget Pacing): one row per client and platform for a month (was Clients › Budgets). */
export default async function BudgetPacingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAgencyStaff();
  const sp = await searchParams;
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } });
  const today = todayInTimeZone(agency.defaultTimezone);
  const month = resolveMonth(sp.month, today);
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader title="Budgets" meta={monthLabel(month.key)} className="mb-0" />
      <Suspense fallback={null}>
        <BudgetRolloverBanner user={user} />
      </Suspense>
      <Suspense key={month.key} fallback={<PageSkeleton tiles={0} cards={1} />}>
        <BudgetsView user={user} month={month} currentKey={today.slice(0, 7)} />
      </Suspense>
    </div>
  );
}
