"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { validateThresholds } from "@/lib/pacing/status";
import { logoUrlSchema } from "@/lib/logo";

export type SettingsState = { ok?: string; errors?: string[] } | undefined;

const brandingSchema = z.object({
  name: z.string().trim().min(1, "Enter your agency name").max(120),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Brand color must be a hex color like #4f46e5"),
  // An https URL, or an uploaded image stored inline (resized in the browser to 256 px).
  logoUrl: logoUrlSchema,
  reportHeader: z.string().max(500).optional(),
  reportFooter: z.string().max(500).optional(),
});

/** Saves the white-label branding only. Pacing thresholds are saved separately. */
export async function saveBranding(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireAdmin();
  const parsed = brandingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => i.message) };
  const f = parsed.data;
  await prisma.agency.update({
    where: { id: user.agencyId },
    data: {
      name: f.name,
      brandColor: f.brandColor,
      logoUrl: f.logoUrl || null,
      reportHeader: f.reportHeader || null,
      reportFooter: f.reportFooter || null,
    },
  });
  revalidatePath("/", "layout");
  return { ok: "Branding saved." };
}

const num = z.coerce.number({ message: "Thresholds must be numbers" }).finite();
const pacingSchema = z.object({ under: num, slightlyUnder: num, slightlyOver: num, over: num });

/** Saves the agency-wide pacing thresholds only. */
export async function savePacingRules(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireAdmin();
  const parsed = pacingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const f = parsed.data;
  try {
    validateThresholds(f);
  } catch {
    return {
      errors: [
        f.under < 0 || f.slightlyUnder < 0 || f.slightlyOver < 0 || f.over < 0
          ? "Thresholds can't be negative."
          : "Each threshold must be at or above the one before it, and the on-target band must include 100% (slightly under at most 100, on target up to at least 100).",
      ],
    };
  }
  await prisma.agency.update({
    where: { id: user.agencyId },
    data: {
      thresholdUnder: f.under,
      thresholdSlightlyUnder: f.slightlyUnder,
      thresholdSlightlyOver: f.slightlyOver,
      thresholdOver: f.over,
    },
  });
  revalidatePath("/", "layout");
  return { ok: "Pacing rules saved." };
}
