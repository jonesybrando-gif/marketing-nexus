import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { appUrl } from "@/server/email";
import { relativeTime } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CreateApiKeyForm, RevokeApiKeyButton } from "./forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "API keys" };

const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

export default async function ApiKeysPage() {
  const admin = await requireAdmin();
  const [keys, clients] = await Promise.all([
    prisma.apiKey.findMany({ where: { agencyId: admin.agencyId }, orderBy: [{ revokedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }] }),
    prisma.client.findMany({ where: { agencyId: admin.agencyId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const now = new Date();
  const baseUrl = appUrl("").replace(/\/$/, "");

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Create an API key</CardTitle>
          <CardDescription>
            Keys let your own dashboards and tools read Marketing Nexus data through the read-only Data API (ad performance, pacing, GA4, Search Console, rankings). A key can never change anything.
            Make one key per dashboard and limit it to that client, so each can be revoked on its own.
          </CardDescription>
        </CardHeader>
        <CardContent><CreateApiKeyForm clients={clients} baseUrl={baseUrl} /></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>API keys ({keys.filter((k) => !k.revokedAt && !(k.expiresAt && k.expiresAt <= now)).length} active)</CardTitle>
          <CardDescription>Base URL: <code className="text-xs">{baseUrl}/api/v1</code>. Send the key as <code className="text-xs">Authorization: Bearer &lt;key&gt;</code>.</CardDescription>
        </CardHeader>
        {keys.length === 0 ? (
          <CardContent><p className="text-sm text-text-2">No keys yet.</p></CardContent>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {keys.map((k) => {
              const expired = !!k.expiresAt && k.expiresAt <= now;
              const off = !!k.revokedAt || expired;
              const access = k.clientIds.length ? k.clientIds.map((id) => clientName.get(id) ?? "Removed client").join(", ") : "All clients";
              return (
                <li key={k.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 ${off ? "opacity-60" : ""}`}>
                  <div className="min-w-40 flex-1">
                    <p className="font-medium">{k.name}</p>
                    <p className="font-mono text-xs text-text-3">{k.prefix}…</p>
                  </div>
                  <span className="min-w-32 flex-1 truncate text-sm text-text-2" title={access}>{access}</span>
                  <span className="w-40 text-xs text-text-3">
                    Created {fmtDate(k.createdAt)}
                    <br />
                    {k.lastUsedAt ? `Last used ${relativeTime(k.lastUsedAt.toISOString()).toLowerCase()}` : "Never used"}
                  </span>
                  <span className="w-28">
                    {k.revokedAt ? (
                      <Badge variant="neutral">Revoked</Badge>
                    ) : expired ? (
                      <Badge variant="neutral">Expired</Badge>
                    ) : k.expiresAt ? (
                      <span className="text-xs text-text-3">Expires {fmtDate(k.expiresAt)}</span>
                    ) : (
                      <Badge variant="good">Active</Badge>
                    )}
                  </span>
                  <span className="ml-auto w-20 shrink-0 text-right">{!off && <RevokeApiKeyButton keyId={k.id} name={k.name} />}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
