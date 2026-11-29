import { prisma } from "@/server/db";
import { requireUser } from "@/server/auth";
import { ROLE_LABEL } from "@/lib/team-policy";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordForm, ProfileForm } from "./forms";
import { PageHeader } from "@/components/ui/page-header";
import { SettingsFrame } from "../settings/tabs";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const me = await requireUser();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  const staff = u.role !== "CLIENT_USER";
  const cards = (
    <>
      <Card>
        <CardHeader><CardTitle>Profile{staff ? " and notifications" : ""}</CardTitle></CardHeader>
        <CardContent><ProfileForm name={u.name} staff={staff} emailAlerts={u.emailAlerts} dailySummary={u.dailySummary} /></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>Changing it signs you out everywhere else.</CardDescription>
        </CardHeader>
        <CardContent><PasswordForm email={u.email} /></CardContent>
      </Card>
    </>
  );
  // Administrators reach this as Settings › Workspace › My account, so it keeps the Settings navigation.
  if (u.role === "AGENCY_ADMIN") {
    return (
      <SettingsFrame>
        <div className="flex max-w-[800px] flex-col gap-5">
          <div>
            <h2 className="type-section-title text-text">My account</h2>
            <p className="type-small text-text-3">{u.email} · {ROLE_LABEL[u.role]}</p>
          </div>
          {cards}
        </div>
      </SettingsFrame>
    );
  }
  return (
    <div className="mx-auto flex max-w-[800px] flex-col gap-6">
      <PageHeader title="Your account" meta={`${u.email} · ${ROLE_LABEL[u.role]}`} className="mb-0" />
      {cards}
    </div>
  );
}
