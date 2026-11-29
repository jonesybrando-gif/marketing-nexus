"use client";

import Link from "next/link";
import { useTransition } from "react";
import { CheckCircle2, Circle, X } from "lucide-react";
import type { SetupStep } from "@/server/first-run";
import { dismissSetupChecklist } from "@/app/(app)/dashboard/actions";
import { splitChecklist } from "@/lib/setup-checklist";
import { Disclosure } from "@/components/ui/disclosure";

/**
 * First-run checklist on Home. Hidden once every step is done, or when an
 * admin dismisses it (saved on the agency, so it stays hidden on every device).
 */
export function SetupChecklist({ steps, dismissible = true, compact = false }: { steps: SetupStep[]; dismissible?: boolean; compact?: boolean }) {
  const [pending, start] = useTransition();
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  // Steps to a first insight come first; branding, team and sharing wait until those are done (brief section 18).
  const { core, later, coreDone, next } = splitChecklist(steps);
  const dismiss = dismissible && (
    <button
      type="button"
      disabled={pending}
      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-3 hover:bg-surface-2 hover:text-text disabled:opacity-50"
      aria-label="Hide the setup checklist for everyone"
      title="Hide the setup checklist"
      onClick={() => start(() => dismissSetupChecklist())}
    >
      <X className="h-4 w-4" />
    </button>
  );
  // Once set up is under way, one line is enough: progress and the next step.
  if (compact) {
    return (
      <section aria-label="Getting started" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm">
        <span className="h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden />
        <span className="font-medium">Setup · {done} of {steps.length} done</span>
        {next && (
          <span className="text-text-2">
            Next: <Link href={next.href} className="font-medium text-brand-text hover:underline">{next.title}</Link>
          </span>
        )}
        <Link href="/onboarding" className="text-text-2 hover:text-text hover:underline">Guided setup</Link>
        <span className="ml-auto">{dismiss}</span>
      </section>
    );
  }
  return (
    <section className="rounded-xl border border-border bg-surface" aria-label="Getting started">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-sm font-semibold">Get set up · {done} of {steps.length} done</h2>
          <p className="text-xs text-text-3">
            {next && <>Next: <Link href={next.href} className="text-brand-text hover:underline">{next.title.toLowerCase()}</Link>. </>}
            Or use the <Link href="/onboarding" className="text-brand-text hover:underline">guided setup</Link>.
          </p>
        </div>
        {dismiss}
      </div>
      <div className="mx-5 mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full rounded-full bg-brand" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="grid gap-px p-2 sm:grid-cols-2 lg:grid-cols-4">
        {(coreDone ? steps : core).map((s) => <Step key={s.key} s={s} n={steps.indexOf(s) + 1} next={s === next} />)}
      </ol>
      {!coreDone && later.length > 0 && (
        <Disclosure summary="After your first report" hint={`${later.length} more`} className="px-5 pb-3">
          <ol className="grid gap-px sm:grid-cols-2 lg:grid-cols-4">
            {later.map((s) => <Step key={s.key} s={s} n={steps.indexOf(s) + 1} next={false} />)}
          </ol>
        </Disclosure>
      )}
    </section>
  );
}

function Step({ s, n, next }: { s: SetupStep; n: number; next: boolean }) {
  return (
    <li>
      <Link href={s.href} className={`flex h-full gap-2.5 rounded-lg px-3 py-2.5 hover:bg-surface-2 ${next ? "bg-surface-2/60 ring-1 ring-border" : ""}`}>
        {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-good-ink" aria-label="Done" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-text-3" aria-label="To do" />}
        <span className="min-w-0">
          <span className={`block text-sm font-medium ${s.done ? "text-text-3 line-through" : ""}`}>{n}. {s.title}</span>
          <span className="block text-xs text-text-3">{s.body}</span>
        </span>
      </Link>
    </li>
  );
}
