// Budget pacing, drawn with sample data: one client's month (figures and a
// chart of actual spend, forecast and budget) beside the agency-wide pace of
// every client. Server-rendered SVG. Every figure comes from ./sample-data.

import { DAY, DAYS_IN_MONTH, DAYS_LEFT, HARBOR, HARBOR_DAILY_CUMULATIVE, HARBOR_PACE, MONTH, PACED, currentDaily, paceOf, signedUsd, usd } from "./sample-data";

const W = 560;
const H = 220;
const PAD = { l: 56, r: 14, t: 16, b: 34 };
const Y_MAX = 14_000;
const x = (day: number) => PAD.l + (day / DAYS_IN_MONTH) * (W - PAD.l - PAD.r);
const y = (v: number) => H - PAD.b - (v / Y_MAX) * (H - PAD.t - PAD.b);

const actualPath = ["M", x(0), y(0), ...HARBOR_DAILY_CUMULATIVE.flatMap((v, i) => ["L", x(i + 1), y(v)])].join(" ");
const forecastPath = `M ${x(DAY)} ${y(HARBOR.spent)} L ${x(DAYS_IN_MONTH)} ${y(HARBOR_PACE.forecast)}`;
const targetPath = `M ${x(DAY)} ${y(HARBOR.spent)} L ${x(DAYS_IN_MONTH)} ${y(HARBOR.budget)}`;
const GRID = [0, 4_000, 8_000, 12_000];

const STATUS = { over: "Over pace", under: "Under pace", ok: "On pace" } as const;

export function PacingBoard() {
  return (
    <figure className="mn-frame mn-pacing" aria-label={`Example: budget pacing on day ${DAY} of ${DAYS_IN_MONTH}. Sample data.`}>
      <div className="mn-frame-bar">
        <span className="mn-frame-title">
          Budget pacing <span className="muted">· {MONTH}, day {DAY} of {DAYS_IN_MONTH}</span>
        </span>
        <span className="mn-sample">Sample data</span>
      </div>

      <div className="mn-pacing-body">
        <div className="mn-pacing-detail">
          <div className="mn-pacing-head">
            <p className="mn-pacing-client">{HARBOR.name}</p>
            <p className="mn-flag mn-flag-over">
              <span className="mn-dot mn-dot-critical" aria-hidden /> Forecast {usd(HARBOR_PACE.variance)} over budget by Oct 31
            </p>
          </div>
          <dl className="mn-figs">
            <div>
              <dt>Monthly budget</dt>
              <dd>{usd(HARBOR.budget)}</dd>
            </div>
            <div>
              <dt>Spent so far</dt>
              <dd>{usd(HARBOR.spent)}</dd>
            </div>
            <div>
              <dt>Forecast</dt>
              <dd>
                {usd(HARBOR_PACE.forecast)} <span className="mn-figs-sub tone-down">{signedUsd(HARBOR_PACE.variance)}</span>
              </dd>
            </div>
            <div>
              <dt>Needed per day</dt>
              <dd>
                {usd(HARBOR_PACE.required)} <span className="mn-figs-sub muted">now {usd(currentDaily(HARBOR.spent))}</span>
              </dd>
            </div>
          </dl>

          <div className="mn-chart">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Spend so far ${usd(HARBOR.spent)}. Forecast ${usd(HARBOR_PACE.forecast)} against a ${usd(HARBOR.budget)} budget. ${usd(HARBOR_PACE.required)} a day for the remaining ${DAYS_LEFT} days lands on budget.`}
            >
              {GRID.map((g) => (
                <g key={g}>
                  <line className="mn-c-grid" x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} />
                  <text className="mn-c-axis" x={PAD.l - 8} y={y(g) + 4} textAnchor="end">
                    {g === 0 ? "$0" : `$${g / 1000}k`}
                  </text>
                </g>
              ))}
              <line className="mn-c-budget" x1={PAD.l} x2={W - PAD.r} y1={y(HARBOR.budget)} y2={y(HARBOR.budget)} />
              <line className="mn-c-today" x1={x(DAY)} x2={x(DAY)} y1={PAD.t} y2={H - PAD.b} />
              <text className="mn-c-axis" x={x(0)} y={H - 8}>Oct 1</text>
              <text className="mn-c-axis" x={x(DAY)} y={H - 8} textAnchor="middle">Today</text>
              <text className="mn-c-axis" x={x(DAYS_IN_MONTH)} y={H - 8} textAnchor="end">Oct 31</text>
              <path className="mn-c-target" d={targetPath} />
              <path className="mn-c-forecast" d={forecastPath} />
              <path className="mn-c-actual" d={actualPath} />
              <circle className="mn-c-now" cx={x(DAY)} cy={y(HARBOR.spent)} r={4} />
              <circle className="mn-c-end" cx={x(DAYS_IN_MONTH)} cy={y(HARBOR_PACE.forecast)} r={4.5} />
            </svg>
            <ul className="mn-legend" aria-hidden>
              <li><i className="lg-actual" />Actual spend</li>
              <li><i className="lg-forecast" />Forecast</li>
              <li><i className="lg-target" />{usd(HARBOR_PACE.required)}/day path</li>
              <li><i className="lg-budget" />Budget</li>
            </ul>
          </div>
        </div>

        <div className="mn-pacing-agency">
          <p className="mn-pane-title">
            All clients <span className="muted">· forecast vs budget</span>
          </p>
          <table className="mn-table mn-pace-table">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col" className="num hide-sm">Budget</th>
                <th scope="col" className="num hide-sm">Forecast</th>
                <th scope="col">Pace</th>
              </tr>
            </thead>
            <tbody>
              {PACED.map((c) => {
                const p = paceOf(c);
                return (
                  <tr key={c.name} className={c.name === HARBOR.name ? "is-selected" : undefined}>
                    <th scope="row">
                      {c.name}
                      <span className="mn-cell-sub">
                        <span className="show-sm">{usd(p.forecast)} of {usd(c.budget)} · </span>
                        {c.platforms}
                      </span>
                    </th>
                    <td className="num hide-sm">{usd(c.budget)}</td>
                    <td className="num hide-sm">{usd(p.forecast)}</td>
                    <td>
                      <span className="mn-pace">
                        <span className="mn-pace-bar" aria-hidden>
                          <span className={`mn-pace-fill pace-${p.tone}`} style={{ width: `${Math.min(Math.max(100 + p.pct, 0), 125) / 1.25}%` }} />
                          <span className="mn-pace-tick" />
                        </span>
                        <span className={`mn-pace-label pace-${p.tone}`}>
                          {STATUS[p.tone]}
                          {p.tone !== "ok" && <span className="mn-cell-sub">{signedUsd(p.variance)}</span>}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mn-pane-foot">Checked every hour. Tick marks the budget.</p>
        </div>
      </div>
    </figure>
  );
}
