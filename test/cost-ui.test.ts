import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BreakdownTable, CostByKind, CostDays, CostKindsTable, FuelMeter, UnpricedList } from '../src/client/Propellant.js';
import { commands } from '../src/client/shell.js';
import type { CostReport, CostView, FuelBreakdownRow } from '../src/shared/protocol.js';

const W = { '5h': 0, day: 0, week: 0, month: 0 };
const cost: CostView = {
  room: { usd: { ...W, day: 8 }, unpriced: { ...W, day: 1200 }, budget: { day: 10 } },
  agents: {},
  days: [
    { date: '2026-11-16', usd: 0, unpriced: 0, byAgent: {} },
    { date: '2026-11-17', usd: 8, unpriced: 1200, byAgent: { ana: 5, ben: 3 } },
  ],
  pricedSince: 1,
};

const scope = (usd: number, input: number, output: number, cw: number, cr: number) => ({ usd, usdSplit: { input, output, cacheWrite: cw, cacheRead: cr }, tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }, unpriced: 0 });
const report: CostReport = {
  currency: 'USD',
  estimate: true,
  dayBoundary: 'local',
  from: '2026-11-04',
  to: '2026-11-17',
  room: { ...scope(8, 1, 5, 1, 1), reported: 9.5, reportedAgents: { have: 1, of: 2 } },
  agents: {
    ana: { ...scope(5, 1, 3, 0.5, 0.5), reported: 6.25, basis: 'reported', sessions: 2 },
    ben: { ...scope(3, 0, 2, 0.5, 0.5), reported: null, basis: 'estimated', sessions: 0 },
    idle: { ...scope(0, 0, 0, 0, 0), reported: null, basis: 'none', sessions: 0 },
  },
  days: [],
  unpricedModels: ['claude-mystery-9'],
  partial: false,
  sessions: 2,
  pricedSince: 1,
  priceAsOf: '2026-11-18',
};

describe('cost by kind of token', () => {
  it('shows the estimates by kind, the reported figure beside them as "at least", and says plainly that they are estimates', () => {
    const html = renderToString(createElement(CostKindsTable, { report }));
    expect(html).toContain('Estimated dollars, 2026-11-04 to 2026-11-17');
    expect(html).toContain('<th scope="row">ana</th>');
    expect(html).toContain('at least $6.25');
    expect(html).toContain('at least $9.50 (1 of 2 agents)');
    // an agent with nothing is not listed; one with an estimate only shows a dash for the reported figure
    expect(html).not.toContain('>idle<');
    expect(html).toMatch(/<th scope="row">ben<\/th>[^]*?<td data-basis="estimated">—<\/td>/);
    expect(html).toContain('estimates');
    expect(html).toContain('not a bill');
    expect(html).toContain('never added to them');
    expect(html).toContain('equivalent, not a charge');
    expect(html).toContain('No price for: claude-mystery-9');
    expect(html).toMatch(/Prices as of (<!-- -->)?2026-11-18/);
  });

  it('asks the server when it opens: until then it says it is reading', () => {
    expect(renderToString(createElement(CostByKind, { spent: 0 }))).toContain('Reading the ledger');
  });
});

describe('the cost screens', () => {
  it('draws the chart with a table of the same numbers and the estimate note', () => {
    const html = renderToString(createElement(CostDays, { cost }));
    expect(html).toContain('Dollars per day');
    expect(html).toContain('<th scope="row">2026-11-17</th>');
    expect(html).toContain('ana $5.00, ben $3.00');
    expect(html).not.toContain('2026-11-16</th>');
    expect(html).toContain('not a bill');
  });

  it('starts the meter on tokens with a switch to dollars, and on dollars when only a dollar limit is set', () => {
    const meter = (budget: object): string => renderToString(createElement(FuelMeter, { gauge: { used: { ...W }, limits: {} }, cost: { ...cost.room, budget }, who: 'the room', save: async () => {}, saveBudget: async () => {} }));
    const html = meter({});
    expect(html).toContain('TOKENS');
    expect(html).toContain('DOLLARS');
    expect(html).toContain('NO LIMIT');
    expect(html).toMatch(/aria-pressed="true"[^>]*>TOKENS</);
    expect(meter(cost.room.budget)).toMatch(/aria-pressed="true"[^>]*>DOLLARS</);
  });

  it('the field of the limit and the five of a new price have a label that is seen, not a placeholder for a name', () => {
    const meter = renderToString(createElement(FuelMeter, { gauge: { used: { ...W }, limits: {} }, cost: { ...cost.room, budget: {} }, who: 'the room', save: async () => {}, saveBudget: async () => {} }));
    expect(meter).toMatch(/<label class="label fuel-label" for="fuel-the room">Token limit for the room in 5 hours<\/label>/);
    expect(meter).not.toMatch(/<label class="sr-only"/);
    const source = readFileSync('src/client/Propellant.tsx', 'utf8');
    expect(source).not.toContain('<label className="sr-only"');
    expect(source).not.toContain('placeholder={label}');
    expect(source).toMatch(/<label className="label" htmlFor=\{`price-\$\{k\}`\}>\s*\{label\}\s*<span className="sr-only"> dollars per million tokens<\/span>/);
  });

  it('with nothing spent, Cost by day says so in one line: no chart with no bars, no table with no rows', () => {
    const source = readFileSync('src/client/Propellant.tsx', 'utf8');
    expect(source).toMatch(/cost\.days\.some\(\(d\) => d\.usd > 0 \|\| d\.unpriced > 0\) \? \([\s\S]{0,200}<CostDays cost=\{cost\} \/>[\s\S]{0,300}<p className="hint">\{`Nothing spent in the last \$\{cost\.days\.length\} days\.`\}<\/p>/);
  });

  it('a column of a table is as wide as its longest word: the head never breaks inside one', () => {
    const css = readFileSync('src/client/shell.css', 'utf8');
    expect(css).toMatch(/\.fuel-table th,\s*\.fuel-table td \{[^}]*overflow-wrap: break-word;/);
    expect(css).not.toMatch(/\.fuel-table[^{]*\{[^}]*overflow-wrap: anywhere/);
  });

  it('a table too wide scrolls in a box of its own: the fold clips nothing, so the focus ring of its summary and keys is whole', () => {
    const css = readFileSync('src/client/shell.css', 'utf8');
    expect(css).not.toMatch(/\.fuel-fold[^{]*\{[^}]*overflow/);
    expect(css).toMatch(/\.fuel-scroll \{\s*overflow-x: auto;\s*\}/);
    const source = readFileSync('src/client/Propellant.tsx', 'utf8');
    expect(source.match(/<table className="fuel-table"/g)).toHaveLength(4);
    expect(source.match(/<div className="fuel-scroll">\s*<table className="fuel-table"/g)).toHaveLength(4);
  });

  it('puts two Budget lines in the Jump panel', () => {
    const lines = commands({ agents: [], legends: {}, poll: null, unread: 0, livery: { current: '', liveries: [] } as never });
    expect(lines.filter((c) => c.label.startsWith('Budget:')).map((c) => c.label)).toEqual(['Budget: prices', 'Budget: limits']);
  });
});

describe('use by engine, provider and model', () => {
  const row = (over: Partial<FuelBreakdownRow>): FuelBreakdownRow => ({ engine: 'claude', provider: 'anthropic', model: 'claude-opus-5-5', tokens: 2000, cacheRead: 0, usd: 3, unpriced: 0, free: false, claudePlan: false, agents: { ana: { tokens: 2000, usd: 3, unpriced: 0 } }, ...over });
  const html = renderToString(
    createElement(BreakdownTable, {
      caption: 'c',
      rows: [
        row({}),
        row({ engine: 'pi', claudePlan: false }),
        row({ engine: 'opencode', provider: 'opencode', model: 'big-pickle', usd: 0, free: true, tokens: 5000 }),
        row({ engine: 'unknown', provider: 'unknown', model: 'mystery', usd: 0, unpriced: 40, tokens: 40 }),
        row({ engine: 'claude', model: 'claude-sonnet-5-5', claudePlan: true, usd: 1, tokens: 100 }),
      ],
    }),
  );
  it('says free for a free model and no price for an unpriced one, and sums the room', () => {
    expect(html).toContain('big-pickle');
    expect(html).toMatch(/data-free="true"[^>]*>free</);
    expect(html).toMatch(/no price \(40\)/);
    expect(html).toContain('$7.00'); // 3 + 3 + 0 + 0 + 1
  });
  it('tells the plan use from the API use', () => {
    expect(html).toContain('Claude plan');
    expect(html).toContain('API or other');
  });
  it('says so when there is no use', () => {
    expect(renderToString(createElement(BreakdownTable, { caption: 'c', rows: [] }))).toContain('No use in this window');
  });
});

describe('a model with no price: estimated (unpriced), counted only when confirmed', () => {
  it('the table says estimated (unpriced) and not $0', () => {
    const html = renderToString(createElement(BreakdownTable, { caption: 'c', rows: [{ engine: 'pi', provider: 'acme', model: 'mystery-1', tokens: 1000, cacheRead: 0, usd: 0.42, unpriced: 0, free: false, estimated: true, claudePlan: false, agents: {} }] }));
    expect(html).toContain('$0.42 estimated (unpriced)');
    expect(html).not.toContain('free');
  });
  it('lists each estimated model with its dollars and a key to count it against the budgets', () => {
    const html = renderToString(createElement(UnpricedList, { estimates: [{ model: 'mystery-1', usd: 1.5, confirmed: false }, { model: 'mystery-2', usd: 2, confirmed: true }] }));
    expect(html).toContain('Estimated (unpriced)');
    expect(html).toContain('mystery-1');
    expect(html).toContain('Confirm: count it at the reported total');
    expect(html).toContain('Confirmed: counted at the reported total (undo)');
  });
});
