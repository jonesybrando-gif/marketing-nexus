"use client";

import { useState } from "react";
import { DRAFT_SUMMARY, HARBOR, HARBOR_CPL, HARBOR_PACE, HARBOR_RESULTS as R, cents, currentDaily, pctChange, signedPct, usd } from "./sample-data";
import { track } from "./track";

// The cross-channel demonstration: one sample client, three questions an
// account manager actually asks, and prewritten answers in three parts (what
// happened, what the data shows, what to do next). Every answer is in the
// server HTML; the first shows without a click. Lines marked `full` are
// dropped on phones to keep the picture short.

type Source = "Google Ads" | "GA4" | "Search Console" | "Rankings" | "Budget";
type Line = { text: string; full?: boolean };
type Observation = Line & { source: Source };
type Answer = { happened: string; observations: Observation[]; actions: Line[] };

const leadsPct = pctChange(R.leads.now, R.leads.before);
const cplPct = pctChange(HARBOR_CPL.now, HARBOR_CPL.before);
const clicksPct = pctChange(R.searchClicks.now, R.searchClicks.before);
const organicPct = pctChange(R.organicGoals.now, R.organicGoals.before);

export const QUESTIONS: { id: string; ask: string; answer: Answer }[] = [
  {
    id: "leads",
    ask: "Why are leads down this month?",
    answer: {
      happened: "Leads are down on both channels. The bigger drop is organic, in the same weeks two high-intent keywords slipped.",
      observations: [
        { source: "GA4", text: `Organic website goals ${R.organicGoals.now} vs ${R.organicGoals.before} (${signedPct(organicPct)}).` },
        { source: "Rankings", text: "“emergency dentist” fell from 2 to 6 and “dentist near me” from 3 to 9 on Oct 12." },
        { source: "Google Ads", text: `Leads ${R.leads.now} vs ${R.leads.before} (${signedPct(leadsPct)}), cost per lead up ${cplPct}%.` },
        { source: "Search Console", text: `Clicks down ${-clicksPct}% while impressions held steady.`, full: true },
      ],
      actions: [
        { text: "Cover “emergency dentist” with paid search while rankings recover." },
        { text: "Compare the emergency dentist page with the pages now outranking it." },
      ],
    },
  },
  {
    id: "budget",
    ask: "Will we go over budget this month?",
    answer: {
      happened: `At this pace, yes. October is heading ${usd(HARBOR_PACE.variance)} over its ${usd(HARBOR.budget)} budget.`,
      observations: [
        { source: "Budget", text: `${usd(HARBOR.spent)} spent by day 14 of 31, about ${usd(currentDaily(HARBOR.spent))} a day.` },
        { source: "Google Ads", text: "“Implants, Search” spends $142 a day against $96 planned." },
        { source: "GA4", text: "Visits from that campaign convert at 2.4%, below the 3.6% site average.", full: true },
      ],
      actions: [
        { text: "Lower “Implants, Search” to about $90 a day in Google Ads." },
        { text: `Hold the account near ${usd(HARBOR_PACE.required)} a day to land on ${usd(HARBOR.budget)}.` },
      ],
    },
  },
  {
    id: "client",
    ask: "What should we tell the client?",
    answer: {
      happened: `Draft for your approval: “${DRAFT_SUMMARY}”`,
      observations: [
        { source: "Google Ads", text: `${R.leads.now} new patient leads so far at ${cents(HARBOR_CPL.now)} each.` },
        { source: "Search Console", text: `Organic clicks down ${-clicksPct}% after two rankings slipped.` },
        { source: "Budget", text: "This week’s change brings October back on budget.", full: true },
      ],
      actions: [{ text: "Edit the draft in your own words, then approve it. Only then does the client see it." }],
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
  const choose = (id: string) => {
    if (id === active) return;
    setActive(id);
    track("demo_interaction", { question: id });
  };

  return (
    <figure className="mn-demo mn-frame" aria-label="Example: three questions about one client, with prewritten sample answers. Sample data, not a live AI response.">
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Harbor Dental <span className="muted">· Oct 1–14</span>
        </span>
        <span className="mn-sample">Sample data</span>
      </div>

      <div className="mn-demo-body">
        <div className="mn-demo-asks">
          <p className="mn-demo-asks-label" id="demo-asks-label">
            Ask about this client
          </p>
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
          <p className="mn-demo-note">Prewritten sample answers, not a live AI response. In the app, AI answers when you ask.</p>
        </div>

        {/* Every answer is in the page; they share one grid cell so switching never moves the layout. */}
        <div className="mn-demo-answers">
          {QUESTIONS.map((x) => (
            <Panel key={x.id} id={x.id} answer={x.answer} active={x.id === active} />
          ))}
        </div>
      </div>
    </figure>
  );
}

function Panel({ id, answer, active }: { id: string; answer: Answer; active: boolean }) {
  return (
    <div
      className={`mn-demo-answer${active ? " is-active" : ""}`}
      id={`demo-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`ask-${id}`}
      aria-hidden={!active || undefined}
      inert={!active || undefined}
    >
      <section className="mn-part">
        <h3>What happened</h3>
        <p className="mn-part-lead">{answer.happened}</p>
      </section>
      <section className="mn-part">
        <h3>What the data shows</h3>
        <ul className="mn-obs">
          {answer.observations.map((o) => (
            <li key={o.text} className={o.full ? "hide-sm" : undefined}>
              <span className={`mn-src ${SOURCE_CLASS[o.source]}`}>{o.source}</span>
              <span>{o.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mn-part mn-part-next">
        <h3>What to do next</h3>
        <ol className="mn-next">
          {answer.actions.map((a) => (
            <li key={a.text} className={a.full ? "hide-sm" : undefined}>
              {a.text}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
