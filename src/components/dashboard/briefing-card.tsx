"use client";

import { AiUnavailable } from "@/components/ai/ai-unavailable";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/time";
import { briefMeAction } from "@/app/(app)/dashboard/actions";
import type { BriefingView } from "@/server/briefing";

/**
 * Home's daily briefing. Written by AI only when someone clicks "Brief me"
 * (never automatically). Shows the person's latest briefing until then.
 */
export function BriefingCard({ initial, today, aiReady, clientLinks, admin = false }: { initial: BriefingView | null; today: string; aiReady: boolean; clientLinks: Record<string, string>; admin?: boolean }) {
  const [b, setB] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const stale = b && b.forDate !== today;
  const run = () =>
    start(async () => {
      setError(null);
      const r = await briefMeAction();
      if (r?.briefing) setB(r.briefing);
      else setError(r?.error ?? "Couldn't write the briefing.");
    });

  return (
    <section aria-labelledby="briefing" className="rounded-xl border border-border bg-surface p-5" aria-busy={pending || undefined}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="briefing" className="flex items-center gap-1.5 text-[15px] font-semibold"><Sparkles className="h-4 w-4 text-brand-text" aria-hidden /> Daily briefing</h2>
          <p className="mt-0.5 text-xs text-text-3">
            {b ? <>Written {relativeTime(b.createdAt).toLowerCase()}{stale ? " (not today)" : ""} · AI from the figures on this page · internal, never shown to clients</> : "What changed, who needs you today, budget risks and priorities. Written by AI when you ask."}
          </p>
        </div>
        {aiReady && (
          <Button type="button" size="sm" variant={b && !stale ? "outline" : "default"} onClick={run} disabled={pending}>
            {pending ? "Writing…" : b && !stale ? "Brief me again" : "Brief me"}
          </Button>
        )}
      </div>
      {!aiReady && <AiUnavailable admin={admin} note="Everything below still works." className="mt-3" />}
      {error && <p role="alert" className="mt-3 text-sm text-critical-ink">{error}</p>}
      {b && (
        <div className={`mt-4 flex flex-col gap-4 ${pending ? "opacity-50" : ""}`}>
          <p className="max-w-[90ch] text-lg leading-snug font-semibold tracking-tight">{b.briefing.headline}</p>
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-text-2 uppercase">Today&apos;s priorities</h3>
              {b.briefing.priorities.length ? (
                <ol className="mt-2 flex flex-col gap-2">
                  {b.briefing.priorities.map((p, i) => (
                    <li key={i} className="flex gap-2.5 text-sm">
                      <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-brand-ink">{i + 1}</span>
                      <span>
                        {clientLinks[p.client] ? <Link href={clientLinks[p.client]} className="font-semibold hover:underline">{p.client}</Link> : <span className="font-semibold">{p.client}</span>}: {p.action}
                        <span className="block text-xs text-text-3">{p.why}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-2 text-sm text-text-2">Nothing urgent.</p>}
            </div>
            <div className="flex flex-col gap-4">
              {b.briefing.changes.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-text-2 uppercase">Since your last briefing</h3>
                  <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">{b.briefing.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
                </div>
              )}
              {b.briefing.budgetRisk && (
                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-text-2 uppercase">Budget risk</h3>
                  <p className="mt-2 text-sm">{b.briefing.budgetRisk}</p>
                </div>
              )}
            </div>
          </div>
          <p className="text-xs text-text-3">Suggestions only; nothing has been changed in any ad account. Results are each platform&apos;s own counts, not verified sales.</p>
        </div>
      )}
    </section>
  );
}
