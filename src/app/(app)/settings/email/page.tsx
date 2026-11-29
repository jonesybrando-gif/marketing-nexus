import Link from "next/link";
import type { EmailStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/access";
import { emailConfigured } from "@/server/email";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { emailFailureReason, kindLabel } from "./reasons";
import { InfoTip } from "@/components/ui/info-tip";
import { Disclosure } from "@/components/ui/disclosure";

export const dynamic = "force-dynamic";

const STATUS = {
  SENT: { label: "Sent", variant: "good" },
  FAILED: { label: "Failed", variant: "critical" },
  NOT_CONFIGURED: { label: "Not sent: email not set up", variant: "warning" },
} as const;

const STATUS_FILTER: { value: EmailStatus; label: string }[] = [
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
  { value: "NOT_CONFIGURED", label: "Not sent (no provider)" },
];

const LIMIT = 200;
const when = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Status badge plus, for failed sends, a plain reason with the raw error underneath. */
function StatusCell({ status, error }: { status: EmailStatus; error: string | null }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>
      {status === "FAILED" && <p className="max-w-xs text-xs text-critical-ink">{emailFailureReason(error)}</p>}
      {error && (
        <details className="text-xs text-text-3">
          <summary className="cursor-pointer">Error details</summary>
          <p className="mt-1 max-w-xs break-words">{error}</p>
        </details>
      )}
    </div>
  );
}

export default async function EmailLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";
  const kind = one("type");
  const status = STATUS_FILTER.some((s) => s.value === one("status")) ? (one("status") as EmailStatus) : "";
  const q = one("q").trim().slice(0, 200);

  const where: Prisma.EmailMessageWhereInput = {
    agencyId: admin.agencyId,
    ...(kind ? { kind } : {}),
    ...(status ? { status } : {}),
    ...(q ? { to: { contains: q, mode: "insensitive" } } : {}),
  };
  const filtered = !!(kind || status || q);
  const [messages, total, kinds] = await Promise.all([
    prisma.emailMessage.findMany({ where, orderBy: { createdAt: "desc" }, take: LIMIT }),
    prisma.emailMessage.count({ where }),
    prisma.emailMessage.groupBy({ by: ["kind"], where: { agencyId: admin.agencyId }, orderBy: { kind: "asc" } }),
  ]);
  const kindOptions = [...new Set([...kinds.map((k) => k.kind), ...(kind ? [kind] : [])])];
  const empty = filtered ? "No emails match these filters." : "No emails yet.";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          Email history
          <InfoTip label="Email history" text="One-time links are removed from stored copies. Failed emails aren't retried automatically and can't be resent from here; for invitations and password resets, use Resend in Team and permissions." />
        </CardTitle>
        {emailConfigured() ? (
          <CardDescription>Every email the app sent or tried to send.</CardDescription>
        ) : (
          <CardDescription className="text-warning-ink">Email isn&apos;t set up, so emails are recorded here but not delivered.</CardDescription>
        )}
        {emailConfigured() && (
          <Disclosure summary="Technical details">
            <p className="text-xs text-text-3">Sent through Resend or the SMTP server in SMTP_URL, from EMAIL_FROM.</p>
          </Disclosure>
        )}
        {!emailConfigured() && (
          <Disclosure summary="Technical details">
            <p className="text-xs text-text-3">Set RESEND_API_KEY or SMTP_URL, and EMAIL_FROM, on the server.</p>
          </Disclosure>
        )}
      </CardHeader>

      <form method="get" className="flex flex-wrap items-end gap-3 px-5 pb-4" role="search" aria-label="Filter emails">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email-type">Type</Label>
          <Select id="email-type" name="type" defaultValue={kind} className="w-44">
            <option value="">All types</option>
            {kindOptions.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email-status">Status</Label>
          <Select id="email-status" name="status" defaultValue={status} className="w-48">
            <option value="">All statuses</option>
            {STATUS_FILTER.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </div>
        <div className="flex min-w-48 flex-1 flex-col gap-1.5 sm:max-w-72">
          <Label htmlFor="email-q">Recipient</Label>
          <Input id="email-q" name="q" type="search" defaultValue={q} placeholder="Search by email address" />
        </div>
        <Button type="submit" variant="outline">Apply</Button>
        {filtered && <Link href="/settings/email" className="pb-2 text-sm text-text-2 underline-offset-2 hover:underline">Clear filters</Link>}
        <p className="w-full text-xs text-text-3" aria-live="polite">
          {total > messages.length ? `Showing the latest ${messages.length} of ${total} emails` : `${total} ${total === 1 ? "email" : "emails"}`}
          {filtered ? " matching these filters." : "."}
        </p>
      </form>

      {/* Phones: one card per email instead of a five-column table. */}
      <ul className="flex flex-col gap-2 px-3 md:hidden" aria-label="Emails">
        {messages.map((m) => (
          <li key={m.id} className="rounded-lg border border-border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-text-2">{when(m.createdAt)} · {kindLabel(m.kind)}</span>
            </div>
            <p className="mt-1 break-all text-text-2">To {m.to}</p>
            <details className="mt-1">
              <summary className="cursor-pointer font-medium">{m.subject}</summary>
              <pre className="mt-2 whitespace-pre-wrap text-xs text-text-2">{m.text}</pre>
            </details>
            <div className="mt-2"><StatusCell status={m.status} error={m.error} /></div>
          </li>
        ))}
        {messages.length === 0 && <li className="px-2 py-8 text-center text-sm text-text-3">{empty}</li>}
      </ul>
      <div className="hidden md:block">
        <Table>
          <THead><tr><TH className="pl-5">When</TH><TH>To</TH><TH>Subject</TH><TH>Type</TH><TH className="pr-5">Status</TH></tr></THead>
          <TBody>
            {messages.map((m) => (
              <TR key={m.id}>
                <TD className="pl-5 align-top text-text-2">{when(m.createdAt)}</TD>
                <TD className="align-top">{m.to}</TD>
                <TD className="max-w-md align-top whitespace-normal">
                  <details>
                    <summary className="cursor-pointer">{m.subject}</summary>
                    <pre className="mt-2 whitespace-pre-wrap text-xs text-text-2">{m.text}</pre>
                  </details>
                </TD>
                <TD className="align-top text-text-2">{kindLabel(m.kind)}</TD>
                <TD className="min-w-64 pr-5 align-top whitespace-normal"><StatusCell status={m.status} error={m.error} /></TD>
              </TR>
            ))}
            {messages.length === 0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-text-3">{empty}</td></tr>}
          </TBody>
        </Table>
      </div>
      <div className="h-3" />
    </Card>
  );
}
