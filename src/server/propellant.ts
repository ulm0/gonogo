/**
 * Propellant: token use per agent and for the room, read from Claude Code's own transcripts, kept in a ledger, checked
 * against the Director's limits over rolling windows (docs/redline-propellant-spec.md).
 *
 * A transcript is JSON lines; an assistant line carries `message.usage`, and one reply is written as several lines (one
 * per content block) that repeat the same `message.id` and the same usage, so only the first line of an id counts.
 * Tokens = input + cache creation + output. Cache reads are left out of the TOKEN limits (and said so on the page): in a long session they dwarf the rest and
 * would make every limit meaningless. The DOLLAR budgets do price them (docs/cost-spec.md). The ledger also keeps the split per model (i, cw, o, cr) so the use can be priced when the view
 * is built (docs/cost-spec.md); an old line without a model counts for tokens and shows as unpriced.
 *
 * Subagent (Task tool) transcripts are other files (`<session>/subagents/agent-<id>.jsonl`) and ARE counted, under the parent's name (subagentFiles below).
 * shortcut: the ledger and the limits are keyed by agent name, so a rename starts from zero; key by record id if renames get common.
 */
import { appendFile, open, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { AGENT_NAME_PATTERN, FUEL_WINDOWS, reportsSpend } from '../shared/protocol.js';
import type {
  PlanQuota,
  SpendOf,
  Budget,
  CostGauge,
  CostAgentScope,
  CostDay,
  CostReport,
  CostScope,
  CostView,
  FuelBreakdownRow,
  UnpricedEstimate,
  DayCost,
  DownlinkNotify,
  FuelGauge,
  FuelLimits,
  FuelWindow,
  Logger,
  PropellantRequest,
  PropellantView,
} from '../shared/protocol.js';
import type { Reported } from './reported.js';
import { moneyText, costOf, costSplit, isFree, mergePrices, resolvePrice, PRICES_AS_OF } from '../shared/prices.js';
import type { ModelPrice, TokenSplit } from '../shared/prices.js';
import { tokenText } from '../shared/fuel.js';
import { BUDGET_MAX_USD, FILE_MODE, FUEL_KEEP_MS, FUEL_LIMIT_MAX, METER_READ_MAX_BYTES, PROPELLANT_FILE as LIMITS_FILE } from './constants.js';

const HOUR = 3_600_000;
export const WINDOW_MS: Record<FuelWindow, number> = { '5h': 5 * HOUR, day: 24 * HOUR, week: 7 * 24 * HOUR, month: 30 * 24 * HOUR };
const LEDGER_FILE = 'fuel.jsonl';
const NAME_RE = new RegExp(AGENT_NAME_PATTERN);

/** One ledger line: tokens (input + cache write + output) and, from the new shape on, the model and the split. */
export interface FuelEntry {
  at: number;
  agent: string;
  tokens: number;
  model?: string;
  i?: number;
  cw?: number;
  o?: number;
  cr?: number;
  /** The engine that ran the reply (claude, pi, opencode, ...) and the provider as the engine reported it (anthropic, opencode, openai, ...). Old lines have neither. */
  engine?: string;
  provider?: string;
  /** The mission and the task the agent was on when the reply was counted (its `doing` task in the Flight Plan), when it had one. */
  mission?: string;
  task?: string;
}
/** An engine or provider name in the ledger: short and plain, from an agent's own process or a file. */
const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
/** A model id as the ledger holds it (and as a confirmation names it). */
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/\[\]-]{0,119}$/;
const CONFIRMED_MAX = 100;
const MISSION_ID_RE = /^ms[1-9]\d{0,5}$/;
const LINK_ID_RE = /^dl_[0-9a-f]{16}$/;
const TASK_ID_RE = /^t[1-9]\d{0,5}$/;

/** Dollar budgets per window, and the share of a budget at which Downlink is told. */
const WARN_AT = 0.8;
const DAYS_SHOWN = 14;
const WINDOW_LABEL: Record<FuelWindow, string> = { '5h': '5 h', day: '24 h', week: '7 d', month: '30 d' };
const WINDOW_NAME: Record<FuelWindow, string> = { '5h': '5-hour', day: 'day', week: 'week', month: 'month' };

interface Saved {
  room: FuelLimits;
  agents: Record<string, FuelLimits>;
  budget: { room: Budget; agents: Record<string, Budget>; /** Mission id to dollars in all. */ missions: Record<string, number>; /** Docking link id to dollars on its one linked task. */ links: Record<string, number>; /** `engine:<name>` or `provider:<name>` to its budget: the use of that engine or provider, whoever ran it. */ groups: Record<string, Budget> };
  /** Transcript path to the byte offset already counted, so a restart of gonogo does not count a turn twice. */
  cursors: Record<string, number>;
  /** Models with no price anywhere that the Director said to count against the dollar budgets, at the estimate (the provider's highest price). */
  confirmed: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The tokens of one transcript line, its model and its split, and its message id, or null for a line without usage. */
export function lineUsage(line: string): { id: string; at: number | null; tokens: number; model: string | null; split: TokenSplit } | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isRecord(value.message) || !isRecord(value.message.usage)) return null;
  const usage = value.message.usage;
  const id = typeof value.message.id === 'string' ? value.message.id : typeof value.requestId === 'string' ? value.requestId : '';
  if (id === '') return null;
  const n = (key: string): number => {
    const v = usage[key];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  };
  const at = typeof value.timestamp === 'string' ? Date.parse(value.timestamp) : NaN;
  const split: TokenSplit = { i: n('input_tokens'), cw: n('cache_creation_input_tokens'), o: n('output_tokens'), cr: n('cache_read_input_tokens') };
  const model = typeof value.message.model === 'string' && value.message.model !== '' ? value.message.model.slice(0, 120) : null;
  return { id, at: Number.isFinite(at) ? at : null, tokens: split.i + split.cw + split.o, model, split };
}

/** One reply as an engine's extension reports it (pi, opencode): the same split as a transcript line. */
export interface ReplyUsage {
  id: string;
  at: number | null;
  model: string | null;
  /** The provider the engine says it called, when it says. */
  provider?: string | null;
  split: TokenSplit;
}

/** At most this many replies in one report, and these limits on each field: the report comes from an agent's own process. */
export const USAGE_REPORT_MAX = 100;
const USAGE_TOKENS_MAX = 100_000_000;

/** The `usage` list of a hook from pi's or opencode's extension: well-formed replies only, the rest dropped. */
export function reportedUsage(value: unknown): ReplyUsage[] {
  if (!Array.isArray(value)) return [];
  const out: ReplyUsage[] = [];
  for (const item of value.slice(0, USAGE_REPORT_MAX)) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id === '' || item.id.length > 200) continue;
    const n = (key: string): number => {
      const v = item[key];
      return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), USAGE_TOKENS_MAX) : 0;
    };
    const at = typeof item.at === 'number' && Number.isFinite(item.at) && item.at > 0 ? item.at : null;
    const model = typeof item.model === 'string' && item.model !== '' ? item.model.slice(0, 120) : null;
    const provider = typeof item.provider === 'string' && LABEL_RE.test(item.provider) ? item.provider : null;
    out.push({ id: item.id, at, model, provider, split: { i: n('i'), cw: n('cw'), o: n('o'), cr: n('cr') } });
  }
  return out;
}

/** Budgets from untrusted JSON: dollars in whole cents from 0.01 to BUDGET_MAX_USD per known window, or null; anything else is refused. */
export function parseBudget(value: unknown, what: string): Budget | string {
  if (!isRecord(value)) return `${what} must be an object of windows (${FUEL_WINDOWS.join(', ')})`;
  const budget: Budget = {};
  for (const [key, v] of Object.entries(value)) {
    if (!(FUEL_WINDOWS as readonly string[]).includes(key)) return `${what}: unknown window "${key}"`;
    if (v === null) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.01 || v > BUDGET_MAX_USD || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) {
      return `${what}.${key} must be dollars in whole cents from 0.01 to ${BUDGET_MAX_USD}, or null`;
    }
    budget[key as FuelWindow] = Math.round(v * 100) / 100;
  }
  return budget;
}

/** One mission's budget from untrusted JSON: dollars in whole cents from 0.01 to BUDGET_MAX_USD; null (clear) is the caller's. */
export function parseMissionBudget(v: unknown, what: string): number | string {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.01 || v > BUDGET_MAX_USD || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) {
    return `${what} must be dollars in whole cents from 0.01 to ${BUDGET_MAX_USD}, or null`;
  }
  return Math.round(v * 100) / 100;
}

/** Limits from untrusted JSON: whole numbers from 1 to FUEL_LIMIT_MAX per known window; anything else is refused. */
export function parseLimits(value: unknown, what: string): FuelLimits | string {
  if (!isRecord(value)) return `${what} must be an object of windows (${FUEL_WINDOWS.join(', ')})`;
  const limits: FuelLimits = {};
  for (const [key, v] of Object.entries(value)) {
    if (!(FUEL_WINDOWS as readonly string[]).includes(key)) return `${what}: unknown window "${key}"`;
    if (v === null) continue;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > FUEL_LIMIT_MAX) {
      return `${what}.${key} must be a whole number of tokens from 1 to ${FUEL_LIMIT_MAX}, or null`;
    }
    limits[key as FuelWindow] = v;
  }
  return limits;
}

export function parsePropellantRequest(body: Record<string, unknown>): { ok: true; value: PropellantRequest } | { ok: false; error: string; field: string } {
  const value: PropellantRequest = {};
  for (const key of Object.keys(body)) {
    if (key !== 'room' && key !== 'agents' && key !== 'budget') return { ok: false, error: `unknown field "${key}"`, field: key };
  }
  if (body.room !== undefined) {
    const room = parseLimits(body.room, 'room');
    if (typeof room === 'string') return { ok: false, error: room, field: 'room' };
    value.room = room;
  }
  if (body.agents !== undefined) {
    if (!isRecord(body.agents)) return { ok: false, error: 'agents must be an object of agent names', field: 'agents' };
    value.agents = {};
    for (const [name, raw] of Object.entries(body.agents)) {
      if (!NAME_RE.test(name)) return { ok: false, error: `agents: invalid name "${name}"`, field: 'agents' };
      const limits = parseLimits(raw, `agents.${name}`);
      if (typeof limits === 'string') return { ok: false, error: limits, field: 'agents' };
      value.agents[name] = limits;
    }
  }
  if (body.budget !== undefined) {
    if (!isRecord(body.budget)) return { ok: false, error: 'budget must be an object with room and agents', field: 'budget' };
    for (const key of Object.keys(body.budget)) {
      if (key !== 'room' && key !== 'agents' && key !== 'missions' && key !== 'links' && key !== 'engines' && key !== 'providers' && key !== 'confirmUnpriced') return { ok: false, error: `budget: unknown field "${key}"`, field: 'budget' };
    }
    const budget: NonNullable<PropellantRequest['budget']> = {};
    if (body.budget.room !== undefined) {
      const room = parseBudget(body.budget.room, 'budget.room');
      if (typeof room === 'string') return { ok: false, error: room, field: 'budget' };
      budget.room = room;
    }
    if (body.budget.agents !== undefined) {
      if (!isRecord(body.budget.agents)) return { ok: false, error: 'budget.agents must be an object of agent names', field: 'budget' };
      budget.agents = {};
      for (const [name, raw] of Object.entries(body.budget.agents)) {
        if (!NAME_RE.test(name)) return { ok: false, error: `budget.agents: invalid name "${name}"`, field: 'budget' };
        const b = parseBudget(raw, `budget.agents.${name}`);
        if (typeof b === 'string') return { ok: false, error: b, field: 'budget' };
        budget.agents[name] = b;
      }
    }
    if (body.budget.confirmUnpriced !== undefined) {
      const list = body.budget.confirmUnpriced;
      if (!Array.isArray(list) || list.length > CONFIRMED_MAX || !list.every((m) => typeof m === 'string' && MODEL_RE.test(m))) return { ok: false, error: `budget.confirmUnpriced must be a list of at most ${CONFIRMED_MAX} model names`, field: 'budget' };
      budget.confirmUnpriced = [...new Set(list as string[])];
    }
    for (const kind of ['engines', 'providers'] as const) {
      const raw = body.budget[kind];
      if (raw === undefined) continue;
      if (!isRecord(raw)) return { ok: false, error: `budget.${kind} must be an object of ${kind === 'engines' ? 'engine' : 'provider'} names`, field: 'budget' };
      const out: Record<string, Budget> = {};
      for (const [name, one] of Object.entries(raw)) {
        if (!LABEL_RE.test(name)) return { ok: false, error: `budget.${kind}: invalid name "${name}"`, field: 'budget' };
        const b = parseBudget(one, `budget.${kind}.${name}`);
        if (typeof b === 'string') return { ok: false, error: b, field: 'budget' };
        // an engine that does not report its spend (Gemini CLI, agy, custom) never fills the ledger: a budget on it could never trip, so it is refused rather than looking like a guard
        if (kind === 'engines' && Object.keys(b).length > 0 && !reportsSpend(name as never)) return { ok: false, error: `budget.engines: ${name} does not report its spend (only claude, pi and opencode do), so a budget on it could never trip`, field: 'budget' };
        out[name] = b;
      }
      budget[kind] = out;
    }
    if (body.budget.missions !== undefined) {
      if (!isRecord(body.budget.missions)) return { ok: false, error: 'budget.missions must be an object of mission ids', field: 'budget' };
      budget.missions = {};
      for (const [id, raw] of Object.entries(body.budget.missions)) {
        if (!MISSION_ID_RE.test(id)) return { ok: false, error: `budget.missions: invalid mission id "${id}"`, field: 'budget' };
        if (raw === null) budget.missions[id] = null;
        else {
          const usd = parseMissionBudget(raw, `budget.missions.${id}`);
          if (typeof usd === 'string') return { ok: false, error: usd, field: 'budget' };
          budget.missions[id] = usd;
        }
      }
    }
    if (body.budget.links !== undefined) {
      if (!isRecord(body.budget.links)) return { ok: false, error: 'budget.links must be an object of link ids', field: 'budget' };
      budget.links = {};
      for (const [id, raw] of Object.entries(body.budget.links)) {
        if (!LINK_ID_RE.test(id)) return { ok: false, error: `budget.links: invalid link id "${id}"`, field: 'budget' };
        if (raw === null) budget.links[id] = null;
        else {
          const usd = parseMissionBudget(raw, `budget.links.${id}`);
          if (typeof usd === 'string') return { ok: false, error: usd, field: 'budget' };
          budget.links[id] = usd;
        }
      }
    }
    value.budget = budget;
  }
  return { ok: true, value };
}

export interface PropellantOptions {
  /** gonogo's home: fuel.jsonl and propellant.json live here. */
  dir: string;
  /** Claude Code's projects folder: only transcripts below it are read. */
  projectsRoot: string;
  now: () => number;
  log: Logger;
  /** The price table (defaults and the owner's rows). Without it the list prices are used. */
  prices?: () => Record<string, ModelPrice>;
  /** The plan quota from the status line (docs/quota-spec.md), shown beside the ledger. */
  plan?: () => PlanQuota | null;
  /** Downlink: a budget has reached 80 %. */
  notify?: DownlinkNotify;
  /** What the engines reported themselves (src/server/reported.ts): shown beside the estimate in GET /api/cost. */
  reported?: Pick<Reported, 'window'>;
  /** The engine an agent runs on (its provider in the hub: claude, pi, opencode, ...), written on each new ledger line. */
  engineOf?: (agent: string) => string | undefined;
  /** The mission and task an agent is on now (its `doing` task). Read when its replies are counted and when a mission budget is checked. */
  attribute?: (agent: string) => { mission?: string; task?: string };
  /** The task a docking link is bound to here (a link budget caps that task only). */
  linkTask?: (linkId: string) => string | undefined;
  /** The boss-hired crew and the dollars per day it may spend together (docs/hire-fire-spec.md). Null: no crew budget. */
  crew?: () => { names: string[]; budgetUsd: number } | null;
}

export interface Propellant {
  load(): Promise<void>;
  /** Counts what the transcript gained since the last read. Resolves with the new tokens plus new cache reads (0 when nothing or refused): a reply that only read the cache still costs money, so the caller must check the budget. */
  record(agent: string, transcriptPath: string): Promise<number>;
  /**
   * pi and opencode: the replies their extension reported (reportedUsage reads them), counted as a transcript's lines are. A reply id seen before is
   * not counted again. Resolves as record does.
   */
  recordUsage(agent: string, usage: readonly ReplyUsage[]): Promise<number>;
  view(): PropellantView;
  /** The last `days` local calendar days (1 to 31), room and per agent and per day, by kind of token. */
  report(days: number): CostReport;
  setLimits(request: PropellantRequest): Promise<PropellantView>;
  /** The prices or a budget changed: posts the 80 % warning for what is now past it. The caller then checks over(). */
  recheck(): void;
  /** Replaces the dollar budget of each scope given ({} clears it); posts the 80 % warning when a new budget is already past it. */
  setBudget(budget: NonNullable<PropellantRequest['budget']>): Promise<PropellantView>;
  /** Why this agent must stop, or null: its own limit first, then the room's. */
  over(agent: string): { scope: 'agent' | 'room' | 'mission' | 'link' | 'group' | 'crew'; /** For scope 'group': `engine:<name>` or `provider:<name>`. */ group?: string; reason: string; /** For scope 'crew': the whole crew, which is held together. */ names?: string[]; /** For scope 'mission': its id. */ mission?: string; /** For scope 'link': the link, and the one task it caps. */ link?: string; task?: string } | null;
  /** Whether an agent belongs to a group budget key (`engine:pi`, `provider:openai`) now. */
  inGroup(agent: string, key: string): boolean;
  close(): Promise<void>;
}

export { tokenText };

export function createPropellant(options: PropellantOptions): Propellant {
  const { dir, now, log } = options;
  const ledgerPath = join(dir, LEDGER_FILE);
  const limitsPath = join(dir, LIMITS_FILE);
  let entries: FuelEntry[] = [];
  const saved: Saved = { room: {}, agents: {}, budget: { room: {}, agents: {}, missions: {}, links: {}, groups: {} }, cursors: {}, confirmed: [] };
  const priceTable = options.prices ?? ((): Record<string, ModelPrice> => mergePrices());
  /** Scopes (agent or room, and window) that already told Downlink they are at 80 %; cleared when the window drops below it. */
  const warned = new Set<string>();
  /** The last message id counted per transcript: the repeated lines of one reply follow each other. */
  const lastId = new Map<string, string>();
  /** One read per transcript at a time, and the ledger and limits file written in order. */
  const reading = new Map<string, Promise<number>>();
  let chain: Promise<unknown> = Promise.resolve();
  let projectsReal: string | null = null;

  const later = (fn: () => Promise<unknown>): Promise<void> => {
    const run = chain.then(fn);
    chain = run.catch((error: unknown) => log.error('propellant could not write', error));
    return run.then(() => undefined);
  };

  const saveLimits = (): Promise<void> => {
    // a file from before it had a version has none and reads as version 1 (src/server/migrate.ts)
    const json = JSON.stringify({ version: 1, ...saved, budget: saved.budget }, null, 2);
    return later(async () => {
      const tmp = join(dir, `.${LIMITS_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
      await writeFile(tmp, json, { mode: FILE_MODE, flag: 'wx' });
      await rename(tmp, limitsPath);
    });
  };

  const prune = (): boolean => {
    const cut = now() - FUEL_KEEP_MS;
    const before = entries.length;
    entries = entries.filter((e) => e.at >= cut);
    if (entries.length !== before) cutOff = true;
    return entries.length !== before;
  };

  const gauge = (agent: string | null, limits: FuelLimits): FuelGauge => {
    const t = now();
    const used = { '5h': 0, day: 0, week: 0, month: 0 } as Record<FuelWindow, number>;
    for (const e of entries) {
      if (agent !== null && e.agent !== agent) continue;
      for (const w of FUEL_WINDOWS) if (t - e.at < WINDOW_MS[w]) used[w] += e.tokens;
    }
    return { used, limits: { ...limits } };
  };

  /**
   * One ledger line at the current prices. `known` is a real price (your rows, the built-in ones, the snapshot); `open` is the estimate for a model with no price
   * anywhere, at the provider's highest price. `shown` is both, for the page. `usd` is what a budget counts on its own: both. A line with no model at all is
   * unpriced tokens.
   */
  const priced = (e: FuelEntry, table: Record<string, ModelPrice>): { usd: number; known: number; open: number; shown: number; unpriced: number } => {
    const found = resolvePrice(table, e.model, e.provider);
    if (found === null) return { usd: 0, known: 0, open: 0, shown: 0, unpriced: e.tokens };
    const dollars = costOf({ i: e.i ?? 0, cw: e.cw ?? 0, o: e.o ?? 0, cr: e.cr ?? 0 }, found.price);
    if (found.kind !== 'highest') return { usd: dollars, known: dollars, open: 0, shown: dollars, unpriced: 0 };
    // confirmed or not, the guess counts where gonogo has no real figure to put in its place (costGauge): an engine that reports no total keeps it
    return { usd: dollars, known: 0, open: dollars, shown: dollars, unpriced: 0 };
  };

  /** Claude Code's reported dollars (reported.ts) per agent in a rolling window. Read at most every 2 s: the sessions are summed, not cheap. */
  const reportedCache = new Map<string, { at: number; by: Record<string, number> }>();
  const reportedBy = (w: FuelWindow): Record<string, number> => {
    if (options.reported === undefined) return {};
    const t = now();
    const hit = reportedCache.get(w);
    if (hit !== undefined && t - hit.at < 2000) return hit.by;
    const got = options.reported.window(t - WINDOW_MS[w], () => '');
    const by = Object.fromEntries(Object.entries(got.agents).map(([name, a]) => [name, a.usd]));
    reportedCache.set(w, { at: t, by });
    return by;
  };

  /** Whether a ledger line belongs to a group (`engine:pi`, `provider:openai`). A line from before the engine was written belongs to none. */
  const inGroupLine = (e: FuelEntry, key: string): boolean => (key.startsWith('engine:') ? e.engine === key.slice(7) : e.provider === key.slice(9));
  /** Whether an agent is in a group now: its engine, or the provider of its latest reply. */
  const inGroup = (agent: string, key: string): boolean => {
    if (key.startsWith('engine:')) return options.engineOf?.(agent) === key.slice(7);
    for (let k = entries.length - 1; k >= 0; k--) if (entries[k]!.agent === agent && entries[k]!.provider !== undefined) return entries[k]!.provider === key.slice(9);
    return false;
  };

  /**
   * The dollars a BUDGET counts, per window. For an agent: its known prices, plus the estimate for a model with no price; BUT when Claude Code
   * reported a total for it, that total stands in for the estimate (this is what "confirm" counts at): the agent counts the larger of its known prices and the reported figure (a wrong or missing
   * price cannot hide spend, and a guess does not trip a cap that Claude's own number says is not reached). The room is the sum of its agents; an engine or provider
   * group has no reported figure. `estimated` is the part of `usd` that is such a guess.
   */
  const costGauge = (agent: string | null, budget: Budget, table: Record<string, ModelPrice>, group?: string): CostGauge => {
    const t = now();
    const zero = (): Record<FuelWindow, number> => ({ '5h': 0, day: 0, week: 0, month: 0 });
    const unpriced = zero();
    const per = new Map<string, { known: Record<FuelWindow, number>; open: Record<FuelWindow, number> }>();
    for (const e of entries) {
      if (agent !== null && e.agent !== agent) continue;
      if (group !== undefined && !inGroupLine(e, group)) continue;
      const p = priced(e, table);
      const mine = per.get(e.agent) ?? { known: zero(), open: zero() };
      per.set(e.agent, mine);
      for (const w of FUEL_WINDOWS) {
        if (t - e.at >= WINDOW_MS[w]) continue;
        mine.known[w] += p.known;
        mine.open[w] += p.open;
        unpriced[w] += p.unpriced;
      }
    }
    const usd = zero();
    const estimated = zero();
    for (const w of FUEL_WINDOWS) {
      const reported = group === undefined ? reportedBy(w) : {};
      const names = new Set([...per.keys(), ...(agent === null && group === undefined ? Object.keys(reported) : [])]);
      for (const name of names) {
        const mine = per.get(name);
        const r = reported[name] ?? 0;
        const known = mine?.known[w] ?? 0;
        const open = mine?.open[w] ?? 0;
        if (r > 0) usd[w] += Math.max(known, r);
        else {
          usd[w] += known + open;
          estimated[w] += open;
        }
      }
    }
    return { usd, unpriced, budget: { ...budget }, ...(FUEL_WINDOWS.some((w) => estimated[w] > 0) ? { estimated } : {}) };
  };

  /** The models with no price anywhere that an agent (or the room) used in a window, and which of them the Director confirmed. */
  const openModels = (agent: string | null, w: FuelWindow, table: Record<string, ModelPrice>): { all: string[]; unconfirmed: string[] } => {
    const t = now();
    const out = new Set<string>();
    for (const e of entries) {
      if ((agent !== null && e.agent !== agent) || t - e.at >= WINDOW_MS[w] || e.model === undefined) continue;
      if (resolvePrice(table, e.model, e.provider)?.kind === 'highest') out.add(e.model);
    }
    const all = [...out].sort();
    return { all, unconfirmed: all.filter((m) => !saved.confirmed.includes(m)) };
  };

  const dayKey = (at: number): string => {
    const d = new Date(at);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /** The last DAYS_SHOWN local calendar days, oldest first, each with its dollars per agent. */
  const days = (table: Record<string, ModelPrice>): DayCost[] => {
    const out = new Map<string, DayCost>();
    const today = new Date(now());
    for (let k = DAYS_SHOWN - 1; k >= 0; k--) {
      const date = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - k, 12).getTime());
      out.set(date, { date, usd: 0, unpriced: 0, byAgent: {} });
    }
    for (const e of entries) {
      const day = out.get(dayKey(e.at));
      if (day === undefined) continue;
      const p = priced(e, table);
      day.usd += p.shown;
      day.unpriced += p.unpriced;
      if (p.shown > 0) day.byAgent[e.agent] = (day.byAgent[e.agent] ?? 0) + p.shown;
    }
    return [...out.values()];
  };

  /** Dollars and unpriced tokens of every ledger line that carries this mission (all lines kept), or this task. */
  const spentOn = (by: 'mission' | 'task', id: string, table: Record<string, ModelPrice>): SpendOf => {
    let usd = 0;
    let unpriced = 0;
    for (const e of entries) {
      if (e[by] !== id) continue;
      const p = priced(e, table);
      usd += p.usd;
      unpriced += p.unpriced;
    }
    return { usd, unpriced };
  };

  /** The use by engine, provider and model (an old line: `unknown`), each with its agents. `from` is the oldest line counted. A free model is priced at $0 and counted as free, not as unpriced. */
  const breakdownSince = (from: number, to: number, table: Record<string, ModelPrice>): FuelBreakdownRow[] => {
    const rows = new Map<string, FuelBreakdownRow>();
    const plan = options.plan?.() != null;
    for (const e of entries) {
      if (e.at < from || e.at >= to) continue;
      const engine = e.engine ?? 'unknown';
      const provider = e.provider ?? 'unknown';
      const model = e.model ?? 'unknown';
      const key = `${engine}\0${provider}\0${model}`;
      let row = rows.get(key);
      if (row === undefined) {
        const found = resolvePrice(table, e.model, e.provider);
        row = { engine, provider, model, tokens: 0, cacheRead: 0, usd: 0, unpriced: 0, free: found !== null && found.kind !== 'highest' && isFree(found.price), ...(found?.kind === 'highest' ? { estimated: true } : {}), claudePlan: plan && engine === 'claude', agents: {} };
        rows.set(key, row);
      }
      const p = priced(e, table);
      row.tokens += e.tokens;
      row.cacheRead += e.cr ?? 0;
      row.usd += p.shown;
      row.unpriced += p.unpriced;
      const a = (row.agents[e.agent] ??= { tokens: 0, usd: 0, unpriced: 0 });
      a.tokens += e.tokens;
      a.usd += p.shown;
      a.unpriced += p.unpriced;
    }
    return [...rows.values()].sort((x, y) => y.usd - x.usd || y.tokens - x.tokens);
  };

  /** The models estimated at the provider's highest price (no price in the table or the snapshot), with what that estimate comes to and whether the Director counted it. */
  const estimates = (table: Record<string, ModelPrice>): UnpricedEstimate[] => {
    const by = new Map<string, UnpricedEstimate>();
    for (const e of entries) {
      if (e.model === undefined || resolvePrice(table, e.model, e.provider)?.kind !== 'highest') continue;
      const row = by.get(e.model) ?? { model: e.model, usd: 0, confirmed: saved.confirmed.includes(e.model) };
      row.usd += priced(e, table).shown;
      by.set(e.model, row);
    }
    return [...by.values()].sort((a, b) => b.usd - a.usd);
  };

  const costView = (): CostView => {
    const table = priceTable();
    const agents: Record<string, CostGauge> = {};
    const names = new Set([...entries.map((e) => e.agent), ...Object.keys(saved.agents), ...Object.keys(saved.budget.agents)]);
    for (const name of [...names].sort()) agents[name] = costGauge(name, saved.budget.agents[name] ?? {}, table);
    const modelled = entries.filter((e) => e.model !== undefined).map((e) => e.at);
    const missions: Record<string, SpendOf> = {};
    const tasks: Record<string, SpendOf> = {};
    for (const id of new Set([...entries.flatMap((e) => (e.mission === undefined ? [] : [e.mission])), ...Object.keys(saved.budget.missions)])) {
      const budget = saved.budget.missions[id];
      missions[id] = { ...spentOn('mission', id, table), ...(budget === undefined ? {} : { budget }) };
    }
    for (const id of new Set(entries.flatMap((e) => (e.task === undefined ? [] : [e.task])))) tasks[id] = spentOn('task', id, table);
    const links: Record<string, SpendOf> = {};
    for (const [id, budget] of Object.entries(saved.budget.links)) {
      const task = options.linkTask?.(id);
      links[id] = { ...(task === undefined ? { usd: 0, unpriced: 0 } : spentOn('task', task, table)), budget };
    }
    return {
      room: costGauge(null, saved.budget.room, table),
      agents,
      missions,
      tasks,
      links,
      days: days(table),
      pricedSince: modelled.length === 0 ? null : Math.min(...modelled),
      unpricedEstimates: estimates(table),
      groups: Object.fromEntries(Object.entries(saved.budget.groups).map(([key, b]) => [key, costGauge(null, b, table, key)])),
      breakdown: Object.fromEntries(FUEL_WINDOWS.map((w) => [w, breakdownSince(now() - WINDOW_MS[w], Infinity, table)])) as Record<FuelWindow, FuelBreakdownRow[]>,
    };
  };

  const emptyScope = (): CostScope => ({ usd: 0, usdSplit: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }, tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }, unpriced: 0 });
  const addTo = (scope: CostScope, e: FuelEntry, table: Record<string, ModelPrice>): void => {
    const found = resolvePrice(table, e.model, e.provider);
    if (found === null) {
      scope.unpriced += e.tokens;
      return;
    }
    const split = { i: e.i ?? 0, cw: e.cw ?? 0, o: e.o ?? 0, cr: e.cr ?? 0 };
    const usd = costSplit(split, found.price);
    if (found.kind === 'highest') scope.estimated = (scope.estimated ?? 0) + usd.input + usd.output + usd.cacheWrite + usd.cacheRead;
    scope.usdSplit.input += usd.input;
    scope.usdSplit.output += usd.output;
    scope.usdSplit.cacheWrite += usd.cacheWrite;
    scope.usdSplit.cacheRead += usd.cacheRead;
    scope.usd += usd.input + usd.output + usd.cacheWrite + usd.cacheRead;
    scope.tokens.input += split.i;
    scope.tokens.output += split.o;
    scope.tokens.cacheWrite += split.cw;
    scope.tokens.cacheRead += split.cr;
  };

  /** Set when a line was cut off the ledger (it keeps 31 days). */
  let cutOff = false;

  const report = (n: number): CostReport => {
    const count = Math.min(Math.max(Math.floor(n) || 1, 1), 31);
    const table = priceTable();
    const today = new Date(now());
    const dayList: CostDay[] = [];
    for (let k = count - 1; k >= 0; k--) dayList.push({ date: dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - k, 12).getTime()), ...emptyScope(), byAgent: {}, reported: null });
    const byDate = new Map(dayList.map((d) => [d.date, d]));
    const startMs = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1)).getTime();
    const room = emptyScope();
    const scopes: Record<string, CostScope> = {};
    const unpricedModels = new Set<string>();
    for (const e of entries) {
      const day = byDate.get(dayKey(e.at));
      if (day === undefined) continue;
      if (e.model !== undefined && resolvePrice(table, e.model, e.provider)?.kind === 'highest') unpricedModels.add(e.model);
      addTo(room, e, table);
      addTo((scopes[e.agent] ??= emptyScope()), e, table);
      const before = day.usd;
      addTo(day, e, table);
      if (day.usd > before) day.byAgent[e.agent] = (day.byAgent[e.agent] ?? 0) + (day.usd - before);
    }
    const got = options.reported?.window(startMs, dayKey) ?? { agents: {}, byDay: {} };
    for (const [date, perAgent] of Object.entries(got.byDay)) {
      const day = byDate.get(date);
      if (day !== undefined) day.reported = Object.values(perAgent).reduce((s, v) => s + v, 0);
    }
    const names = [...new Set([...Object.keys(scopes), ...Object.keys(got.agents)])].sort((x, y) => x.localeCompare(y));
    const agents: Record<string, CostAgentScope> = {};
    for (const name of names) {
      const s = scopes[name] ?? emptyScope();
      const rep = got.agents[name];
      agents[name] = { ...s, reported: rep === undefined ? null : rep.usd, basis: rep !== undefined ? 'reported' : s.usd > 0 || s.unpriced > 0 ? 'estimated' : 'none', sessions: rep?.sessions ?? 0 };
    }
    const have = Object.values(agents).filter((a) => a.reported !== null);
    const modelled = entries.filter((e) => e.model !== undefined).map((e) => e.at);
    return {
      currency: 'USD',
      estimate: true,
      dayBoundary: 'local',
      from: dayList[0]?.date ?? '',
      to: dayList.at(-1)?.date ?? '',
      room: { ...room, reported: have.length === 0 ? null : have.reduce((s, a) => s + (a.reported ?? 0), 0), reportedAgents: { have: have.length, of: Object.keys(agents).length } },
      agents,
      days: dayList,
      unpricedModels: [...unpricedModels].sort(),
      unpricedEstimates: estimates(table),
      partial: cutOff && startMs < now() - FUEL_KEEP_MS,
      sessions: have.reduce((s, a) => s + a.sessions, 0),
      pricedSince: modelled.length === 0 ? null : Math.min(...modelled),
      priceAsOf: PRICES_AS_OF,
      breakdown: breakdownSince(startMs, Infinity, table),
    };
  };

  /** The first window whose spend has reached its budget, with the numbers for the reason text. */
  const budgetOver = (g: CostGauge): { window: FuelWindow; spent: number; limit: number; guess: boolean } | null => {
    for (const w of FUEL_WINDOWS) {
      const limit = g.budget[w];
      // `guess`: without the estimate for a model with no price the budget would not be reached
      if (limit !== undefined && g.usd[w] >= limit) return { window: w, spent: g.usd[w], limit, guess: g.usd[w] - (g.estimated?.[w] ?? 0) < limit };
    }
    return null;
  };

  /** Why a dollar budget is over: the plain sentence, or, when only an estimate for a model with no price reaches it, the one that asks the Director what to do. */
  const costReason = (scope: string | null, over: { window: FuelWindow; spent: number; limit: number; guess: boolean }, table: Record<string, ModelPrice>): string => {
    if (!over.guess) return `${scope === null ? 'room out of propellant: the room' : `out of propellant: ${scope}`} spent ${moneyText(over.spent)} of ${moneyText(over.limit)} in ${WINDOW_LABEL[over.window]}`;
    const { all, unconfirmed } = openModels(scope, over.window, table);
    const who = scope === null ? 'the room ' : '';
    const names = (unconfirmed.length > 0 ? unconfirmed : all).join(', ');
    const verb = names.includes(',') ? 'have' : 'has';
    // confirmed already, and still over: there is no reported total to count it at (an engine that reports none, or no report yet), so only a price or a higher cap helps
    if (unconfirmed.length === 0) return `${who}stopped at your ${moneyText(over.limit)} cap on an estimate: ${names} ${verb} no price and no reported total to count it at. Add a price or raise the cap.`;
    return `${who}stopped at your ${moneyText(over.limit)} cap on an estimate: ${names} ${verb} no price. Confirm (count it at the reported total) or raise the cap.`;
  };

  /** Every scope with a budget and its share spent per window. */
  const shares = (): { key: string; text: string; share: number }[] => {
    const table = priceTable();
    const out: { key: string; text: string; share: number }[] = [];
    const scopes: [string, string, CostGauge][] = [['room', 'the room', costGauge(null, saved.budget.room, table)]];
    for (const name of Object.keys(saved.budget.agents)) scopes.push([`agent:${name}`, name, costGauge(name, saved.budget.agents[name] ?? {}, table)]);
    for (const key of Object.keys(saved.budget.groups)) scopes.push([key, key.replace(':', ' '), costGauge(null, saved.budget.groups[key] ?? {}, table, key)]);
    for (const [scope, who, g] of scopes) {
      for (const w of FUEL_WINDOWS) {
        const limit = g.budget[w];
        if (limit !== undefined) out.push({ key: `${scope}|${w}`, text: `${who} is at {pct} % of its ${WINDOW_NAME[w]} budget`, share: g.usd[w] / limit });
      }
    }
    for (const [id, limit] of Object.entries(saved.budget.missions)) {
      out.push({ key: `mission:${id}`, text: `mission ${id} is at {pct} % of its budget`, share: spentOn('mission', id, table).usd / limit });
    }
    return out;
  };

  /** Drops the warning of a scope that fell below 80 % so it can warn again. */
  const rearm = (): void => {
    if (warned.size === 0) return;
    const live = new Map(shares().map((x) => [x.key, x.share]));
    for (const key of [...warned]) if ((live.get(key) ?? 0) < WARN_AT) warned.delete(key);
  };

  /** One Downlink event per scope and window when a budget reaches 80 %, until it drops below again. quiet: remember only. */
  const warn = (quiet: boolean): void => {
    rearm();
    for (const x of shares()) {
      if (x.share < WARN_AT || warned.has(x.key)) continue;
      warned.add(x.key);
      if (!quiet) options.notify?.('redline', x.text.replace('{pct}', String(Math.floor(x.share * 100))));
    }
  };

  const firstOver = (g: FuelGauge): FuelWindow | null => {
    for (const w of FUEL_WINDOWS) {
      const limit = g.limits[w];
      if (limit !== undefined && g.used[w] >= limit) return w;
    }
    return null;
  };

  const inside = async (path: string): Promise<string | null> => {
    projectsReal ??= await realpath(options.projectsRoot).catch(() => null);
    if (projectsReal === null || !path.endsWith('.jsonl')) return null;
    const real = await realpath(path).catch(() => null);
    return real !== null && real.startsWith(projectsReal + sep) ? real : null;
  };

  /**
   * The files of the subagents of a session (docs/subagents-spec.md): `<session>/subagents/agent-<id>.jsonl` next to `<session>.jsonl`. Their usage
   * is not in the main file (checked with a real run), so they are counted here, under the parent's name, each with its own cursor.
   */
  const subagentFiles = async (transcriptPath: string): Promise<string[]> => {
    if (!transcriptPath.endsWith('.jsonl')) return [];
    const dir = join(transcriptPath.slice(0, -'.jsonl'.length), 'subagents');
    const names = await readdir(dir).catch(() => [] as string[]);
    return names.filter((name) => /^agent-[A-Za-z0-9_-]{1,64}\.jsonl$/.test(name)).sort().map((name) => join(dir, name));
  };
  /** The size of a file when it was last read to its end: a file of the same size has nothing new, so it is not opened again. */
  const complete = new Map<string, number>();
  /** The ledger lines of some replies (one per minute, agent and model), appended and checked: the one place a transcript and a report are counted. */
  const ingest = async (agent: string, usages: Iterable<ReplyUsage>): Promise<{ tokens: number; reads: number }> => {
    const on = options.attribute?.(agent) ?? {};
    const engine = options.engineOf?.(agent);
    const fresh: FuelEntry[] = [];
    const byKey = new Map<string, FuelEntry>();
    let tokens = 0;
    let reads = 0;
    for (const usage of usages) {
      const { split } = usage;
      const used = split.i + split.cw + split.o;
      if (used === 0 && split.cr === 0) continue;
      const at = usage.at ?? now();
      // one ledger line per minute, agent and model keeps the file small
      const key = `${Math.floor(at / 60_000)}|${usage.model ?? ''}|${usage.provider ?? ''}`;
      const last = byKey.get(key);
      if (last) {
        last.tokens += used;
        last.i = (last.i ?? 0) + split.i;
        last.cw = (last.cw ?? 0) + split.cw;
        last.o = (last.o ?? 0) + split.o;
        last.cr = (last.cr ?? 0) + split.cr;
      } else {
        const entry: FuelEntry = usage.model === null ? { at, agent, tokens: used } : { at, agent, model: usage.model, i: split.i, cw: split.cw, o: split.o, cr: split.cr, tokens: used };
        if (engine !== undefined && LABEL_RE.test(engine)) entry.engine = engine;
        if (usage.provider != null && LABEL_RE.test(usage.provider)) entry.provider = usage.provider;
        if (on.mission !== undefined && MISSION_ID_RE.test(on.mission)) entry.mission = on.mission;
        if (on.task !== undefined && TASK_ID_RE.test(on.task)) entry.task = on.task;
        byKey.set(key, entry);
        fresh.push(entry);
      }
      tokens += used;
      reads += split.cr;
    }
    const cut = now() - FUEL_KEEP_MS;
    const kept = fresh.filter((e) => e.at >= cut);
    entries.push(...kept);
    if (kept.length > 0) {
      const text = kept.map((e) => JSON.stringify(e)).join('\n') + '\n';
      await later(() => appendFile(ledgerPath, text, { mode: FILE_MODE }));
    }
    return { tokens, reads };
  };

  /** Reply ids already counted from reports, per agent: a report sent twice (a retry) counts once. */
  const reportedIds = new Map<string, Set<string>>();

  const readNew = async (agent: string, transcriptPath: string): Promise<number> => {
    const path = await inside(transcriptPath);
    if (path === null) {
      log.debug(`propellant ignored a transcript outside ${options.projectsRoot}`);
      return 0;
    }
    const handle = await open(path, 'r');
    let tokens = 0;
    let reads = 0;
    try {
      const size = (await handle.stat()).size;
      let offset = saved.cursors[path] ?? 0;
      if (offset > size) offset = 0; // the file was replaced: count it again from the start
      const length = Math.min(size - offset, METER_READ_MAX_BYTES);
      if (length <= 0) {
        complete.set(transcriptPath, size);
        return 0;
      }
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      const end = buffer.subarray(0, bytesRead).lastIndexOf(0x0a);
      if (end < 0) return 0; // no complete line yet
      const lines: ReplyUsage[] = [];
      for (const line of buffer.subarray(0, end).toString('utf8').split('\n')) {
        const usage = lineUsage(line);
        if (usage === null || usage.id === lastId.get(path)) continue;
        lastId.set(path, usage.id);
        lines.push(usage);
      }
      ({ tokens, reads } = await ingest(agent, lines));
      saved.cursors[path] = offset + end + 1;
      if (saved.cursors[path] >= size) complete.set(transcriptPath, size);
      await saveLimits();
      warn(false);
    } finally {
      await handle.close();
    }
    return tokens + reads;
  };

  const view = (): PropellantView => {
    prune();
    const agents: Record<string, FuelGauge> = {};
    const names = new Set([...entries.map((e) => e.agent), ...Object.keys(saved.agents)]);
    for (const name of [...names].sort()) agents[name] = gauge(name, saved.agents[name] ?? {});
    rearm();
    const plan = options.plan?.() ?? null;
    return { room: gauge(null, saved.room), agents, cost: costView(), ...(plan === null ? {} : { plan }) };
  };

  return {
    async load() {
      try {
        const data: unknown = JSON.parse(await readFile(limitsPath, 'utf8'));
        if (isRecord(data)) {
          const room = parseLimits(data.room ?? {}, 'room');
          if (typeof room !== 'string') saved.room = room;
          if (isRecord(data.agents)) {
            for (const [name, raw] of Object.entries(data.agents)) {
              const limits = parseLimits(raw, name);
              if (NAME_RE.test(name) && typeof limits !== 'string') saved.agents[name] = limits;
            }
          }
          if (isRecord(data.budget)) {
            const room = parseBudget(data.budget.room ?? {}, 'budget.room');
            if (typeof room !== 'string') saved.budget.room = room;
            if (isRecord(data.budget.agents)) {
              for (const [name, raw] of Object.entries(data.budget.agents)) {
                const b = parseBudget(raw, name);
                if (NAME_RE.test(name) && typeof b !== 'string') saved.budget.agents[name] = b;
              }
            }
            if (isRecord(data.budget.groups)) {
              for (const [key, raw] of Object.entries(data.budget.groups)) {
                const b = parseBudget(raw, key);
                if (/^(engine|provider):/.test(key) && LABEL_RE.test(key.replace(/^(engine|provider):/, '')) && typeof b !== 'string') saved.budget.groups[key] = b;
              }
            }
            if (isRecord(data.budget.links)) {
              for (const [id, raw] of Object.entries(data.budget.links)) {
                const usd = parseMissionBudget(raw, id);
                if (LINK_ID_RE.test(id) && typeof usd === 'number') saved.budget.links[id] = usd;
              }
            }
            if (isRecord(data.budget.missions)) {
              for (const [id, raw] of Object.entries(data.budget.missions)) {
                const usd = parseMissionBudget(raw, id);
                if (MISSION_ID_RE.test(id) && typeof usd === 'number') saved.budget.missions[id] = usd;
              }
            }
          }
          if (Array.isArray(data.confirmed)) saved.confirmed = data.confirmed.filter((m): m is string => typeof m === 'string' && MODEL_RE.test(m)).slice(0, CONFIRMED_MAX);
          if (isRecord(data.cursors)) {
            for (const [path, n] of Object.entries(data.cursors)) {
              if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) saved.cursors[path] = n;
            }
          }
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.warn(`${LIMITS_FILE} could not be read; limits start empty`, error);
      }
      let text = '';
      try {
        text = await readFile(ledgerPath, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.warn(`${LEDGER_FILE} could not be read; token use starts at 0`, error);
      }
      for (const line of text.split('\n')) {
        if (line === '') continue;
        try {
          const e: unknown = JSON.parse(line);
          if (!isRecord(e) || typeof e.at !== 'number' || typeof e.agent !== 'string' || typeof e.tokens !== 'number') continue;
          const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
          if (typeof e.model === 'string' && e.model !== '') {
            const entry: FuelEntry = { at: e.at, agent: e.agent, tokens: count(e.tokens), model: e.model, i: count(e.i), cw: count(e.cw), o: count(e.o), cr: count(e.cr) };
            if (typeof e.engine === 'string' && LABEL_RE.test(e.engine)) entry.engine = e.engine;
            if (typeof e.provider === 'string' && LABEL_RE.test(e.provider)) entry.provider = e.provider;
            if (typeof e.mission === 'string' && MISSION_ID_RE.test(e.mission)) entry.mission = e.mission;
            if (typeof e.task === 'string' && TASK_ID_RE.test(e.task)) entry.task = e.task;
            if (entry.tokens > 0 || (entry.cr ?? 0) > 0) entries.push(entry);
          } else if (e.tokens > 0) {
            entries.push({ at: e.at, agent: e.agent, tokens: e.tokens });
          }
        } catch {
          // a torn last line after a crash: skipped
        }
      }
      if (prune()) {
        const kept = entries.map((e) => JSON.stringify(e)).join('\n');
        await later(() => writeFile(ledgerPath, kept === '' ? '' : kept + '\n', { mode: FILE_MODE }));
      }
      // what is already past 80 % at start was told before: remember it, do not tell again
      warn(true);
    },

    async recordUsage(agent, usage) {
      let seen = reportedIds.get(agent);
      if (seen === undefined) reportedIds.set(agent, (seen = new Set()));
      const fresh = usage.filter((reply) => !seen.has(reply.id));
      for (const reply of fresh) seen.add(reply.id);
      // the newest few thousand ids are enough to drop a retry
      if (seen.size > 5_000) for (const id of [...seen].slice(0, seen.size - 5_000)) seen.delete(id);
      if (fresh.length === 0) return 0;
      const { tokens, reads } = await ingest(agent, fresh);
      warn(false);
      return tokens + reads;
    },

    record(agent, transcriptPath) {
      const previous = reading.get(transcriptPath) ?? Promise.resolve(0);
      const run = previous
        .catch(() => 0)
        .then(async () => {
          let total = await readNew(agent, transcriptPath);
          for (const file of await subagentFiles(transcriptPath)) {
            // a helper that finished long ago has a file that never changes: one stat tells, no open and no read
            const size = (await stat(file).catch(() => null))?.size;
            if (size === undefined || complete.get(file) === size) continue;
            total += await readNew(agent, file).catch(() => 0);
          }
          return total;
        })
        .catch((error: unknown) => {
          log.warn(`propellant could not read the transcript of ${agent}`, error);
          return 0;
        });
      reading.set(transcriptPath, run);
      void run.then(() => {
        if (reading.get(transcriptPath) === run) reading.delete(transcriptPath);
      });
      return run;
    },

    view,
    report,

    async setLimits(request) {
      if (request.room !== undefined) saved.room = { ...request.room };
      for (const [name, limits] of Object.entries(request.agents ?? {})) {
        if (Object.keys(limits).length === 0) delete saved.agents[name];
        else saved.agents[name] = { ...limits };
      }
      await saveLimits();
      return view();
    },

    recheck() {
      warn(false);
    },

    async setBudget(budget) {
      if (budget.confirmUnpriced !== undefined) saved.confirmed = [...budget.confirmUnpriced];
      if (budget.room !== undefined) saved.budget.room = { ...budget.room };
      for (const [name, b] of Object.entries(budget.agents ?? {})) {
        if (Object.keys(b).length === 0) delete saved.budget.agents[name];
        else saved.budget.agents[name] = { ...b };
      }
      for (const kind of ['engines', 'providers'] as const) {
        for (const [name, b] of Object.entries(budget[kind] ?? {})) {
          const key = `${kind === 'engines' ? 'engine' : 'provider'}:${name}`;
          if (Object.keys(b).length === 0) delete saved.budget.groups[key];
          else saved.budget.groups[key] = { ...b };
        }
      }
      for (const [id, usd] of Object.entries(budget.missions ?? {})) {
        if (usd === null) delete saved.budget.missions[id];
        else saved.budget.missions[id] = usd;
      }
      for (const [id, usd] of Object.entries(budget.links ?? {})) {
        if (usd === null) delete saved.budget.links[id];
        else saved.budget.links[id] = usd;
      }
      await saveLimits();
      warn(false);
      return view();
    },

    over(agent) {
      const own = gauge(agent, saved.agents[agent] ?? {});
      const ownWindow = firstOver(own);
      if (ownWindow !== null) {
        const limit = own.limits[ownWindow] ?? 0;
        return { scope: 'agent', reason: `out of propellant: ${tokenText(own.used[ownWindow])} of ${tokenText(limit)} tokens in ${ownWindow}` };
      }
      const table = priceTable();
      const ownCost = budgetOver(costGauge(agent, saved.budget.agents[agent] ?? {}, table));
      if (ownCost !== null) {
        return { scope: 'agent', reason: costReason(agent, ownCost, table) };
      }
      for (const [key, b] of Object.entries(saved.budget.groups)) {
        if (!inGroup(agent, key)) continue;
        const over = budgetOver(costGauge(null, b, table, key));
        if (over !== null) return { scope: 'group', group: key, reason: `out of propellant: ${key.replace(':', ' ')} spent ${moneyText(over.spent)} of ${moneyText(over.limit)} in ${WINDOW_LABEL[over.window]}` };
      }
      // a docking link's cap holds the one task it names, and nothing else: no room or agent scope
      const doing = options.attribute?.(agent).task;
      if (doing !== undefined) {
        for (const [linkId, limit] of Object.entries(saved.budget.links)) {
          if (options.linkTask?.(linkId) !== doing) continue;
          const spent = spentOn('task', doing, table).usd;
          if (spent >= limit) return { scope: 'link', link: linkId, task: doing, reason: `task ${doing} reached the cap its link allows: spent ${moneyText(spent)} of ${moneyText(limit)}` };
        }
      }
      // the boss-hired crew shares one ceiling per local day, summed over its agents (a stopped one still counts: fire then rehire does not reset it)
      const crew = options.crew?.() ?? null;
      if (crew !== null && crew.names.includes(agent)) {
        const spent = crew.names.reduce((sum, n) => sum + costGauge(n, {}, table).usd.day, 0);
        if (spent >= crew.budgetUsd) return { scope: 'crew', names: crew.names, reason: `crew budget reached: the boss-hired crew spent ${moneyText(spent)} of ${moneyText(crew.budgetUsd)} today` };
      }
      const on = options.attribute?.(agent).mission;
      const missionLimit = on === undefined ? undefined : saved.budget.missions[on];
      if (on !== undefined && missionLimit !== undefined) {
        const spent = spentOn('mission', on, table).usd;
        if (spent >= missionLimit) return { scope: 'mission', mission: on, reason: `out of propellant: mission ${on} spent ${moneyText(spent)} of ${moneyText(missionLimit)}` };
      }
      const room = gauge(null, saved.room);
      const roomWindow = firstOver(room);
      if (roomWindow !== null) {
        const limit = room.limits[roomWindow] ?? 0;
        return { scope: 'room', reason: `room out of propellant: ${tokenText(room.used[roomWindow])} of ${tokenText(limit)} tokens in ${roomWindow}` };
      }
      const roomCost = budgetOver(costGauge(null, saved.budget.room, table));
      if (roomCost !== null) {
        return { scope: 'room', reason: costReason(null, roomCost, table) };
      }
      return null;
    },

    inGroup,
    close() {
      return chain.then(() => undefined);
    },
  };
}
