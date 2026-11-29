"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAdmin, requireAgencyStaff } from "@/server/access";
import { writeBriefing, type BriefingView } from "@/server/briefing";
import { AiError } from "@/server/ai/assistant";

/** Hides the setup checklist on Clients and the agency overview for everyone in the agency. */
export async function dismissSetupChecklist(): Promise<void> {
  const admin = await requireAdmin();
  await prisma.agency.update({ where: { id: admin.agencyId }, data: { setupChecklistDismissedAt: new Date() } });
  revalidatePath("/dashboard");
  revalidatePath("/clients");
}

export type BriefState = { briefing?: BriefingView; error?: string } | undefined;

/** Home's "Brief me": one AI call, only when the person clicks. */
export async function briefMeAction(): Promise<BriefState> {
  const user = await requireAgencyStaff();
  try {
    return { briefing: await writeBriefing(user) };
  } catch (e) {
    if (e instanceof AiError) {
      if (e.detail) console.error("[briefing] AI unavailable:", e.detail);
      return { error: e.message };
    }
    console.error("[briefing] failed", e);
    return { error: "Couldn't write the briefing. Try again in a minute." };
  }
}
