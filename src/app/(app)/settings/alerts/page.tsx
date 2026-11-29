import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { emailConfigured } from "@/server/email";
import { resolveAlertSettings } from "@/lib/alerts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertSettingsForm, SlackForm } from "./form";
import { removeSlackWebhook } from "./actions";
import { ActionButton } from "@/components/action-button";
import { InfoTip } from "@/components/ui/info-tip";

export const dynamic = "force-dynamic";

export default async function AlertSettingsPage() {
  const admin = await requireAdmin();
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: admin.agencyId }, select: { alertSettings: true, defaultTimezone: true, slackWebhookEnc: true } });
  return (
    <>
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          Alerts
          <InfoTip label="Who gets alerts" text={`Alerts go to administrators and each client's assigned managers, in the app and by email for anyone with email alerts on (My account). Daily summaries go out on weekdays from 7:00 (${agency.defaultTimezone}).`} />
        </CardTitle>
        <CardDescription>
          When to flag spending and data problems.
          {!emailConfigured() && " Email isn't set up yet, so alert emails are only recorded in Email history."}
        </CardDescription>
      </CardHeader>
      <CardContent><AlertSettingsForm s={resolveAlertSettings(agency.alertSettings)} /></CardContent>
    </Card>
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Slack</CardTitle>
            <CardDescription>{agency.slackWebhookEnc ? "Connected: new alerts are posted to your channel." : "Also post new alerts to a Slack channel."}</CardDescription>
          </div>
          {agency.slackWebhookEnc && <ActionButton action={removeSlackWebhook} label="Disconnect Slack" confirm="Stop posting alerts to Slack?" />}
        </div>
      </CardHeader>
      <CardContent><SlackForm replacing={!!agency.slackWebhookEnc} /></CardContent>
    </Card>
    </>
  );
}
