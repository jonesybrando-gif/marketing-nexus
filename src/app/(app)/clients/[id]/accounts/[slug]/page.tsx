import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { getAdapter, platformForSlug } from "@/server/integrations/registry";
import { withAccessToken } from "@/server/integrations/tokens";
import { IntegrationError } from "@/server/integrations/errors";
import type { RemoteAccount } from "@/server/integrations/types";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AccountChoice, type PickRow } from "../forms";
import { safeClientReturn } from "@/lib/client-tabs";

export const dynamic = "force-dynamic";

/** Choose which of a login's ad accounts belongs to this client. */
export default async function PickClientAccountPage({ params, searchParams }: { params: Promise<{ id: string; slug: string }>; searchParams: Promise<{ connection?: string; back?: string }> }) {
  const { id, slug } = await params;
  const { connection: connectionId, back: askedBack } = await searchParams;
  // Started from one of this client's tabs: linking returns there.
  const back = safeClientReturn(askedBack, id);
  const platform = platformForSlug(slug);
  if (!platform || !connectionId) notFound();
  const user = await requireAdmin();
  const [client, connection] = await Promise.all([
    prisma.client.findFirst({ where: { id, agencyId: user.agencyId }, select: { id: true, name: true } }),
    prisma.platformConnection.findFirst({ where: { id: connectionId, agencyId: user.agencyId, platform, status: { not: "DISCONNECTED" } } }),
  ]);
  if (!client || !connection) notFound();
  const adapter = getAdapter(platform, connection.identityProvider);

  let remote: RemoteAccount[] = [];
  let error: string | null = null;
  try {
    remote = (await withAccessToken(connection.id, adapter, (t) => adapter.listAccounts(t))).filter((a) => !a.isManager);
  } catch (e) {
    error = e instanceof IntegrationError ? e.message : `Could not load accounts from ${PLATFORM_LABEL[platform]}.`;
  }
  const live = await prisma.adAccount.findMany({
    where: { platform: { in: adapter.linkablePlatforms }, isDemo: false, status: { not: "DISCONNECTED" }, client: { agencyId: user.agencyId } },
    select: { platform: true, externalId: true, name: true, clientId: true, client: { select: { name: true } } },
  });
  const rows: PickRow[] = remote.map((a) => {
    const here = live.filter((l) => l.externalId === a.externalId);
    const others = [...new Set(here.filter((l) => l.clientId !== id).map((l) => l.client.name))];
    return {
      externalId: a.externalId,
      display: a.displayId ?? a.externalId,
      name: a.name,
      currency: a.currency,
      timezone: a.timezone || "—",
      isTestAccount: !!a.isTestAccount,
      statusNote: a.statusNote ?? null,
      linkedElsewhere: others.length ? others.join(", ") : null,
      current: here.some((l) => l.clientId === id),
    };
  });
  const tracked = live.filter((l) => l.clientId === id && l.platform === platform).map((l) => ({ externalId: l.externalId, name: l.name }));
  const hasLsa = live.some((l) => l.clientId === id && l.platform === "GOOGLE_LSA");

  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-6">
      <div>
        <Link href={back ?? `/clients/${id}/accounts`} className="inline-flex items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" /> {client.name}{back ? "" : " · Ad accounts"}</Link>
        <h1 className="mt-1 type-page-title">Choose {client.name}&apos;s {PLATFORM_LABEL[platform]} account</h1>
        <p className="text-sm text-text-2">Accounts available to {connection.label}.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{error ? "Couldn't load accounts" : `${rows.length} account${rows.length === 1 ? "" : "s"}`}</CardTitle>
          {!error && rows.length === 0 && <CardDescription>This login has no advertising accounts. Try connecting with a different login.</CardDescription>}
        </CardHeader>
        <CardContent>
          {error ? <p className="text-sm text-critical-ink" role="alert">{error}</p> : rows.length > 0 && <AccountChoice clientId={id} connectionId={connection.id} rows={rows} google={platform === "GOOGLE_ADS"} defaultLsa={hasLsa} tracked={tracked} back={back} />}
        </CardContent>
      </Card>
    </div>
  );
}
