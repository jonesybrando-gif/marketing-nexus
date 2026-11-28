import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { PacingForm } from "./pacing-form";

export const dynamic = "force-dynamic";

export default async function PacingRulesPage() {
  const user = await requireAdmin();
  const a = await prisma.agency.findUniqueOrThrow({
    where: { id: user.agencyId },
    select: { thresholdUnder: true, thresholdSlightlyUnder: true, thresholdSlightlyOver: true, thresholdOver: true },
  });
  return (
    <PacingForm
      values={{
        under: Number(a.thresholdUnder),
        slightlyUnder: Number(a.thresholdSlightlyUnder),
        slightlyOver: Number(a.thresholdSlightlyOver),
        over: Number(a.thresholdOver),
      }}
    />
  );
}
