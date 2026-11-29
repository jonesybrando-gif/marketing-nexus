import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Mail, Share2, Sparkles } from "lucide-react";
import type { SessionUser } from "@/lib/access";
import type { ClientReport } from "@/server/client-report";
import { aiConfigured } from "@/server/ai/assistant";
import { SectionSkeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { SummaryRow } from "./summary-row";
import { AskPanel } from "./ask-panel";
import { ClientInsightCards } from "./insight-cards";

/**
 * A client's Insights, organised around four questions (brief section 19),
 * each answered by something that already exists: the Performance Summary,
 * the ask-a-question assistant (on request only), the AI suggestions review
 * and the client email composer. Nothing here generates on its own.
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
    { href: ai ? "#insight-ask" : `${hrefs.report}#report-summary`, label: "What changed this month?" },
    { href: "#insight-investigate", label: "What should I investigate?" },
    { href: "#insight-tell", label: "What should I tell the client?" },
  ];
  return (
    <section className="card-frame card-pad flex flex-col gap-6" aria-labelledby="insights-heading">
      <div className="flex flex-col gap-3">
        <div>
          <h2 id="insights-heading" className="flex items-center gap-1.5 type-section-title text-text"><Sparkles className="h-4 w-4 text-brand-text" aria-hidden /> Insights</h2>
          <p className="type-small text-text-3">Only your team sees these.</p>
        </div>
        <nav aria-label="Questions" className="flex flex-wrap gap-2">
          {questions.map((q) => (
            <a key={q.label} href={q.href} className="inline-flex min-h-11 items-center rounded-full border border-border px-3 text-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-9">
              {q.label}
            </a>
          ))}
        </nav>
      </div>

      <section id="insight-performance" aria-labelledby="q-performance" className="flex scroll-mt-20 flex-col gap-2">
        <h3 id="q-performance" className="text-sm font-semibold">How is this client performing?</h3>
        <Suspense fallback={<SectionSkeleton cards={1} tallFirst={false} />}>
          <Summary report={report} reportHref={hrefs.report} />
        </Suspense>
      </section>

      {/* "What changed this month?" and the other questions can be asked here; nothing is generated until someone asks. */}
      {ai && (
        <div id="insight-ask" className="scroll-mt-20 border-t border-border pt-5">
          <AskPanel clientId={clientId} query={query} />
        </div>
      )}

      <div id="insight-investigate" className="scroll-mt-20 border-t border-border pt-5">
        <p className="mb-2 text-sm font-semibold">What should I investigate?</p>
        <Suspense fallback={<SectionSkeleton cards={2} tallFirst={false} />}>
          <ClientInsightCards user={user} clientId={clientId} query={query} status={status} reviewId={reviewId} />
        </Suspense>
      </div>

      <section id="insight-tell" aria-labelledby="q-tell" className="flex scroll-mt-20 flex-col gap-2 border-t border-border pt-5">
        <h3 id="q-tell" className="text-sm font-semibold">What should I tell the client?</h3>
        <div className="flex flex-wrap gap-2">
          <Link href={hrefs.email} className={buttonVariants({ variant: "outline" })}><Mail className="h-4 w-4" aria-hidden /> Draft an email</Link>
          <Link href={hrefs.share} className={buttonVariants({ variant: "ghost" })}><Share2 className="h-4 w-4" aria-hidden /> Share the report <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
      </section>
    </section>
  );
}

async function Summary({ report, reportHref }: { report: Promise<ClientReport>; reportHref: string }) {
  return <SummaryRow rep={await report} reportHref={reportHref} />;
}
