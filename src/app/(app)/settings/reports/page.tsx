import Link from "next/link";
import { requireAdmin } from "@/server/access";
import { listAgencySchedules } from "@/server/scheduled-reports";
import { describeSchedule } from "@/lib/report-schedule";
import { PRESET_LABEL } from "@/lib/date-ranges";
import { relativeTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getAgencyTemplate } from "@/server/report-templates";
import { saveAgencyTemplateAction } from "@/server/report-template-actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TemplateForm } from "@/components/reports/template-form";
import { aiConfigured } from "@/server/ai/assistant";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export default async function ReportSettingsPage() {
  const admin = await requireAdmin();
  const [template, schedules] = await Promise.all([getAgencyTemplate(admin.agencyId), listAgencySchedules(admin.agencyId)]);
  return (
    <>
    <Card>
      <CardHeader>
        <CardTitle>Report schedules</CardTitle>
        <CardDescription>Set one up from a client&apos;s Share › Schedule reports.</CardDescription>
      </CardHeader>
      {schedules.length === 0 ? (
        <CardContent><EmptyState kind="not-configured" size="sm" message="No automatic reports yet." /></CardContent>
      ) : (
        <Table>
          <THead>
            <tr><TH className="pl-5">Client</TH><TH>Schedule</TH><TH>Covers</TH><TH>Recipients</TH><TH className="pr-5">Last sent</TH></tr>
          </THead>
          <TBody>
            {schedules.map(({ client, schedule, range }) => (
              <TR key={client.id}>
                <TD className="pl-5"><Link href={`/clients/${client.id}/share#schedule`} className="font-medium hover:underline">{client.name}</Link></TD>
                <TD>{schedule.enabled ? describeSchedule({ frequency: schedule.frequency === "weekly" ? "weekly" : "monthly", dayOfMonth: schedule.dayOfMonth, dayOfWeek: schedule.dayOfWeek }) : <Badge variant="neutral">Paused</Badge>}</TD>
                <TD>{PRESET_LABEL[range]}</TD>
                <TD className="max-w-72 truncate text-text-2" title={schedule.recipients.join(", ")}>{schedule.recipients.join(", ")}</TD>
                <TD className="pr-5 text-text-2">{schedule.lastSentAt ? relativeTime(schedule.lastSentAt.toISOString()) : "Not yet"}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <div className="h-3" />
    </Card>
    <Disclosure variant="card" headingLevel={2} summary="Default report layout" hint="Used unless a client has its own">
      <p className="mb-4 text-xs text-text-3">Branding comes from Agency branding. To give one client its own layout, open the client and choose “Customize report”.</p>
      <TemplateForm template={template} action={saveAgencyTemplateAction} submitLabel="Save default layout" aiOn={aiConfigured()} admin />
    </Disclosure>
    </>
  );
}
