import "server-only";
import { prisma } from "../db";

export const CONNECTION_LABEL_MAX = 80;

export class RenameConnectionError extends Error {}

/** Renames one platform login. Only the name shown in the app changes; tokens and linked accounts are untouched. */
export async function renamePlatformConnection(agencyId: string, connectionId: string, rawLabel: string): Promise<string> {
  const label = rawLabel.trim().replace(/\s+/g, " ");
  if (!label) throw new RenameConnectionError("Enter a name.");
  if (label.length > CONNECTION_LABEL_MAX) throw new RenameConnectionError(`Keep the name under ${CONNECTION_LABEL_MAX + 1} characters.`);
  const { count } = await prisma.platformConnection.updateMany({ where: { id: connectionId, agencyId }, data: { label } });
  if (count === 0) throw new RenameConnectionError("Connection not found.");
  return label;
}
