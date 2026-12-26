/** Room view Simple: what the first screen of a new room shows and leaves out, drawn to a string, and the small rules behind it. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultView } from '../src/shared/livery.js';
import { DEFAULT_BLOCKS, DEFAULT_DESKS } from '../src/shared/layout.js';
import type { AgentView } from '../src/shared/protocol.js';
import { RoomDesktop } from '../src/client/RoomLayout.js';
import { RoomScreen } from '../src/client/RoomScreen.js';
import { RoomViewKeys } from '../src/client/RoomViewKeys.js';
import { ROOM_VIEW_ROW } from '../src/client/rulesTarget.js';
import { SETTINGS, settingById } from '../src/client/settingsIndex.js';
import { needsTerminal, outOfView, spendingText } from '../src/client/simple.js';
import { applyServerFrame, emptyState, isSimple, NO_PROPELLANT, store } from '../src/client/store.js';
import type { ClientState } from '../src/client/store.js';
import { PhoneBar, TopBar } from '../src/client/TopBar.js';
import { chipHasState } from '../src/client/wall.js';

// it has no answer for a render without a DOM
vi.mock('../src/client/newer.js', async (original) => ({ ...(await original<object>()), useRolloutDismissed: () => null }));

const agent = (name: string, desk: number, patch: Partial<AgentView> = {}): AgentView =>
  ({ name, desk, boss: desk === 0, role: 'r', dir: '/work/shop', mode: 'default', state: 'idle', stateSince: 1, answeredAt: null, needsKind: null, needsReason: null, needSeq: null, transition: null, draft: false, held: null, queued: 0, dirty: false, generation: 1, exit: null, position: null, provider: 'claude', command: null, payload: null, cleanRoom: null, worktree: null, model: null, keys: {}, doing: null, subagents: { running: 0, started: 0, types: {} }, history: [], ...patch }) as AgentView;

function load(agents: AgentView[], patch: Partial<ClientState> = {}): void {
  const state = applyServerFrame(emptyState(), { t: 'state', state: { agents, activity: [], info: { cwd: '/', home: '/h', version: '1.2.3' } as never, poll: null, governor: { limit: null, working: 0, holding: 0 }, propellant: NO_PROPELLANT, schedules: [], uplinks: [], tasks: [], downlink: { unread: 0, items: [] }, livery: defaultView(), pageMode: { mode: 'simple' } } } as never, 1);
  store.setState({ ...state, ...patch });
}
const flight = (patch: Partial<AgentView> = {}): AgentView => agent('flight', 0, { position: 'flight', ...patch });
const html = (): string => renderToString(createElement(RoomDesktop)).replace(/<!-- -->/g, '');
const phone = (): string => renderToString(createElement(RoomScreen, { phone: true })).replace(/<!-- -->/g, '');

afterEach(() => store.setState(emptyState()));

describe('Simple with FLIGHT alone', () => {
  it('is the question, the folder, the spending, the place of the answer and the way to the full room, in that order, on a desk and on a phone', () => {
    load([flight()]);
    for (const out of [html(), phone()]) {
      const order = ['What do you want built?', '>Send<', 'Builds in', '/work/shop', 'Spending: no limit', 'Set a limit', 'Nothing said yet. What FLIGHT answers shows here.', 'Open terminal', 'Show the full room'].map((text) => out.indexOf(text));
      expect(order, 'everything is there').not.toContain(-1);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('draws no other panel: no status strip, no seats, no Layout, no list of agents, no terminal', () => {
    load([flight()]);
    for (const out of [html(), phone()]) {
      for (const absent of ['Status of the room', 'Open positions', 'Layout of the room', 'aria-label="Agents"', 'id="terminal-panel"', 'Hire', 'Brief FLIGHT</label>']) expect(out, absent).not.toContain(absent);
    }
  });

  it('gives each key a name that has its words', () => {
    load([flight()]);
    expect(html()).toMatch(/aria-label="Change the folder FLIGHT works in"/);
    expect(html()).toMatch(/aria-label="Set a limit on spending"/);
  });

  it('says it when new agents start in another folder than FLIGHT works in, and promises nothing of a restart: FLIGHT keeps its folder over one', () => {
    load([flight()]);
    store.setState((s) => ({ ...s, info: { ...s.info, cwd: '/work/shop' } as never }));
    expect(html()).not.toContain('New agents start in');
    store.setState((s) => ({ ...s, info: { ...s.info, cwd: '/work/bakery' } as never }));
    expect(html()).toMatch(/Builds in.*\/work\/shop.*New agents start in.*\/work\/bakery/);
    expect(html()).not.toContain('restart');
  });

  it('never says that something is off', () => {
    load([flight()]);
    expect(html().replace(/<[^>]*>/g, ' ')).not.toMatch(/\boff\b/i);
  });

  it('has no folder line and no answer place in a room without FLIGHT, and still the way out', () => {
    load([]);
    expect(html()).not.toContain('Builds in');
    expect(html()).toContain('Show the full room');
  });

  it.each<[string, Partial<AgentView>, string]>([
    ['stopped', { state: 'stopped' }, 'FLIGHT is not running.'],
    ['starting', { state: 'starting' }, 'FLIGHT is starting'],
    ['in front of its startup question', { state: 'needs_you', needsKind: 'startup_dialog', needsReason: 'finish its setup' }, 'finish its setup'],
  ])('when FLIGHT is %s says so and has the terminal open, with no key that would hide it', (_name, patch, words) => {
    load([flight(patch)]);
    for (const out of [html(), phone()]) {
      expect(out).toContain(words);
      expect(out).toContain('id="terminal-panel"');
      expect(out).not.toContain('Hide terminal');
    }
    expect(phone()).toContain('aria-label="Terminal keys"');
  });

  it('a stopped FLIGHT has its Start key over the terminal', () => {
    load([flight({ state: 'stopped' })]);
    expect(html()).toMatch(/>Start</);
    expect(html().indexOf('>Start<')).toBeLessThan(html().indexOf('id="terminal-panel"'));
  });

  it('a GO / NO-GO of FLIGHT is on the screen with its keys, once, over the terminal', () => {
    load([flight({ state: 'needs_you', needsKind: 'permission', needsReason: 'permission request: Bash: npm test' })]);
    for (const out of [html(), phone()]) {
      expect(out.match(/>GO</g)).toHaveLength(1);
      expect(out.match(/>NO-GO</g)).toHaveLength(1);
      expect(out.indexOf('>GO<')).toBeLessThan(out.indexOf('id="terminal-panel"'));
    }
  });
});

describe('Simple with more agents', () => {
  it('lists the hired ones, with the way to one more and Layout, and no open position', () => {
    load([flight(), agent('ana', 1)]);
    const out = html();
    expect(out).toContain('aria-label="Agents"');
    expect(out).toContain('aria-label="ana, idle"');
    expect(out).toContain('Hire agent');
    expect(out).toContain('Layout of the room');
    expect(out).not.toContain('Open positions');
    expect(out).not.toMatch(/aria-label="Hire an agent/);
  });

  it('has one current agent: the box, the card and the marked row name the same one, on a desk and on a phone', () => {
    const named = (out: string): (string | undefined)[] => [/<option[^>]* selected="">([^<]*)/, /aria-label="What (\w+) answered"/, /aria-current="true"[^>]*aria-label="(\w+),/].map((find) => find.exec(out)?.[1]);
    load([flight(), agent('ana', 1)], { selected: 'ana' });
    for (const out of [html(), phone()]) expect(named(out)).toEqual(['ANA', 'ANA', 'ana']);
    load([flight(), agent('ana', 1)], { selected: 'flight' });
    for (const out of [html(), phone()]) expect(named(out)).toEqual(['FLIGHT', 'FLIGHT', 'flight']);
  });

  it('does not write to an agent that cannot read messages, and says so', () => {
    load([flight(), agent('sh', 1, { provider: 'custom' })], { selected: 'sh' });
    expect(html()).toContain('SH cannot read messages. Pick another agent.');
    expect(html()).toMatch(/<textarea[^>]*disabled/);
    expect(html()).toContain('What SH answered');
  });

  it('has the answer before the list, and the name of the list of agents to write to on the page', () => {
    load([flight(), agent('ana', 1)]);
    for (const out of [html(), phone()]) {
      const order = ['What do you want built?', '>Send to</label>', '>Send<', 'Builds in', 'What FLIGHT answered', 'aria-label="Agents"', 'Show the full room'].map((text) => out.indexOf(text));
      expect(order).not.toContain(-1);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('lists another agent that asks, and not the one on show twice', () => {
    const asks = { state: 'needs_you', needsKind: 'permission', needsReason: 'permission request: Bash: ls' } as const;
    load([flight(asks), agent('ana', 1, asks)], { selected: 'flight' });
    expect(html().match(/>GO</g)).toHaveLength(2);
    expect(html()).toContain('Needs you: 1 answer');
  });
});

describe('when the view is Simple', () => {
  it('only when the room says so, has no arrangement of its own and is not being edited', () => {
    load([flight()]);
    expect(isSimple(store.getState())).toBe(true);
    expect(isSimple({ ...store.getState(), pageMode: 'full' })).toBe(false);
    expect(isSimple({ ...store.getState(), editingRoom: true })).toBe(false);
    expect(isSimple({ ...store.getState(), room: { rev: 1, layout: { blocks: [...DEFAULT_BLOCKS], desks: DEFAULT_DESKS } } })).toBe(false);
    expect(isSimple(emptyState())).toBe(false);
  });

  it('the two keys say which one is on, and a saved arrangement says why Simple does not show', () => {
    load([flight()]);
    const keys = (): string => renderToString(createElement(RoomViewKeys));
    expect(keys()).toMatch(/aria-pressed="true"[^>]*>Simple</);
    expect(keys()).toMatch(/aria-pressed="false"[^>]*>Full</);
    expect(keys()).not.toContain('arrangement');
    load([flight()], { room: { rev: 1, layout: { blocks: [...DEFAULT_BLOCKS], desks: DEFAULT_DESKS } } });
    expect(keys()).toContain('This room has its own arrangement');
  });

  it('is a choice of the Layout popover and the first row of Settings, Room; Features leads there', () => {
    const layout = readFileSync('src/client/LayoutPop.tsx', 'utf8');
    expect(layout).toContain('<RoomViewKeys />');
    expect(layout.indexOf('<RoomViewKeys />')).toBeLessThan(layout.indexOf('aria-label="Density"'));
    // a row of the group Room, before Theme, with its two keys in the row itself
    const room = SETTINGS.filter((row) => row.group === 'room').map((row) => row.id);
    expect(room.indexOf(ROOM_VIEW_ROW)).toBeGreaterThan(-1);
    expect(room.indexOf(ROOM_VIEW_ROW)).toBeLessThan(room.indexOf('theme'));
    expect(readFileSync('src/client/Rules.tsx', 'utf8')).toContain('<Row id="room-view" inline><RoomViewKeys /></Row>');
    expect(settingById(ROOM_VIEW_ROW).about).toContain('Nothing is switched off.');
    expect(readFileSync('src/client/Features.tsx', 'utf8')).toMatch(/openRules\(ROOM_VIEW_ROW\)[\s\S]*To see less without switching anything off, use Room view\./);
  });
});

describe('the bars in Simple', () => {
  const bar = (): string => renderToString(createElement(TopBar, { phone: false, onPanel: () => undefined }));

  it('the top bar has Messages, Settings, Help and More, and nothing else beside the version', () => {
    load([flight()]);
    const names = [...bar().matchAll(/<(?:button|a)[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
    expect(names).toEqual(['1.2.3: gonogo 1.2.3, not checked', 'Messages', 'Help', 'More']);
    expect(bar()).toMatch(/>Settings</);
    expect(bar()).not.toContain('Jump to…');
  });

  it('the phone bar has Room, Messages, Settings and More', () => {
    load([flight()]);
    const out = renderToString(createElement(PhoneBar, { onPanel: () => undefined }));
    for (const key of ['>Room<', '>Messages<', '>Settings<', '>More<']) expect(out).toContain(key);
    expect(out).not.toContain('>Work');
  });

  it('what the bar leaves out is in the More menu', () => {
    const source = readFileSync('src/client/TopBar.tsx', 'utf8');
    const more = source.slice(source.indexOf('function MoreMenu'), source.indexOf('export function TopBar'));
    for (const line of ['Rooms', 'Jump to…', '<WorkItems', 'VIEW_NAMES.livery', 'VIEW_NAMES.blackbox', 'DOCS_URL', '<AccountItems']) expect(more, line).toContain(line);
  });
});

describe('when the terminal is on the page whatever the key says', () => {
  it('while the agent asks, needs you, starts or is stopped, and with an engine that reports no answer', () => {
    expect(needsTerminal(flight())).toBe(false);
    expect(needsTerminal(flight({ state: 'working' }))).toBe(false);
    for (const state of ['starting', 'needs_you', 'stopped'] as const) expect(needsTerminal(flight({ state })), state).toBe(true);
    for (const provider of ['opencode', 'codex', 'custom'] as const) expect(needsTerminal(flight({ provider })), provider).toBe(true);
    expect(needsTerminal(flight({ provider: 'gemini' }))).toBe(false);
  });
});

describe('when the page goes to the card after a send', () => {
  it('only when the top of the card is off the screen, or too low to read an answer in it', () => {
    expect(outOfView(300, 800)).toBe(false);
    expect(outOfView(600, 800)).toBe(true);
    expect(outOfView(1200, 800)).toBe(true);
    expect(outOfView(-40, 800)).toBe(true);
  });
});

describe('the spending line', () => {
  it('says there is no limit, or each limit there is, in dollars and in tokens', () => {
    expect(spendingText({}, {})).toBe('no limit');
    expect(spendingText({ day: 10 }, {})).toBe('at most $10 a day');
    expect(spendingText({ day: 12.5 }, {})).toBe('at most $12.50 a day');
    expect(spendingText({ month: 200 }, { day: 2_000_000 })).toBe('at most 2M tokens a day and $200 a month');
    expect(spendingText({ '5h': 5 }, {})).toBe('at most $5 in 5 hours');
  });
});

describe('which chips have something to say in Simple', () => {
  const quiet = { poll: null, governor: { limit: null, working: 0, holding: 0 }, fuel: NO_PROPELLANT.room, cost: NO_PROPELLANT.cost.room } as const;
  const shown = (patch: object): string[] => (['mission', 'sequence', 'tminus', 'maxq', 'propellant'] as const).filter((id) => chipHasState(id, { ...quiet, ...patch } as never));

  it('none in a room at rest; a brief, a mission, who works and what was used do not make one', () => {
    expect(shown({})).toEqual([]);
    expect(shown({ fuel: { ...NO_PROPELLANT.room, used: { ...NO_PROPELLANT.room.used, day: 5 } } })).toEqual([]);
  });

  it('an open poll, a working limit, a token limit', () => {
    expect(shown({ poll: { id: 1, status: 'open', startedAt: 1, note: '', entries: [] } })).toEqual(['tminus']);
    expect(shown({ governor: { limit: 2, working: 0, holding: 0 } })).toEqual(['maxq']);
    expect(shown({ fuel: { ...NO_PROPELLANT.room, limits: { day: 5 } } })).toEqual(['propellant']);
  });

  it('a dollar limit from 80 %: under it the spending line says all there is to say', () => {
    const spent = (day: number): object => ({ cost: { ...quiet.cost, budget: { day: 10 }, usd: { ...quiet.cost.usd, day } } });
    expect(shown(spent(7.9))).toEqual([]);
    expect(shown(spent(8))).toEqual(['propellant']);
    expect(shown(spent(12))).toEqual(['propellant']);
  });

  it('on the page: a working limit draws its chip and no other', () => {
    load([flight()], { governor: { limit: 2, working: 0, holding: 0 } });
    expect(html()).toContain('aria-label="Agents at once: 0 of 2"');
    expect(html()).not.toMatch(/aria-label="(Poll|Activity|Budget): /);
  });
});
