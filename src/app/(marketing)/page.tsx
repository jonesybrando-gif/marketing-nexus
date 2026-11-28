import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { appLink, site } from "@/lib/site";
import { AiDemo } from "./ai-demo";
import { COMPARISON, DESCRIPTION, FAQ, FAQ_SHOWN, INTEGRATIONS, TITLE } from "./content";
import { EarlyAccessForm } from "./early-access-form";
import { PacingBoard } from "./pacing-board";
import { ActionQueueView, HeroPreview, ReportView, SeoView } from "./product-views";
import { CtaLink, ScrollDepth, StickyCta } from "./sticky-cta";

export const dynamic = "force-dynamic";

const SITE_URL = "https://www.marketingnexus.us/";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: site.appName,
    type: "website",
  },
};

// Structured data: no price, no rating (neither exists yet). FAQ answers are the visible answers.
function jsonLd() {
  const graph = [
    { "@type": "Organization", "@id": `${SITE_URL}#org`, name: site.company, url: SITE_URL },
    {
      "@type": "SoftwareApplication",
      name: site.appName,
      url: SITE_URL,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: DESCRIPTION,
      publisher: { "@id": `${SITE_URL}#org` },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

const OUTCOMES = ["Increase account manager capacity.", "Catch performance issues earlier.", "Reduce manual reporting work."];

const STEPS = [
  { t: "Connect your accounts", d: "Bring your clients’ marketing data together." },
  { t: "See what needs attention", d: "Monitor performance, budgets and priorities." },
  { t: "Act with confidence", d: "Investigate insights and communicate next steps." },
];

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "CLIENT_USER" && user.clientId ? `/clients/${user.clientId}` : "/dashboard");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />

      {/* 1. Hero and integrations */}
      <section className="mn-hero" aria-labelledby="hero-title">
        <div className="mn-wrap mn-hero-grid">
          <div className="mn-hero-copy">
            <p className="mn-eyebrow">The intelligent command center for digital agencies</p>
            <h1 id="hero-title">
              <span className="mn-h1-line">Know which clients need attention.</span> <span className="mn-h1-line mn-h1-quiet">Know what to do next.</span>
            </h1>
            <p className="mn-lede">Monitor client performance, forecast ad budgets and get AI-powered recommendations. All in one place.</p>
            <EarlyAccessForm position="hero" />
          </div>
          <div className="mn-hero-visual">
            <HeroPreview />
          </div>
        </div>
      </section>

      <section className="mn-integrations" aria-labelledby="int-title">
        <div className="mn-wrap">
          <h2 id="int-title" className="mn-int-title">
            Your clients&rsquo; marketing data, connected
          </h2>
          <ul className="mn-int-list">
            {INTEGRATIONS.map((i) => (
              <li key={i.name} className={i.status ? "is-soon" : undefined}>
                <span className="mn-glyph" style={{ background: i.color, color: i.ink ?? "#fff" }} aria-hidden>
                  {i.glyph}
                </span>
                <span className="mn-int-name">
                  {i.name}
                  {i.status && <span className="mn-int-status">{i.status}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mn-int-note">Rank tracking and site audits use your own DataForSEO account.</p>
        </div>
      </section>

      {/* 2. Competitive differentiation */}
      <section id="why" className="mn-dark mn-section" aria-labelledby="why-title">
        <div className="mn-wrap mn-why">
          <h2 id="why-title" className="mn-h2">
            More than another reporting dashboard.
          </h2>
          <table className="mn-compare">
            <caption className="mn-sr">Traditional reporting workflows compared with Marketing Nexus</caption>
            <thead>
              <tr>
                <th scope="col">Traditional reporting workflows</th>
                <th scope="col">{site.appName}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((c) => (
                <tr key={c.before}>
                  <td data-label="Traditional reporting">{c.before}</td>
                  <td data-label={site.appName}>{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mn-why-close">From reporting on performance to proactively managing it.</p>
        </div>
      </section>

      {/* 3. Agency command center */}
      <div id="product">
        <section id="command-center" className="mn-section" aria-labelledby="cc-title">
          <div className="mn-wrap">
            <div className="mn-head">
              <p className="mn-kicker">Agency command center</p>
              <h2 id="cc-title" className="mn-h2">
                Every client. One clear view.
              </h2>
              <p className="mn-body">See which accounts need attention and where your team should focus.</p>
            </div>
            <ActionQueueView />
          </div>
        </section>
      </div>

      {/* 4. Budget pacing, then a light route to the form */}
      <section id="budget-pacing" className="mn-section mn-section-alt mn-pacing-sec" aria-labelledby="bp-title">
        <div className="mn-wrap">
          <div className="mn-head mn-head-split">
            <div>
              <p className="mn-kicker">Budget pacing</p>
              <h2 id="bp-title" className="mn-h2">
                No more month-end budget surprises.
              </h2>
            </div>
            <div>
              <p className="mn-body">Track spend hourly, forecast month-end totals and see recommended daily spend.</p>
              <p className="mn-pull">Fix the budget on the 9th, not the 31st.</p>
            </div>
          </div>
          <PacingBoard />
          <div className="mn-cta-strip">
            <p>See where your own clients&rsquo; budgets are headed.</p>
            <CtaLink position="pacing" />
          </div>
        </div>
      </section>

      {/* 5. Cross-channel intelligence and SEO */}
      <section id="intelligence" className="mn-section" aria-labelledby="ai-title">
        <div className="mn-wrap">
          <div className="mn-head">
            <p className="mn-kicker">Cross-channel intelligence</p>
            <h2 id="ai-title" className="mn-h2">
              Answers, not just analytics.
            </h2>
            <p className="mn-body">Understand what changed, why it matters and what to do next.</p>
          </div>
          <AiDemo />

          <div id="seo" className="mn-feature mn-subsection">
            <div className="mn-feature-copy">
              <p className="mn-kicker">SEO and website intelligence</p>
              <h2 id="seo-title" className="mn-h2">
                Connect rankings to results.
              </h2>
              <p className="mn-body">Understand how organic visibility relates to traffic, conversions and client performance.</p>
            </div>
            <SeoView />
          </div>
        </div>
      </section>

      {/* 6. Client reporting and agency profitability */}
      <section id="reporting" className="mn-section mn-section-alt" aria-labelledby="rep-title">
        <div className="mn-wrap">
          <div className="mn-feature mn-feature-flip">
            <div className="mn-feature-copy">
              <p className="mn-kicker">Client reporting</p>
              <h2 id="rep-title" className="mn-h2">
                Better reports. Less work.
              </h2>
              <p className="mn-body">Deliver branded client reports with actionable, agency-approved insights.</p>
              <ul className="mn-labels" aria-label="Ways to share reports">
                <li>Shareable links</li>
                <li>Client portals</li>
                <li>Scheduled PDFs</li>
              </ul>
              <p className="mn-assure">Your team approves AI-written insights before any client sees them.</p>
            </div>
            <ReportView />
          </div>

          <div id="productivity" className="mn-profit mn-subsection">
            <div>
              <h2 id="prod-title" className="mn-h2">
                More clients. Less overhead.
              </h2>
              <p className="mn-body">Give your team more time for strategy and less time gathering data, investigating performance and assembling reports.</p>
            </div>
            <ol className="mn-outcomes">
              {OUTCOMES.map((o, i) => (
                <li key={o}>
                  <span className="mn-outcome-n" aria-hidden>
                    0{i + 1}
                  </span>
                  {o}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* 7. How it works, credibility and trust */}
      <section id="how" className="mn-section" aria-labelledby="how-title">
        <div className="mn-wrap">
          <h2 id="how-title" className="mn-h2">
            How it works
          </h2>
          <ol className="mn-how">
            {STEPS.map((s, i) => (
              <li key={s.t}>
                <span className="mn-how-n" aria-hidden>
                  {i + 1}
                </span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>

          <div id="trust" className="mn-trust mn-subsection">
            <div>
              <h2 id="trust-title" className="mn-h2">
                Built by agency operators. For agency operators.
              </h2>
              <p className="mn-body">Designed around the daily work of agency teams: pacing, monitoring, reporting and client communication.</p>
            </div>
            <ul className="mn-trust-list">
              <li>Reads your data, never changes it.</li>
              <li>Your agency approves every client-facing insight.</li>
              <li>Insights cite the connected data behind them.</li>
              <li>
                Transparent data handling: read our <Link href="/privacy">privacy policy</Link> and <Link href="/privacy#google">Google data use</Link>.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 8. Early access and FAQ (footer follows in the layout) */}
      <section id="start" className="mn-section mn-section-start" aria-labelledby="start-title">
        <div className="mn-wrap">
          <div className="mn-start">
            <div>
              <p className="mn-kicker mn-kicker-dark">Early access</p>
              <h2 id="start-title">See what you&rsquo;ve been missing.</h2>
              <p className="mn-start-sub">Connect your first client and discover what {site.appName} can uncover in your marketing data.</p>
            </div>
            <div className="mn-start-form">
              <EarlyAccessForm position="start" tone="dark" help="start" />
              <p className="mn-start-signin">
                Already have an account? <a href={appLink("/login")}>Sign in</a>
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="mn-section mn-section-tight" aria-labelledby="faq-title">
        <div className="mn-wrap mn-faq">
          <h2 id="faq-title" className="mn-h2">
            Questions agencies ask
          </h2>
          <div>
            {FAQ.slice(0, FAQ_SHOWN).map((f, i) => <FaqItem key={f.q} q={f.q} a={f.a} open={i === 0} />)}
            {/* The rest stay in the HTML (and the FAQ structured data), one click away. */}
            <details className="mn-faq-more">
              <summary>
                <span className="mn-faq-more-closed">More questions ({FAQ.length - FAQ_SHOWN})</span>
                <span className="mn-faq-more-open">Fewer questions</span>
              </summary>
              {FAQ.slice(FAQ_SHOWN).map((f) => <FaqItem key={f.q} q={f.q} a={f.a} />)}
            </details>
          </div>
        </div>
      </section>

      <StickyCta />
      <ScrollDepth />
    </>
  );
}

function FaqItem({ q, a, open = false }: { q: string; a: string; open?: boolean }) {
  return (
    <details open={open}>
      <summary>
        <h3>{q}</h3>
        <span className="mn-plus" aria-hidden />
      </summary>
      <p>{a}</p>
    </details>
  );
}
