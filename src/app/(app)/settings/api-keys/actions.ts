"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { displayPrefix, generateApiKey, hashApiKey } from "@/server/api/keys";

export type ApiKeyState = { key?: string; name?: string; errors?: string[] } | undefined;

const EXPIRY_DAYS = { never: null, "90": 90, "365": 365 } as const;

const schema = z.object({
  name: z.string().trim().min(1, "Give the key a name, such as the dashboard it's for.").max(120, "Keep the name under 120 characters."),
  access: z.enum(["all", "selected"]),
  expiry: z.enum(["never", "90", "365"]),
});

/** Creates a read-only Data API key. The key is returned once and only its hash is stored. */
export async function createApiKey(_prev: ApiKeyState, form: FormData): Promise<ApiKeyState> {
  const admin = await requireAdmin();
  const parsed = schema.safeParse({ name: form.get("name"), access: form.get("access"), expiry: form.get("expiry") });
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => i.message) };
  const f = parsed.data;
  let clientIds: string[] = [];
  if (f.access === "selected") {
    const ids = [...new Set(form.getAll("clientIds").map(String).filter(Boolean))];
    if (!ids.length) return { errors: ["Choose at least one client, or give the key access to all clients."] };
    const found = await prisma.client.findMany({ where: { agencyId: admin.agencyId, id: { in: ids } }, select: { id: true } });
    if (found.length !== ids.length) return { errors: ["One of the chosen clients wasn't found. Reload the page and try again."] };
    clientIds = ids;
  }
  const days = EXPIRY_DAYS[f.expiry];
  const key = generateApiKey();
  await prisma.apiKey.create({
    data: {
      agencyId: admin.agencyId,
      name: f.name,
      prefix: displayPrefix(key),
      keyHash: hashApiKey(key),
      clientIds,
      createdById: admin.id,
      expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null,
    },
  });
  revalidatePath("/settings/api-keys");
  return { key, name: f.name };
}

/** Revokes a key at once. It stays listed, greyed out, so it's clear what was turned off. */
export async function revokeApiKey(keyId: string): Promise<void> {
  const admin = await requireAdmin();
  await prisma.apiKey.updateMany({ where: { id: keyId, agencyId: admin.agencyId, revokedAt: null }, data: { revokedAt: new Date() } });
  revalidatePath("/settings/api-keys");
}
