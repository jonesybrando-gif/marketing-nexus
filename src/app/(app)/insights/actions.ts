"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireClientEdit } from "@/server/access";
import { ownerAllowed } from "@/server/action-owners";
import { parseDueDate } from "@/lib/action-items";
import { insightFingerprint } from "@/lib/next-steps";
import { isoToDate } from "@/lib/pacing/dates";

// Action Center: owner and due date for one AI opportunity. Stored on its
// InsightStatus row (created as "NEW" when the opportunity has no status yet),
// so they survive the recommendation being regenerated with the same title.

async function upsert(clientId: string, title: string, data: { ownerId?: string | null; dueAt?: Date | null }, userId: string) {
  const fingerprint = insightFingerprint(title);
  if (!fingerprint) throw new Error("Recommendation has no title");
  await prisma.insightStatus.upsert({
    where: { clientId_fingerprint: { clientId, fingerprint } },
    create: { clientId, fingerprint, title: title.trim().slice(0, 300), status: "NEW", updatedById: userId, ...data },
    update: data,
  });
  revalidatePath("/insights");
}

export async function setOpportunityOwner(clientId: string, title: string, ownerId: string | null): Promise<void> {
  const user = await requireClientEdit(clientId);
  if (!(await ownerAllowed(user, ownerId || null, [clientId]))) throw new Error("That person can't own work for this client.");
  await upsert(clientId, title, { ownerId: ownerId || null }, user.id);
}

export async function setOpportunityDue(clientId: string, title: string, due: string): Promise<void> {
  const user = await requireClientEdit(clientId);
  const parsed = parseDueDate(due);
  if (!parsed.ok) throw new Error("Enter a valid date.");
  await upsert(clientId, title, { dueAt: parsed.value ? isoToDate(parsed.value) : null }, user.id);
}
