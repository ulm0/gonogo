/**
 * Propellant: how many tokens (or dollars, with the switch) the room or one console used in a rolling window, against the
 * Director's limit (or budget) for that window. Over it, Redline stops the agents; at 80 % the light turns amber.
 * Dollars are an estimate at API list prices (docs/cost-spec.md).
 */
import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent, ReactElement } from 'react';
import { FUEL_WINDOWS } from '../shared/protocol.js';
import type { Budget, UnpricedEstimate, CostGauge, FuelBreakdownRow, CostReport, CostView, DayCost, FuelGauge, FuelLimits, FuelWindow, PlanQuota } from '../shared/protocol.js';
import { ageText, NO_PLAN_TEXT, PLAN_LABEL, planRows } from './quota.js';
import { moneyText } from '../shared/prices.js';
import type { ModelPrice, PricesView } from '../shared/prices.js';
import { MONEY_HINT, parseMoney, parseTokens, TOKENS_HINT, tokenText } from '../shared/fuel.js';
import * as api from './api.js';
import { useStore } from './store.js';
import { budgetLevel, fuelLevel, tightest, withBudget, withLimit } from './wall.js';
import type { FuelLevel } from './wall.js';
import { useRun } from './WallView.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

const WINDOW_WORDS: Record<FuelWindow, string> = { '5h': '5 H', day: 'DAY', week: 'WEEK', month: 'MONTH' };
/** The window in a sentence: the label of the field says which limit it sets. */
const WINDOW_IN: Record<FuelWindow, string> = { '5h': 'in 5 hours', day: 'in a day', week: 'in a week', month: 'in a month' };

const LED: Record<FuelLevel, string | undefined> = { none: undefined, ok: 'var(--go)', warn: 'var(--you)', over: 'var(--nogo)' };

const NO_WINDOWS = { '5h': 0, day: 0, week: 0, month: 0 };
const NO_COST: CostGauge = { usd: NO_WINDOWS, unpriced: NO_WINDOWS, budget: {} };

export function FuelMeter({
  gauge,
  cost = NO_COST,
  who,
  save,
  saveBudget,
}: {
  gauge: FuelGauge;
  cost?: CostGauge;
  who: string;
  save(limits: FuelLimits): Promise<unknown>;
  saveBudget(budget: Budget): Promise<unknown>;
}): ReactElement {
  const [first] = useState(() => tightest(gauge, cost) ?? ({ unit: 'tokens', window: '5h' } as const));
  const [window, setWindow] = useState<FuelWindow>(first.window);
  const [unit, setUnit] = useState<'tokens' | 'dollars'>(first.unit);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { busy, error, run } = useRun();
  const money = unit === 'dollars';
  const used = money ? cost.usd[window] : gauge.used[window];
  const limit = money ? cost.budget[window] : gauge.limits[window];
  const level = money ? budgetLevel(cost, window) : fuelLevel(gauge, window);
  const share = limit === undefined ? 0 : Math.min(1, used / limit);
  const show = (n: number): string => (money ? moneyText(n) : tokenText(n));
  const what = money ? 'dollars' : 'tokens';
  const unpriced = money ? cost.unpriced[window] : 0;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const amount = money ? parseMoney(text) : parseTokens(text);
    setInvalid(amount === null);
    if (amount === null) return;
    run(async () => {
      await (money ? saveBudget(withBudget(cost.budget, window, amount)) : save(withLimit(gauge.limits, window, amount)));
      setText('');
    });
  };
  return (
    <div className="fuel" data-level={level}>
      <div className="fuel-windows fuel-units" role="group" aria-label={`Unit for ${who}`}>
        {(['tokens', 'dollars'] as const).map((u) => (
          <Button key={u} id={`fuel-${who}-${u}`} type="button" className="fuel-window" data-kind="quiet" aria-pressed={u === unit} onClick={() => setUnit(u)}>
            {u === 'tokens' ? 'TOKENS' : 'DOLLARS'}
          </Button>
        ))}
      </div>
      <div className="fuel-windows" role="group" aria-label={`Window for ${who}`}>
        {FUEL_WINDOWS.map((w) => (
          <Button key={w} type="button" className="fuel-window" data-kind="quiet" aria-pressed={w === window} onClick={() => setWindow(w)}>
            {WINDOW_WORDS[w]}
          </Button>
        ))}
      </div>
      <div className="fuel-lcd lcd">
        <span className="led" style={{ '--led': LED[level] } as CSSProperties} data-on={level !== 'none'} data-blink={level === 'over'} aria-hidden="true" />
        <span className="lcd-num fuel-used">{show(used)}</span>
        <span className="fuel-limit">{limit === undefined ? (money ? 'NO BUDGET' : 'NO LIMIT') : `/ ${show(limit)}`}</span>
      </div>
      <div
        className="fuel-bar"
        role="meter"
        aria-label={`${who}: ${what} in ${WINDOW_WORDS[window].toLowerCase()}`}
        aria-valuemin={0}
        aria-valuemax={limit ?? Math.max(used, 1)}
        aria-valuenow={used}
        aria-valuetext={limit === undefined ? `${show(used)} ${what}, no ${money ? 'budget' : 'limit'}` : `${show(used)} of ${show(limit)} ${what}`}
      >
        <span style={{ width: `${share * 100}%` }} />
      </div>
      {money && <p className="hint fuel-note">{`An estimate at list prices, not a bill${unpriced > 0 ? `; ${tokenText(unpriced)} tokens have no price` : ''}${(cost.estimated?.[window] ?? 0) > 0 ? `; ${moneyText(cost.estimated?.[window] ?? 0)} of it is an estimate for models with no price (estimated (unpriced)): a cap it trips holds the agent until you confirm in Cost` : ''}.`}</p>}
      {!money && <p className="hint fuel-note">Counts input, cache-write and output tokens. Cache reads are not counted.</p>}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {/* the label is seen: a field named by its placeholder alone loses its name at the first key */}
      <label className="label fuel-label" htmlFor={`fuel-${who}`}>
        {`${money ? 'Dollar budget' : 'Token limit'} for ${who} ${WINDOW_IN[window]}`}
      </label>
      <form className="fuel-form" onSubmit={submit}>
        <Input
          id={`fuel-${who}`}
          className="fuel-input"
          inputMode="decimal"
          autoComplete="off"
          placeholder={limit === undefined ? (money ? 'e.g. $10' : 'e.g. 2M') : show(limit)}
          value={text}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `fuel-${who}-bad` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setInvalid(false);
          }}
        />
        <Button type="submit" aria-disabled={busy || undefined}>
          SET
        </Button>
        <Button type="button" data-kind="quiet" disabled={limit === undefined} aria-disabled={busy || undefined} onClick={() => run(() => (money ? saveBudget(withBudget(cost.budget, window, null)) : save(withLimit(gauge.limits, window, null))))}>
          OFF
        </Button>
      </form>
      {invalid && (
        <p className="error" id={`fuel-${who}-bad`} role="alert">
          {money ? MONEY_HINT : TOKENS_HINT}
        </p>
      )}
    </div>
  );
}

/** The plan's own number from Claude Code's status line, or the plain words that there is none. */
export function PlanBlock({ plan, now }: { plan: PlanQuota | undefined; now: number }): ReactElement {
  if (plan === undefined) return <p className="hint fuel-plan">{NO_PLAN_TEXT}</p>;
  const age = ageText(plan, now);
  return (
    <div className="fuel-plan" data-stale={plan.stale ? '' : undefined}>
      <h3 className="label">Plan</h3>
      {planRows(plan, now).map((r) => (
        <div key={r.key} className="fuel-plan-row" data-level={r.level}>
          <span className="fuel-plan-name">{r.label}</span>
          <div className="fuel-bar" role="meter" aria-label={`Plan ${r.label.toLowerCase()} window`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(r.pct))} aria-valuetext={r.text}>
            <span style={{ width: `${Math.min(100, r.pct)}%`, background: r.level === "over" ? "var(--nogo)" : undefined }} />
          </div>
          <span className="fuel-plan-text">{r.text}</span>
        </div>
      ))}
      <p className="hint">
        {PLAN_LABEL}. {age}
      </p>
    </div>
  );
}

/** The wall module: the whole room. */
export function RoomFuel(): ReactElement {
  const room = useStore((s) => s.propellant.room);
  const cost = useStore((s) => s.propellant.cost);
  const plan = useStore((s) => s.propellant.plan);
  return (
    <>
      <PlanBlock plan={plan} now={Date.now()} />
      <FuelMeter gauge={room} cost={cost.room} who="the room" save={(limits) => api.setPropellant({ room: limits })} saveBudget={(room) => api.setPropellant({ budget: { room } })} />
      <details className="fuel-fold" id="fuel-days">
        <summary className="label">Cost by day</summary>
        {cost.days.some((d) => d.usd > 0 || d.unpriced > 0) ? (
          <>
            <CostDays cost={cost} />
            <CostByKind spent={cost.room.usd.day + cost.room.usd.month} />
          </>
        ) : (
          // nothing to draw: one line, and no chart with no bars over a table with no rows
          <p className="hint">{`Nothing spent in the last ${cost.days.length} days.`}</p>
        )}
      </details>
      <BreakdownFold breakdown={cost.breakdown} />
      <PricesFold since={cost.pricedSince} />
    </>
  );
}

/** The use by engine, provider and model, with the agents of each row; `caption` says which days. The last row is the sum: the room total. */
export function BreakdownTable({ rows, caption }: { rows: FuelBreakdownRow[]; caption: string }): ReactElement {
  if (rows.length === 0) return <p className="hint">No use in this window.</p>;
  const sum = (pick: (r: FuelBreakdownRow) => number): number => rows.reduce((s, r) => s + pick(r), 0);
  const dollars = (r: Pick<FuelBreakdownRow, 'usd' | 'unpriced' | 'free' | 'estimated'>): string => (r.estimated === true ? `${moneyText(r.usd)} estimated (unpriced)` : r.free ? 'free' : r.unpriced > 0 && r.usd === 0 ? `no price (${tokenText(r.unpriced)})` : moneyText(r.usd) + (r.unpriced > 0 ? ` + ${tokenText(r.unpriced)} unpriced` : ''));
  return (
    <div className="fuel-scroll">
      <table className="fuel-table" data-testid="fuel-breakdown">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Engine</th>
            <th scope="col">Provider</th>
            <th scope="col">Model</th>
            <th scope="col">Tokens</th>
            <th scope="col">Estimate</th>
            <th scope="col">Counts against</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.engine}|${r.provider}|${r.model}`}>
              <td>{r.engine}</td>
              <td>{r.provider}</td>
              <th scope="row" title={Object.entries(r.agents).map(([name, a]) => `${name}: ${tokenText(a.tokens)}`).join(', ')}>{r.model}</th>
              <td>{tokenText(r.tokens)}</td>
              <td data-free={r.free || undefined}>{dollars(r)}</td>
              <td>{r.claudePlan ? 'Claude plan' : r.engine === 'unknown' ? 'unknown' : 'API or other'}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" colSpan={3}>the room</th>
            <td>{tokenText(sum((r) => r.tokens))}</td>
            <td>{moneyText(sum((r) => r.usd))}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** The wall: the same use by engine, provider and model, per window. */
export function BreakdownFold({ breakdown }: { breakdown: CostView['breakdown'] }): ReactElement {
  const [window, setWindow] = useState<FuelWindow>('day');
  const rows = breakdown?.[window] ?? [];
  return (
    <details className="fuel-fold" id="fuel-engines">
      <summary className="label">By engine and model</summary>
      <div role="group" aria-label="Window" className="fuel-windows">
        {FUEL_WINDOWS.map((w) => (
          <Button key={w} type="button" data-kind="quiet" aria-label={`By engine and model: ${WINDOW_WORDS[w]}`} aria-pressed={w === window} onClick={() => setWindow(w)}>
            {WINDOW_WORDS[w]}
          </Button>
        ))}
      </div>
      <BreakdownTable rows={rows} caption={`Use in the last ${WINDOW_WORDS[window].toLowerCase()}, by engine, provider and model`} />
      <p className="hint">
        Estimates at list prices, not a bill. <strong>Free</strong> is a model with a price of $0 (such as opencode&apos;s big-pickle); <strong>no price</strong> is a model gonogo has no row for (add one in PRICES). Hover a model for its agents. Old lines from before this table say unknown. Only Claude Code on a claude.ai login counts against the plan quota; pi, opencode and API-key use do not.
      </p>
    </details>
  );
}

/** The last 14 days by agent, with input, output and cache apart, from GET /api/cost. Asks again when the spend moves. */
export function CostByKind({ spent }: { spent: number }): ReactElement {
  const [report, setReport] = useState<CostReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.getCost(14).then(
      (found) => live && (setReport(found), setProblem(null)),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [spent]);
  if (problem !== null) return <p className="error" role="alert">{problem}</p>;
  if (report === null) return <p className="hint">Reading the ledger.</p>;
  return <CostKindsTable report={report} />;
}

/**
 * Models with no price in the table or the bundled snapshot: estimated at the provider's highest price. A dollar budget counts that guess, and a cap that only the
 * guess reaches holds the agent (no new turns, nothing killed). "Confirm" here counts the model at Claude Code's reported total instead, and is remembered;
 * adding a price row in PRICES replaces the guess.
 */
export function UnpricedList({ estimates }: { estimates: UnpricedEstimate[] }): ReactElement {
  const [confirmed, setConfirmed] = useState<string[]>(() => estimates.filter((m) => m.confirmed).map((m) => m.model));
  const run = useRun();
  const toggle = (model: string): void => {
    const next = confirmed.includes(model) ? confirmed.filter((m) => m !== model) : [...confirmed, model];
    run.run(async () => {
      await api.setPropellant({ budget: { confirmUnpriced: next } });
      setConfirmed(next);
    });
  };
  return (
    <div data-testid="unpriced-estimates">
      <p className="label">Estimated (unpriced)</p>
      <ul>
        {estimates.map((m) => (
          <li key={m.model}>
            <code>{m.model}</code> {moneyText(m.usd)} (estimated){' '}
            <Button type="button" data-kind="quiet" aria-pressed={confirmed.includes(m.model)} aria-disabled={run.busy || undefined} onClick={() => !run.busy && toggle(m.model)}>
              {confirmed.includes(m.model) ? 'Confirmed: counted at the reported total (undo)' : 'Confirm: count it at the reported total'}
            </Button>
          </li>
        ))}
      </ul>
      {run.error !== null && <p className="error" role="alert">{run.error}</p>}
    </div>
  );
}

/** The table itself: estimates by kind of token, and the reported figure beside them. */
export function CostKindsTable({ report }: { report: CostReport }): ReactElement {
  const rows = Object.entries(report.agents).filter(([, s]) => s.usd > 0 || s.unpriced > 0);
  const cache = (s: { usdSplit: { cacheWrite: number; cacheRead: number } }): number => s.usdSplit.cacheWrite + s.usdSplit.cacheRead;
  return (
    <div className="fuel-kinds">
      <div className="fuel-scroll">
        <table className="fuel-table">
          <caption>{`Estimated dollars, ${report.from} to ${report.to}, by kind of token`}</caption>
          <thead>
            <tr>
              <th scope="col">Agent</th>
              <th scope="col">Total</th>
              <th scope="col">Input</th>
              <th scope="col">Output</th>
              <th scope="col">Cache</th>
              <th scope="col">Reported</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, s]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{moneyText(s.usd)}</td>
                <td>{moneyText(s.usdSplit.input)}</td>
                <td>{moneyText(s.usdSplit.output)}</td>
                <td>{moneyText(cache(s))}</td>
                <td data-basis={s.basis}>{s.reported === null ? '—' : `at least ${moneyText(s.reported)}`}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">the room</th>
              <td>{moneyText(report.room.usd)}</td>
              <td>{moneyText(report.room.usdSplit.input)}</td>
              <td>{moneyText(report.room.usdSplit.output)}</td>
              <td>{moneyText(cache(report.room))}</td>
              <td>{report.room.reported === null ? '—' : `at least ${moneyText(report.room.reported)} (${report.room.reportedAgents.have} of ${report.room.reportedAgents.of} agents)`}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {report.breakdown !== undefined && report.breakdown.length > 0 && <BreakdownTable rows={report.breakdown} caption={`Use ${report.from} to ${report.to}, by engine, provider and model`} />}
      <p className="hint">
        Total, Input, Output and Cache are <strong>estimates</strong> at list prices (tokens times price), not a bill, and are what the budgets use. Reported is what Claude Code says its sessions cost, shown beside them and never added to them: at least that much, and for a claude.ai subscription it is an equivalent, not a charge. Other engines have no reported figure. Prices as of {report.priceAsOf} unless you changed them.
        {report.unpricedModels.length > 0 ? ` No price for: ${report.unpricedModels.join(', ')}: shown below as estimated (unpriced), at the provider's highest price.` : ''}
      </p>
      {(report.unpricedEstimates?.length ?? 0) > 0 && <UnpricedList estimates={report.unpricedEstimates ?? []} />}
    </div>
  );
}

const hue = (i: number): string => `hsl(${(i * 67 + 140) % 360} 42% 52%)`;

/** The last 14 days, one stack per day, one colour per agent; the table is the same numbers for a screen reader. */
export function CostDays({ cost }: { cost: CostView }): ReactElement {
  const days: DayCost[] = cost.days;
  const names = [...new Set(days.flatMap((d) => Object.keys(d.byAgent)))].sort();
  const top = Math.max(0.01, ...days.map((d) => d.usd));
  const W = 14 * 20;
  const H = 80;
  const unpriced = days.reduce((n, d) => n + d.unpriced, 0);
  return (
    <div className="fuel-days">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Dollars per day, the last ${days.length} days, highest ${moneyText(top)}`} className="fuel-chart" preserveAspectRatio="none">
        {days.map((d, x) => {
          let y = H;
          return (
            <g key={d.date}>
              <title>{`${d.date}: ${moneyText(d.usd)}`}</title>
              {names.map((n, i) => {
                const h = ((d.byAgent[n] ?? 0) / top) * H;
                y -= h;
                return h > 0 ? <rect key={n} x={x * 20 + 2} y={y} width={16} height={h} fill={hue(i)} /> : null;
              })}
            </g>
          );
        })}
      </svg>
      <ul className="fuel-legend">
        {names.map((n, i) => (
          <li key={n}>
            <span className="fuel-swatch" style={{ background: hue(i) }} aria-hidden="true" />
            {n}
          </li>
        ))}
      </ul>
      <div className="fuel-scroll">
        <table className="fuel-table">
          <caption className="sr-only">Dollars per day and agent</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Total</th>
              <th scope="col">By agent</th>
            </tr>
          </thead>
          <tbody>
            {days
              .filter((d) => d.usd > 0 || d.unpriced > 0)
              .map((d) => (
                <tr key={d.date}>
                  <th scope="row">{d.date}</th>
                  <td>{moneyText(d.usd)}</td>
                  <td>{Object.entries(d.byAgent).map(([n, v]) => `${n} ${moneyText(v)}`).join(', ')}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        An API-equivalent estimate, not a bill. Subagent (Task tool) spend is counted with its agent; agents in a sandbox are not.
        {unpriced > 0 && ` ${tokenText(unpriced)} tokens in these days are unpriced.`}
      </p>
    </div>
  );
}

type PriceField = keyof ModelPrice;
/** The field, its label and an example (the row of the prefix the first field gives as its example). */
const PRICE_FIELDS: [PriceField, string, string][] = [
  ['input', 'Input', 'e.g. 2'],
  ['output', 'Output', 'e.g. 10'],
  ['cacheWrite', 'Cache write', 'e.g. 2.5'],
  ['cacheRead', 'Cache read', 'e.g. 0.2'],
];

/** The price table: the defaults and your rows over them; dollars per million tokens. Nothing is fetched from the web. */
export function PricesFold({ since }: { since: number | null }): ReactElement {
  const [view, setView] = useState<PricesView | null>(null);
  const [prefix, setPrefix] = useState('');
  const [fields, setFields] = useState<Record<PriceField, string>>({ input: '', output: '', cacheWrite: '', cacheRead: '' });
  const { busy, error, run } = useRun();
  const load = (): void => run(async () => setView(await api.getPrices()));
  const own = (v: PricesView): Record<string, ModelPrice> =>
    Object.fromEntries(Object.entries(v.rows).filter(([, r]) => r.source === 'file').map(([p, r]) => [p, { input: r.input, output: r.output, cacheWrite: r.cacheWrite, cacheRead: r.cacheRead }]));
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (view === null) return;
    if (PRICE_FIELDS.some(([k]) => fields[k].trim() === '' || !Number.isFinite(Number(fields[k])))) return;
    const nums = PRICE_FIELDS.map(([k]) => [k, Number(fields[k])] as const);
    const price = Object.fromEntries(nums) as unknown as ModelPrice;
    run(async () => {
      setView(await api.setPrices({ ...own(view), [prefix.trim()]: price }));
      setPrefix('');
    });
  };
  const oldest = view === null ? null : Object.values(view.rows).map((r) => r.asOf).filter((d): d is string => d !== undefined).sort()[0];
  return (
    <details className="fuel-fold" id="fuel-prices" onToggle={(e) => e.currentTarget.open && view === null && load()}>
      <summary className="label">Prices</summary>
      <p className="hint">
        Dollars per million tokens, at the list prices of the vendor{oldest ? ` (defaults as of ${oldest})` : ''}; your rows win. Check the vendor's page before you trust them.
        {since !== null && ` Priced since ${new Date(since).toLocaleDateString()}: older use shows as unpriced.`}
      </p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {view !== null && (
        <>
          <div className="fuel-scroll">
            <table className="fuel-table">
              <caption className="sr-only">Model prices in dollars per million tokens</caption>
              <thead>
                <tr>
                  <th scope="col">Model prefix</th>
                  {PRICE_FIELDS.map(([k, label]) => (
                    <th key={k} scope="col">
                      {label}
                    </th>
                  ))}
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(view.rows)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([p, r]) => (
                    <tr key={p}>
                      <th scope="row">{p}</th>
                      {PRICE_FIELDS.map(([k]) => (
                        <td key={k}>{r[k]}</td>
                      ))}
                      <td>
                        {r.source === 'file' ? (
                          <Button type="button" data-kind="quiet" aria-disabled={busy || undefined} onClick={() => run(async () => setView(await api.removePrice(p)))}>
                            RESET {p}
                          </Button>
                        ) : (
                          `default ${r.asOf ?? ''}`
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <form className="fuel-form fuel-prices-form" onSubmit={submit}>
            <span className="fuel-price-field fuel-price-prefix">
              <label className="label" htmlFor="price-prefix">
                Model prefix
              </label>
              <Input id="price-prefix" className="fuel-input" placeholder="e.g. claude-sonnet-5" autoComplete="off" required pattern="[A-Za-z0-9._\-]{1,80}" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </span>
            {PRICE_FIELDS.map(([k, label, example]) => (
              <span key={k} className="fuel-price-field">
                <label className="label" htmlFor={`price-${k}`}>
                  {label}
                  <span className="sr-only"> dollars per million tokens</span>
                </label>
                <Input id={`price-${k}`} className="fuel-input" inputMode="decimal" placeholder={example} autoComplete="off" required value={fields[k]} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} />
              </span>
            ))}
            <Button type="submit" aria-disabled={busy || undefined}>
              SET
            </Button>
          </form>
        </>
      )}
    </details>
  );
}

const EMPTY: FuelGauge = { used: { '5h': 0, day: 0, week: 0, month: 0 }, limits: {} };

/** One console's own use and limit, in its panel. */
export function AgentFuel({ name }: { name: string }): ReactElement {
  const gauge = useStore((s) => s.propellant.agents[name]) ?? EMPTY;
  const cost = useStore((s) => s.propellant.cost.agents[name]) ?? NO_COST;
  return <FuelMeter gauge={gauge} cost={cost} who={name} save={(limits) => api.setPropellant({ agents: { [name]: limits } })} saveBudget={(b) => api.setPropellant({ budget: { agents: { [name]: b } } })} />;
}
