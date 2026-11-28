import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { BrandingForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireAdmin();
  const a = await prisma.agency.findUniqueOrThrow({
    where: { id: user.agencyId },
    select: { name: true, brandColor: true, logoUrl: true, reportHeader: true, reportFooter: true },
  });
  return (
    <div className="flex w-full flex-col gap-5">
      <BrandingForm
        values={{
          name: a.name,
          brandColor: a.brandColor,
          logoUrl: a.logoUrl ?? "",
          reportHeader: a.reportHeader ?? "",
          reportFooter: a.reportFooter ?? "",
        }}
      />
    </div>
  );
}
