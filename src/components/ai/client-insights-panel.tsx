import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Mail, Share2, Sparkles } from "lucide-react";
import type { SessionUser } from "@/lib/access";
import type { ClientReport } from "@/server/client-report";
import { prisma } from "@/server/db";
import { userCanEditClient } from "@/server/access";
import { aiConfigured } from "@/server/ai/assistant";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { PerformanceOverview } from "./summary-row";
import { AskPanel } from "./ask-panel";
import { AiUnavailable } from "./ai-unavailable";
import { ClientInsightCards } from "./insight-cards";
import { GenerateSuggestionsButton } from "./generate-button";

/**
 * A client's Insights: "how is this client performing and what should I do
 * next?", in three sections. Performance overview (the Performance Summary,
 * briefly, with the tools to tell the client), Recommended actions (the AI
 * review, three first) and Ask AI (answered only when asked). Before the first
 * review there is one "Generate insights" action instead of an empty section.
 * Nothing here generates on its own; approval rules are unchanged.
 */
export async function ClientInsightsPanel({
  user,
  clientId,
  query,
  status,
  reviewId,
  report,
  hrefs,
}: {
  user: SessionUser;
  clientId: string;
  query: Record<string, string | undefined>;
  status?: string;
  reviewId?: string;
  report: Promise<ClientReport>;
  hrefs: { report: string; email: string; share: string };
}) {
  const ai = aiConfigured();
  const [hasReview, canEdit] = await Promise.all([
    prisma.aiInsight.findFirst({ where: { clientId, kind: "suggestions" }, select: { id: true } }).then(Boolean),
    userCanEditClient(user, clientId),
  ]);
  // Telling the client: the email composer and the share link (approval rules unchanged).
  const tools = (
    <span id="insight-tell" className="flex scroll-mt-20 flex-wrap items-center gap-2">
      <Link href={hrefs.email} className={buttonVariants({ variant: "outline", size: "sm", className: "max-md:min-h-11" })}><Mail className="h-4 w-4" aria-hidden /> Draft an email</Link>
      <Link href={hrefs.share} className={buttonVariants({ variant: "ghost", size: "sm", className: "max-md:min-h-11" })}><Share2 className="h-4 w-4" aria-hidden /> Share the report</Link>
    </span>
  );
  return (
    <section className="card-frame card-pad flex flex-col gap-6" aria-labelledby="insights-heading">
      <div>
        <h2 id="insights-heading" className="flex items-center gap-1.5 type-section-title text-text"><Sparkles className="h-4 w-4 text-ai" aria-hidden /> Insights</h2>
        <p className="type-small text-text-3">Only your team sees these.</p>
      </div>

      {!hasReview && (
        // No review yet: one clear action rather than empty sections.
        <section id="insight-investigate" aria-labelledby="insights-empty" className="flex scroll-mt-20 flex-col items-center gap-3 rounded-xl border border-dashed border-border px-5 py-8 text-center">
          <Sparkles className="h-6 w-6 text-ai" aria-hidden />
          <div className="flex flex-col gap-1">
            <h3 id="insights-empty" className="type-card-title">Understand your client&apos;s performance</h3>
            <p className="max-w-[55ch] text-sm text-text-2">AI reviews this client&apos;s data and recommends what to do next.</p>
          </div>
          {!ai ? (
            <AiUnavailable admin={user.role === "AGENCY_ADMIN"} align="center" />
          ) : canEdit ? (
            <GenerateSuggestionsButton clientId={clientId} query={query} hasExisting={false} prominent />
          ) : (
            <p className="text-sm text-text-3">Only the client&apos;s team can generate insights.</p>
          )}
        </section>
      )}

      <section id="insight-performance" aria-labelledby="q-performance" className={`flex scroll-mt-20 flex-col gap-3 ${hasReview ? "" : "border-t border-border pt-5"}`}>
        <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
          <Overview report={report} reportHref={hrefs.report} tools={tools} />
        </Suspense>
      </section>

      {hasReview && (
        <section id="insight-investigate" className="flex scroll-mt-20 flex-col gap-3 border-t border-border pt-5">
          <Suspense fallback={<SectionSkeleton cards={2} tallFirst={false} />}>
            <ClientInsightCards user={user} clientId={clientId} query={query} status={status} reviewId={reviewId} />
          </Suspense>
        </section>
      )}

      {/* Questions are answered only when someone asks; nothing is generated in advance. */}
      <section id="insight-ask" aria-labelledby="ask-heading" className="flex scroll-mt-20 flex-col gap-3 border-t border-border pt-5">
        {ai ? (
          <AskPanel clientId={clientId} query={query} />
        ) : (
          <>
            <h3 id="ask-heading" className="type-card-title">Ask AI</h3>
            <AiUnavailable admin={user.role === "AGENCY_ADMIN"} />
          </>
        )}
      </section>
    </section>
  );
}

async function Overview({ report, reportHref, tools }: { report: Promise<ClientReport>; reportHref: string; tools: ReactNode }) {
  return <PerformanceOverview rep={await report} reportHref={reportHref} tools={tools} />;
}
