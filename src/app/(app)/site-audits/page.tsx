import Link from "next/link";
import { prisma } from "@/server/db";
import { requireAgencyStaff, visibleClientsWhere } from "@/server/access";
import { agencyAuditList } from "@/server/site-audit/queries";
import { monthSpend } from "@/server/site-audit/jobs";
import { Card, CardContent } from "@/components/ui/card";
import { AuditList } from "./audit-list";
import { PageHeader } from "@/components/ui/page-header";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site Audits" };

/** Every client's website health, worst first, so the sites that need work stand out. */
export default async function SiteAuditsPage() {
  const user = await requireAgencyStaff();
  const where = visibleClientsWhere(user);
  const [rows, agency, spent, unset] = await Promise.all([
    agencyAuditList(where),
    prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { siteAuditMonthlyCapUsd: true } }),
    monthSpend(user.agencyId),
    prisma.client.findMany({ where: { ...where, archivedAt: null, siteAuditConfig: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <PageHeader
        className="mb-0"
        title="Site Audits"
        meta={
          <>
            <span>Lowest scores first</span>
            <span>This month: <span className="font-semibold tabular text-text-2">${spent.toFixed(2)}</span> of ${agency.siteAuditMonthlyCapUsd.toFixed(2)} cap{user.role === "AGENCY_ADMIN" && <> · <Link href="/integrations" className="text-brand-text hover:underline">change</Link></>}</span>
            <InfoTip label="About site audits" text="Technical SEO health of each client's website from scheduled DataForSEO crawls. Each audit flags broken pages, slow pages and missing tags. Crawls count toward the monthly cap." />
          </>
        }
      />
      {rows.length ? (
        <AuditList rows={rows} />
      ) : (
        <Card><CardContent className="py-6 text-sm text-text-2">No client has a site audit yet. Set one up from a client below.</CardContent></Card>
      )}
      {unset.length > 0 && (
        <Disclosure variant="card" headingLevel={2} summary={`${unset.length} client${unset.length === 1 ? "" : "s"} without an audit`} hint="Set up" defaultOpen={rows.length === 0}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {unset.map((c) => (
              <li key={c.id}>
                <Link href={`/clients/${c.id}?tab=audit`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:border-text-3/50 hover:bg-surface-2">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="shrink-0 text-xs font-medium text-brand-text">Set up →</span>
                </Link>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}
