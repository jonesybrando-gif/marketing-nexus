import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Database, History, Info, Lightbulb, TrendingUp } from "lucide-react";
import { prisma } from "@/server/db";
import { aiConfigured, StoredSuggestionsSchema } from "@/server/ai/assistant";
import { AiUnavailable } from "./ai-unavailable";
import { userCanEditClient } from "@/server/access";
import type { SessionUser } from "@/lib/access";
import { insightFingerprint } from "@/lib/next-steps";
import { droppedSinceLastReview, newSinceLastReview, oneLine, recommendationLink, toInsightCard, type InsightCard } from "@/lib/insight-cards";
import { reportQuery } from "@/lib/client-nav";
import { formatDate, relativeTime } from "@/lib/time";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";
import { Dot } from "@/components/status-dot";
import { RecommendationActions } from "./recommendation-actions";
import { GenerateSuggestionsButton } from "./generate-button";

const PILL = { high: "bg-critical-bg text-critical-ink", medium: "bg-warning-bg text-warning-ink", low: "bg-surface-2 text-text-2" } as const;
const TONE = { high: "critical", medium: "watch", low: "none" } as const;
const RANK = { high: 0, medium: 1, low: 2 } as const;
const CATEGORY = { budget: "Budgets", performance: "Performance", tracking: "Tracking", data: "Data" } as const;
const TABS = [
  { key: "open", label: "Open", states: ["NEW", "REVIEWED"] },
  { key: "planned", label: "Planned", states: ["PLANNED"] },
  { key: "done", label: "Completed", states: ["DONE"] },
  { key: "dismissed", label: "Dismissed", states: ["DISMISSED"] },
] as const;
const STATE_LABEL: Record<string, string> = { NEW: "Not reviewed", REVIEWED: "Reviewed", PLANNED: "Planned", DONE: "Completed", DISMISSED: "Dismissed" };
/** How many earlier reviews the "Previous reviews" list offers. */
const HISTORY = 12;
/** Recommendations shown before "Show all". */
const FIRST = 3;

type Review = { id: string; createdAt: Date; rangeFrom: string; rangeTo: string; cards: InsightCard[] };

function parseReview(row: { id: string; content: unknown; createdAt: Date; rangeFrom: string; rangeTo: string }): Review | null {
  const parsed = StoredSuggestionsSchema.safeParse(row.content);
  if (!parsed.success) return null;
  return { id: row.id, createdAt: row.createdAt, rangeFrom: row.rangeFrom, rangeTo: row.rangeTo, cards: parsed.data.suggestions.map(toInsightCard) };
}

const reviewedWhen = (d: Date) => formatDate(d.toISOString().slice(0, 10), { month: "short", day: "numeric", year: "numeric" });

/**
 * One client's AI suggestions as evidence cards: what the data shows, why it
 * matters and the figures behind it, kept apart from possible explanations
 * and the recommended action. Items new since the previous review are marked,
 * and earlier reviews stay reachable. Agency only: never shown to clients.
 */
export async function ClientInsightCards({ user, clientId, query, status = "open", reviewId }: { user: SessionUser; clientId: string; query: Record<string, string | undefined>; status?: string; reviewId?: string }) {
  const configured = aiConfigured();
  const [rows, statuses, canEdit] = await Promise.all([
    prisma.aiInsight.findMany({ where: { clientId, kind: "suggestions" }, orderBy: { createdAt: "desc" }, take: HISTORY + 1, select: { id: true, content: true, createdAt: true, rangeFrom: true, rangeTo: true } }),
    prisma.insightStatus.findMany({ where: { clientId }, select: { fingerprint: true, status: true, reason: true } }),
    userCanEditClient(user, clientId),
  ]);
  const reviews = rows.map(parseReview).filter((r): r is Review => !!r);
  const latest = reviews[0] ?? null;
  const selectedIdx = reviewId ? Math.max(0, reviews.findIndex((r) => r.id === reviewId)) : 0;
  const shown = reviews[selectedIdx] ?? null;
  const isLatest = selectedIdx === 0;
  // "New" compares a review with the one before it.
  const before = reviews[selectedIdx + 1] ?? null;
  const fresh = shown ? newSinceLastReview(shown.cards, before?.cards ?? null) : new Set<string>();
  const dropped = shown && isLatest ? droppedSinceLastReview(shown.cards, before?.cards ?? null) : [];

  const stateOf = new Map(statuses.map((s) => [s.fingerprint, s]));
  const all = (shown?.cards ?? []).map((c, i) => {
    const fp = insightFingerprint(c.title);
    const st = stateOf.get(fp);
    return { ...c, key: `${shown!.id}-${i}`, isNew: fresh.has(fp), state: st?.status ?? "NEW", reason: st?.reason ?? null };
  });
  const tab = TABS.find((t) => t.key === status) ?? TABS[0];
  const counts = Object.fromEntries(TABS.map((t) => [t.key, all.filter((x) => (t.states as readonly string[]).includes(x.state)).length]));
  const items = all.filter((x) => (tab.states as readonly string[]).includes(x.state));
  items.sort((a, b) => RANK[a.priority] - RANK[b.priority] || Number(b.isNew) - Number(a.isNew));
  const newCount = all.filter((x) => x.isNew).length;

  const base = `/clients/${clientId}?tab=insights`;
  const href = (o: { status?: string; review?: string | null }) => {
    const q = new URLSearchParams();
    const st = o.status ?? tab.key;
    const rv = o.review === undefined ? (isLatest ? null : shown?.id ?? null) : o.review;
    if (st !== "open") q.set("status", st);
    if (rv) q.set("review", rv);
    const s = q.toString();
    return s ? `${base}&${s}` : base;
  };

  // No review yet: the Insights panel shows its one "Generate insights" action instead of an empty section.
  if (!reviews.length) return null;

  // Each recommendation's one action opens the reporting section it concerns, for the same dates.
  const rq = reportQuery(query, { tab: false });
  const actionHref = (c: InsightCard) => {
    const { target } = recommendationLink(c);
    if ("page" in target) return `/clients/${clientId}/${target.page}${rq ? `?${rq}` : ""}`;
    return `/clients/${clientId}?tab=${target.tab}${rq ? `&${rq}` : ""}`;
  };
  const card = (c: (typeof items)[number]) => <RecommendationCard card={c} isNew={c.isNew} state={c.state} reason={c.reason} clientId={clientId} canEdit={canEdit} href={actionHref(c)} />;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="ai-suggestions-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id="ai-suggestions-heading" className="type-card-title">Recommended actions</h3>
          {latest && (
            <p className="flex flex-wrap items-center gap-x-1 text-xs text-text-3">
              Updated {relativeTime(latest.createdAt.toISOString()).toLowerCase()} · {formatDate(latest.rangeFrom)} – {formatDate(latest.rangeTo)}
              {newCount > 0 && isLatest && <> · <span className="font-medium text-text-2">{newCount} new</span></>}
              <InfoTip label="About these recommendations" text="Drafted by AI from stored data for your team: check before acting. Nothing has been changed in any ad account." />
            </p>
          )}
        </div>
        {configured && canEdit && latest && <GenerateSuggestionsButton clientId={clientId} query={query} hasExisting />}
      </div>

      {!configured && <AiUnavailable admin={user.role === "AGENCY_ADMIN"} note={latest ? "Earlier reviews are shown below." : undefined} />}

      {shown && !isLatest && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-info-bg px-4 py-2.5 text-sm text-info-ink">
          <span className="flex items-center gap-2"><History className="h-4 w-4 shrink-0" aria-hidden /> You&apos;re viewing an earlier review from {reviewedWhen(shown.createdAt)} (data for {formatDate(shown.rangeFrom)} – {formatDate(shown.rangeTo)}).</span>
          <Link href={href({ review: null })} className="font-medium underline underline-offset-2">Back to the latest review</Link>
        </div>
      )}

      {shown && (
        <nav aria-label="Recommendation status" className="flex gap-1 overflow-x-auto border-b border-border">
          {TABS.map((t) => (
            <Link key={t.key} href={href({ status: t.key })} scroll={false} aria-current={tab.key === t.key ? "page" : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap md:min-h-9 ${tab.key === t.key ? "border-brand font-medium text-text" : "border-transparent text-text-2 hover:text-text"}`}>
              {t.label} <span className="ml-1 tabular text-text-3">{counts[t.key]}</span>
            </Link>
          ))}
        </nav>
      )}

      {!shown ? null : items.length === 0 ? (
        <p className="py-4 text-sm text-text-2">Nothing {tab.label.toLowerCase()} in this review.</p>
      ) : (
        <>
          <ol className="flex flex-col gap-3">
            {items.slice(0, FIRST).map((c) => <li key={c.key}>{card(c)}</li>)}
          </ol>
          {items.length > FIRST && (
            <Disclosure summary={`Show all ${items.length}`} className="max-md:[&>button]:min-h-11">
              <ol start={FIRST + 1} className="flex flex-col gap-3">
                {items.slice(FIRST).map((c) => <li key={c.key}>{card(c)}</li>)}
              </ol>
            </Disclosure>
          )}
        </>
      )}

      {dropped.length > 0 && tab.key === "open" && (
        <p className="text-xs text-text-3">No longer in the latest review: {dropped.slice(0, 4).join("; ")}{dropped.length > 4 ? ` and ${dropped.length - 4} more` : ""}.</p>
      )}

      {reviews.length > 1 && (
        <details className="rounded-lg border border-border px-4 py-2.5 open:pb-3" open={!isLatest || undefined}>
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-text-2 hover:text-text">
            <History className="h-4 w-4" aria-hidden /> Previous reviews <span className="font-normal text-text-3 tabular">({reviews.length - 1})</span>
          </summary>
          <ul className="mt-2 divide-y divide-border">
            {reviews.slice(1, HISTORY + 1).map((r) => {
              const here = r.id === shown?.id;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-medium">{reviewedWhen(r.createdAt)}</span>
                    <span className="text-text-3"> · data for {formatDate(r.rangeFrom)} – {formatDate(r.rangeTo)} · {r.cards.length} {r.cards.length === 1 ? "suggestion" : "suggestions"}</span>
                  </span>
                  {here ? <span className="text-xs text-text-3">Viewing</span> : <Link href={href({ review: r.id, status: "open" })} scroll={false} className="text-sm font-medium text-brand-text hover:underline">View</Link>}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

function Label({ icon: Icon, children }: { icon: typeof Info; children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-text-3 uppercase">
      <Icon className="h-3.5 w-3.5" aria-hidden /> {children}
    </p>
  );
}

/**
 * One recommendation, short by default (brief s.5): its headline, priority
 * where it matters, one sentence and one action that opens the relevant
 * reporting section. "Evidence and details" holds the recommended next step,
 * why it matters, supporting data, sources, possible explanations, estimated
 * impact, limitations and the controls (plan, mark reviewed, dismiss).
 */
function RecommendationCard({ card: c, isNew, state, reason, clientId, canEdit, href }: { card: InsightCard; isNew: boolean; state: string; reason: string | null; clientId: string; canEdit: boolean; href: string }) {
  const line = oneLine(c) || c.action;
  const link = recommendationLink(c);
  return (
    <Card className="flex flex-col gap-2 px-4 py-3 md:px-5 md:py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h4 className="type-card-title min-w-0 text-text">{c.title}</h4>
        <span className="flex items-center gap-1.5">
          {c.priority !== "low" && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${PILL[c.priority]}`}>
              <Dot tone={TONE[c.priority]} /> <span className="capitalize">{c.priority}</span><span className="sr-only"> priority</span>
            </span>
          )}
          {isNew && <span className="rounded-full bg-ai-bg px-2 py-0.5 text-xs font-semibold text-ai ring-1 ring-border" title="Not in the previous review">New</span>}
        </span>
      </div>
      {line && <p className="max-w-[90ch] text-sm text-text-2">{line}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 [&>div>div]:basis-full">
        <Link href={href} className={buttonVariants({ variant: "outline", size: "sm", className: "max-md:min-h-11" })}>
          {link.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <Disclosure summary="Evidence and details" className="contents max-md:[&>button]:min-h-11">
          <div className="grid gap-4 border-t border-border pt-3 lg:grid-cols-2">
            <div className="flex flex-col gap-3 lg:col-span-2">
              <div>
                <Label icon={ArrowRight}>{c.legacy ? "Recommendation" : "Recommended next step"}</Label>
                <p className="mt-1 max-w-[90ch] text-sm leading-relaxed text-text">{c.action}</p>
              </div>
            </div>
            {/* Observed: only what the stored data shows. */}
            <div className="flex flex-col gap-3" aria-label="What the data shows">
              {c.observation && c.whyItMatters && (
                <div>
                  <Label icon={Info}>Why it matters</Label>
                  <p className="mt-1 text-sm leading-relaxed text-text">{c.whyItMatters}</p>
                </div>
              )}
              {c.figures.length > 0 && (
                <div className="rounded-lg bg-surface-2 px-4 py-3">
                  <Label icon={BarChart3}>Supporting data</Label>
                  <ul className="mt-1.5 flex flex-col gap-1 text-sm text-text-2">
                    {c.figures.map((f, i) => <li key={i} className="flex gap-2 tabular"><span aria-hidden className="text-text-3">·</span><span>{f}</span></li>)}
                  </ul>
                </div>
              )}
              {c.sources.length > 0 && (
                <div>
                  <Label icon={Database}>Data sources</Label>
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {c.sources.map((s) => <span key={s} className="rounded-md border border-border px-2 py-0.5 text-xs text-text-2">{s}</span>)}
                  </p>
                </div>
              )}
            </div>

            {/* Hypotheses and the estimate, visibly apart from the facts. */}
            <div className="flex flex-col gap-3">
              {c.explanations.length > 0 && (
                <div className="rounded-lg border border-dashed border-border px-4 py-3">
                  <Label icon={Lightbulb}>Possible explanations · not confirmed</Label>
                  <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-sm text-text-2">
                    {c.explanations.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
              {c.impact && (
                <div className="rounded-lg bg-good-bg px-4 py-3 text-good-ink">
                  <Label icon={TrendingUp}>Estimated impact · estimate, agency only</Label>
                  <p className="mt-1 text-sm">{c.impact}</p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1 rounded-lg bg-surface-2/60 px-4 py-3 lg:col-span-2">
              <Label icon={Info}>Data limitations</Label>
              <ul className="flex flex-col gap-0.5 text-xs text-text-2">
                {c.limitations.map((l, i) => <li key={i}>{l}</li>)}
                {/* Always true, so always said, whatever the AI wrote. */}
                {!c.limitations.some((l) => /verified|qualified/i.test(l)) && <li>Conversions are reported by the ad platforms; they aren&apos;t verified sales or qualified leads.</li>}
                {c.legacy && <li>Saved before suggestions listed sources and limitations. Generate insights again for the full breakdown.</li>}
              </ul>
            </div>

            {reason && <p className="text-xs text-text-3 lg:col-span-2">Dismissed: {reason}</p>}
            <div className="flex flex-col gap-2 lg:col-span-2">
              <p className="text-xs text-text-3">{CATEGORY[c.category]} · {STATE_LABEL[state] ?? state}. For your team to decide and carry out; nothing has been changed in the ad account.</p>
              {canEdit ? <RecommendationActions clientId={clientId} title={c.title} status={state} /> : <span className="text-xs text-text-3">Only the client&apos;s team can act on this.</span>}
            </div>
          </div>
        </Disclosure>
      </div>
    </Card>
  );
}
