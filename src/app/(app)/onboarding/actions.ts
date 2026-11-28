"use server";

import { after } from "next/server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Platform } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { getAdapter } from "@/server/integrations/registry";
import { withAccessToken } from "@/server/integrations/tokens";
import { IntegrationError } from "@/server/integrations/errors";
import { linkAccountToClient } from "@/server/client-accounts";
import { syncAccount } from "@/server/sync/sync-account";
import { BUDGET_SKIP_COOKIE } from "@/server/onboarding";
import { clientNameFromAccount } from "@/lib/onboarding";
import { monthBounds, todayInTimeZone } from "@/lib/pacing/dates";
import { createBudget } from "../clients/[id]/budgets/actions";

export type OnboardingFormState = { error?: string } | undefined;

const validTimeZone = (tz: string | null | undefined): tz is string => {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/**
 * Step 2: create the first client from an ad account (or link it to a client
 * that has none yet) and start the history import, the same way the client
 * "Ad accounts" page does.
 */
export async function createClientFromAccountAction(_prev: OnboardingFormState, form: FormData): Promise<OnboardingFormState> {
  const user = await requireAdmin();
  const connectionId = String(form.get("connection") ?? "");
  const externalId = String(form.get("account") ?? "");
  const target = String(form.get("target") ?? "new");
  const name = clientNameFromAccount(String(form.get("name") ?? ""));
  if (!connectionId || !externalId) return { error: "Choose an ad account." };
  if (target === "new" && !name) return { error: "Enter a client name." };

  const connection = await prisma.platformConnection.findFirst({ where: { id: connectionId, agencyId: user.agencyId, status: "ACTIVE" } });
  if (!connection) return { error: "That login is no longer connected. Connect it again." };
  const adapter = getAdapter(connection.platform);
  let remote;
  try {
    // Re-list so only accounts this login can actually reach are accepted.
    remote = (await withAccessToken(connection.id, adapter, (t) => adapter.listAccounts(t))).find((a) => a.externalId === externalId && !a.isManager);
  } catch (e) {
    return { error: e instanceof IntegrationError ? e.message : "Couldn't load accounts from the platform." };
  }
  if (!remote) return { error: "That account isn't available to this login any more." };

  const platforms: Platform[] =
    connection.platform === "GOOGLE_ADS"
      ? [...(form.get("ads") === "on" ? (["GOOGLE_ADS"] as const) : []), ...(form.get("lsa") === "on" ? (["GOOGLE_LSA"] as const) : [])]
      : [connection.platform];
  if (platforms.length === 0) return { error: "Choose Google Ads, Local Services Ads, or both." };

  let clientId: string;
  let created = false;
  if (target !== "new") {
    const existing = await prisma.client.findFirst({ where: { id: target, agencyId: user.agencyId, archivedAt: null }, select: { id: true } });
    if (!existing) return { error: "That client no longer exists." };
    clientId = existing.id;
  } else {
    const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { defaultTimezone: true } });
    const client = await prisma.client.create({
      data: {
        agencyId: user.agencyId,
        name,
        // Report in the account's own time zone and currency, so the numbers match the platform.
        timezone: validTimeZone(remote.timezone) ? remote.timezone : agency.defaultTimezone,
        currency: /^[A-Z]{3}$/.test(remote.currency) ? remote.currency : "USD",
      },
    });
    clientId = client.id;
    created = true;
  }

  const result = await linkAccountToClient({ agencyId: user.agencyId, clientId, connectionId: connection.id, remote, platforms });
  if (!result.ok) {
    if (created) await prisma.client.delete({ where: { id: clientId } });
    return { error: result.error };
  }
  // Import history after the response is sent; the sync step shows its progress.
  after(async () => {
    for (const id of result.accountIds) await syncAccount(id, "scheduled");
  });
  revalidatePath("/clients");
  revalidatePath("/dashboard");
  redirect("/onboarding");
}

/** Step 3: a monthly budget for this month that repeats, through the regular budget action and its checks. */
export async function saveFirstBudgetAction(clientId: string, _prev: OnboardingFormState, form: FormData): Promise<OnboardingFormState> {
  const user = await requireAdmin();
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: user.agencyId }, select: { timezone: true } });
  if (!client) return { error: "That client no longer exists." };
  const amount = String(form.get("amount") ?? "").trim();
  if (!amount) return { error: "Enter a monthly budget, or skip for now." };
  const month = monthBounds(todayInTimeZone(client.timezone));
  const fd = new FormData();
  fd.set("scope", "CLIENT");
  fd.set("periodStart", month.start);
  fd.set("periodEnd", month.end);
  fd.set("amount", amount);
  fd.set("distribution", "EVEN");
  fd.set("forecastModel", "STRAIGHT_LINE");
  fd.set("repeatsMonthly", "on");
  const r = await createBudget(clientId, undefined, fd);
  if (r?.errors?.length) return { error: r.errors.join(" ") };
  (await cookies()).delete(BUDGET_SKIP_COOKIE);
  redirect("/onboarding");
}

/** "Skip for now": remembered in this browser; the budget step comes back on the checklist. */
export async function skipFirstBudgetAction(clientId: string): Promise<void> {
  await requireAdmin();
  (await cookies()).set(BUDGET_SKIP_COOKIE, clientId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86_400 });
  redirect("/onboarding");
}
