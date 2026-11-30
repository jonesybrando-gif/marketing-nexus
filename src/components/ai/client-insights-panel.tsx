import Link from "next/link";
import { Suspense } from "react";
import { Mail, Share2, Sparkles } from "lucide-react";
import type { SessionUser } from "@/lib/access";
import type { ClientReport } from "@/server/client-report";
import { aiConfigured } from "@/server/ai/assistant";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { SummaryRow } from "./summary-row";
import { AskPanel } from "./ask-panel";
import { AiUnavailable } from "./ai-unavailable";
import { ClientInsightCards } from "./insight-cards";

/**
 * A client's Insights, organised around three questions, each answered by
 * something that already exists: How is this client performing? (the
 * Performance Summary, with the tools to tell the client), What should I
 * improve? (the AI suggestions review) and Ask about this client (the
 * assistant, on request only). Nothing here generates on its own.
 */
export function ClientInsightsPanel({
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
  const questions = [
    { href: "#insight-performance", label: "How is this client performing?" },
    { href: "#insight-investigate", label: "What should I improve?" },
    { href: "#insight-ask", label: "Ask about this client" },
  ];
  return (
    <section className="card-frame card-pad flex flex-col gap-6" aria-labelledby="insights-heading">
      <div className="flex flex-col gap-3">
        <div>
          <h2 id="insights-heading" className="flex items-center gap-1.5 type-section-title text-text"><Sparkles className="h-4 w-4 text-ai" aria-hidden /> Insights</h2>
          <p className="type-small text-text-3">Only your team sees these.</p>
        </div>
        <nav aria-label="Questions" className="flex flex-wrap gap-2">
          {questions.map((q) => (
            <a key={q.href} href={q.href} className="inline-flex min-h-11 items-center rounded-full border border-border px-3 text-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-9">
              {q.label}
            </a>
          ))}
        </nav>
      </div>

      <section id="insight-performance" aria-labelledby="q-performance" className="flex scroll-mt-20 flex-col gap-3">
        <h3 id="q-performance" className="type-card-title">How is this client performing?</h3>
        <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
          <Summary report={report} reportHref={hrefs.report} />
        </Suspense>
        {/* Telling the client: the email composer and the share link (approval rules unchanged). */}
        <div id="insight-tell" className="flex scroll-mt-20 flex-wrap items-center gap-2">
          <Link href={hrefs.email} className={buttonVariants({ variant: "outline", size: "sm", className: "max-md:min-h-11" })}><Mail className="h-4 w-4" aria-hidden /> Draft an email</Link>
          <Link href={hrefs.share} className={buttonVariants({ variant: "ghost", size: "sm", className: "max-md:min-h-11" })}><Share2 className="h-4 w-4" aria-hidden /> Share the report</Link>
        </div>
      </section>

      <section id="insight-investigate" aria-labelledby="q-improve" className="flex scroll-mt-20 flex-col gap-3 border-t border-border pt-5">
        <h3 id="q-improve" className="type-card-title">What should I improve?</h3>
        <Suspense fallback={<SectionSkeleton cards={2} tallFirst={false} />}>
          <ClientInsightCards user={user} clientId={clientId} query={query} status={status} reviewId={reviewId} />
        </Suspense>
      </section>

      {/* Questions are answered only when someone asks; nothing is generated in advance. */}
      <section id="insight-ask" aria-labelledby="ask-heading" className="flex scroll-mt-20 flex-col gap-3 border-t border-border pt-5">
        {ai ? (
          <AskPanel clientId={clientId} query={query} />
        ) : (
          <>
            <h3 id="ask-heading" className="type-card-title">Ask about this client</h3>
            <AiUnavailable admin={user.role === "AGENCY_ADMIN"} />
          </>
        )}
      </section>
    </section>
  );
}

async function Summary({ report, reportHref }: { report: Promise<ClientReport>; reportHref: string }) {
  return <SummaryRow rep={await report} reportHref={reportHref} />;
}
