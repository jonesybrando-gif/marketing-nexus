// HTML recreations of real Marketing Nexus screens, filled with the sample
// agency in ./sample-data. Each one shows the most telling part of a screen,
// not the whole app, and nothing the app doesn't do. Secondary parts carry
// "hide-sm" so phones get a shorter picture. Server components: no JavaScript.

import {
  DAY,
  DRAFT_SUMMARY,
  EXCEPTIONS,
  HARBOR_CPL,
  HARBOR_RESULTS,
  HERO_ISSUES,
  KEYWORDS,
  MONTH,
  OFF_PACE,
  PORTFOLIO,
  QUEUE,
  cents,
  pctChange,
  signedPct,
} from "./sample-data";

export function SampleTag() {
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

/* ---------- Hero: the agency at a glance ---------- */

export function HeroPreview() {
  return (
    <figure className="mn-frame mn-hero-frame" aria-labelledby="hero-preview-caption">
      <figcaption id="hero-preview-caption" className="mn-sr">
        Example of the Marketing Nexus home screen: {PORTFOLIO.monitored} clients monitored, {PORTFOLIO.attention} need attention and {OFF_PACE} budgets are off pace, with the
        three most urgent clients and the next step for each. Sample data.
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
        <div className="is-alert">
          <dt>
            <span className="mn-dot mn-dot-critical" aria-hidden /> Need attention
          </dt>
          <dd>{PORTFOLIO.attention}</dd>
        </div>
        <div>
          <dt>
            <span className="mn-dot mn-dot-watch" aria-hidden /> Budgets off pace
          </dt>
          <dd>{OFF_PACE}</dd>
        </div>
      </dl>

      <div className="mn-prio">
        <p className="mn-prio-label">Top priorities</p>
        <ol className="mn-prio-list">
          {HERO_ISSUES.map((r, i) => (
            <li key={r.client}>
              <span className={`mn-dot mn-dot-${r.tier}`} aria-hidden />
              <span className="mn-sr">{r.tier === "critical" ? "Critical: " : "Watch: "}</span>
              <span className="mn-prio-text">
                <strong>{r.client}</strong>
                <span className={r.tier === "critical" ? "mn-issue is-critical" : "mn-issue"}>{r.issue}</span>
              </span>
              <span className="mn-prio-next">
                <span className="mn-sr">Next step: </span>
                <FakeButton primary={i === 0}>{r.next}</FakeButton>
              </span>
            </li>
          ))}
        </ol>
        <p className="mn-prio-foot">Checked every hour. Suggestions only; nothing changes in your ad accounts.</p>
      </div>
    </figure>
  );
}

/* ---------- Command center: the action queue ---------- */

export function ActionQueueView() {
  const chips = [
    { label: "Critical", n: EXCEPTIONS.critical, tone: "critical" },
    { label: "Over budget", n: EXCEPTIONS.over, tone: "critical" },
    { label: "Under budget", n: EXCEPTIONS.under, tone: "watch" },
    { label: "Connection problems", n: EXCEPTIONS.connection, tone: "watch" },
  ];
  return (
    <figure className="mn-frame mn-queue-frame" aria-labelledby="queue-caption">
      <figcaption id="queue-caption" className="mn-sr">
        Example of the action queue: {QUEUE.length} of {PORTFOLIO.monitored} clients need attention, critical first, each with the evidence and one next step. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Action queue <span className="muted">· {QUEUE.length} of {PORTFOLIO.monitored} clients</span>
        </span>
        <SampleTag />
      </div>
      <ul className="mn-chips hide-sm">
        {chips.map((c) => (
          <li key={c.label}>
            <span>
              <span className={`mn-dot mn-dot-${c.tone}`} aria-hidden /> {c.label}
            </span>
            <strong className={c.tone === "critical" ? "tone-down" : undefined}>{c.n}</strong>
          </li>
        ))}
      </ul>
      <table className="mn-table mn-queue-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="mn-sr">Severity</span>
            </th>
            <th scope="col">Client</th>
            <th scope="col">Issue</th>
            <th scope="col" className="hide-sm">
              Budget impact
            </th>
            <th scope="col" className="right">
              Next step
            </th>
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
                <span className="mn-cell-sub hide-sm">{r.platforms}</span>
              </th>
              <td>
                <span className={r.tier === "critical" ? "mn-issue is-critical" : "mn-issue"}>{r.issue}</span>
                {r.also && <span className="mn-cell-sub hide-sm">Also: {r.also}</span>}
              </td>
              <td className="hide-sm nowrap muted-2">{r.impact ?? <span className="muted">—</span>}</td>
              <td className="right">
                <FakeButton>{r.next}</FakeButton>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/* ---------- SEO: rankings, Search Console and GA4 together ---------- */

const R = HARBOR_RESULTS;

export function SeoView() {
  const clicks = pctChange(R.searchClicks.now, R.searchClicks.before);
  const goals = pctChange(R.organicGoals.now, R.organicGoals.before);
  const impr = pctChange(R.impressions.now, R.impressions.before);
  return (
    <figure className="mn-frame mn-seo-frame" aria-labelledby="seo-caption">
      <figcaption id="seo-caption" className="mn-sr">
        Example of one client&apos;s organic search: keyword positions, Search Console clicks, organic website goals from Google Analytics and a suggested next step. Sample
        data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Harbor Dental <span className="muted">· Organic search, Oct 1–14</span>
        </span>
        <SampleTag />
      </div>
      <dl className="mn-seo-figs">
        <div>
          <dt>Search clicks</dt>
          <dd>
            {R.searchClicks.now.toLocaleString("en-US")} <span className="tone-down">{signedPct(clicks)}</span>
          </dd>
          <p className="mn-fig-src">Search Console</p>
        </div>
        <div>
          <dt>Organic goals</dt>
          <dd>
            {R.organicGoals.now} <span className="tone-down">{signedPct(goals)}</span>
          </dd>
          <p className="mn-fig-src">Google Analytics 4</p>
        </div>
        <div className="hide-sm">
          <dt>Impressions</dt>
          <dd>
            {R.impressions.now.toLocaleString("en-US")} <span className="muted">{signedPct(impr)}</span>
          </dd>
          <p className="mn-fig-src">Search Console</p>
        </div>
      </dl>
      <table className="mn-table mn-rank-table">
        <thead>
          <tr>
            <th scope="col">Keyword</th>
            <th scope="col" className="num">
              Position
            </th>
            <th scope="col" className="num">
              Change
            </th>
            <th scope="col" className="num hide-sm">
              Clicks
            </th>
          </tr>
        </thead>
        <tbody>
          {KEYWORDS.map((k, i) => (
            <tr key={k.kw} className={`${k.change <= -3 ? "is-flagged" : ""}${i > 2 ? " hide-sm" : ""}`.trim() || undefined}>
              <th scope="row">{k.kw}</th>
              <td className="num">{k.pos}</td>
              <td className={`num ${k.change < 0 ? "tone-down" : k.change > 0 ? "tone-up" : "muted"}`}>
                {k.change === 0 ? (
                  "—"
                ) : (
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
      <div className="mn-rec">
        <span className="mn-mini-label">Suggested next step</span>
        <p>Two emergency keywords dropped on Oct 12. Review the emergency dentist page first.</p>
      </div>
    </figure>
  );
}

/* ---------- Client reporting: the client-facing report ---------- */

export function ReportView() {
  const kpis = [
    { label: "New patient leads", value: String(R.leads.now), change: pctChange(R.leads.now, R.leads.before) },
    { label: "Cost per lead", value: cents(HARBOR_CPL.now), change: pctChange(HARBOR_CPL.now, HARBOR_CPL.before) },
    { label: "Website goals", value: String(R.websiteGoals.now), change: pctChange(R.websiteGoals.now, R.websiteGoals.before) },
    { label: "Organic search clicks", value: R.searchClicks.now.toLocaleString("en-US"), change: pctChange(R.searchClicks.now, R.searchClicks.before) },
  ];
  return (
    <figure className="mn-frame mn-report-frame" aria-labelledby="report-caption">
      <figcaption id="report-caption" className="mn-sr">
        Example of a branded client report from a sample agency, with a summary the agency approved, key results and the agency&apos;s next steps. Sample data.
      </figcaption>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Client report <span className="muted hide-sm">· what the client sees</span>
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
            <span>October 1–14, 2026</span>
          </span>
        </div>

        <div className="mn-report-sec">
          <p className="mn-report-h">Summary</p>
          <p>{DRAFT_SUMMARY}</p>
          <p className="mn-report-approved">Approved by Northlight Marketing on Oct 14</p>
        </div>

        <dl className="mn-report-kpis">
          {kpis.map((k, i) => (
            <div key={k.label} className={i > 1 ? "hide-sm" : undefined}>
              <dt>{k.label}</dt>
              <dd>
                {k.value} <span className="tone-down">{signedPct(k.change)}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="mn-report-sec">
          <p className="mn-report-h">What we&apos;re doing next</p>
          <ul className="mn-report-next">
            <li>Lower the implants campaign to about $90 a day so October lands on budget.</li>
            <li className="hide-sm">Done Oct 9: added call extensions to the Search campaign.</li>
          </ul>
        </div>
      </div>
    </figure>
  );
}
