/** Room editor: the page drawn to a string, as a smoke test of what a browser would build: no browser here, so no pointer, no focus, no layout. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUE, DEFAULT_BLOCKS, DEFAULT_DESKS, hide, place } from '../src/shared/layout.js';
import type { AgentView } from '../src/shared/protocol.js';
import { RoomDesktop } from '../src/client/RoomLayout.js';
import { applyServerFrame, emptyState, NO_PROPELLANT, store } from '../src/client/store.js';
import type { ClientState } from '../src/client/store.js';
import { defaultView } from '../src/shared/livery.js';
import { DENSITIES, PANELS, resetRoomPrefs, setRoomPrefs } from '../src/client/roomPrefs.js';

const agent = (name: string, desk: number, patch: Partial<AgentView> = {}): AgentView =>
  ({ name, desk, boss: desk === 0, role: 'r', dir: '/w', mode: 'default', state: 'idle', stateSince: 1, needsKind: null, needsReason: null, needSeq: null, transition: null, draft: false, held: null, queued: 0, dirty: false, generation: 1, exit: null, position: null, provider: 'claude', command: null, payload: null, cleanRoom: null, worktree: null, model: null, keys: {}, doing: null, subagents: { running: 0, started: 0, types: {} }, history: [], ...patch }) as AgentView;

function load(patch: Partial<ClientState>): void {
  const state = applyServerFrame(emptyState(), { t: 'state', state: { agents: [agent('flight', 0, { position: 'flight' }), agent('ana', 1)], activity: [], info: { cwd: '/', home: '/h' } as never, poll: null, governor: { limit: null, working: 0, holding: 0 }, propellant: NO_PROPELLANT, schedules: [], uplinks: [], tasks: [], downlink: { unread: 0, items: [] }, livery: defaultView() } } as never, 1);
  store.setState({ ...state, ...patch });
}
const html = (): string => renderToString(createElement(RoomDesktop));

afterEach(() => {
  store.setState(emptyState());
  resetRoomPrefs();
});

describe('the room drawn to a string', () => {
  it('with no saved layout is the status strip, then the agents, and the Layout key', () => {
    load({});
    const out = html();
    expect(out).toContain('aria-label="Status of the room"');
    expect(out).toContain('aria-label="Agents"');
    expect(out).not.toContain('aria-label="The wall"');
    expect(out).not.toContain('room-grid');
    expect(out).toContain('aria-label="Layout of the room"');
  });

  it('a chip is named by what it shows, and the poll chip comes back when a poll is open although the layout hides it', () => {
    setRoomPrefs((s) => ({ ...s, panels: { ...DENSITIES.focus } }));
    load({});
    expect(html()).not.toContain('Poll: ');
    load({ poll: { id: 1, status: 'open', startedAt: 1, note: '', entries: [{ agent: 'ana', vote: null, reason: '', at: null }] } });
    const out = html();
    expect(out).toMatch(/aria-label="Poll: POLLING"/);
    expect(out).toMatch(/aria-label="(No mission|Mission )/);
  });

  it('opens each chip on a panel with the name the room editor has for it', () => {
    for (const p of PANELS) expect(p.label.toUpperCase().split(' ')).toEqual(expect.arrayContaining(CATALOGUE[p.id].label.toUpperCase().split(' ')));
  });

  it('counts an agent that waits for the person in the Activity chip', () => {
    load({});
    expect(html()).toContain('aria-label="Activity: 0 working"');
    load({ agents: { flight: agent('flight', 0, { state: 'needs_you' }) } });
    expect(html()).toContain('aria-label="Activity: 1 needs you"');
  });

  it('labels the keys of the open positions by the job, with the call sign in the name and the tooltip', () => {
    load({});
    expect(html()).toMatch(/aria-label="Hire an agent: Planner \(FAO, Flight activities officer\)"[^>]*title="FAO, Flight activities officer"[^>]*>Planner</);
  });

  it('counts the open positions the hire form offers: the cell for an agent with no position is not one', () => {
    load({});
    expect(html().replace(/<!-- -->/g, '')).toContain('2 hired · 15 open positions');
    load({ room: { rev: 1, layout: { blocks: DEFAULT_BLOCKS.map((b) => ({ ...b })), desks: DEFAULT_DESKS } } });
    expect(html().replace(/<!-- -->/g, '')).toContain('2 hired · 15 open positions');
  });

  it('has a Simple view key, but not in a room that shows its own arrangement', () => {
    load({ pageMode: 'full' });
    expect(html()).toMatch(/>Simple<span[^>]*> view</);
    load({ pageMode: 'full', room: { rev: 1, layout: { blocks: DEFAULT_BLOCKS.map((b) => ({ ...b })), desks: DEFAULT_DESKS } } });
    expect(html()).not.toMatch(/>Simple<span[^>]*> view</);
  });

  it('heads the agents Agents with and without a saved layout, and no block has a letter', () => {
    for (const layout of [null, { blocks: DEFAULT_BLOCKS.map((b) => ({ ...b })), desks: DEFAULT_DESKS }]) {
      load({ room: { rev: 1, layout } });
      const out = html();
      expect(out).toMatch(/<h2 class="label">Agents<\/h2>/);
      expect(out).not.toContain('OPERATIONS');
      expect(out).not.toMatch(/[A-F] ·/);
    }
  });

  it('puts each block of a saved layout on the grid where it was put, and leaves out a hidden one', () => {
    const blocks = hide(place(DEFAULT_BLOCKS.map((b) => ({ ...b })), 'maxq', { x: 0, y: 0 }), 'propellant');
    load({ room: { rev: 1, layout: { blocks, desks: DEFAULT_DESKS } } });
    const out = html();
    expect(out).toContain('class="room-grid"');
    expect(out).toContain('data-block="maxq"');
    expect(out).toMatch(/data-block="maxq" style="[^"]*grid-column:1 \/ span 2/);
    expect(out).toContain('data-block="operations"');
    expect(out).not.toContain('data-block="propellant"');
    expect(out).not.toContain('aria-label="The wall"');
  });

  it('shows a strip with SHOW for a hidden POLL block that has a poll open', () => {
    const blocks = hide(DEFAULT_BLOCKS.map((b) => ({ ...b })), 'tminus');
    load({ room: { rev: 1, layout: { blocks, desks: DEFAULT_DESKS } }, poll: { id: 1, status: 'open', startedAt: 1, note: '', entries: [{ agent: 'ana', vote: 'go', reason: '', at: 1 }, { agent: 'ben', vote: null, reason: '', at: null }] } });
    const out = html();
    expect(out).toContain('Poll: poll open, 1 of 2 answered.');
    expect(out).toContain('SHOW');
  });

  it('draws the editor: the bar, a card for each block with a grip, the tray, the chips of the agents in order', () => {
    const blocks = hide(DEFAULT_BLOCKS.map((b) => ({ ...b })), 'mission');
    load({ editingRoom: true, room: { rev: 2, layout: { blocks, desks: { sort: 'manual', order: ['a:ana', 'p:flight'] } } } });
    const out = html();
    for (const word of ['Edit room', 'SAVE', 'CANCEL', 'RESET TO DEFAULT', 'Restore mission', 'Hidden blocks']) expect(out.replace(/<!-- -->/g, '')).toContain(word);
    expect(out).toContain('aria-label="Activity, column 4, row 1, 3 wide, 2 high"');
    expect(out).toContain('aria-label="Agents, column 1, row 3, 12 wide, 6 high"');
    expect(out.match(/class="re-grip"/g)).toHaveLength(5);
    // operations cannot be hidden: it has no Hide key, the others have
    expect(out).not.toContain('aria-label="Hide agents"');
    expect(out).toContain('aria-label="Hide agents at once"');
    // the chips follow the manual order: ana before flight
    expect(out.indexOf('aria-label="ANA"')).toBeGreaterThan(-1);
    expect(out.indexOf('aria-label="ANA"')).toBeLessThan(out.indexOf('aria-label="FLIGHT"'));
    expect(out).toContain('value="manual"');
  });

  it('opens the editor from today\'s page with the default blocks', () => {
    load({ editingRoom: true });
    const out = html();
    expect(out.match(/class="re-block module"/g)).toHaveLength(6);
    expect(out).not.toContain('RESTORE');
  });

  it('leaves out the block of a feature that is off, settles the others around the gap, and keeps its entry in the saved layout', () => {
    load({ features: ['maxq'], room: { rev: 1, layout: { blocks: DEFAULT_BLOCKS.map((b) => ({ ...b })), desks: DEFAULT_DESKS } } });
    const out = html();
    expect(out).not.toContain('data-block="maxq"');
    // BUDGET was at column 11: with AGENTS AT ONCE gone it settles up and stays where it was in the row, the saved file is untouched
    expect(out).toContain('data-block="propellant"');
    expect(store.getState().room.layout?.blocks.find((b) => b.id === 'maxq')).toMatchObject({ x: 8, y: 0, w: 2, h: 2 });
  });

  it('draws the editor without the block of an off feature, and the tray says so with no RESTORE for it', () => {
    const blocks = hide(DEFAULT_BLOCKS.map((b) => ({ ...b })), 'maxq');
    load({ features: ['maxq'], editingRoom: true, room: { rev: 2, layout: { blocks, desks: DEFAULT_DESKS } } });
    const out = html().replace(/<!-- -->/g, '');
    expect(out).toContain('Agents at once: off in Features');
    expect(out).not.toContain('Restore agents at once');
    expect(out).not.toContain('Hide agents at once');
  });

  it('draws the editor of a layout whose POLL block is on and shown, and leaves it out when that feature goes off', () => {
    const blocks = DEFAULT_BLOCKS.map((b) => ({ ...b }));
    load({ editingRoom: true, room: { rev: 2, layout: { blocks, desks: DEFAULT_DESKS } } });
    expect(html()).toContain('Poll, column');
    load({ features: ['tminus'], editingRoom: true, room: { rev: 2, layout: { blocks, desks: DEFAULT_DESKS } } });
    expect(html()).not.toContain('Poll, column');
  });
});

describe('the console panel drawn to a string', () => {
  it('folds the memory file under the terminal and the last answer over it, both closed', () => {
    load({ selected: 'ana' });
    const out = html();
    const terminal = out.indexOf('id="terminal-panel"');
    const memory = out.search(/<summary[^>]*>Memory</);
    const answer = out.search(/<summary[^>]*>Last answer</);
    expect(terminal).toBeGreaterThan(-1);
    expect(memory).toBeGreaterThan(terminal);
    expect(answer).toBeGreaterThan(-1);
    expect(answer).toBeLessThan(terminal);
    expect(out).not.toMatch(/<details[^>]* open/);
  });

  it('has no memory fold when that feature is off, and neither fold for a plain command', () => {
    load({ selected: 'ana', features: ['mass-budget'] });
    expect(html()).not.toMatch(/<summary[^>]*>Memory</);
    load({ selected: 'logs', agents: { logs: agent('logs', 2, { provider: 'custom', command: '["tail"]' }) }, order: ['logs'] });
    const out = html();
    expect(out).toContain('aria-label="Terminal of logs"');
    expect(out).not.toMatch(/<summary[^>]*>(Memory|Last answer)</);
  });

  it('says that the terminal takes the keys and how to leave it, and ties that to the terminal', () => {
    load({ selected: 'ana' });
    const out = html();
    expect(out).toContain('aria-describedby="terminal-keys"');
    expect(out).toMatch(/id="terminal-keys"[^>]*>[^<]*Ctrl\+K and Ctrl\+B[^<]*Alt\+Shift\+T/);
    load({ selected: null });
    expect(html()).not.toContain('terminal-keys');
  });

  it('puts words on the hire key and the Layout key, and no number on a tile', () => {
    load({ tasks: [{ id: 't1', title: 'Write the notes', detail: '', status: 'doing', assignee: 'ana', createdBy: 'user', createdAt: 1, updatedAt: 1, notes: [] }] });
    const out = html();
    expect(out).toContain('+ Hire agent');
    expect(out).toMatch(/aria-label="Layout of the room"[^>]*>Layout/);
    expect(out).not.toContain('tile-num');
    expect(out).toContain('<span class="tile-sub">Write the notes</span>');
    // the task board is off: its tasks are not on the tiles either
    load({ features: ['flight-plan'], tasks: store.getState().tasks });
    expect(html()).not.toContain('Write the notes');
  });
});
