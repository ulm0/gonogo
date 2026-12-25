import type { ActivityItem, AgentView, Budget, CostGauge, FuelGauge, FuelLimits, FuelWindow, GovernorView, Mission as MissionRecord, PollView } from '../shared/protocol.js';
import { FUEL_WINDOWS, HISTORY_WINDOW_MS, MAX_AGENTS, providerInfo, STATIC_FIRE_POSITIONS } from '../shared/protocol.js';
import { tokenText } from '../shared/fuel.js';
import { moneyText } from '../shared/prices.js';
import { plainPrefix } from './wording.js';

// Pure logic of the wall (mission, sequence, T-minus, Max Q), kept out of Wall.tsx so that it can be tested without a DOM.

/** Call signs by agent name, as the room shows them (room.ts builds it). A name that is not in it is shown in capitals. */
export type Legends = Readonly<Record<string, string>>;

export const legendOf = (legends: Legends, name: string): string => (Object.hasOwn(legends, name) ? legends[name] : name.toUpperCase());

/* ---- mission ---- */

export interface Mission {
  text: string;
  /** Server time of the message, or of the start of a named mission: the clock counts up from here. */
  at: number;
  /** Set when it is a named mission of the Missions view (ms1, ...); absent for the guess from the brief. */
  id?: string;
}

const firstLine = (text: string): string => text.split('\n').find((line) => line.trim() !== '')?.trim() ?? '';

/** Your own message: a T-minus poll and the word to FLIGHT about a hire go out in your name, and you did not write them. */
export const typedByYou = (i: ActivityItem): boolean => i.from === 'user' && !i.subject.startsWith('T-minus:') && !i.subject.startsWith('Relief:');

/**
 * The latest message from the Director to the boss that is not a T-minus poll or a Relief answer. Its subject, or the first line of its body
 * when the subject says nothing ("Brief" is what the brief box sends). `activity` is newest first.
 */
export function missionOf(activity: readonly ActivityItem[], boss: string | null): Mission | null {
  if (boss === null) return null;
  const item = activity.find((i) => i.to === boss && typedByYou(i));
  if (item === undefined) return null;
  const subject = item.subject.trim();
  const fromBody = firstLine(item.body);
  const text = subject === '' || subject.toLowerCase() === 'brief' ? fromBody || subject : subject;
  return { text: plainPrefix(text), at: item.at };
}

/**
 * The mission the wall shows: the active mission that started last, else the guess from the last brief (`missionOf`), so a room
 * that never makes a mission looks as it always did. Two active missions share the strip: the latest wins.
 */
export function currentMission(missions: readonly MissionRecord[], activity: readonly ActivityItem[], boss: string | null): Mission | null {
  let latest: MissionRecord | null = null;
  for (const m of missions) if (m.status === 'active' && m.startedAt !== null && (latest === null || m.startedAt > (latest.startedAt ?? 0))) latest = m;
  if (latest !== null && latest.startedAt !== null) return { text: latest.name, at: latest.startedAt, id: latest.id };
  return missionOf(activity, boss);
}

/** `HH:MM:SS` for a duration in ms; hours do not stop at 99, a negative duration (a clock that runs behind) is zero. */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/** The mission chip: only a named mission is called one and has a clock; a brief says how long ago it was. */
export function missionText(mission: Mission | null, now: number): string {
  if (mission === null) return 'No mission';
  return mission.id === undefined ? `Last brief ${sinceText(now - mission.at)} ago` : `Mission ${clockText(now - mission.at)}`;
}

/** The activity chip: who needs the Director comes first. `working` is the governor's count, which leaves those agents out. */
export function activityText(needs: number, working: number): string {
  if (needs === 0) return `Activity: ${working} working`;
  return `Activity: ${needs} ${needs === 1 ? 'needs' : 'need'} you${working > 0 ? `, ${working} working` : ''}`;
}

/** `22:31`, local time. */
export function briefedText(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ---- sequence ---- */

export type SeqKind = 'work' | 'needs' | 'custom';
export interface SeqSpan {
  kind: SeqKind;
  /** Percent of the window, 0 = HISTORY_WINDOW_MS ago, 100 = now. */
  from: number;
  to: number;
}

const percent = (value: number): number => Math.round(value * 100) / 100;

/** The spans of one agent: its history cut to the window; only working and needs-you states draw. */
export function sequenceSpans(agent: Pick<AgentView, 'history' | 'provider'>, now: number, windowMs = HISTORY_WINDOW_MS): SeqSpan[] {
  const start = now - windowMs;
  const spans: SeqSpan[] = [];
  agent.history.forEach((change, i) => {
    const kind: SeqKind | null = change.state === 'working' ? (agent.provider === 'custom' ? 'custom' : 'work') : change.state === 'needs_you' ? 'needs' : null;
    if (kind === null) return;
    const from = Math.max(change.at, start);
    const to = Math.min(i + 1 < agent.history.length ? agent.history[i + 1].at : now, now);
    if (to > from) spans.push({ kind, from: percent(((from - start) / windowMs) * 100), to: percent(((to - start) / windowMs) * 100) });
  });
  return spans;
}

/** `38 s`, `2 m`, `3 h`: time in a state, rounded down. */
export const sinceText = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} m` : `${Math.floor(s / 3600)} h`;
};

const join = (names: readonly string[]): string => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What a restart left stopped, by name while they are few. */
export function leftStoppedText(shown: readonly string[]): string {
  const one = shown.length === 1;
  return `${shown.length > 4 ? `${shown.length} agents` : join(shown)} ${one ? 'is' : 'are'} stopped: gonogo restarted and did not start ${one ? 'it' : 'them'}.`;
}

/** The accessible label of the sequence: who works now and who has needed the Director for how long. */
export function sequenceLabel(agents: readonly AgentView[], legends: Legends, now: number): string {
  const working = agents.filter((a) => a.state === 'working').map((a) => legendOf(legends, a.name));
  const needing = agents.filter((a) => a.state === 'needs_you');
  const parts: string[] = [];
  if (working.length > 0) parts.push(`${join(working)} ${working.length === 1 ? 'is' : 'are'} working now`);
  for (const a of needing) parts.push(`${legendOf(legends, a.name)} has needed you for ${sinceText(now - a.stateSince)}`);
  return parts.length > 0 ? parts.join('; ') : 'Nobody is working and nobody needs you';
}

/* ---- T-minus ---- */

export type WallTone = 'none' | 'lit' | 'go' | 'nogo';

export interface PollWord {
  word: string;
  /** `3/5` while polling, else null. */
  count: string | null;
  /** The wall floods in this tone; none = the dark wall. */
  tone: WallTone;
  /** The word is the ghost grey (no poll). */
  ghost: boolean;
}

/** The giant word of T-minus and the colour the whole wall takes with it. A hold with a no-go is NO-GO; a hold the Director called is HOLD. */
export function pollWord(poll: PollView | null): PollWord {
  if (poll === null) return { word: 'STANDBY', count: null, tone: 'none', ghost: true };
  switch (poll.status) {
    case 'open':
      return { word: 'POLLING', count: `${poll.entries.filter((e) => e.vote !== null).length}/${poll.entries.length}`, tone: 'none', ghost: false };
    case 'go':
      return { word: 'GO', count: null, tone: 'go', ghost: false };
    case 'hold':
      return poll.entries.some((e) => e.vote === 'no-go')
        ? { word: 'NO-GO', count: null, tone: 'nogo', ghost: false }
        : { word: 'HOLD', count: null, tone: 'lit', ghost: false };
    case 'aborted':
      return { word: 'ABORTED', count: null, tone: 'nogo', ghost: false };
  }
}

/** Agents a poll started from the wall asks: running agents with the gonogo tools except the boss (the server's own default). */
export function pollTargets(agents: readonly AgentView[]): AgentView[] {
  return agents.filter((a) => a.state !== 'stopped' && a.transition === null && providerInfo(a.provider).mcp && !a.boss);
}

/** Agents a static fire briefs: the poll targets in the SIMSUP or RETRO position (the server picks the same). */
export function fireTargets(agents: readonly AgentView[]): AgentView[] {
  return pollTargets(agents).filter((a) => (STATIC_FIRE_POSITIONS as readonly string[]).includes(a.position ?? ''));
}

/** The heading of the poll block: STRESS TEST while one is on the wall, else POLL. */
export const pollHeading = (poll: PollView | null): string => (poll?.subject === undefined ? 'Poll' : 'Stress test');

export type Verdict = 'GO' | 'NO-GO' | 'WAIT' | 'READY';
export interface VoteChip {
  agent: string;
  text: string;
  verdict: Verdict;
}

/** One chip per entry, in the order of the poll: `GUIDO GO`. With no poll, one READY chip per console that can be asked. */
export function voteChips(poll: PollView | null, targets: readonly AgentView[], legends: Legends): VoteChip[] {
  if (poll === null) return targets.map((a) => ({ agent: a.name, verdict: 'READY', text: `${legendOf(legends, a.name)} READY` }));
  return poll.entries.map((entry) => {
    const verdict: Verdict = entry.vote === 'go' ? 'GO' : entry.vote === 'no-go' ? 'NO-GO' : 'WAIT';
    return { agent: entry.agent, verdict, text: `${legendOf(legends, entry.agent)} ${verdict}` };
  });
}

/** The note under the word: the server's note, then each reason given so far. With no poll, who can be asked. */
export function noteLine(poll: PollView | null, targets: readonly AgentView[], legends: Legends): string {
  if (poll === null) {
    if (targets.length === 0) return 'No poll. Nobody to ask: no running Claude agent besides FLIGHT.';
    return `No poll. ${targets.length} ${targets.length === 1 ? 'agent' : 'agents'} can be asked.`;
  }
  const reasons = poll.entries.flatMap((e) => (e.vote !== null && e.reason !== '' ? [`${legendOf(legends, e.agent)}: ${e.reason}`] : []));
  return [poll.subject ?? '', poll.note, ...reasons].filter((part) => part !== '').join(' · ');
}

export type PollButton = 'poll' | 'hold' | 'abort' | 'clear';

/** Which buttons the poll in this status offers: poll when there is none, hold and abort while open, abort and clear on hold, clear when finished. */
export function pollButtons(poll: PollView | null): PollButton[] {
  if (poll === null) return ['poll'];
  switch (poll.status) {
    case 'open':
      return ['hold', 'abort'];
    case 'hold':
      return ['abort', 'clear'];
    case 'go':
    case 'aborted':
      return ['clear'];
  }
}

/* ---- Max Q ---- */

export interface Gauge {
  /** Number of segments: the limit; 0 when the limit is off. */
  total: number;
  filled: number;
  /** At the limit or beyond it: the segments are all lit. */
  full: boolean;
  /** More agents work than the limit allows (the limit was lowered under them). */
  over: boolean;
}

export function gaugeSegments(governor: GovernorView): Gauge {
  const total = governor.limit ?? 0;
  const filled = Math.min(governor.working, total);
  return { total, filled, full: total > 0 && governor.working >= total, over: total > 0 && governor.working > total };
}

/** The limit after a click on minus or plus; null when the step is not possible. From "off" plus starts at the number working (at least 1). */
export function stepLimit(governor: GovernorView, direction: 'minus' | 'plus'): number | null {
  const { limit } = governor;
  if (direction === 'minus') return limit !== null && limit > 1 ? limit - 1 : null;
  if (limit === null) return Math.min(MAX_AGENTS, Math.max(1, governor.working));
  return limit < MAX_AGENTS ? limit + 1 : null;
}

/** The text of the live region for Max Q: the limit and what waits, not the working count (that changes too often to announce). */
export function governorSummary(governor: GovernorView): string {
  const limit = `Agents at once: ${governor.limit ?? 'no limit'}`;
  return governor.holding > 0 ? `${limit}, holding ${governor.holding}` : limit;
}

/* ---- Propellant ---- */

const WARN_AT = 0.8;

export type FuelLevel = 'none' | 'ok' | 'warn' | 'over';

/** How full the window is: no limit, under 80 %, from 80 %, or at or past the limit. */
export function fuelLevel(gauge: FuelGauge, window: FuelWindow): FuelLevel {
  const limit = gauge.limits[window];
  if (limit === undefined) return 'none';
  const used = gauge.used[window];
  return used >= limit ? 'over' : used >= limit * WARN_AT ? 'warn' : 'ok';
}

/** Like fuelLevel, for the dollars of a window against its budget. */
export function budgetLevel(cost: CostGauge, window: FuelWindow): FuelLevel {
  const budget = cost.budget[window];
  if (budget === undefined) return 'none';
  const used = cost.usd[window];
  return used >= budget ? 'over' : used >= budget * WARN_AT ? 'warn' : 'ok';
}

export interface FuelChoice {
  unit: 'tokens' | 'dollars';
  window: FuelWindow;
}

/** The limit that is closest to its end, in tokens or in dollars; null when none is set. */
export function tightest(gauge: FuelGauge, cost: CostGauge): FuelChoice | null {
  let best: (FuelChoice & { share: number }) | null = null;
  for (const [unit, used, limits] of [['tokens', gauge.used, gauge.limits], ['dollars', cost.usd, cost.budget]] as const) {
    for (const window of FUEL_WINDOWS) {
      const limit = limits[window];
      if (limit !== undefined && (best === null || used[window] / limit > best.share)) best = { unit, window, share: used[window] / limit };
    }
  }
  return best === null ? null : { unit: best.unit, window: best.window };
}

const PERIOD: Record<FuelWindow, string> = { '5h': 'in 5 hours', day: 'today', week: 'this week', month: 'this month' };
const dollars = (usd: number): string => moneyText(usd).replace(/\.00$/, '');

/** The value of the room's budget for its key on the status strip: what was used of the limit that is closest to its end, else the tokens of today. */
export function fuelValue(gauge: FuelGauge, cost: CostGauge): string {
  const at = tightest(gauge, cost);
  if (at === null) return `${tokenText(gauge.used.day)} tokens today`;
  const { unit, window } = at;
  return unit === 'dollars'
    ? `${dollars(cost.usd[window])} of ${dollars(cost.budget[window] ?? 0)} ${PERIOD[window]}`
    : `${tokenText(gauge.used[window])} of ${tokenText(gauge.limits[window] ?? 0)} tokens ${PERIOD[window]}`;
}

/** What `chipHasState` looks at. */
export interface ChipState {
  poll: PollView | null;
  governor: GovernorView;
  fuel: FuelGauge;
  cost: CostGauge;
}

/**
 * Whether a panel has something to say, for the strip in Simple: only a limit or something that waits. The card of the agent and the list under it
 * tell who works and on what, and the spending line what it may cost: a dollar limit is said here once most of it is used.
 */
export function chipHasState(id: 'mission' | 'sequence' | 'tminus' | 'maxq' | 'propellant', s: ChipState): boolean {
  if (id === 'mission' || id === 'sequence') return false;
  if (id === 'tminus') return !pollWord(s.poll).ghost;
  if (id === 'maxq') return s.governor.limit !== null || s.governor.holding > 0;
  return Object.keys(s.fuel.limits).length > 0 || FUEL_WINDOWS.some((w) => ['warn', 'over'].includes(budgetLevel(s.cost, w)));
}

/** The budget with this window set to `usd`, or removed for null. */
export function withBudget(budget: Budget, window: FuelWindow, usd: number | null): Budget {
  const next: Budget = { ...budget };
  if (usd === null) delete next[window];
  else next[window] = usd;
  return next;
}

/** The limits with this window set to `tokens`, or removed for null. */
export function withLimit(limits: FuelLimits, window: FuelWindow, tokens: number | null): FuelLimits {
  const next: FuelLimits = { ...limits };
  if (tokens === null) delete next[window];
  else next[window] = tokens;
  return next;
}

