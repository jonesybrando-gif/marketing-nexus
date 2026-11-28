"use client";

import { useState } from "react";
import { HARBOR, HARBOR_PACE, currentDaily, usd } from "./sample-data";
import { track } from "./track";

// The cross-channel demonstration: one sample client, three questions an
// account manager actually asks, and answers that keep what happened, what
// the data shows, what may explain it and what to do next visibly apart.
// The first answer is server-rendered, so the demo reads well without a click.

type Source = "Google Ads" | "GA4" | "Search Console" | "Rankings" | "Budget";
type Observation = { source: Source; text: string };
type Figure = { metric: string; source: Source; now: string; before: string; change: string; tone?: "down" | "up" | "flat" };
type Answer = { happened: string; observations: Observation[]; explanation: string; actions: string[]; figures: Figure[] };

const QUESTIONS: { id: string; ask: string; answer: Answer }[] = [
  {
    id: "leads",
    ask: "Why are new patient leads down this month?",
    answer: {
      happened: "Leads are down on both channels, and most of the drop came through organic search in the same weeks two high-intent keywords slipped.",
      observations: [
        { source: "GA4", text: "Website goals from organic search fell from 57 to 38 (−33%). From paid search: 114 vs 131." },
        { source: "Search Console", text: "Clicks fell 26% while impressions held steady." },
        { source: "Rankings", text: "“emergency dentist” moved from 2 to 6 and “dentist near me” from 3 to 9, both since Oct 12." },
        { source: "Google Ads", text: "Leads 118 vs 131 (−10%) as cost per click rose and conversion rate held." },
      ],
      explanation:
        "The lower positions may explain most of the lost organic clicks: people still see the site, but click it less often from position 6 than from 2. The smaller paid dip looks more like rising competition than a site problem. Both are possible explanations, not proven causes.",
      actions: [
        "Cover “emergency dentist” in the Search campaign while organic recovers. It is already the best paid converter at $41 per lead.",
        "Check the emergency-dentistry page, the landing page that lost the most organic clicks, against the pages now outranking it.",
        `Hold paid spend near ${usd(HARBOR_PACE.required)} a day so October lands on budget.`,
      ],
      figures: [
        { metric: "Leads", source: "Google Ads", now: "118", before: "131", change: "−10%", tone: "down" },
        { metric: "Cost per lead", source: "Google Ads", now: "$50.76", before: "$44.20", change: "+15%", tone: "down" },
        { metric: "Website goals, all", source: "GA4", now: "152", before: "188", change: "−19%", tone: "down" },
        { metric: "Website goals, organic", source: "GA4", now: "38", before: "57", change: "−33%", tone: "down" },
        { metric: "Search clicks", source: "Search Console", now: "1,702", before: "2,315", change: "−26%", tone: "down" },
        { metric: "Search impressions", source: "Search Console", now: "48,900", before: "49,400", change: "−1%", tone: "flat" },
      ],
    },
  },
  {
    id: "budget",
    ask: "Will we stay on budget this month?",
    answer: {
      happened: `Not at this pace. October is heading ${usd(HARBOR_PACE.variance)} over its ${usd(HARBOR.budget)} budget.`,
      observations: [
        { source: "Budget", text: `Spent ${usd(HARBOR.spent)} by day 14 of 31, about ${usd(currentDaily(HARBOR.spent))} a day. At that rate the month ends at ${usd(HARBOR_PACE.forecast)}.` },
        { source: "Google Ads", text: "“Implants, Search” is spending $142 a day against $96 planned, most of the gap." },
        { source: "GA4", text: "Visits from that campaign convert at 2.4%, below the site average of 3.6%." },
      ],
      explanation:
        "The overspend comes mostly from one campaign that also converts below average, so trimming it may cost fewer leads than an across-the-board cut.",
      actions: [
        "Lower “Implants, Search” to about $90 a day in Google Ads. That alone brings the forecast to about $12,380.",
        `Keep the account near ${usd(HARBOR_PACE.required)} a day for the rest of the month to land on ${usd(HARBOR.budget)}.`,
        "Leave the overspend alert on. Marketing Nexus checks the pace every hour.",
      ],
      figures: [
        { metric: "Monthly budget", source: "Budget", now: usd(HARBOR.budget), before: "", change: "" },
        { metric: "Spent so far", source: "Google Ads", now: usd(HARBOR.spent), before: "day 14 of 31", change: "" },
        { metric: "Forecast", source: "Budget", now: usd(HARBOR_PACE.forecast), before: "", change: `+${usd(HARBOR_PACE.variance)}`, tone: "down" },
        { metric: "Needed per day", source: "Budget", now: usd(HARBOR_PACE.required), before: `now ${usd(currentDaily(HARBOR.spent))}`, change: "" },
        { metric: "Implants, Search per day", source: "Google Ads", now: "$142", before: "$96 planned", change: "+48%", tone: "down" },
      ],
    },
  },
  {
    id: "client",
    ask: "What should we tell the client this week?",
    answer: {
      happened: "A drafted update for you to edit and approve. Nothing reaches Harbor Dental until you do.",
      observations: [
        { source: "Google Ads", text: "118 new patient leads so far this month at $50.76 each." },
        { source: "Search Console", text: "Organic clicks down 26% after two rankings slipped on Oct 12." },
        { source: "Budget", text: "Forecast over budget; this week's adjustment brings it back on plan." },
      ],
      explanation:
        "Draft summary: “Ads are still bringing in steady leads. We spotted a dip in Google rankings for two emergency searches, so we are covering those searches with ads while we fix the page, and we have adjusted spend so October stays on budget.”",
      actions: [
        "Edit the summary in your own words, then approve it. Only then does it appear in the client's report.",
        "Approve the two next steps so they show under “What we're doing next”.",
      ],
      figures: [
        { metric: "Leads", source: "Google Ads", now: "118", before: "131", change: "−10%", tone: "down" },
        { metric: "Cost per lead", source: "Google Ads", now: "$50.76", before: "$44.20", change: "+15%", tone: "down" },
        { metric: "Search clicks", source: "Search Console", now: "1,702", before: "2,315", change: "−26%", tone: "down" },
      ],
    },
  },
];

const SOURCE_CLASS: Record<Source, string> = {
  "Google Ads": "src-ads",
  GA4: "src-ga",
  "Search Console": "src-sc",
  Rankings: "src-rank",
  Budget: "src-budget",
};

export function AiDemo() {
  const [active, setActive] = useState(QUESTIONS[0].id);
  const [showFigures, setShowFigures] = useState(false);
  const choose = (id: string) => {
    if (id === active) return;
    setActive(id);
    track("demo_question", { question: id });
  };

  return (
    <figure className="mn-demo mn-frame" aria-label="Example: asking Marketing Nexus about one client. Sample data.">
      <div className="mn-frame-bar">
        <span className="mn-demo-client">
          <span className="mn-avatar" aria-hidden>H</span>
          <span>
            <strong>Harbor Dental</strong>
            <span>Oct 1–14 vs the same days in September</span>
          </span>
        </span>
        <span className="mn-sample">Sample data</span>
      </div>

      <div className="mn-demo-body">
        <div className="mn-demo-asks">
          <p className="mn-demo-asks-label" id="demo-asks-label">Ask about this client</p>
          <div
            role="tablist"
            aria-labelledby="demo-asks-label"
            aria-orientation="vertical"
            className="mn-demo-tabs"
            onKeyDown={(e) => {
              const i = QUESTIONS.findIndex((x) => x.id === active);
              const n = QUESTIONS.length;
              const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
              if (to === undefined) return;
              e.preventDefault();
              const next = QUESTIONS[(to + n) % n];
              choose(next.id);
              document.getElementById(`ask-${next.id}`)?.focus();
            }}
          >
            {QUESTIONS.map((x) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                id={`ask-${x.id}`}
                aria-selected={x.id === active}
                tabIndex={x.id === active ? 0 : -1}
                aria-controls={`demo-panel-${x.id}`}
                className="mn-ask"
                onClick={() => choose(x.id)}
              >
                <span className="mn-ask-mark" aria-hidden />
                <span>{x.ask}</span>
              </button>
            ))}
          </div>
          <p className="mn-demo-note">Ad conversions and website goals are reported separately, never added together.</p>
        </div>

        {/* Every answer is in the page; they share one grid cell so switching never moves the layout. */}
        <div className="mn-demo-answers">
          {QUESTIONS.map((x) => (
            <Panel key={x.id} id={x.id} answer={x.answer} active={x.id === active} showFigures={showFigures} onToggleFigures={() => {
              if (!showFigures) track("demo_figures_open", { question: x.id });
              setShowFigures((v) => !v);
            }} />
          ))}
        </div>
      </div>
    </figure>
  );
}

function Panel({ id, answer, active, showFigures, onToggleFigures }: { id: string; answer: Answer; active: boolean; showFigures: boolean; onToggleFigures: () => void }) {
  return (
    <div className={`mn-demo-answer${active ? " is-active" : ""}`} id={`demo-panel-${id}`} role="tabpanel" aria-labelledby={`ask-${id}`} aria-hidden={!active || undefined} inert={!active || undefined}>
      <section className="mn-part">
        <h3>What happened</h3>
        <p className="mn-part-lead">{answer.happened}</p>
      </section>
      <section className="mn-part">
        <h3>What the data shows</h3>
        <ul className="mn-obs">
          {answer.observations.map((o) => (
            <li key={o.text}>
              <span className={`mn-src ${SOURCE_CLASS[o.source]}`}>{o.source}</span>
              <span>{o.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mn-part">
        <h3>What may explain it</h3>
        <p>{answer.explanation}</p>
      </section>
      <section className="mn-part">
        <h3>What to do next</h3>
        <ol className="mn-next">
          {answer.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
      </section>
      <div className="mn-figures">
        <button type="button" className="mn-figures-toggle" aria-expanded={showFigures} aria-controls={`demo-figures-${id}`} onClick={onToggleFigures}>
          <span aria-hidden className="mn-chev" />
          {showFigures ? "Hide the figures used" : `Show the ${answer.figures.length} figures used`}
        </button>
        <div id={`demo-figures-${id}`} hidden={!showFigures}>
          <table className="mn-table mn-figures-table">
            <thead>
              <tr>
                <th scope="col">Figure</th>
                <th scope="col" className="hide-sm">Source</th>
                <th scope="col" className="num">Now</th>
                <th scope="col" className="num">Compared with</th>
                <th scope="col" className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {answer.figures.map((f) => (
                <tr key={f.metric}>
                  <th scope="row">
                    {f.metric}
                    <span className="mn-cell-sub show-sm">{f.source}</span>
                  </th>
                  <td className="hide-sm">{f.source}</td>
                  <td className="num">{f.now}</td>
                  <td className="num muted">{f.before || "—"}</td>
                  <td className={`num ${f.tone ? `tone-${f.tone}` : "muted"}`}>{f.change || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
