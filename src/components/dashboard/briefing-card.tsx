"use client";

import { AiUnavailable } from "@/components/ai/ai-unavailable";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { relativeTime } from "@/lib/time";
import { briefMeAction } from "@/app/(app)/dashboard/actions";
import type { BriefingView } from "@/server/briefing";

/**
 * Home's daily briefing. Written by AI only when someone clicks Generate
 * briefing (never automatically); shows the person's latest briefing until
 * then. By default only the headline shows, so it doesn't repeat Today's
 * priorities; the steps, changes and budget risk are under Details.
 * When AI is off, a saved briefing still shows: only regenerating is unavailable.
 */
export function BriefingCard({ initial, today, aiReady, clientLinks, admin = false, variant = "card", onChange }: {
  initial: BriefingView | null;
  today: string;
  aiReady: boolean;
  clientLinks: Record<string, string>;
  admin?: boolean;
  /** "card": its own framed section with a heading (default). "drawer": inside BriefingDrawer, whose title is the heading. */
  variant?: "card" | "drawer";
  /** Told about a newly written briefing, so a drawer that closes and reopens shows it. */
  onChange?: (b: BriefingView) => void;
}) {
  const [b, setB] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const stale = b && b.forDate !== today;
  const run = () =>
    start(async () => {
      setError(null);
      const r = await briefMeAction();
      if (r?.briefing) {
        setB(r.briefing);
        onChange?.(r.briefing);
      }
      else setError(r?.error ?? "Couldn't write the briefing.");
    });
  const priorities = b?.briefing.priorities ?? [];

  const priority = (p: (typeof priorities)[number], i: number) => (
    <li key={i} className="type-body">
      {clientLinks[p.client] ? <Link href={clientLinks[p.client]} className="font-semibold hover:underline">{p.client}</Link> : <span className="font-semibold">{p.client}</span>}: {p.action}
      <span className="block type-small text-text-3">{p.why}</span>
    </li>
  );

  return (
    <section aria-labelledby={variant === "card" ? "briefing" : undefined} aria-label={variant === "drawer" ? "Daily briefing" : undefined} className={variant === "card" ? "card-frame card-pad" : undefined} aria-busy={pending || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {variant === "card" && <h2 id="briefing" className="flex items-center gap-1.5 type-section-title font-semibold"><Sparkles className="h-4 w-4 text-ai" aria-hidden /> Daily briefing</h2>}
          <p className="type-small text-text-3">
            {b ? <>Written {relativeTime(b.createdAt).toLowerCase()}{stale ? " (not today)" : ""} · internal only{!aiReady && " · can't regenerate now"}</> : "A short AI summary of today's priorities."}
          </p>
        </div>
        {aiReady && (
          <Button type="button" size="sm" variant={b && !stale ? "outline" : "default"} onClick={run} disabled={pending} className="min-h-11 md:min-h-8">
            {pending ? "Writing…" : b && !stale ? "Generate again" : "Generate briefing"}
          </Button>
        )}
      </div>
      {/* With no saved briefing there is nothing to show; with one, only regenerating is unavailable (said in the line above). */}
      {!aiReady && !b && <AiUnavailable admin={admin} className="mt-3" />}
      {error && <p role="alert" className="mt-3 type-body text-critical-ink">{error}</p>}
      {b && (
        <div className={`mt-3 flex flex-col gap-3 ${pending ? "opacity-50" : ""}`}>
          <p className="max-w-[90ch] type-body font-medium">{b.briefing.headline}</p>
          <Disclosure lazy summary="Details" hint={priorities.length ? `${priorities.length} step${priorities.length === 1 ? "" : "s"}` : undefined}>
            <div className="flex flex-col gap-3">
              {priorities.length ? <ol className="flex list-decimal flex-col gap-2 pl-5">{priorities.map(priority)}</ol> : <p className="type-body text-text-2">Nothing urgent.</p>}
              {b.briefing.changes.length > 0 && (
                <div>
                  <h3 className="type-small font-semibold text-text-2">Since your last briefing</h3>
                  <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 type-body">{b.briefing.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
                </div>
              )}
              {b.briefing.budgetRisk && (
                <div>
                  <h3 className="type-small font-semibold text-text-2">Budget risk</h3>
                  <p className="mt-1 type-body">{b.briefing.budgetRisk}</p>
                </div>
              )}
              <p className="type-small text-text-3">Written by AI from the figures on this page and never shown to clients. Suggestions only; nothing has been changed in any ad account. Results are each platform&apos;s own counts, not verified sales.</p>
            </div>
          </Disclosure>
        </div>
      )}
    </section>
  );
}
