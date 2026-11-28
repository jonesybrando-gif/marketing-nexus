// HTML recreations of real Marketing Nexus screens, filled with the sample
// agency in ./sample-data. They mirror the app's Home (briefing and action
// queue), next steps, rankings and client report, and show nothing the app
// doesn't do. Server components: no JavaScript ships for any of them.

import { BRIEFING, EXCEPTIONS, MONTH, PORTFOLIO, QUEUE, DAY } from "./sample-data";

function SampleTag() {
  return <span className="mn-sample">Sample data</span>;
}

/** Looks like the app's button; not a control on this page. */
function FakeButton({ children, primary }: { children: React.ReactNode; primary?: boolean }) {
  return (
    <span className={`mn-fake-btn${primary ? " is-primary" : ""}`} aria-hidden>
      {children}
    </span>
  );
}

/* ---------- Hero: Home, agency-wide ---------- */

export function HeroPreview() {
  return (
    <figure className="mn-frame mn-hero-frame" aria-labelledby="hero-preview-caption">
      <figcaption id="hero-preview-caption" className="mn-sr">
        Example of the Marketing Nexus home screen for an agency with {PORTFOLIO.monitored} clients: {PORTFOLIO.attention} need attention and {PORTFOLIO.onTrack} are on track,
        with an AI briefing of today&apos;s priorities. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Home <span className="muted">· Thursday, {MONTH} {DAY}</span>
        </span>
        <SampleTag />
      </div>

      <dl className="mn-stats">
        <div>
          <dt>Clients monitored</dt>
          <dd>{PORTFOLIO.monitored}</dd>
        </div>
        <div>
          <dt>
            <span className="mn-dot mn-dot-critical" aria-hidden /> Need attention
          </dt>
          <dd>{PORTFOLIO.attention}</dd>
        </div>
        <div>
          <dt>
            <span className="mn-dot mn-dot-good" aria-hidden /> On track
          </dt>
          <dd>{PORTFOLIO.onTrack}</dd>
        </div>
        <div className="mn-stats-budget">
          <dt>
            <span className="mn-dot mn-dot-watch" aria-hidden /> Budgets off pace
          </dt>
          <dd>{EXCEPTIONS.over + EXCEPTIONS.under}</dd>
        </div>
      </dl>

      <div className="mn-brief">
        <div className="mn-brief-head">
          <div>
            <p className="mn-brief-title">
              <SparkIcon /> Daily briefing
            </p>
            <p className="mn-brief-meta">Written by AI at {BRIEFING.writtenAt}, when you clicked Brief me · internal, never shown to clients</p>
          </div>
          <FakeButton>Brief me again</FakeButton>
        </div>
        <p className="mn-brief-headline">{BRIEFING.headline}</p>
        <p className="mn-brief-label">Today&apos;s priorities</p>
        <ol className="mn-brief-list">
          {BRIEFING.priorities.map((p, i) => (
            <li key={p.client} className={i > 2 ? "hide-xs" : undefined}>
              <span className="mn-num" aria-hidden>
                {i + 1}
              </span>
              <span>
                <strong>{p.client}:</strong> {p.action}
                <span className="mn-brief-why">{p.why}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mn-brief-foot">Suggestions only; nothing has been changed in any ad account.</p>
      </div>
    </figure>
  );
}

function SparkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mn-spark">
      <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z" />
    </svg>
  );
}

/* ---------- Command center: the action queue ---------- */

export function ActionQueueView() {
  const chips = [
    { label: "Critical", n: EXCEPTIONS.critical, tone: "critical" },
    { label: "Over budget", n: EXCEPTIONS.over, tone: "critical" },
    { label: "Under budget", n: EXCEPTIONS.under, tone: "watch" },
    { label: "Data or connection problems", n: EXCEPTIONS.connection, tone: "watch" },
  ];
  return (
    <figure className="mn-frame mn-queue-frame" aria-labelledby="queue-caption">
      <figcaption id="queue-caption" className="mn-sr">
        Example of the action queue: {QUEUE.length} of {PORTFOLIO.monitored} clients need attention, critical first, each with the evidence, the budget impact and one next step. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Home <span className="muted">· checked hourly</span>
        </span>
        <SampleTag />
      </div>
      <ul className="mn-chips">
        {chips.map((c) => (
          <li key={c.label}>
            <span>
              <span className={`mn-dot mn-dot-${c.tone}`} aria-hidden /> {c.label}
            </span>
            <strong className={c.tone === "critical" ? "tone-down" : undefined}>{c.n}</strong>
          </li>
        ))}
      </ul>
      <div className="mn-queue">
        <div className="mn-queue-head">
          <p>
            Action queue <span className="muted">· {QUEUE.length} of {PORTFOLIO.monitored} clients</span>
          </p>
          <span className="mn-link-ish" aria-hidden>Open in Clients</span>
        </div>
        <table className="mn-table mn-queue-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="mn-sr">Severity</span>
              </th>
              <th scope="col">Client</th>
              <th scope="col">Issue and evidence</th>
              <th scope="col" className="hide-sm">Budget impact</th>
              <th scope="col" className="right">Next step</th>
            </tr>
          </thead>
          <tbody>
            {QUEUE.map((r) => (
              <tr key={r.client}>
                <td className="mn-queue-dot">
                  <span className={`mn-dot mn-dot-${r.tier}`} aria-hidden />
                  <span className="mn-sr">{r.tier === "critical" ? "Critical" : "Watch"}</span>
                </td>
                <th scope="row">
                  {r.client}
                  <span className="mn-cell-sub">{r.platforms}</span>
                </th>
                <td>
                  <span className={r.tier === "critical" ? "mn-issue is-critical" : "mn-issue"}>{r.issue}</span>
                  {r.also && <span className="mn-cell-sub">Also: {r.also}</span>}
                  {r.impact && <span className="mn-cell-sub show-sm">{r.impact}</span>}
                </td>
                <td className="hide-sm nowrap muted-2">{r.impact ?? <span className="muted">—</span>}</td>
                <td className="right">
                  <FakeButton>{r.next}</FakeButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/* ---------- Command center: next steps workflow ---------- */

const STEPS = [
  { status: "draft", label: "Draft · hidden", source: "Drafted by AI", text: "Cover “emergency dentist” with paid search while organic rankings recover." },
  { status: "planned", label: "Planned · client sees", source: "From an AI recommendation", text: "Lower “Implants, Search” to about $90 a day so October lands on budget." },
  { status: "done", label: "Done Oct 9", source: null, text: "Added call extensions to the Search campaign." },
] as const;

export function NextStepsView() {
  return (
    <figure className="mn-frame mn-steps-frame" aria-labelledby="steps-caption">
      <figcaption id="steps-caption" className="mn-sr">
        Example of one client&apos;s next steps moving from Draft (hidden from the client) to Planned (the client sees it) to Done. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Harbor Dental <span className="muted">· Next steps</span>
        </span>
        <SampleTag />
      </div>
      <ol className="mn-steps">
        {STEPS.map((s) => (
          <li key={s.status}>
            <p className="mn-steps-meta">
              <span className={`mn-status st-${s.status}`}>{s.label}</span>
              {s.source && <span className="muted">{s.source}</span>}
            </p>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/* ---------- SEO: rankings, Search Console, site audit ---------- */

const KEYWORDS = [
  { kw: "emergency dentist", pos: 6, change: -4, clicks: 212 },
  { kw: "dentist near me", pos: 9, change: -6, clicks: 148 },
  { kw: "teeth whitening harbor city", pos: 2, change: 3, clicks: 96 },
  { kw: "dental implants cost", pos: 4, change: 1, clicks: 74 },
  { kw: "invisalign harbor city", pos: 11, change: 0, clicks: 31 },
];

export function SeoView() {
  return (
    <figure className="mn-frame mn-seo-frame" aria-labelledby="seo-caption">
      <figcaption id="seo-caption" className="mn-sr">
        Example of one client&apos;s organic search: keyword positions with Search Console clicks, organic totals, the landing page that lost the most clicks and site audit
        findings. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Harbor Dental <span className="muted">· Organic search, Oct 1–14</span>
        </span>
        <SampleTag />
      </div>
      <div className="mn-seo-body">
        <div className="mn-seo-main">
          <table className="mn-table mn-rank-table">
            <thead>
              <tr>
                <th scope="col">Keyword</th>
                <th scope="col" className="num">Position</th>
                <th scope="col" className="num">Change</th>
                <th scope="col" className="num hide-sm">Clicks</th>
              </tr>
            </thead>
            <tbody>
              {KEYWORDS.map((k) => (
                <tr key={k.kw} className={k.change <= -3 ? "is-flagged" : undefined}>
                  <th scope="row">{k.kw}</th>
                  <td className="num">{k.pos}</td>
                  <td className={`num ${k.change < 0 ? "tone-down" : k.change > 0 ? "tone-up" : "muted"}`}>
                    {k.change === 0 ? "—" : (
                      <>
                        <span aria-hidden>{k.change < 0 ? "▼" : "▲"}</span> {Math.abs(k.change)}
                        <span className="mn-sr">{k.change < 0 ? " places down" : " places up"}</span>
                      </>
                    )}
                  </td>
                  <td className="num hide-sm">{k.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mn-pane-foot">Positions update daily. Clicks from Search Console.</p>
        </div>
        <div className="mn-seo-side">
          <dl className="mn-figs mn-figs-stack">
            <div>
              <dt>Search clicks</dt>
              <dd>
                1,702 <span className="mn-figs-sub tone-down">−26%</span>
              </dd>
            </div>
            <div>
              <dt>Impressions</dt>
              <dd>
                48,900 <span className="mn-figs-sub muted">−1%</span>
              </dd>
            </div>
            <div>
              <dt>Organic website goals</dt>
              <dd>
                38 <span className="mn-figs-sub tone-down">−33%</span>
              </dd>
            </div>
          </dl>
          <div className="mn-seo-note">
            <p className="mn-mini-label">Landing page with the largest drop</p>
            <p>
              <span className="mn-mono">/emergency-dentist</span> · 418 clicks, down from 690
            </p>
          </div>
          <div className="mn-seo-note">
            <p className="mn-mini-label">Site audit · crawled Oct 13</p>
            <p>
              Health score <strong>84</strong>. 2 pages return a 404; 6 titles are too long. Each issue comes with how to fix it.
            </p>
          </div>
        </div>
      </div>
      <div className="mn-seo-rec">
        <span className="mn-mini-label">Suggested next step</span>
        <p>Two emergency keywords dropped on Oct 12 and their landing page lost 39% of its clicks. Check that page before anything else.</p>
      </div>
    </figure>
  );
}

/* ---------- Client reporting: the client-facing report ---------- */

const KPIS = [
  { label: "New patient leads", value: "118", change: "−10%", tone: "down" },
  { label: "Cost per lead", value: "$50.76", change: "+15%", tone: "down" },
  { label: "Website goals", value: "152", change: "−19%", tone: "down" },
  { label: "Organic search clicks", value: "1,702", change: "−26%", tone: "down" },
];

export function ReportView() {
  return (
    <figure className="mn-frame mn-report-frame" aria-labelledby="report-caption">
      <figcaption id="report-caption" className="mn-sr">
        Example of a branded client report from a sample agency, with an approved summary, key results, results by channel and the agency&apos;s next steps. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Shared report link <span className="muted">· what the client sees</span>
        </span>
        <SampleTag />
      </div>
      <div className="mn-report">
        <div className="mn-report-head">
          <span className="mn-agency">
            <span className="mn-agency-logo" aria-hidden>
              N
            </span>
            Northlight Marketing
          </span>
          <span className="mn-report-period">
            <strong>Harbor Dental</strong>
            <span>October 1–14, 2026 · vs same days in September</span>
          </span>
        </div>

        <section className="mn-report-sec">
          <p className="mn-report-h">Summary</p>
          <p>
            Ads are still bringing in steady leads. We spotted a dip in Google rankings for two emergency searches, so we are covering those searches with ads while we fix
            the page, and we have adjusted spend so October stays on budget.
          </p>
          <p className="mn-report-approved">Reviewed and approved by Northlight Marketing on Oct 14</p>
        </section>

        <dl className="mn-report-kpis">
          {KPIS.map((k) => (
            <div key={k.label}>
              <dt>{k.label}</dt>
              <dd>
                {k.value} <span className={`tone-${k.tone}`}>{k.change}</span>
              </dd>
            </div>
          ))}
        </dl>

        <section className="mn-report-sec">
          <p className="mn-report-h">By channel</p>
          <table className="mn-table mn-report-table">
            <thead>
              <tr>
                <th scope="col">Channel</th>
                <th scope="col" className="num">Result</th>
                <th scope="col" className="num hide-sm">Cost</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Google Ads</th>
                <td className="num">118 leads</td>
                <td className="num hide-sm">$5,990</td>
              </tr>
              <tr>
                <th scope="row">Organic search</th>
                <td className="num">38 website goals</td>
                <td className="num hide-sm">—</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mn-report-sec">
          <p className="mn-report-h">What we&apos;re doing next</p>
          <ul className="mn-report-next">
            <li>Lower the implants campaign to about $90 a day so October lands on budget.</li>
            <li>Done Oct 9: added call extensions to the Search campaign.</li>
          </ul>
        </section>
      </div>
    </figure>
  );
}
