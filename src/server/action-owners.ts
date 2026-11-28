import "server-only";
import { prisma } from "./db";
import type { ClientAccessFacts, SessionUser } from "@/lib/access";
import { eligibleOwners } from "@/lib/action-items";

/** Active agency staff (admins and account managers) who can own Action Center work. */
export async function agencyStaff(agencyId: string): Promise<(SessionUser & { name: string })[]> {
  const rows = await prisma.user.findMany({
    where: { agencyId, deactivatedAt: null, role: { in: ["AGENCY_ADMIN", "ACCOUNT_MANAGER"] } },
    select: { id: true, agencyId: true, role: true, clientId: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  return rows;
}

/** Access facts for clients, for checking who may own their work. */
export async function clientFacts(agencyId: string, clientIds: string[]): Promise<ClientAccessFacts[]> {
  const rows = await prisma.client.findMany({
    where: { agencyId, id: { in: clientIds }, archivedAt: null },
    select: { id: true, agencyId: true, primaryManagerId: true, assignments: { select: { userId: true } } },
  });
  return rows.map((c) => ({ id: c.id, agencyId: c.agencyId, primaryManagerId: c.primaryManagerId, assignedUserIds: c.assignments.map((a) => a.userId) }));
}

/**
 * True when `ownerId` is active staff in this person's agency who can see
 * every one of these clients. Null (no owner) is always allowed.
 */
export async function ownerAllowed(user: SessionUser, ownerId: string | null, clientIds: string[]): Promise<boolean> {
  if (!ownerId) return true;
  const [staff, facts] = await Promise.all([agencyStaff(user.agencyId), clientFacts(user.agencyId, clientIds)]);
  if (facts.length !== new Set(clientIds).size) return false;
  return eligibleOwners(staff, facts).some((u) => u.id === ownerId);
}
