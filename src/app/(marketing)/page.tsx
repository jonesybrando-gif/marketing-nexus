import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Clock3, Eye, FileCheck2, ListChecks, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/server/auth";
import { appLink, site } from "@/lib/site";
import { AiDemo } from "./ai-demo";
import { DESCRIPTION, FAQ, FOUNDER_NOTE, INTEGRATIONS, TITLE } from "./content";
import { EarlyAccessForm } from "./early-access-form";
import { PacingBoard } from "./pacing-board";
import { ActionQueueView, HeroPreview, NextStepsView, ReportView, SeoView } from "./product-views";
import { TrackedLink } from "./site-header";
import { CTA_COOKIE, isCtaVariant, type CtaVariant } from "./signup-copy";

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

const OUTCOMES = [
  { t: "Catch issues earlier", d: "Know when client performance changes instead of discovering problems during the monthly reporting cycle." },
  { t: "Manage budgets with confidence", d: "See where spending is headed and what daily spend is needed to stay on target." },
  { t: "Give your team clear priorities", d: "Help account managers understand which clients need attention and where to focus first." },
  { t: "Spend less time assembling reports", d: "Turn connected marketing data and approved insights into clear client communication." },
];

const SHIFT = [
  { from: "Opening every account, every morning", to: "One ranked queue across all your clients" },
  { from: "An hour of digging when a number moves", to: "An answer with the figures behind it" },
  { from: "Finding budget problems at month-end", to: "A forecast and the daily spend that fixes it" },
  { from: "Assembling reports by hand", to: "Approved summaries in a branded report" },
];

const STEPS = [
  { t: "Connect your accounts", d: "Connect supported advertising and analytics platforms and organize them by client." },
  { t: "Set your budgets and priorities", d: "Configure client budgets and the monitoring settings that apply." },
  { t: "Know what needs attention", d: "Review performance changes, budget forecasts and recommended next steps." },
  { t: "Act and communicate", d: "Prioritize the work that matters and share approved insights through branded client reports." },
];

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "CLIENT_USER" && user.clientId ? `/clients/${user.clientId}` : "/dashboard");
  // CTA label test: a returning visitor keeps their variant; new visitors are split 50/50.
  const saved = (await cookies()).get(CTA_COOKIE)?.value;
  const variant: CtaVariant = isCtaVariant(saved) ? saved : Math.random() < 0.5 ? "benefit" : "plain";

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />

      {/* 1. Hero */}
      <section className="mn-hero" aria-labelledby="hero-title">
        <div className="mn-wrap mn-hero-grid">
          <div className="mn-hero-copy">
            <p className="mn-eyebrow">The intelligent command center for agencies</p>
            <h1 id="hero-title">
              <span className="mn-h1-line">Know which clients need attention.</span> <span className="mn-h1-line mn-h1-quiet">Know exactly what to do next.</span>
            </h1>
            <p className="mn-lede">
              {site.appName} monitors your clients&rsquo; advertising, SEO and analytics in one place, helping your team catch performance issues, stay on budget and
              prioritize the work that matters most.
            </p>
            <EarlyAccessForm position="hero" variant={variant} />
            <TrackedLink href="#product" event="cta_secondary_click" params={{ position: "hero" }} className="mn-text-link">
              See how it works <span aria-hidden>→</span>
            </TrackedLink>
          </div>
          <div className="mn-hero-visual">
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* 2. Integrations */}
      <section className="mn-integrations" aria-labelledby="int-title">
        <div className="mn-wrap">
          <h2 id="int-title" className="mn-int-title">
            Your clients&rsquo; marketing data. Finally connected.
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
          <p className="mn-int-note">Rank tracking and site audits run on your own DataForSEO account. Product names are trademarks of their owners; no endorsement implied.</p>
        </div>
      </section>

      {/* 3. Pain points and outcomes */}
      <section id="why" className="mn-dark mn-section" aria-labelledby="why-title">
        <div className="mn-wrap">
          <div className="mn-split-head">
            <h2 id="why-title" className="mn-h2">
              Managing more clients shouldn&rsquo;t mean more chaos.
            </h2>
            <p className="mn-body">
              As your agency grows, so does the time spent checking accounts, monitoring budgets, investigating performance changes and preparing client reports.{" "}
              {site.appName} brings that work together so your team can focus on improving results.
            </p>
          </div>
          <ol className="mn-outcomes">
            {OUTCOMES.map((o, i) => (
              <li key={o.t}>
                <span className="mn-outcome-n" aria-hidden>
                  0{i + 1}
                </span>
                <h3>{o.t}</h3>
                <p>{o.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. Command center */}
      <div id="product">
        <section id="command-center" className="mn-section" aria-labelledby="cc-title">
          <div className="mn-wrap">
            <div className="mn-split-head">
              <div>
                <p className="mn-kicker">Agency command center</p>
                <h2 id="cc-title" className="mn-h2">
                  Start every day knowing where to focus.
                </h2>
              </div>
              <div>
                <p className="mn-body">
                  See which client accounts need attention, understand why they have been flagged and prioritize the work that matters most, without opening multiple
                  platforms.
                </p>
                <ul className="mn-checks">
                  <li>Monitor performance across your whole client portfolio</li>
                  <li>Spot budget and performance issues as they develop</li>
                  <li>Work through clients by urgency, critical first</li>
                  <li>See the evidence behind every flag</li>
                </ul>
              </div>
            </div>
            <ActionQueueView />
            <div className="mn-cc-foot">
              <div className="mn-cc-explain">
                <h3 className="mn-h3">Monitoring that runs itself. AI when you ask.</h3>
                <dl className="mn-def">
                  <div>
                    <dt>Every hour, automatically</dt>
                    <dd>The queue, budget forecasts and alerts are calculated from each client&rsquo;s data. No AI involved, nothing to set off.</dd>
                  </div>
                  <div>
                    <dt>When you click Brief me</dt>
                    <dd>AI writes a short briefing across all your clients: what changed, who needs you today and which budgets are at risk.</dd>
                  </div>
                  <div>
                    <dt>From recommendation to plan</dt>
                    <dd>Next steps start as drafts only your team sees. Approve one and it becomes the plan your client sees; mark it done when it&rsquo;s done.</dd>
                  </div>
                </dl>
              </div>
              <NextStepsView />
            </div>
          </div>
        </section>
      </div>

      {/* 5. Budget pacing */}
      <section id="budget-pacing" className="mn-section mn-section-alt" aria-labelledby="bp-title">
        <div className="mn-wrap">
          <div className="mn-split-head">
            <div>
              <p className="mn-kicker">Proactive budget management</p>
              <h2 id="bp-title" className="mn-h2">
                Know where every budget is headed.
              </h2>
            </div>
            <div>
              <p className="mn-body">Monitor advertising spend throughout the month, forecast where budgets will land and see the daily spend needed to stay on target.</p>
              <p className="mn-pull">
                Fix the budget on the 9th, not the 31st. <span>{site.appName} flags it; your team makes the change in the ad platform.</span>
              </p>
            </div>
          </div>
          <PacingBoard />
          <dl className="mn-specs">
            <div>
              <dt>Hourly pacing</dt>
              <dd>Spend is compared with every budget each hour.</dd>
            </div>
            <div>
              <dt>Forecast and daily target</dt>
              <dd>Where the month will land, and the daily spend that lands on budget.</dd>
            </div>
            <div>
              <dt>Alerts</dt>
              <dd>Overspending, underspending, sudden spikes and stalled spend.</dd>
            </div>
            <div>
              <dt>Any level</dt>
              <dd>Budgets for a client, a platform account or a single campaign.</dd>
            </div>
            <div>
              <dt>Monthly or flight</dt>
              <dd>Repeat every month, or set a custom date range that doesn&rsquo;t repeat.</dd>
            </div>
            <div>
              <dt>Budget history</dt>
              <dd>Every revision is kept, so you can see what changed and when.</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 6. Cross-channel intelligence */}
      <section id="intelligence" className="mn-section" aria-labelledby="ai-title">
        <div className="mn-wrap">
          <div className="mn-split-head">
            <div>
              <p className="mn-kicker">Cross-channel marketing intelligence</p>
              <h2 id="ai-title" className="mn-h2">
                Stop switching between dashboards to find the answer.
              </h2>
            </div>
            <p className="mn-body">
              {site.appName} brings advertising, organic search, website analytics and other connected data together to help explain performance changes and identify
              meaningful next steps. Every answer separates what the data shows from what may explain it.
            </p>
          </div>
          <AiDemo />
        </div>
      </section>

      {/* 7. SEO */}
      <section id="seo" className="mn-section mn-section-alt" aria-labelledby="seo-title">
        <div className="mn-wrap mn-feature">
          <div className="mn-feature-copy">
            <p className="mn-kicker">Organic search intelligence</p>
            <h2 id="seo-title" className="mn-h2">
              See what changed in search, and why it matters.
            </h2>
            <p className="mn-body">
              Connect keyword rankings, Search Console data and website analytics to understand how changes in organic visibility relate to traffic, conversions and client
              performance.
            </p>
            <ul className="mn-checks">
              <li>Daily keyword positions, with the changes that matter highlighted</li>
              <li>Search Console clicks, impressions and queries</li>
              <li>Organic traffic, website goals and landing page performance from GA4</li>
              <li>Scheduled technical site audits with a health score and fixes</li>
            </ul>
          </div>
          <SeoView />
        </div>
      </section>

      {/* 8. Client reporting */}
      <section id="reporting" className="mn-section" aria-labelledby="rep-title">
        <div className="mn-wrap mn-feature mn-feature-flip">
          <div className="mn-feature-copy">
            <p className="mn-kicker">Client reporting</p>
            <h2 id="rep-title" className="mn-h2">
              Turn better insights into better client conversations.
            </h2>
            <p className="mn-body">
              Give clients a clear understanding of what happened, what it means and what your team is doing next, with branded reports that are easy to understand.
            </p>
            <dl className="mn-def mn-def-tight">
              <div>
                <dt>Shareable links</dt>
                <dd>Live report links, with an optional password and expiry date.</dd>
              </div>
              <div>
                <dt>Client portal</dt>
                <dd>Give each client a login to their own dashboard.</dd>
              </div>
              <div>
                <dt>Scheduled PDFs</dt>
                <dd>Branded reports emailed weekly or monthly.</dd>
              </div>
            </dl>
            <p className="mn-assure">
              <FileCheck2 aria-hidden size={18} /> Your agency reviews AI-generated insights before they are shared with clients.
            </p>
          </div>
          <ReportView />
        </div>
      </section>

      {/* 9. Productivity and difference */}
      <section id="productivity" className="mn-section mn-section-alt" aria-labelledby="prod-title">
        <div className="mn-wrap">
          <div className="mn-split-head">
            <h2 id="prod-title" className="mn-h2">
              Grow your agency without growing your workload at the same rate.
            </h2>
            <p className="mn-body">
              Spend less time checking dashboards, investigating routine performance changes and assembling reports. Give your team more time for strategy, optimization
              and client relationships.
            </p>
          </div>
          <div className="mn-diff" role="list" aria-label="How Marketing Nexus differs">
            <div role="listitem">
              <p className="mn-diff-who">Reporting tools</p>
              <p className="mn-diff-what">tell you what happened.</p>
            </div>
            <div role="listitem">
              <p className="mn-diff-who">Intelligence tools</p>
              <p className="mn-diff-what">help explain why.</p>
            </div>
            <div role="listitem" className="is-us">
              <p className="mn-diff-who">{site.appName}</p>
              <p className="mn-diff-what">shows what needs attention and what to do next.</p>
            </div>
          </div>
          <table className="mn-shift">
            <caption className="mn-sr">Where the time goes, before and with Marketing Nexus</caption>
            <thead>
              <tr>
                <th scope="col">Where the time goes today</th>
                <th scope="col">With {site.appName}</th>
              </tr>
            </thead>
            <tbody>
              {SHIFT.map((s) => (
                <tr key={s.from}>
                  <td>{s.from}</td>
                  <td>{s.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 10. How it works */}
      <section id="how" className="mn-section" aria-labelledby="how-title">
        <div className="mn-wrap">
          <h2 id="how-title" className="mn-h2 mn-h2-narrow">
            From connected data to confident decisions.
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
        </div>
      </section>

      {/* 11. Founder credibility and trust */}
      <section id="trust" className="mn-section mn-section-alt" aria-labelledby="trust-title">
        <div className="mn-wrap mn-trust">
          <div>
            <p className="mn-kicker">Built for agencies</p>
            <h2 id="trust-title" className="mn-h2">
              Built by agency operators. For agency operators.
            </h2>
            <p className="mn-body">
              {site.appName} was built from firsthand experience managing paid media and digital marketing across large client portfolios. It is designed around the
              everyday work agency teams do, from budget pacing and performance monitoring to reporting and client communication.
            </p>
            {FOUNDER_NOTE && <p className="mn-body mn-founder">{FOUNDER_NOTE}</p>}
          </div>
          <ul className="mn-trust-list">
            <li>
              <Eye aria-hidden size={20} />
              <div>
                <h3>Only reads your data</h3>
                <p>{site.appName} never creates, edits or pauses campaigns, ads or budgets. No automatic changes, ever.</p>
              </div>
            </li>
            <li>
              <ShieldCheck aria-hidden size={20} />
              <div>
                <h3>You approve what clients see</h3>
                <p>AI summaries and next steps stay drafts until your team approves them.</p>
              </div>
            </li>
            <li>
              <ListChecks aria-hidden size={20} />
              <div>
                <h3>Every figure has a source</h3>
                <p>Answers name the platform and the numbers they used. Ad conversions and website goals are kept apart.</p>
              </div>
            </li>
            <li>
              <Clock3 aria-hidden size={20} />
              <div>
                <h3>Fresh, and honest about it</h3>
                <p>Sources are checked hourly and rankings daily. Recent days still being counted are marked.</p>
              </div>
            </li>
            <li>
              <FileCheck2 aria-hidden size={20} />
              <div>
                <h3>Documented data handling</h3>
                <p>
                  Read the <Link href="/privacy">privacy policy</Link> and <Link href="/privacy#google">how we handle Google data</Link>.
                </p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      {/* 12. Early access */}
      <section id="start" className="mn-section" aria-labelledby="start-title">
        <div className="mn-wrap">
          <div className="mn-start">
            <div>
              <p className="mn-kicker mn-kicker-dark">Early access</p>
              <h2 id="start-title">See what {site.appName} can uncover in your own accounts.</h2>
              <p className="mn-start-sub">
                We&rsquo;re onboarding agencies through early access. Connect your first client with our team and experience {site.appName} using your own marketing data.
              </p>
              <ol className="mn-start-steps">
                <li>Enter your work email.</li>
                <li>Receive an invitation to schedule a setup call.</li>
                <li>Connect your first client with our team.</li>
                <li>Explore your insights, budget forecasts and reporting.</li>
              </ol>
            </div>
            <div className="mn-start-form">
              <EarlyAccessForm position="start" variant={variant} tone="dark" />
              <p className="mn-start-signin">
                Already have an account? <a href={appLink("/login")}>Sign in</a>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 13. FAQ */}
      <section id="faq" className="mn-section mn-section-tight" aria-labelledby="faq-title">
        <div className="mn-wrap mn-faq">
          <h2 id="faq-title" className="mn-h2">
            Questions agencies ask
          </h2>
          <div>
            {FAQ.map((f, i) => (
              <details key={f.q} open={i === 0}>
                <summary>
                  <h3>{f.q}</h3>
                  <span className="mn-plus" aria-hidden />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 14. Final CTA */}
      <section className="mn-final" aria-labelledby="final-title">
        <div className="mn-wrap mn-final-inner">
          <h2 id="final-title">Run your agency with fewer surprises.</h2>
          <p>Know what changed, understand what matters and give your team a clear direction for what to do next.</p>
          <EarlyAccessForm position="final" variant={variant} />
        </div>
      </section>
    </>
  );
}
