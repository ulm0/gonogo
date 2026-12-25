/** The console panel and the strip over it: what a stopped agent shows, the budget chip, the first words of an answer, the keys of the panel. Drawn to a string, and the rules behind it. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultView } from '../src/shared/livery.js';
import type { AgentView, CostGauge, FuelGauge } from '../src/shared/protocol.js';
import { FuelMeter } from '../src/client/Propellant.js';
import { NO_PLAN_TEXT } from '../src/client/quota.js';
import { reveal } from '../src/client/reveal.js';
import { firstWords, leftStopped, noScreen } from '../src/client/room.js';
import { PhoneConsoleScreen } from '../src/client/RoomView.js';
import { RoomScreen } from '../src/client/RoomScreen.js';
import { applyServerFrame, emptyState, NO_PROPELLANT, store } from '../src/client/store.js';
import type { ClientState } from '../src/client/store.js';
import { fuelValue, leftStoppedText, tightest } from '../src/client/wall.js';

const agent = (name: string, desk: number, patch: Partial<AgentView> = {}): AgentView =>
  ({ name, desk, boss: desk === 0, role: 'r', dir: '/w', mode: 'default', state: 'idle', stateSince: 1, answeredAt: null, needsKind: null, needsReason: null, needSeq: null, transition: null, draft: false, held: null, queued: 0, dirty: false, generation: 1, exit: null, position: null, provider: 'claude', command: null, payload: null, cleanRoom: null, worktree: null, model: null, keys: {}, doing: null, subagents: { running: 0, started: 0, types: {} }, history: [], ...patch }) as AgentView;

const load = (agents: AgentView[], patch: Partial<ClientState> = {}): void => {
  const state = applyServerFrame(emptyState(), { t: 'state', state: { agents, activity: [], info: { cwd: '/', home: '/h' } as never, poll: null, governor: { limit: null, working: 0, holding: 0 }, propellant: NO_PROPELLANT, schedules: [], uplinks: [], tasks: [], downlink: { unread: 0, items: [] }, livery: defaultView() } } as never, 1);
  store.setState({ ...state, ...patch });
};
const draw = (what: ReturnType<typeof createElement>): string => renderToString(what).replace(/<!-- -->/g, '');
const desk = (): string => draw(createElement(RoomScreen, { phone: false }));
const phoneRoom = (): string => draw(createElement(RoomScreen, { phone: true }));
const phoneFull = (): string => draw(createElement(PhoneConsoleScreen));
const count = (html: string, what: RegExp): number => [...html.matchAll(what)].length;

afterEach(() => {
  store.setState(emptyState());
  vi.unstubAllGlobals();
});

const W = { '5h': 0, day: 0, week: 0, month: 0 };
const fuel = (patch: Partial<FuelGauge> = {}): FuelGauge => ({ used: W, limits: {}, ...patch });
const cost = (patch: Partial<CostGauge> = {}): CostGauge => ({ usd: W, unpriced: W, budget: {}, ...patch });

describe('the budget chip', () => {
  it.each<[string, FuelGauge, CostGauge, string]>([
    ['a dollar limit', fuel(), cost({ budget: { day: 5 } }), '$0 of $5 today'],
    ['cents', fuel(), cost({ usd: { ...W, week: 3.5 }, budget: { week: 12.5 } }), '$3.50 of $12.50 this week'],
    ['a token limit', fuel({ used: { ...W, '5h': 12_000 }, limits: { '5h': 2_000_000 } }), cost(), '12k of 2M tokens in 5 hours'],
    ['the one that is closest to its end', fuel({ used: { ...W, day: 90 }, limits: { day: 100 } }), cost({ usd: { ...W, month: 1 }, budget: { month: 100 } }), '90 of 100 tokens today'],
    ['no limit: what was used', fuel({ used: { ...W, day: 12_000 } }), cost(), '12k tokens today'],
  ])('%s', (_name, f, c, text) => expect(fuelValue(f, c)).toBe(text));

  it('is on the page, and the panel it opens starts on that unit and that period', () => {
    const room = cost({ budget: { day: 5 } });
    load([agent('flight', 0)], { propellant: { ...NO_PROPELLANT, cost: { ...NO_PROPELLANT.cost, room } } });
    expect(desk()).toContain('aria-label="Budget: $0 of $5 today"');
    expect(tightest(fuel(), room)).toEqual({ unit: 'dollars', window: 'day' });
    expect(tightest(fuel(), cost())).toBeNull();
    const meter = draw(createElement(FuelMeter, { gauge: fuel(), cost: room, who: 'the room', save: async () => {}, saveBudget: async () => {} }));
    expect(meter).toMatch(/aria-pressed="true"[^>]*>DOLLARS</);
    expect(meter).toMatch(/aria-pressed="true"[^>]*>DAY</);
    expect(meter).toContain('/ $5.00');
  });

  it('explains itself without the words of whoever built it', () => expect(NO_PLAN_TEXT).not.toMatch(/API-key|Bedrock|COST|ledger|quota/));
});

describe('a stopped agent', () => {
  it('has nothing to show in its terminal when it never ran here, or could not start', () => {
    expect(noScreen(agent('ana', 1, { state: 'stopped', generation: 0 }))).toBe(true);
    expect(noScreen(agent('ana', 1, { state: 'stopped', exit: { code: null, signal: null, at: 1, requested: false, text: 'could not start: no such folder' } }))).toBe(true);
    expect(noScreen(agent('ana', 1, { state: 'stopped' })), 'the last screen of its process').toBe(false);
    expect(noScreen(agent('ana', 1, { generation: 0, state: 'starting' }))).toBe(false);
  });

  it('has one Start key beside its name, before the other keys, and no empty terminal', () => {
    load([agent('flight', 0), agent('ana', 1, { state: 'stopped', generation: 0 })], { selected: 'ana' });
    const out = desk();
    const panel = out.slice(out.indexOf('aria-label="Selected agent"'));
    expect(count(panel, />Start</g)).toBe(1);
    expect(panel.indexOf('>Start<')).toBeGreaterThan(panel.indexOf('>ANA<'));
    expect(panel.indexOf('>Start<')).toBeLessThan(panel.indexOf('>Edit<'));
    expect(panel).toContain('come back to you undelivered');
    expect(panel).not.toContain('id="terminal-panel"');
    expect(panel).not.toContain('aria-label="Terminal"');
  });

  it('keeps the last screen of a process that ran, with the Start key over it', () => {
    load([agent('ana', 1, { state: 'stopped' })], { selected: 'ana' });
    for (const out of [desk(), phoneFull(), phoneRoom()]) {
      expect(count(out, />Start</g)).toBe(1);
      expect(out.indexOf('>Start<')).toBeLessThan(out.indexOf('id="terminal-panel"'));
    }
  });

  it('on a phone too', () => {
    load([agent('ana', 1, { state: 'stopped', generation: 0 })], { selected: 'ana' });
    for (const out of [phoneRoom(), phoneFull()]) {
      expect(count(out, />Start</g)).toBe(1);
      expect(out).not.toContain('id="terminal-panel"');
    }
  });
});

describe('the agents a restart left stopped', () => {
  const stopped = (name: string, at: number, patch: Partial<AgentView> = {}): AgentView => agent(name, at, { state: 'stopped', generation: 0, ...patch });

  it('are those that this server has not started, but for one that is not to start with it', () => {
    const list = [agent('flight', 0), stopped('ana', 1), stopped('ben', 2, { autostart: false }), agent('cy', 3, { state: 'stopped' }), stopped('dee', 4, { transition: 'restarting' })];
    expect(leftStopped(list).map((a) => a.name)).toEqual(['ana']);
  });

  it('are named in one line', () => {
    expect(leftStoppedText(['ANA'])).toBe('ANA is stopped: gonogo restarted and did not start it.');
    expect(leftStoppedText(['ANA', 'BEN'])).toBe('ANA and BEN are stopped: gonogo restarted and did not start them.');
    expect(leftStoppedText(['A', 'B', 'C', 'D', 'E'])).toBe('5 agents are stopped: gonogo restarted and did not start them.');
  });
});

describe('the last answer in its closed fold', () => {
  it.each([
    ['The page is ready.\nI added a form.', 'The page is ready.'],
    ['\n\n## Your page\n\nIt has **three** parts', 'Your page'],
    ['- **Done**: see `index.html`', 'Done: see index.html'],
    ['```\nnpm test\n```', 'npm test'],
    ['', ''],
  ])('%j starts with %j', (text, words) => expect(firstWords(text)).toBe(words));

  it('says its first words in the title, on both sizes, and stays closed', () => {
    const activity = [{ id: 'm1', from: 'flight', to: 'user', subject: 'Done', body: 'The page is **ready**.\nMore.', at: 5, updatedAt: 5, status: 'delivered', truncated: false }] as never;
    load([agent('flight', 0)], { activity, selected: 'flight' });
    for (const out of [desk(), phoneRoom(), phoneFull()]) {
      expect(out).toMatch(/<details class="panel-fuel"><summary[^>]*>Last answer<span[^>]*>The page is ready\.<\/span><\/summary>/);
      expect(out.indexOf('Last answer<')).toBeLessThan(out.indexOf('id="terminal-panel"'));
    }
  });
});

describe('the keys of the panel', () => {
  it('Hold says what it does, where there is a Hold', () => {
    load([agent('ana', 1)], { selected: 'ana' });
    expect(desk()).toMatch(/Hold stops its work now/);
    load([agent('ana', 1, { state: 'stopped' })], { selected: 'ana' });
    expect(desk()).not.toMatch(/Hold stops its work now/);
  });

  it('on a phone the key by the field is not named like the field, and Enter is a word', () => {
    load([agent('ana', 1)], { selected: 'ana' });
    const out = phoneFull();
    expect(out).toContain('>Insert<');
    expect(out).toContain('>Enter<');
    expect(out).not.toMatch(/>Type</);
    expect(out).toContain('Insert puts it in the terminal. Enter sends it.');
  });

  it('on a phone full screen everything but the terminal is folded', () => {
    load([agent('ana', 1)], { selected: 'ana' });
    const out = phoneFull();
    expect(out).not.toMatch(/<details[^>]* open/);
    expect(out.indexOf('Messages · ')).toBeGreaterThan(out.lastIndexOf('<details', out.indexOf('Messages · ')));
    expect(out).toMatch(/<summary[^>]*>Messages and tool calls</);
  });
});

describe('bringing the terminal into view', () => {
  it.each([[false, 'smooth'], [true, 'auto']])('with less motion asked for: %s', (less, behavior) => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: less && query.includes('reduce') }));
    const scrollIntoView = vi.fn();
    reveal({ scrollIntoView } as never);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior });
    reveal(null);
  });
});

describe('the layers of the terminal', () => {
  it('stay inside it: they are never painted over a bar of the page', () => {
    const rule = /\n\.term-wrap \{([^}]*)\}/.exec(readFileSync('src/client/shell.css', 'utf8'))?.[1];
    expect(rule).toContain('isolation: isolate');
  });
});
