import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { emailConfigured } from "@/server/email";
import { ROLE_LABEL } from "@/lib/team-policy";
import { relativeTime } from "@/lib/time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { EditUserForm, InviteForm, UserActions } from "./forms";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const admin = await requireAdmin();
  const [users, clients] = await Promise.all([
    prisma.user.findMany({
      where: { agencyId: admin.agencyId },
      include: {
        assignments: { select: { clientId: true } },
        client: { select: { name: true } },
        // Latest invite link, to show when a pending invitation expires.
        authTokens: { where: { type: "INVITE" }, orderBy: { createdAt: "desc" }, take: 1, select: { expiresAt: true, usedAt: true, createdAt: true } },
      },
      orderBy: [{ deactivatedAt: { sort: "asc", nulls: "first" } }, { role: "asc" }, { name: "asc" }],
    }),
    prisma.client.findMany({ where: { agencyId: admin.agencyId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const now = Date.now();
  // Pending = invited (no password yet), never signed in, and not deactivated.
  const isPending = (u: (typeof users)[number]) => !u.passwordHash && !u.lastLoginAt && !u.deactivatedAt;
  const pending = users.filter(isPending);
  const members = users.filter((u) => !isPending(u));

  const inviteStatus = (u: (typeof users)[number]) => {
    const t = u.authTokens[0];
    if (!t || t.usedAt) return { expired: true, text: "No working link. Resend to send a new one." };
    const hours = Math.round((t.expiresAt.getTime() - now) / 3_600_000);
    if (hours <= 0) return { expired: true, text: `Link expired ${relativeTime(t.expiresAt.toISOString()).toLowerCase()}` };
    return { expired: false, text: `Sent ${relativeTime(t.createdAt.toISOString()).toLowerCase()} · link expires in ${hours < 24 ? `${hours} h` : `${Math.round(hours / 24)} days`}` };
  };

  const row = (u: (typeof users)[number]) => {
    const invited = !u.passwordHash;
    const active = !u.deactivatedAt;
    const access =
      u.role === "AGENCY_ADMIN" ? "All clients" : u.role === "CLIENT_USER" ? (u.client?.name ?? "—") : u.assignments.length ? u.assignments.map((a) => clientName.get(a.clientId)).filter(Boolean).join(", ") : "No clients assigned";
    const inv = isPending(u) ? inviteStatus(u) : null;
    return (
      <details key={u.id} className="group px-5 py-3">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1">
          <div className="min-w-48 flex-1">
            <p className="font-medium">
              {u.name} {u.id === admin.id && <span className="text-xs font-normal text-text-3">(you)</span>}
            </p>
            <p className="text-xs text-text-3">{u.email}</p>
          </div>
          <span className="w-44 text-sm text-text-2">{ROLE_LABEL[u.role]}</span>
          <span className="min-w-48 flex-1 truncate text-sm text-text-2" title={access}>{access}</span>
          <span className={inv ? "w-56" : "w-36"}>
            {!active ? (
              <Badge variant="neutral">Deactivated</Badge>
            ) : inv ? (
              <span className="flex flex-col items-start gap-0.5">
                <Badge variant={inv.expired ? "critical" : "warning"}>{inv.expired ? "Invitation expired" : "Invitation pending"}</Badge>
                <span className="text-xs text-text-3">{inv.text}</span>
              </span>
            ) : invited ? (
              <Badge variant="warning">Invitation pending</Badge>
            ) : (
              <span className="text-xs text-text-3">Last sign-in {relativeTime(u.lastLoginAt?.toISOString() ?? null).toLowerCase()}</span>
            )}
          </span>
          <span className="text-xs text-text-3 group-open:hidden">{inv ? "Manage ▸" : "Edit ▸"}</span>
        </summary>
        <div className="mt-3 grid gap-4 rounded-lg bg-surface-2 p-4 lg:grid-cols-[2fr_1fr]">
          {active ? <EditUserForm user={{ id: u.id, role: u.role, clientId: u.clientId, assigned: u.assignments.map((a) => a.clientId) }} clients={clients} /> : <p className="text-sm text-text-2">Reactivate this user to change their access.</p>}
          <UserActions userId={u.id} active={active} invited={invited} cancelable={!!inv && u.id !== admin.id} isSelf={u.id === admin.id} />
        </div>
      </details>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Invite someone</CardTitle>
          <CardDescription>
            They get a link to set a password (valid 72 hours).
            {!emailConfigured() && " Email isn't set up, so you'll get the link to share."}
          </CardDescription>
        </CardHeader>
        <CardContent><InviteForm clients={clients} /></CardContent>
      </Card>

      {pending.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pending invitations ({pending.length})</CardTitle>
            <CardDescription>Open one to resend (the old link stops working), change access or cancel.</CardDescription>
          </CardHeader>
          <div className="divide-y divide-border border-t border-border">{pending.map(row)}</div>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            Team ({members.filter((u) => !u.deactivatedAt).length} active)
            <InfoTip label="Permissions" text="Administrators see every client and manage settings. Account managers see only their assigned clients. Client users get a read-only view of one client." />
          </CardTitle>
        </CardHeader>
        <div className="divide-y divide-border border-t border-border">{members.map(row)}</div>
      </Card>
    </div>
  );
}
