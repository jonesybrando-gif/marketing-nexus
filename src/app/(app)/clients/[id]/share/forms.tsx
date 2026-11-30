"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Copy, Link2, Send, UserPlus } from "lucide-react";
import { createShareLinkAction, saveScheduleAction, sendScheduleNowAction } from "./actions";
import { inviteUser } from "@/app/(app)/settings/team/actions";
import { PRESET_LABEL } from "@/lib/date-ranges";
import { SCHEDULE_RANGES, WEEKDAYS, type ScheduleFrequency, type ScheduleRange } from "@/lib/report-schedule";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { ConfirmForm, useConfirm, useConfirmedSubmit, type ConfirmOptions } from "@/components/ui/confirm-dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { Disclosure } from "@/components/ui/disclosure";
import { parseRecipients } from "@/lib/report-schedule";

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Copy this link:", text);
        }
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />} {copied ? "Copied" : label}
    </Button>
  );
}

export function CreateShareLinkForm({ clientId, ranges }: { clientId: string; ranges: [string, string][] }) {
  const [state, action, pending] = useActionState(createShareLinkAction.bind(null, clientId), undefined);
  const form = useFormSubmit(action, state?.n);
  return (
    <div className="flex flex-col gap-4">
      <form {...form} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[220px_160px_minmax(0,1fr)_auto] lg:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="range">Date range</Label>
          <Select id="range" name="range" defaultValue="template">
            {ranges.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="expiry">Expires</Label>
          <Select id="expiry" name="expiry" defaultValue="90">
            <option value="7">In 7 days</option>
            <option value="30">In 30 days</option>
            <option value="90">In 90 days</option>
            <option value="365">In 1 year</option>
            <option value="never">Never</option>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="share-password">Password (optional)</Label>
          <Input id="share-password" name="password" type="password" minLength={6} maxLength={200} autoComplete="new-password" placeholder="No password" aria-describedby="share-password-hint" />
        </div>
        <Button type="submit" disabled={pending} className="self-end"><Link2 className="h-4 w-4" aria-hidden /> {pending ? "Creating…" : "Create link"}</Button>
        <p id="share-password-hint" className="text-xs text-text-3 sm:col-span-2 lg:col-span-4">Viewers enter the password once per browser. Send it separately from the link.</p>
        <Disclosure summary="Link name" className="sm:col-span-2 lg:col-span-4">
          <div className="flex max-w-md flex-col gap-1.5">
            <Label htmlFor="label">Name (optional)</Label>
            <Input id="label" name="label" maxLength={80} placeholder="e.g. “Acme · Last month”" />
          </div>
        </Disclosure>
      </form>
      {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
      {state?.url && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-good-bg px-3 py-2" role="status">
          <span className="text-sm font-medium text-good-ink">Link created:</span>
          <code className="min-w-0 flex-1 truncate text-xs" data-testid="new-link">{state.url}</code>
          <CopyButton text={state.url} />
        </div>
      )}
    </div>
  );
}

export function RevokeButton({ action }: { action: () => Promise<void> }) {
  return (
    <ConfirmForm action={action} confirm={{ title: "Turn off this link?", message: "Anyone using it will no longer be able to open the report. This can't be undone.", confirmLabel: "Turn off", tone: "destructive" }}>
      <Button type="submit" variant="outline" size="sm">Turn off</Button>
    </ConfirmForm>
  );
}

export interface ScheduleValues {
  enabled: boolean;
  frequency: ScheduleFrequency;
  dayOfMonth: number;
  dayOfWeek: number;
  recipients: string;
  range: ScheduleRange;
}

/** Email the client-facing PDF, with the summary in the body, on a set day. */
export function ScheduleForm({ clientId, values, exists }: { clientId: string; values: ScheduleValues; exists: boolean }) {
  const [state, action, pending] = useActionState(saveScheduleAction.bind(null, clientId), undefined);
  const [testState, testAction, testing] = useActionState(sendScheduleNowAction.bind(null, clientId), undefined);
  const [frequency, setFrequency] = useState<ScheduleFrequency>(values.frequency);
  const form = useFormSubmit(action);
  const [, startTest] = useTransition();
  const { confirm: confirmTest, dialog: testDialog } = useConfirm();
  return (
    <form {...form} className="flex flex-col gap-4">
      {testDialog}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={values.enabled} className="h-4 w-4 accent-[var(--brand)]" />
        Send this report automatically
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="frequency">How often</Label>
          <Select id="frequency" name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}>
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
          </Select>
        </div>
        {frequency === "monthly" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dayOfMonth">Day of the month</Label>
            <Select id="dayOfMonth" name="dayOfMonth" defaultValue={String(values.dayOfMonth)}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dayOfWeek">Day of the week</Label>
            <Select id="dayOfWeek" name="dayOfWeek" defaultValue={String(values.dayOfWeek)}>
              {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schedule-range">Report covers</Label>
          <Select id="schedule-range" name="range" defaultValue={values.range}>
            {SCHEDULE_RANGES.map((r) => <option key={r} value={r}>{PRESET_LABEL[r]}</option>)}
          </Select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="recipients">Recipients</Label>
        <Input id="recipients" name="recipients" defaultValue={values.recipients} placeholder="dana@client.com, ops@client.com" aria-describedby="recipients-hint" />
        <p id="recipients-hint" className="text-xs text-text-3">Separate with commas. Sent at 8:00 client time; replies go to the account manager.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}><CalendarClock className="h-4 w-4" aria-hidden /> {pending ? "Saving…" : exists ? "Save schedule" : "Create schedule"}</Button>
        <Button type="button" variant="outline" disabled={testing} onClick={() => { const fd = new FormData(form.ref.current!); const ask = sendQuestion(String(fd.get("recipients") ?? "")); void (ask ? confirmTest(ask) : Promise.resolve(true)).then((ok) => ok && startTest(() => testAction(fd))); }} title="Send the report to these recipients now, without changing the schedule">
          <Send className="h-4 w-4" aria-hidden /> {testing ? "Sending…" : "Send now"}
        </Button>
      </div>
      {state?.ok && <p className="text-sm text-good-ink" role="status">{state.ok}</p>}
      {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
      {testState?.ok && <p className="text-sm text-good-ink" role="status">{testState.ok}</p>}
      {testState?.error && <p className="text-sm text-critical-ink" role="alert">{testState.error}</p>}
    </form>
  );
}

/** Sending is immediate and can't be undone, so say who gets it first (null: nothing to ask; the server explains what's missing). */
function sendQuestion(raw: string): ConfirmOptions | null {
  const { emails } = parseRecipients(raw);
  if (!emails.length) return null;
  return { title: `Email the report PDF now to ${emails.length === 1 ? emails[0] : `${emails.length} recipients`}?`, confirmLabel: "Send" };
}

/**
 * Send by email: the client-facing PDF with the summary in the message, once,
 * now. Uses the same send as the schedule's "Send now"; no schedule is changed.
 */
export function SendNowForm({ clientId, recipients, ranges, defaultRange }: { clientId: string; recipients: string; ranges: ScheduleRange[]; defaultRange: ScheduleRange }) {
  const [state, action, pending] = useActionState(sendScheduleNowAction.bind(null, clientId), undefined);
  const form = useFormSubmit(action);
  const confirmed = useConfirmedSubmit((f) => sendQuestion(String(new FormData(f).get("recipients") ?? "")), form.onSubmit);
  return (
    <form
      {...form}
      onSubmit={confirmed.onSubmit}
      className="flex flex-col gap-4"
    >
      {confirmed.dialog}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="send-recipients">Recipients</Label>
          <Input id="send-recipients" name="recipients" defaultValue={recipients} placeholder="dana@client.com, ops@client.com" aria-describedby="send-recipients-hint" />
          <p id="send-recipients-hint" className="text-xs text-text-3">Separate with commas. Replies go to the account manager.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="send-range">Report covers</Label>
          <Select id="send-range" name="range" defaultValue={defaultRange}>
            {ranges.map((r) => <option key={r} value={r}>{PRESET_LABEL[r]}</option>)}
          </Select>
        </div>
      </div>
      <Button type="submit" disabled={pending} className="self-start"><Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Send now"}</Button>
      {state?.ok && <p className="text-sm text-good-ink" role="status">{state.ok}</p>}
      {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
    </form>
  );
}

/**
 * Invite someone at the client to sign in and see their reports. Uses the
 * team invite flow (Settings › Team) with the role fixed to a client login
 * for this client: they get a one-time link to set a password.
 */
export function InviteClientForm({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(inviteUser, undefined);
  const form = useFormSubmit(action, state?.ok && !state.errors ? state.ok : undefined);
  const router = useRouter();
  // The invite action refreshes Settings › Team; refresh this page too so the new login shows in the list.
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);
  return (
    <div className="flex flex-col gap-3">
      <form {...form} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <input type="hidden" name="role" value="CLIENT_USER" />
        <input type="hidden" name="clientId" value={clientId} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="invite-name">Name</Label>
          <Input id="invite-name" name="name" required maxLength={120} autoComplete="off" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="invite-email">Email</Label>
          <Input id="invite-email" name="email" type="email" required autoComplete="off" placeholder="dana@client.com" />
        </div>
        <Button type="submit" disabled={pending}><UserPlus className="h-4 w-4" aria-hidden /> {pending ? "Inviting…" : "Send invite"}</Button>
      </form>
      {state?.errors?.map((e) => <p key={e} className="text-sm text-critical-ink" role="alert">{e}</p>)}
      {state?.ok && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-good-bg px-3 py-2" role="status">
          <span className="text-sm font-medium text-good-ink">{state.ok}</span>
          {state.link && (
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate text-xs">{state.link}</code>
              <CopyButton text={state.link} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
