import Link from "next/link";
import { Sparkles } from "lucide-react";
import { prisma } from "@/server/db";
import { aiConfigured, StoredSuggestionsSchema } from "@/server/ai/assistant";
import { AiUnavailable } from "@/components/ai/ai-unavailable";
import { insightFingerprint } from "@/lib/next-steps";
import { dateToIso } from "@/lib/pacing/dates";
import { formatDate, relativeTime } from "@/lib/time";
import { OPPORTUNITY_WORKFLOW_LABEL, dueLabel, effectiveOwnerId, isOverdue, opportunityWorkflowStatus, type OpportunityWorkflow } from "@/lib/action-items";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { RecommendationActions } from "@/components/ai/recommendation-actions";
import { OwnerDueControl } from "./controls";

/** Priority as a coloured pill, so High stands out in a long list. */
// Suggestions are never styled like urgent alerts: one neutral AI style, the priority in words (high also in bold).
const PILL: Record<string, string> = { high: "bg-ai-bg text-ai ring-1 ring-inset ring-border-strong", medium: "bg-ai-bg text-ai", low: "bg-surface-2 text-text-2" };

const RANK = { high: 0, medium: 1, low: 2 } as const;
const CATEGORY = { budget: "Budgets", performance: "Performance", tracking: "Tracking", data: "Data" } as const;
export const OPPORTUNITY_TABS: { key: OpportunityWorkflow; label: string }[] = (["open", "planned", "completed", "dismissed"] as const).map((key) => ({ key, label: OPPORTUNITY_WORKFLOW_LABEL[key] }));
const STATE_LABEL: Record<string, string> = { NEW: "New", REVIEWED: "Reviewed", PLANNED: "Planned", DONE: "Completed", DISMISSED: "Dismissed" };

export interface OpportunityClient {
  id: string;
  name: string;
  primaryManagerId: string | null;
  today: string;
}

/**
 * Every client's latest AI review, as Action Center items with status, owner
 * (stored, else the client's primary manager) and optional due date.
 */
export async function loadOpportunities(clients: OpportunityClient[]) {
  const ids = clients.map((c) => c.id);
  const byId = new Map(clients.map((c) => [c.id, c]));
  // The latest review per client, without loading every older one.
  const newest = ids.length ? await prisma.aiInsight.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, kind: "suggestions" }, _max: { createdAt: true } }) : [];
  const [latest, statuses] = await Promise.all([
    newest.length
      ? prisma.aiInsight.findMany({
          where: { kind: "suggestions", OR: newest.map((n) => ({ clientId: n.clientId, createdAt: n._max.createdAt! })) },
          select: { clientId: true, content: true, createdAt: true, rangeFrom: true, rangeTo: true },
        })
      : Promise.resolve([]),
    prisma.insightStatus.findMany({ where: { clientId: { in: ids } }, select: { clientId: true, fingerprint: true, status: true, reason: true, ownerId: true, dueAt: true } }),
  ]);
  const stateOf = new Map(statuses.map((s) => [`${s.clientId}|${s.fingerprint}`, s]));
  const items = latest.flatMap((row) => {
    const parsed = StoredSuggestionsSchema.safeParse(row.content);
    if (!parsed.success) return [];
    const client = byId.get(row.clientId);
    return parsed.data.suggestions.map((s, i) => {
      const st = stateOf.get(`${row.clientId}|${insightFingerprint(s.title)}`);
      const state = st?.status ?? "NEW";
      const workflow = opportunityWorkflowStatus(state);
      const due = st?.dueAt ? dateToIso(st.dueAt) : null;
      return {
        ...s,
        key: `${row.clientId}-${i}`,
        clientId: row.clientId,
        createdAt: row.createdAt,
        rangeFrom: row.rangeFrom,
        rangeTo: row.rangeTo,
        state,
        workflow,
        reason: st?.reason ?? null,
        ownerId: effectiveOwnerId(st?.ownerId, client?.primaryManagerId),
        due,
        today: client?.today ?? "",
        overdue: isOverdue(due, client?.today ?? "", workflow),
      };
    });
  });
  items.sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.createdAt.getTime() - a.createdAt.getTime());
  return { items, reviewedClientIds: new Set(latest.map((l) => l.clientId)) };
}

export type OpportunityItem = Awaited<ReturnType<typeof loadOpportunities>>["items"][number];

/**
 * The Opportunities half of the Action Center: AI suggestions, most important
 * first, with what the team did about each (planned, completed, dismissed),
 * its owner and due date. Agency only: never shown to clients.
 */
export function OpportunitiesList({
  items,
  total,
  status,
  tabHref,
  clients,
  notReviewed,
  editable,
  ownerOptions,
  ownerName,
  filtered,
  admin = false,
}: {
  items: OpportunityItem[];
  /** Items before the status tab, after filters: for tab counts. */
  total: OpportunityItem[];
  status: OpportunityWorkflow;
  tabHref: (key: string) => string;
  clients: { id: string; name: string }[];
  notReviewed: { id: string; name: string }[];
  editable: Set<string>;
  ownerOptions: (clientId: string) => [string, string][];
  ownerName: (id: string | null) => string;
  filtered: boolean;
  /** Agency admins also see the technical reason when AI is unavailable. */
  admin?: boolean;
}) {
  if (!aiConfigured()) {
    return (
      <Card>
        <AiUnavailable admin={admin} align="center" className="px-5 py-10" />
      </Card>
    );
  }
  const name = new Map(clients.map((c) => [c.id, c.name]));
  const counts = Object.fromEntries(OPPORTUNITY_TABS.map((t) => [t.key, total.filter((x) => x.workflow === t.key).length]));
  const tab = OPPORTUNITY_TABS.find((t) => t.key === status) ?? OPPORTUNITY_TABS[0];
  const anyReview = total.length > 0 || clients.length > notReviewed.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 border-b border-border">
        <nav aria-label="Suggestion status" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {OPPORTUNITY_TABS.map((t) => (
            <Link key={t.key} href={tabHref(t.key)} aria-current={tab.key === t.key ? "page" : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap ${tab.key === t.key ? "border-brand font-medium text-text" : "border-transparent text-text-2 hover:text-text"}`}>
              {t.label}&nbsp;<span className="tabular text-text-3">{counts[t.key]}</span>
            </Link>
          ))}
        </nav>
        <InfoTip align="end" label="About suggested improvements" text="Suggestions from each client's latest AI review, with the figures they rest on. Nothing has been changed in any account, and clients never see them. “Plan it” drafts a next step for the client report that stays hidden until you approve it." />
      </div>
      {items.length === 0 ? (
        <Card>
          <p className="flex items-center justify-center gap-2 px-5 py-12 text-center text-sm text-text-2">
            <Sparkles className="h-4 w-4 shrink-0 text-ai" aria-hidden />
            {!anyReview ? "No reviews yet. Open a client's Insights tab and choose “Generate suggestions”." : filtered ? "No suggestions match these filters." : `Nothing ${tab.label.toLowerCase()}.`}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {items.map((s) => {
              const clientName = name.get(s.clientId) ?? "Client";
              const closed = s.workflow === "completed" || s.workflow === "dismissed";
              return (
                <li key={s.key}>
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-[88px_1fr_auto] items-start gap-3 px-5 py-4 hover:bg-surface-2 max-sm:grid-cols-[1fr_auto]">
                      <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold capitalize max-sm:hidden ${PILL[s.priority]}`}><Sparkles className="h-3 w-3" aria-hidden /> {s.priority}</span>
                      <span className="min-w-0">
                        <span className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-medium text-text">{clientName}</span>
                          <span className="text-text-3">· {CATEGORY[s.category]}</span>
                        </span>
                        <span className="block text-sm font-semibold text-text">{s.title}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-3">
                          <span className="capitalize sm:hidden">{s.priority} priority ·</span>
                          <span>Owner: <span className="text-text-2">{ownerName(s.ownerId)}</span></span>
                          {s.due && (s.overdue ? <Badge variant="critical">{dueLabel(s.due, s.today, s.workflow)}</Badge> : <span>· {dueLabel(s.due, s.today, s.workflow)}</span>)}
                        </span>
                        {s.impact && <span className="mt-1.5 inline-flex rounded-md bg-good-bg px-2 py-0.5 text-xs font-medium text-good-ink">Impact: {s.impact}</span>}
                      </span>
                      <span className="flex flex-col items-end gap-1 text-xs text-text-3">
                        <span className="font-medium text-text-2">{OPPORTUNITY_WORKFLOW_LABEL[s.workflow]}</span>
                        {s.state === "REVIEWED" && <span>Reviewed</span>}
                        <span className="font-medium text-brand-text group-open:hidden">Review →</span>
                      </span>
                    </summary>
                    <div className="flex flex-col gap-3 px-5 pb-5 sm:pl-[124px]">
                      <div>
                        <p className="text-xs font-semibold tracking-wide text-text-3 uppercase">Recommended action</p>
                        <p className="mt-1 text-sm leading-relaxed">{s.detail}</p>
                      </div>
                      <div className="rounded-lg bg-surface-2 px-4 py-3">
                        <p className="text-xs font-semibold tracking-wide text-text-3 uppercase">Evidence</p>
                        <p className="mt-1 text-sm text-text-2">{s.evidence}</p>
                        {s.impact && (
                          <>
                            <p className="mt-3 text-xs font-semibold tracking-wide text-text-3 uppercase">Expected impact · estimate, agency only</p>
                            <p className="mt-1 text-sm text-text-2">{s.impact}</p>
                          </>
                        )}
                        <p className="mt-2 text-xs text-text-3">From data for {formatDate(s.rangeFrom)} – {formatDate(s.rangeTo)}, reviewed {relativeTime(s.createdAt.toISOString()).toLowerCase()}. Drafted by AI: check before acting.</p>
                      </div>
                      {s.reason && <p className="text-xs text-text-3">Dismissed: {s.reason}</p>}
                      {editable.has(s.clientId) && !closed && (
                        <OwnerDueControl target={{ kind: "opportunity", clientId: s.clientId, title: s.title }} ownerId={s.ownerId} due={s.due} options={ownerOptions(s.clientId)} label={`${s.title}, ${clientName}`} />
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {editable.has(s.clientId) ? <RecommendationActions clientId={s.clientId} title={s.title} status={s.state} /> : <span className="text-xs text-text-3">Only the client&apos;s team can act on this.</span>}
                        <Link href={`/clients/${s.clientId}?tab=insights`} className="text-sm font-medium text-brand-text hover:underline">Open {clientName}</Link>
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {notReviewed.length > 0 && anyReview && (
        <p className="text-sm text-text-3">
          Not reviewed yet: {notReviewed.slice(0, 6).map((c, i) => (
            <span key={c.id}>{i > 0 && ", "}<Link href={`/clients/${c.id}?tab=insights`} className="text-brand-text hover:underline">{c.name}</Link></span>
          ))}
          {notReviewed.length > 6 && ` and ${notReviewed.length - 6} more`}.
        </p>
      )}
    </div>
  );
}
