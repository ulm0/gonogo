import { DEFAULT_LIVERY } from '../shared/livery.js';
import { isHoldReason } from '../shared/protocol.js';
import { CATALOGUE } from '../shared/layout.js';
import { COMMS_NAMES } from './inbox.js';
import type { BlockId } from '../shared/layout.js';
import type { ActivityItem, AgentView, LiveryView, PollView, PropellantView, RoomView } from '../shared/protocol.js';
import type { ClientState, CommsTab } from './store.js';
import { readStored, writeStored } from './store.js';
import { SETTINGS } from './settingsIndex.js';
import type { SettingId } from './settingsIndex.js';
import { pollButtons, pollTargets } from './wall.js';

// The Jump panel (the command bar) and Get started (the first-run checklist), kept out of the .tsx files so that the tests can run them.

/* ---- the Jump panel ---- */

export type View = ClientState['view'];

/** What a line of the Jump panel does. The page maps each kind to a store or api call that already exists. */
export type Act =
  | { kind: 'console'; name: string }
  | { kind: 'view'; view: View }
  | { kind: 'comms'; tab: CommsTab }
  | { kind: 'hire' }
  | { kind: 'new-mission' }
  | { kind: 'docs' }
  | { kind: 'help' }
  | { kind: 'rooms' }
  | { kind: 'edit-room' }
  | { kind: 'reset-room' }
  | { kind: 'show-block'; block: BlockId }
  | { kind: 'brief' }
  | { kind: 'poll' }
  | { kind: 'read' }
  | { kind: 'all-stop' }
  | { kind: 'all-resume' }
  | { kind: 'livery'; slug: string }
  | { kind: 'propellant'; part: 'prices' | 'budget' }
  | { kind: 'setting'; row: SettingId };

export interface Command {
  id: string;
  label: string;
  group: 'Agent' | 'View' | 'Action' | 'Setting';
  /** More words that match but are not shown, such as an agent's own name under its call sign. */
  also: string;
  act: Act;
}

/** The feature a view belongs to; a view without one is core. When the feature is off the page shows the Room. */
export const VIEW_FEATURE: Partial<Record<View, string>> = {
  window: 'launch-window',
  plan: 'flight-plan',
  log: 'mission-log',
  livery: 'livery',
  hangar: 'hangar',
  recorder: 'recorder',
  board: 'plot-board',
  missions: 'missions',
};

/** The one name of each view: its key in the menus, its title and its line in the Jump panel. */
export const VIEW_NAMES: Record<View, string> = {
  room: 'Room',
  comms: 'Messages',
  missions: 'Missions',
  board: 'Plan',
  blackbox: 'Audit log',
  hangar: 'Files',
  recorder: 'Git',
  window: 'Schedules',
  plan: 'Tasks',
  log: 'Shared notes',
  livery: 'Theme',
  rules: 'Settings',
};

/** The names before 0.29, and other words for a view: they still find its line in the Jump panel. */
const OLD_WORDS: Partial<Record<View, string>> = {
  room: 'sequence operations consoles link down link up',
  board: 'plot board',
  blackbox: 'black box',
  hangar: 'hangar editor tree',
  recorder: 'recorder commits diff post-flight review',
  window: 'launch window cron',
  plan: 'flight plan board',
  log: 'mission log memory star chart graph',
  livery: 'livery look theme colours',
  // the old names of one row (redline, max q, payload, ...) are the keywords of that row in settingsIndex.ts
  rules: 'flight rules mass budget reflect telemetry',
};

export interface CommandInput {
  /** In the order of the room. */
  agents: readonly AgentView[];
  legends: Readonly<Record<string, string>>;
  poll: PollView | null;
  unread: number;
  livery: LiveryView;
  /** The saved layout of the room: lines to edit it, reset it and show a hidden block. Absent: only EDIT ROOM. */
  room?: RoomView;
  /** The features that are off: their views and actions are not offered. */
  off?: readonly string[];
  /** The page is a room behind the rooms supervisor (served at /r/<id>/): a line goes back to the list of rooms. */
  inRoom?: boolean;
}

/** Every line the panel may show now: only actions the page has, and only when they can run (a poll needs somebody to poll). */
export function commands({ agents, legends, poll, unread, livery, room, off = [], inRoom = false }: CommandInput): Command[] {
  const out: Command[] = [];
  const on = (id: string | undefined): boolean => id === undefined || !off.includes(id);
  for (const a of agents) {
    const legend = Object.hasOwn(legends, a.name) ? legends[a.name] : a.name.toUpperCase();
    out.push({ id: `console:${a.name}`, label: `Open ${legend}`, group: 'Agent', also: `${a.name} agent console terminal`, act: { kind: 'console', name: a.name } });
  }
  // Messages is three lines: its two tabs, and All messages with Threads on; the old words still find them
  out.push({ id: 'comms:inbox', label: COMMS_NAMES.inbox, group: 'View', also: 'downlink comms messages events', act: { kind: 'comms', tab: 'inbox' } });
  out.push({ id: 'comms:traffic', label: COMMS_NAMES.traffic, group: 'View', also: 'comm loop comms traffic', act: { kind: 'comms', tab: 'traffic' } });
  out.push({ id: 'comms:threads', label: COMMS_NAMES.threads, group: 'View', also: 'party line comms conversations messages', act: { kind: 'comms', tab: 'threads' } });
  for (const view of Object.keys(VIEW_NAMES) as View[]) {
    if (view === 'comms' || !on(VIEW_FEATURE[view])) continue;
    out.push({ id: `view:${view}`, label: VIEW_NAMES[view], group: 'View', also: OLD_WORDS[view] ?? '', act: { kind: 'view', view } });
  }
  out.push({ id: 'propellant:prices', label: 'Budget: prices', group: 'Action', also: 'propellant: prices cost model dollars', act: { kind: 'propellant', part: 'prices' } });
  out.push({ id: 'propellant:budget', label: 'Budget: limits', group: 'Action', also: 'propellant: budget cost dollars spend', act: { kind: 'propellant', part: 'budget' } });
  // one line per row of Settings, found by the words of the table; a row whose feature is off keeps its line, since the row offers Turn on
  for (const row of SETTINGS) out.push({ id: `setting:${row.id}`, label: `Settings: ${row.name}`, group: 'Setting', also: row.keywords, act: { kind: 'setting', row: row.id } });
  out.push({ id: 'help', label: 'Help: what the words mean', group: 'Action', also: 'documentation glossary guide how to start', act: { kind: 'help' } });
  out.push({ id: 'docs', label: 'Docs', group: 'Action', also: 'documentation help manual website online', act: { kind: 'docs' } });
  if (inRoom) out.push({ id: 'rooms', label: 'Rooms', group: 'Action', also: 'switch list other room supervisor', act: { kind: 'rooms' } });
  out.push({ id: 'edit-room', label: 'Edit room', group: 'Action', also: 'layout blocks move resize arrange agents desks', act: { kind: 'edit-room' } });
  if (room?.layout !== null && room?.layout !== undefined) {
    out.push({ id: 'reset-room', label: 'Reset the room layout', group: 'Action', also: 'default blocks', act: { kind: 'reset-room' } });
    for (const b of room.layout.blocks) {
      if (b.hidden === true) out.push({ id: `show-block:${b.id}`, label: `Show ${CATALOGUE[b.id].label.toLowerCase()}`, group: 'Action', also: `block room restore show ${b.id}`, act: { kind: 'show-block', block: b.id } });
    }
  }
  if (on('missions')) out.push({ id: 'new-mission', label: 'New mission', group: 'Action', also: 'goal plan start', act: { kind: 'new-mission' } });
  out.push({ id: 'hire', label: 'Hire agent', group: 'Action', also: 'staff a console new', act: { kind: 'hire' } });
  if (agents.some((a) => a.boss)) out.push({ id: 'brief', label: 'Brief FLIGHT', group: 'Action', also: 'mission message', act: { kind: 'brief' } });
  if (on('tminus') && pollButtons(poll).includes('poll') && pollTargets(agents).length > 0) {
    out.push({ id: 'poll', label: 'Start a go/no-go poll', group: 'Action', also: 't-minus static fire stress test vote', act: { kind: 'poll' } });
  }
  if (agents.some((a) => a.state !== 'stopped')) out.push({ id: 'all-stop', label: 'ALL STOP: hold every agent', group: 'Action', also: 'hold interrupt freeze', act: { kind: 'all-stop' } });
  if (agents.some((a) => a.state === 'needs_you' && isHoldReason(a.needsReason))) out.push({ id: 'all-resume', label: 'ALL RESUME: resume every held agent', group: 'Action', also: 'hold continue', act: { kind: 'all-resume' } });
  if (unread > 0) out.push({ id: 'read', label: 'Mark the inbox read', group: 'Action', also: 'mark the downlink read all', act: { kind: 'read' } });
  for (const l of livery.liveries) {
    if (l.slug !== livery.current) out.push({ id: `livery:${l.slug}`, label: `Apply theme ${l.name}`, group: 'Action', also: `apply livery ${l.name} look`, act: { kind: 'livery', slug: l.slug } });
  }
  return out;
}

/**
 * How well a query matches a text: null when its letters are not in the text in order, else the cost (lower is better). A letter
 * that follows the last one costs nothing, one at the start of a word costs 1, any other costs the letters skipped plus 2. The match
 * may start at any place the first letter is: the cheapest counts, so that a word late in a long text is found as well as the first.
 */
export function fuzzyCost(query: string, text: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const t = text.toLowerCase();
  if (q === '') return 0;
  let best: number | null = null;
  for (let start = t.indexOf(q[0] as string); start >= 0; start = t.indexOf(q[0] as string, start + 1)) {
    let cost = 0;
    let at = -1;
    let from = start;
    for (const ch of q) {
      const i = t.indexOf(ch, from);
      if (i < 0) return best;
      if (i !== at + 1) cost += i === 0 || /[^a-z0-9]/.test(t[i - 1] as string) ? 1 : i - at + 1;
      at = i;
      from = i + 1;
    }
    if (best === null || cost < best) best = cost;
  }
  return best;
}

/**
 * The lines that match, best first; equal ones keep the panel's order. A match in the hidden words costs 3 more than the same in the label,
 * and a row of Settings 2 more than another line: an agent, a view or an action that matches as well comes first. With nothing typed the
 * themes and the rows of Settings are left out: a line for each is most of the list.
 */
export function matchCommands(list: readonly Command[], query: string): Command[] {
  if (query.trim() === '') return list.filter((c) => c.act.kind !== 'livery' && c.act.kind !== 'setting');
  const scored: { c: Command; cost: number; i: number }[] = [];
  list.forEach((c, i) => {
    const costs = [fuzzyCost(query, c.label), c.also === '' ? null : fuzzyCost(query, c.also)].map((x, k) => (x === null ? Infinity : x + k * 3));
    const cost = Math.min(...costs) + (c.act.kind === 'setting' ? 2 : 0);
    if (cost !== Infinity) scored.push({ c, cost, i });
  });
  return scored.sort((a, b) => a.cost - b.cost || a.i - b.i).map((s) => s.c);
}

/** Cmd+K on a Mac, Ctrl+K elsewhere (both work everywhere). Ctrl+K typed in a terminal stays there: xterm takes it first. */
export const isPanelKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean =>
  e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;

/**
 * Cmd+B on a Mac, Ctrl+B elsewhere (both work everywhere): the Brief FLIGHT dialog, on any screen.
 * shortcut: Ctrl+B typed in a terminal stays there (xterm takes it first; agents use it: Claude Code's background key, tmux's prefix), use Cmd+B or the Patch Panel's line; and on a Mac, Ctrl+B in a text field (Cocoa's back one character) is taken, as Ctrl+K is. Upgrade if people ask for either.
 */
export const isBriefKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean =>
  e.key.toLowerCase() === 'b' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;

/** The next option for an arrow key, wrapping at both ends; -1 when there is none. */
export function stepIndex(current: number, count: number, key: string): number {
  if (count === 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
  return (((current + step) % count) + count) % count;
}

/* ---- Get started ---- */

/**
 * What this browser remembers of the checklist: that it was put away, that the security note was read, that the Livery was
 * opened from it. Per browser, not on the server: it is a convenience (like the selected console), it needs no new state file
 * and no migration, and a second device that shows it once more costs one press of Put away.
 */
export const COMMISSIONING_STORAGE_KEY = 'gonogo.commissioning';
export type Mark = 'away' | 'note' | 'livery';
const MARKS: readonly Mark[] = ['away', 'note', 'livery'];

export function readMarks(text: string | null): Set<Mark> {
  try {
    const value: unknown = text === null ? [] : JSON.parse(text);
    return new Set(Array.isArray(value) ? MARKS.filter((m) => value.includes(m)) : []);
  } catch {
    return new Set();
  }
}

export const loadMarks = (): Set<Mark> => readMarks(readStored(COMMISSIONING_STORAGE_KEY));
export const saveMarks = (marks: ReadonlySet<Mark>): void => writeStored(COMMISSIONING_STORAGE_KEY, marks.size === 0 ? null : JSON.stringify([...marks]));

/** Shown on an empty room (FLIGHT is created at the first start, so empty means nobody else), until it is put away. */
export const showCommissioning = (agents: readonly AgentView[], marks: ReadonlySet<Mark>): boolean => !marks.has('away') && agents.every((a) => a.boss);

/** You sent FLIGHT a message: its first brief. */
export const briefedBoss = (agents: readonly AgentView[], activity: readonly Pick<ActivityItem, 'from' | 'to'>[]): boolean => {
  const boss = agents.find((a) => a.boss);
  return boss !== undefined && activity.some((m) => m.from === 'user' && m.to === boss.name);
};

export interface Step {
  id: 'flight' | 'brief' | 'propellant' | 'livery' | 'note';
  done: boolean;
}

/**
 * The five steps, in order: security before decoration. FLIGHT is staffed once it is up and ready: idle or working. One that needs you (a startup question, a sign-in that is missing) is not,
 * and nor is one that is still starting. FLIGHT is briefed once the Director has sent it a message (`briefed`).
 */
export function commissioningSteps(agents: readonly AgentView[], propellant: PropellantView, livery: LiveryView, marks: ReadonlySet<Mark>, briefed = false): Step[] {
  const boss = agents.find((a) => a.boss);
  return [
    { id: 'flight', done: boss !== undefined && (boss.state === 'idle' || boss.state === 'working') },
    { id: 'brief', done: briefed },
    { id: 'note', done: marks.has('note') },
    { id: 'propellant', done: Object.keys(propellant.room.limits).length > 0 || Object.keys(propellant.cost.room.budget).length > 0 },
    { id: 'livery', done: livery.current !== DEFAULT_LIVERY || marks.has('livery') },
  ];
}

/** The one step to show: the first that is not done, or null when all are. */
export const nextStep = (steps: readonly Step[]): Step | null => steps.find((s) => !s.done) ?? null;
