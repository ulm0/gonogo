import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SNAPSHOT } from '../src/shared/litellm-prices.js';
import { highestPrice, inferProvider, mergePrices, resolvePrice, snapshotPrice } from '../src/shared/prices.js';
import { createPropellant, parsePropellantRequest } from '../src/server/propellant.js';
import type { Propellant } from '../src/server/propellant.js';
import type { DownlinkEventKind, Logger } from '../src/shared/protocol.js';

const quiet: Logger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {}, child: () => quiet } as unknown as Logger;
const NOW = Date.parse('2026-11-17T12:00:00Z');

describe('the bundled price snapshot', () => {
  it('has the LiteLLM rows with their cache prices, per million tokens', () => {
    expect(SNAPSHOT['gpt-4o']).toMatchObject({ p: 'openai', i: 2.5, o: 10 });
    expect(SNAPSHOT['claude-opus-4-5']).toMatchObject({ p: 'anthropic', cw: 6.25, cw1h: 10, cr: 0.5 });
    expect(Object.keys(SNAPSHOT).length).toBeGreaterThan(100);
  });
  it('answers an exact id (a date or -latest after it is ignored) and nothing else', () => {
    expect(snapshotPrice('gpt-4o')).toMatchObject({ input: 2.5, output: 10, cacheRead: 1.25 });
    expect(snapshotPrice('openai/gpt-4o')).toMatchObject({ input: 2.5 });
    expect(snapshotPrice('gpt-4o-latest')).toMatchObject({ input: 2.5 });
    expect(snapshotPrice('gpt-4o-mystery')).toBeNull();
  });
});

describe('what a model costs when nobody gave it a price', () => {
  const table = mergePrices();
  it('looks in the table, then the snapshot, then charges the provider\'s highest price (an estimate), never $0', () => {
    expect(resolvePrice(table, 'claude-sonnet-5-5')?.kind).toBe('table');
    expect(resolvePrice(table, 'gpt-4o')?.kind).toBe('snapshot');
    const guess = resolvePrice(table, 'gpt-99-mystery');
    expect(guess?.kind).toBe('highest');
    expect(guess?.price).toEqual(highestPrice('openai'));
    expect(guess?.price.output).toBeGreaterThanOrEqual(SNAPSHOT['gpt-4o']!.o);
    expect(resolvePrice(table, undefined)).toBeNull();
  });
  it('the owner\'s own row, even a free one, still wins', () => {
    expect(resolvePrice(mergePrices({ 'gpt-99-mystery': { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 } }), 'gpt-99-mystery')).toMatchObject({ kind: 'table' });
  });
  it('knows the provider from the name or from what the engine said, and falls back to Anthropic\'s', () => {
    expect(inferProvider('claude-x')).toBe('anthropic');
    expect(inferProvider('deepseek-v9')).toBe('deepseek');
    expect(inferProvider('totally-unknown')).toBeNull();
    expect(resolvePrice(table, 'totally-unknown')?.price).toEqual(highestPrice('anthropic'));
    expect(resolvePrice(table, 'zz-1', 'google')?.price).toEqual(highestPrice('gemini'));
  });
});

describe('budgets and the unpriced estimate', () => {
  let root: string;
  let made: Propellant[] = [];
  let events: Array<[DownlinkEventKind, string]> = [];
  let reportedUsd = 0;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'gonogo-heur-cost-'));
    await mkdir(join(root, 'home'));
    events = [];
    reportedUsd = 0;
  });
  afterEach(async () => {
    await Promise.all(made.map((p) => p.close()));
    made = [];
    await rm(root, { recursive: true, force: true });
  });
  const make = async (): Promise<Propellant> => {
    const p = createPropellant({
      dir: join(root, 'home'),
      projectsRoot: join(root, 'projects'),
      now: () => NOW,
      log: quiet,
      notify: (k, t) => events.push([k, t]),
      reported: { window: () => ({ agents: (reportedUsd > 0 ? { ana: { usd: reportedUsd, sessions: 1 } } : {}) as Record<string, { usd: number; sessions: number }>, byDay: {} }) },
    });
    made.push(p);
    await p.load();
    return p;
  };
  const use = (id: string, model: string, i: number, o = 0) => ({ id, at: NOW - 60_000, model, provider: null, split: { i, cw: 0, o, cr: 0 } });

  it('shows the estimate at once, labelled, but a dollar cap counts it only after the Director confirms the model', async () => {
    const p = await make();
    await p.recordUsage('ana', [use('1', 'gpt-99-mystery', 1_000_000)]);
    const view = p.view().cost;
    const row = view.breakdown?.day.find((r) => r.model === 'gpt-99-mystery');
    expect(row).toMatchObject({ estimated: true, unpriced: 0 });
    expect(row!.usd).toBeGreaterThan(0);
    expect(view.unpricedEstimates).toEqual([{ model: 'gpt-99-mystery', usd: row!.usd, confirmed: false }]);
    // a budget it would trip: not tripped on a guess, the Director is told once
    await p.setBudget({ agents: { ana: { day: 0.5 } } });
    expect(p.over('ana')).toBeNull();
    expect(p.view().cost.agents.ana?.usd.day).toBe(0);
    expect(p.view().cost.agents.ana?.pending?.day).toBeCloseTo(row!.usd, 6);
    expect(events.filter(([, t]) => /no price/.test(t))).toHaveLength(1);
    p.recheck();
    expect(events.filter(([, t]) => /no price/.test(t))).toHaveLength(1);
    // confirmed: it counts, and the cap trips
    await p.setBudget({ confirmUnpriced: ['gpt-99-mystery'] });
    expect(p.over('ana')).toMatchObject({ scope: 'agent' });
    expect(p.view().cost.unpricedEstimates?.[0]?.confirmed).toBe(true);
    // and it is kept across a restart
    await p.close();
    const again = await make();
    expect(again.over('ana')).toMatchObject({ scope: 'agent' });
    await again.setBudget({ confirmUnpriced: [] });
    expect(again.over('ana')).toBeNull();
  });

  it('a model the snapshot knows is priced like any other: no estimate, no confirmation', async () => {
    const p = await make();
    await p.recordUsage('ana', [use('1', 'gpt-4o', 1_000_000, 100_000)]);
    await p.setBudget({ agents: { ana: { day: 1 } } });
    expect(p.view().cost.unpricedEstimates).toEqual([]);
    expect(p.view().cost.agents.ana?.usd.day).toBeCloseTo(2.5 + 1, 6);
    expect(p.over('ana')).toMatchObject({ scope: 'agent' });
  });

  it('a budget uses the larger of our estimate and Claude Code\'s own reported total', async () => {
    const p = await make();
    await p.recordUsage('ana', [use('1', 'claude-sonnet-5-5', 100_000)]);
    await p.setBudget({ agents: { ana: { day: 5 } }, room: { day: 5 } });
    const estimate = p.view().cost.agents.ana!.usd.day;
    expect(estimate).toBeLessThan(5);
    reportedUsd = 6;
    // the reported figure is a floor under the estimate (the cache of 2 s is by the clock, which is fixed here, so ask a fresh ledger)
    await p.close();
    const fresh = await make();
    expect(fresh.view().cost.agents.ana!.usd.day).toBe(6);
    expect(fresh.view().cost.room.usd.day).toBe(6);
    expect(fresh.over('ana')).toMatchObject({ scope: 'agent' });
    reportedUsd = 0.001;
    await fresh.close();
    expect((await make()).view().cost.agents.ana!.usd.day).toBe(estimate);
  });

  it('parses the confirmation list and refuses a bad one', () => {
    expect(parsePropellantRequest({ budget: { confirmUnpriced: ['gpt-99', 'gpt-99'] } })).toMatchObject({ ok: true, value: { budget: { confirmUnpriced: ['gpt-99'] } } });
    expect(parsePropellantRequest({ budget: { confirmUnpriced: [] } })).toMatchObject({ ok: true });
    for (const bad of ['gpt', ['bad model'], [1], Array.from({ length: 101 }, (_, i) => `m${i}`)]) expect(parsePropellantRequest({ budget: { confirmUnpriced: bad } })).toMatchObject({ ok: false, field: 'budget' });
  });
});
