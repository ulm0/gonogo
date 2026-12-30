import { createHash, timingSafeEqual } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, rmSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { dirname, extname, join, resolve as resolvePath, sep } from 'node:path';
import type { Duplex } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { WebSocket, WebSocketServer } from 'ws';
import type { RawData } from 'ws';
import { CLEAN_ROOM_ENGINE_LABELS, CLEAN_ROOM_ENGINES, CLEAN_ROOM_FLAVORS, CLEAN_ROOM_RUNTIMES, PERMISSION_MODES, PROVIDER_INFO, PROVIDERS, TRIGGER_KINDS, WS_BINARY_OUTPUT, WS_SUBPROTOCOL, WS_TOKEN_PROTOCOL_PREFIX } from '../shared/protocol.js';
import type {
  CleanRoomEngine,
  CleanRoomFlavor,
  CleanRoomFlavors,
  AuditRecord,
  UpdateView,
  AutoUpdateView,
  PropellantView,
  AgentIdentity,
  AnswerRequest,
  ApiErrorCode,
  Attachment,
  Effort,
  EditRequest,
  EngineCheck,
  EngineModels,
  ErrorFrame,
  GovernorRequest,
  HireRequest,
  Worktree,
  RemoteControl,
  PermissionRules,
  HubEvent,
  Hub,
  InputEffect,
  Logger,
  OutputListener,
  PermissionMode,
  PollRequest,
  Provider,
  ServerFrame,
  ServerInfo,
  StateSnapshot,
  TerminalHost,
  UserMessageRequest,
} from '../shared/protocol.js';
import {
  AGENT_NAME_PATTERN,
  CLEAN_ROOM_HOST,
  MAX_COLS,
  MAX_REST_BODY_BYTES,
  MAX_MESSAGE_BODY_BYTES,
  MAX_ROWS,
  MIN_COLS,
  MIN_ROWS,
  UPLINK_BODY_MAX_BYTES,
  DOCK_BODY_MAX_BYTES,
  WS_CLOSE_BACKPRESSURE,
  WS_CLOSE_GOING_AWAY,
  WS_MAX_BUFFERED_BYTES,
  WS_MAX_FRAME_BYTES,
  WS_PING_INTERVAL_MS,
} from './constants.js';
import {
  bearerToken,
  createHookHandler,
  type HookDeps,
  hubErrorInfo,
  isRecord,
  readBody,
  sendApiError,
  sendJson,
  sendMethodNotAllowed,
  sendNotFound,
  sendText,
  sendUnauthorized,
} from './hooks.js';
import type { EngineUpdates } from './engineupdate.js';
import { readCustomCommand } from './command.js';
import type { BlackBox } from './blackbox.js';
import type { Board } from './board.js';
import type { Downlink } from './downlink.js';
import { DOCK_ROUTES } from './docking.js';
import { HANGAR_BODY_MAX_BYTES } from './hangar.js';
import type { Hangar } from './hangar.js';
import type { WorktreeRemoval, WorktreeStatus } from './worktree.js';
import type { Docking } from './docking.js';
import type { Knowledge } from './knowledge.js';
import type { Semantic } from './semantic.js';
import { createMcpHandler } from './mcp.js';
import { parsePropellantRequest } from './propellant.js';
import { parsePricesRequest } from './prices.js';
import type { Prices } from './prices.js';
import { PRICE_PREFIX_PATTERN } from '../shared/prices.js';
import type { Liveries } from './livery.js';
import type { MassBudget } from './massbudget.js';
import type { AutoReview } from './autoreview.js';
import type { ReviewRunner } from './reviewjobs.js';
import type { MissionLog } from './missionlog.js';
import type { Propellant } from './propellant.js';
import type { Recorder } from './recorder.js';
import type { Telemetry } from './telemetry.js';
import type { Relay } from './relay.js';
import type { ModelDefaultsStore } from './models.js';
import type { PayloadDefaultsStore } from './payloaddefaults.js';
import { FolderError } from './projectfolder.js';
import type { ProjectFolder } from './projectfolder.js';
import { commandProgram, isSettingKey, SETTING_KEYS, SettingsError } from './settings.js';
import type { Settings } from './settings.js';
import type { RoomKeys } from './roomkeys.js';
import type { PermissionDefaultsStore } from './permissions.js';
import type { Relief } from './relief.js';
import type { StartupStore } from './startup.js';
import type { FeatureStore } from './features.js';
import { featureOfRoute } from '../shared/features.js';
import type { SubagentStore } from './subagents.js';
import type { CoauthorStore } from './coauthor.js';
import type { Egress } from './egress.js';
import type { GlobalMcpStore } from './globalmcp.js';
import type { GlobalMcpView } from '../shared/protocol.js';
import type { EgressSettingsStore } from './egresssettings.js';
import type { RulesStore } from './rules.js';
import { ROUTE_BODY_MAX_BYTES, ROUTE_KEY_HEADER, sameKey } from './telegramroute.js';
import type { Rollout } from './rollout.js';
import type { RitualTemplateStore } from './ritual.js';
import { normalizeHost } from './hosts.js';
import type { Triggers } from './triggers.js';
import { UpdateError } from './updater.js';
import type { Schedules } from './schedules.js';
import type { Tasks } from './tasks.js';
import type { Missions } from './missions.js';
import type { Review } from './review.js';
import type { RoomLayoutStore } from './roomlayout.js';
import type { TabNameStore } from './tabname.js';
import type { PageModeStore } from './pagemode.js';
import { manifestOf } from './manifest.js';
import type { Uplinks } from './uplinks.js';

export interface WebOptions {
  /** Bind address. */
  host: string;
  /** 0 = any free port. */
  port: number;
  browserToken: string;
  /**
   * The local door (docs/login-spec.md R2, R8): a unix socket that answers the browser routes with no token, its file permissions being the credential.
   * When it is set the browser token is not accepted on TCP at all (a room has no TCP credential for its page); agents' `/hook` and `/mcp` keep theirs.
   */
  localSocket?: string;
  /** Extra Host header names (contract 3.2); loopback names are always allowed. */
  allowedHosts: string[];
  /** Built client; null = serve no static files. */
  staticDir: string | null;
  hub: Hub;
  terminals: TerminalHost;
  resolveToken(token: string): AgentIdentity | null;
  info: () => ServerInfo;
  /** false until hub.start() has resolved: /api and /ws answer 503 meanwhile. */
  isReady: () => boolean;
  /** Token use and limits; absent in tests that do not need them (the snapshot then shows no use and no limits). */
  propellant?: Pick<Propellant, 'view' | 'setLimits' | 'setBudget'> & Partial<Pick<Propellant, 'report'>>;
  /** The owner's model prices (docs/cost-spec.md); absent in tests that do not need them (the routes answer 404). */
  prices?: Pick<Prices, 'view' | 'replace' | 'remove'>;
  /** The history of triggers; absent in tests that do not need it (the route answers 404). */
  triggers?: Pick<Triggers, 'list'>;
  /** Called after a price or a budget changed, so the budget is checked against the new numbers at once. */
  spendChanged?: () => void;
  /** Telemetry: GET /api/agents/:name/telemetry. Without it the list is empty. */
  telemetry?: Pick<Telemetry, 'calls'>;
  /** Launch Window; absent in tests that do not need it (the snapshot then lists none and the routes answer 404). It tells the browsers itself. */
  schedules?: Pick<Schedules, 'list' | 'create' | 'update' | 'remove' | 'run'>;
  /** Uplink; absent in tests that do not need it (the snapshot then lists none and the routes answer 404). It tells the browsers itself. */
  uplinks?: Pick<Uplinks, 'list' | 'create' | 'update' | 'remove' | 'rotate' | 'test' | 'deliver'>;
  /** Flight Plan; absent in tests that do not need it (the snapshot then lists none, the routes answer 404 and the task tools say it is not available). It tells the browsers itself. */
  tasks?: Pick<Tasks, 'list' | 'create' | 'update' | 'remove'>;
  /** Missions; absent in tests that do not need it (the snapshot then lists none, the routes answer 404 and the mission tools say it is not available). It tells the browsers itself. */
  missions?: Pick<Missions, 'list' | 'create' | 'update' | 'remove'>;
  /** Room editor; absent in tests that do not need it (the snapshot then has no room and the routes answer 404). It tells the browsers itself. */
  room?: Pick<RoomLayoutStore, 'view' | 'save' | 'reset'>;
  /** Tab name; absent in tests that do not need it (the route answers 404 and the snapshot has none). It tells the browsers itself. */
  tabName?: Pick<TabNameStore, 'view' | 'set'>;
  /** Room view, Simple or Full; absent in tests that do not need it (the route answers 404 and the snapshot has none). It tells the browsers itself. */
  pageMode?: Pick<PageModeStore, 'view' | 'set'>;
  /** Downlink; absent in tests that do not need it (the snapshot then shows an empty inbox and the routes answer 404). It tells the browsers itself. */
  downlink?: Pick<Downlink, 'view' | 'read' | 'archive' | 'readAll'>;
  /** Mission Log; absent in tests that do not need it (the routes answer 404 and the log tools say it is not available). It tells the browsers itself. */
  missionLog?: Pick<MissionLog, 'search' | 'searchMeaning' | 'get' | 'verify' | 'recheck' | 'chart' | 'create' | 'update' | 'remove'>;
  /** Search by meaning: the status, the endpoint and the test. Absent, /api/semantic is 404. */
  semantic?: Pick<Semantic, 'status' | 'setConfig' | 'test' | 'managedAction' | 'managedLogs'>;
  /** Knowledge (the store, the proposals, the claims): the Director's routes and the agents' two tools. Absent, /api/knowledge is 404. */
  knowledgeStore?: Knowledge;
  /** For each agent, how many Mission Log entries anchored to its own repository were last found not confirmed (the tile). */
  knowledgeAgents?: () => Promise<Record<string, number>>;
  /** Mass Budget; absent in tests that do not need it (the routes answer 404). The page asks; no frame. */
  massBudget?: Pick<MassBudget, 'view' | 'reflect'>;
  /** Plot Board; absent in tests that do not need it (the route answers 404 and the board tools say it is not available). The page asks again every few seconds; no frame. */
  board?: Pick<Board, 'get' | 'write'>;
  /** Black Box; absent in tests that do not need it (the route answers 404). The page asks again every few seconds; no frame. */
  blackBox?: Pick<BlackBox, 'view'>;
  /** Livery; absent in tests that do not need it (the snapshot then has no livery, the routes answer 404 and the livery tool says it is not available). It tells the browsers itself. */
  liveries?: Pick<Liveries, 'view' | 'select' | 'remove' | 'submit' | 'design'>;
  /** Relay; absent in tests that do not need it (the routes answer 404). The page asks again after each change; no frame. */
  /** Live reload (Flight Rules): asks this server to hand over to a new one. Returns what the page shows, or a reason it cannot. Absent: the route says so. */
  /** Update from the page (Flight Rules): installs the named newer version, then reloads. Throws UpdateError with a reason the page shows. */
  update?: (version: unknown, how?: { unverified?: boolean }) => UpdateView | Promise<UpdateView>;
  /** Docker self-update: put the previous image back. */
  undoUpdate?: () => Promise<UpdateView>;
  reload?: () => { ok: true; note: string } | { ok: false; reason: string };
  relay?: Pick<Relay, 'view' | 'set' | 'remove' | 'forward' | 'setPhone' | 'test'>;
  /** Default models; absent in tests that do not need it (the routes answer 404). The page asks again after each change; no frame. */
  /** Plan quota: a status-line post of an agent (docs/quota-spec.md). */
  statusLine?: (agent: string, body: unknown) => void;
  /** gonogo's extension inside pi (hooks.ts HookDeps). */
  piLink?: HookDeps['link'];
  piRoom?: HookDeps['room'];
  /** Test clock of the status-line rate limit. */
  statusLineNow?: () => number;
  /** Payload defaults (docs/payload-spec.md): absent in tests that do not need it (the routes answer 404). The page asks again after each change; no frame, and no value is ever sent. */
  /** Room keys (docs/features/room-keys.md): absent in tests that do not need it (the routes answer 404). Names only ever leave the server. */
  roomKeys?: Pick<RoomKeys, 'view' | 'set' | 'remove'>;
  /** Runtime settings (docs/runtime-settings-spec.md): absent in tests that do not need it (the routes answer 404). */
  /** The room's project folder (docs/features/rooms.md): absent in tests that do not need it (the routes answer 404). */
  projectFolder?: { store: ProjectFolder; audit: AuditRecord; boss(): { name: string; dir: string } | null; /** The folder in force changed: tell the open pages (the hire form's default). */ changed?(): void };
  settings?: { store: Settings; apply(): void; audit: AuditRecord; announce(): void };
  payloadDefaults?: Pick<PayloadDefaultsStore, 'view' | 'setServer' | 'removeServer' | 'addSkill' | 'removeSkill'>;
  models?: Pick<ModelDefaultsStore, 'view' | 'set' | 'setPosition' | 'setEngine' | 'setEffort' | 'setMode' | 'setSandbox' | 'sandbox' | 'setSandboxEngine' | 'sandboxEngine'>;
  /** Clean Room: which engines answer, and which flavors the room's engine (or the one named) has a runtime for. */
  cleanRoomFlavors?: (engine?: CleanRoomEngine) => Promise<CleanRoomFlavors>;
  /** The room's tool rules; absent in tests that do not need it (the routes answer 404). */
  permissions?: Pick<PermissionDefaultsStore, 'view' | 'set'>;
  /** Docking; absent in tests that do not need it (the snapshot then has no docks, the routes and /dock answer 404). It tells the browsers itself. */
  docking?: Pick<Docking, 'view' | 'hints' | 'createCode' | 'pair' | 'undock' | 'setAddress' | 'handOff' | 'handle' | 'handOffMission' | 'askKnowledge' | 'suggest' | 'shares' | 'setShare' | 'linkViews' | 'linkTrail' | 'outbound' | 'rules' | 'setRules' | 'returnTask' | 'recallTask' | 'acceptDelivery' | 'asks' | 'answerAsk' | 'requestHandoff'>;
  /** Hangar and Recorder; absent in tests that do not need them (the routes answer 404). The page asks again after each change; no frame. */
  hangar?: Hangar;
  /** Worktrees: the state of an agent's own worktree, and its deletion after the agent is removed. `has` is true for an agent with a plain worktree. */
  worktrees?: { has(name: string): boolean; status(name: string): Promise<WorktreeStatus>; discard(name: string): Promise<WorktreeRemoval> };
  recorder?: Recorder;
  /** Post-Flight Review; absent in tests that do not need it (the routes answer 404 and the two review tools say it is not available). The page asks again; no frame. */
  review?: Pick<Review, 'view' | 'read' | 'addNote' | 'addNotes' | 'update' | 'remove' | 'verdict' | 'ask'>;
  /** Relief; absent in tests that do not need it (the snapshot then has none, the routes answer 404 and the hire tool says it is not available). It tells the browsers itself. */
  relief?: Pick<Relief, 'request' | 'fire' | 'view' | 'decide' | 'setRules' | 'stopCrew'>;
  /** The startup policy; absent in tests that do not need it (the routes answer 404). */
  startup?: Pick<StartupStore, 'view' | 'set'>;
  /** Auto-update (room main under Docker): the switch, the windows and SKIP THIS VERSION; absent elsewhere (the routes answer 404). */
  autoUpdate?: { view(): AutoUpdateView; set(input: unknown): Promise<AutoUpdateView>; skip(version: string): Promise<AutoUpdateView> };
  /** Feature toggles; absent in tests that do not need it (every feature is then on and the routes answer 404). */
  features?: Pick<FeatureStore, 'view' | 'isOn' | 'label' | 'plan' | 'apply'>;
  /** The subagent setting; absent in tests that do not need it (the routes answer 404). */
  subagents?: Pick<SubagentStore, 'view' | 'set'>;
  /** The template of the closing ritual of missions; absent in tests that do not need it (the routes answer 404). */
  ritualTemplate?: RitualTemplateStore;
  /** The co-author setting; absent in tests that do not need it (the routes answer 404). */
  coauthor?: Pick<CoauthorStore, 'view' | 'set'>;
  /** Global MCP servers: the room's two switches and what is read from the user's Claude Code config; absent in tests that do not need it (the routes answer 404). Turning one on asks for a step-up. */
  globalMcp?: { store: Pick<GlobalMcpStore, 'set'>; view(): Promise<GlobalMcpView> };
  /** Egress (egress.ts): the proxy a Clean Room agent's Anthropic requests go through; absent in tests that do not need it (the route answers 404). */
  egress?: Pick<Egress, 'handle'>;
  /** The room's egress setting (egresssettings.ts); absent in tests that do not need it (the routes answer 404). Writing it needs a step-up. */
  egressSettings?: Pick<EgressSettingsStore, 'view' | 'set'>;
  /** Auto-review (docs/auto-review-spec.md): the setting, the jobs, one poll now. */
  autoReview?: Pick<AutoReview, 'view' | 'set' | 'pollNow'>;
  /** Auto-review S2: the reviewers' tool, the draft, the post and the skip. */
  autoReviewRunner?: Pick<ReviewRunner, 'reviews' | 'isReviewer' | 'submit' | 'draft' | 'post' | 'end'>;
  /** Telegram and several rooms: the key of this install and what to do with an update another room offers (telegramroute.ts). Absent outside a supervisor: the route answers 404. */
  telegramRoute?: { key: string; take(body: Record<string, unknown>): { claimed: boolean } };
  /** The rules of the room; absent in tests that do not need it (the routes answer 404). A change needs a step-up (stepup.ts). */
  rules?: Pick<RulesStore, 'view' | 'set'>;
  /** Rollout; absent in tests that do not need it (the snapshot then has none). It tells the browsers itself. */
  rollout?: Pick<Rollout, 'view'> & Partial<Pick<Rollout, 'checkNow'>>;
  /** Pad Check: where each engine is and what it calls itself; absent in tests that do not need it (the route answers 404). */
  engines?: () => Promise<EngineCheck[]>;
  /** Engine updates (Docker install, room main): the view, an install and going back to the image's copy. */
  engineUpdates?: Pick<EngineUpdates, 'view' | 'update' | 'useImage' | 'setAuto'>;
  /** Model lists: the models an engine offers, read from the program where it has a command for it; absent in tests that do not need it (the route answers 404). */
  engineModels?: (provider: Provider, refresh: boolean) => Promise<EngineModels>;
  log: Logger;
}

const NO_PROPELLANT: PropellantView = {
  room: { used: { '5h': 0, day: 0, week: 0, month: 0 }, limits: {} },
  agents: {},
  cost: { room: { usd: { '5h': 0, day: 0, week: 0, month: 0 }, unpriced: { '5h': 0, day: 0, week: 0, month: 0 }, budget: {} }, agents: {}, days: [], pricedSince: null },
};

export interface WebServer {
  /** Rejects on EADDRINUSE and the like; resolves with the first bind. */
  listen(): Promise<{ host: string; port: number }>;
  /** Closes sockets (WebSocket code 1001) and the server(s). Idempotent. */
  close(): Promise<void>;
  /** To every connected WebSocket (all of them passed the token check). */
  broadcast(event: HubEvent): void;
}

const ERROR_STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  unsupported: 415,
  internal: 500,
  unavailable: 503,
  rate_limited: 429,
  feature_off: 404,
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const STATUS_TEXT: Record<number, string> = {
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  503: 'Service Unavailable',
};

/** A terminal size in cells. Every client remembers the last one it sent or attached with: that is the size a keystroke of its own claims (contract 3.4). */
interface Size {
  cols: number;
  rows: number;
}

interface Client {
  ws: WebSocket;
  /** Cleared by every ping, set by the pong: a socket that is still false at the next ping is dead. */
  alive: boolean;
  /** Set once the snapshot went out; size frames and input only concern this agent. */
  attached: { agent: string; seq: number } | null;
  attachment: Attachment | null;
  /** Bumped by every attach, detach and close; an attach that finds another value when its snapshot arrives gives up. */
  attachToken: number;
  size: Size | null;
  closed: boolean;
}

type RouteKind = 'api' | 'hook' | 'mcp' | 'egress' | 'uplink' | 'dock' | 'ws' | 'static';

interface ApiRoute {
  allow: readonly string[];
  run: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string; field: string };

const noop = (): void => undefined;

const sha256 = (text: string): Buffer => createHash('sha256').update(text, 'utf8').digest();

function isPermissionMode(x: unknown): x is PermissionMode {
  return typeof x === 'string' && (PERMISSION_MODES as readonly string[]).includes(x);
}

/** Host part of a Host header (docs/expose-spec.md R10: the one normalizer). Exported for the tests. */
export const hostName = normalizeHost;

/** An allow-list entry or the bind host, in the same form hostName gives for a Host header. */
function listedHost(entry: string): string {
  return hostName(entry) ?? entry.trim().toLowerCase();
}

const WILDCARD_HOSTS = ['0.0.0.0', '::'];
const LOOPBACK_HOSTS = ['127.0.0.1', '::1', 'localhost'];

/** A specific bind address that is not loopback also needs a 127.0.0.1 listener: agents are only ever told the loopback URL (contract 2.7). Exported for the tests. */
export function needsLoopbackTwin(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return !WILDCARD_HOSTS.includes(h) && !LOOPBACK_HOSTS.includes(h);
}

/**
 * The decoded path segments of a request target, or null for anything the server will not look at: no leading slash, a
 * leading `//`, bad percent-encoding, a NUL byte. Never goes through `new URL` (it throws on `//` and `//[`, contract 3.2).
 */
function parseTarget(rawUrl: string | undefined): string[] | null {
  const url = rawUrl ?? '';
  const q = url.indexOf('?');
  const path = q === -1 ? url : url.slice(0, q);
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\0')) return null;
  const segments: string[] = [];
  for (const raw of path.slice(1).split('/')) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (segment.includes('\0')) return null;
    segments.push(segment);
  }
  return segments;
}

function classify(segments: string[]): RouteKind {
  switch (segments[0]) {
    case 'api':
      return 'api';
    case 'hook':
      return 'hook';
    case 'mcp':
      return 'mcp';
    case 'egress':
      return 'egress';
    case 'uplink':
      return 'uplink';
    case 'dock':
      return 'dock';
    case 'ws':
      return 'ws';
    default:
      return 'static';
  }
}

const ALLOW_BY_KIND: Record<RouteKind, string> = {
  api: 'GET, POST, PATCH, DELETE',
  hook: 'POST',
  mcp: 'POST',
  egress: 'GET, HEAD, POST, DELETE',
  uplink: 'POST',
  dock: 'GET, POST',
  ws: 'GET',
  static: 'GET, HEAD',
};

function fitSize(cols: unknown, rows: unknown): Size | null {
  if (typeof cols !== 'number' || typeof rows !== 'number' || !Number.isInteger(cols) || !Number.isInteger(rows)) return null;
  return { cols: Math.min(MAX_COLS, Math.max(MIN_COLS, cols)), rows: Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows)) };
}

function fieldError(field: string, expected: string): { ok: false; error: string; field: string } {
  return { ok: false, error: `${field} must be ${expected}`, field };
}

function isProvider(x: unknown): x is Provider {
  return typeof x === 'string' && (PROVIDERS as readonly string[]).includes(x);
}

/** A command the launcher could not read is refused here, so nothing is hired or saved for it. */
function commandProblem(command: string): { ok: false; error: string; field: string } | null {
  try {
    readCustomCommand(command);
    return null;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error), field: 'command' };
  }
}

function parseHire(o: Record<string, unknown>): Parsed<HireRequest> {
  const { name, role, dir, mode, confirmBypass, position, provider, command, payload, cleanRoom, worktree, remoteControl, permissions, autostart, coauthor, model, effort, keys } = o;
  if (typeof name !== 'string') return fieldError('name', 'a string');
  if (typeof role !== 'string') return fieldError('role', 'a string');
  if (typeof dir !== 'string') return fieldError('dir', 'a string');
  if (!isPermissionMode(mode)) return fieldError('mode', `one of ${PERMISSION_MODES.join(', ')}`);
  if (confirmBypass !== undefined && typeof confirmBypass !== 'boolean') return fieldError('confirmBypass', 'true or false');
  const value: HireRequest = { name, role, dir, mode };
  if (confirmBypass !== undefined) value.confirmBypass = confirmBypass;
  if (position !== undefined) {
    if (typeof position !== 'string') return fieldError('position', 'a string');
    value.position = position;
  }
  if (provider !== undefined) {
    if (!isProvider(provider)) return fieldError('provider', `one of ${PROVIDERS.join(', ')}`);
    value.provider = provider;
  }
  if (command !== undefined) {
    if (typeof command !== 'string') return fieldError('command', 'a string');
    const problem = commandProblem(command);
    if (problem) return problem;
    value.command = command;
  }
  // The hub reads the inside of a payload and names the field that is wrong.
  if (payload !== undefined) {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return fieldError('payload', 'an object');
    value.payload = payload;
  }
  if (o.payloadOff !== undefined) {
    if (typeof o.payloadOff !== 'object' || o.payloadOff === null || Array.isArray(o.payloadOff)) return fieldError('payloadOff', 'an object');
    value.payloadOff = o.payloadOff;
  }
  if (cleanRoom !== undefined) {
    if (typeof cleanRoom !== 'object' || cleanRoom === null || Array.isArray(cleanRoom)) return fieldError('cleanRoom', 'an object');
    value.cleanRoom = cleanRoom;
  }
  if (worktree !== undefined) {
    if (typeof worktree !== 'object' || worktree === null || Array.isArray(worktree)) return fieldError('worktree', 'an object');
    value.worktree = worktree as Worktree;
  }
  if (remoteControl !== undefined) {
    if (typeof remoteControl !== 'object' || remoteControl === null || Array.isArray(remoteControl)) return fieldError('remoteControl', 'an object');
    value.remoteControl = remoteControl as RemoteControl;
  }
  // the hub reads the lists and names the rule that is wrong
  if (permissions !== undefined) {
    if (typeof permissions !== 'object' || permissions === null || Array.isArray(permissions)) return fieldError('permissions', 'an object');
    value.permissions = permissions as PermissionRules;
  }
  if (coauthor !== undefined) {
    if (typeof coauthor !== 'boolean') return fieldError('coauthor', 'true or false');
    value.coauthor = coauthor;
  }
  if (autostart !== undefined) {
    if (typeof autostart !== 'boolean') return fieldError('autostart', 'true or false');
    value.autostart = autostart;
  }
  if (effort !== undefined) {
    if (typeof effort !== 'string') return fieldError('effort', 'a string');
    value.effort = effort as Effort;
  }
  // The hub reads the text of a model and the inside of keys, and names the field that is wrong.
  if (model !== undefined) {
    if (typeof model !== 'string') return fieldError('model', 'a string');
    value.model = model;
  }
  if (keys !== undefined) {
    if (!isRecord(keys)) return fieldError('keys', 'an object');
    value.keys = keys as Record<string, string>;
  }
  return { ok: true, value };
}

function parsePoll(o: Record<string, unknown>): Parsed<PollRequest> {
  const value: PollRequest = {};
  if (o.agents !== undefined) {
    if (!Array.isArray(o.agents) || !o.agents.every((a) => typeof a === 'string')) return fieldError('agents', 'a list of names');
    value.agents = o.agents as string[];
  }
  if (o.subject !== undefined) {
    if (typeof o.subject !== 'string') return fieldError('subject', 'text');
    value.subject = o.subject;
  }
  return { ok: true, value };
}

function parseGovernor(o: Record<string, unknown>): Parsed<GovernorRequest> {
  // range (1 to MAX_AGENTS) is the hub's to judge; here only the type
  if (o.limit !== null && (typeof o.limit !== 'number' || !Number.isInteger(o.limit))) return fieldError('limit', 'a whole number or null');
  return { ok: true, value: { limit: o.limit } };
}

function parseAnswer(o: Record<string, unknown>): Parsed<AnswerRequest> {
  if (typeof o.go !== 'boolean') return fieldError('go', 'true or false');
  // the length and the state are the hub's to judge
  if (o.reason !== undefined && typeof o.reason !== 'string') return fieldError('reason', 'text');
  const reason = o.reason === undefined ? {} : { reason: o.reason };
  if (o.needSeq === undefined) return { ok: true, value: { go: o.go, ...reason } };
  if (typeof o.needSeq !== 'number' || !Number.isSafeInteger(o.needSeq) || o.needSeq < 0) return fieldError('needSeq', 'a whole number');
  return { ok: true, value: { go: o.go, needSeq: o.needSeq, ...reason } };
}

function parseEdit(o: Record<string, unknown>): Parsed<EditRequest> {
  const value: EditRequest = {};
  for (const key of ['name', 'role', 'dir'] as const) {
    const v = o[key];
    if (v === undefined) continue;
    if (typeof v !== 'string') return fieldError(key, 'a string');
    value[key] = v;
  }
  if (o.mode !== undefined) {
    if (!isPermissionMode(o.mode)) return fieldError('mode', `one of ${PERMISSION_MODES.join(', ')}`);
    value.mode = o.mode;
  }
  if (o.confirmBypass !== undefined) {
    if (typeof o.confirmBypass !== 'boolean') return fieldError('confirmBypass', 'true or false');
    value.confirmBypass = o.confirmBypass;
  }
  if (o.position !== undefined) {
    if (o.position !== null && typeof o.position !== 'string') return fieldError('position', 'a string or null');
    value.position = o.position;
  }
  if (o.command !== undefined) {
    if (typeof o.command !== 'string') return fieldError('command', 'a string');
    const problem = commandProblem(o.command);
    if (problem) return problem;
    value.command = o.command;
  }
  if (o.payload !== undefined) {
    if (o.payload !== null && (typeof o.payload !== 'object' || Array.isArray(o.payload))) return fieldError('payload', 'an object or null');
    value.payload = o.payload;
  }
  if (o.payloadOff !== undefined) {
    if (o.payloadOff !== null && (typeof o.payloadOff !== 'object' || Array.isArray(o.payloadOff))) return fieldError('payloadOff', 'an object or null');
    value.payloadOff = o.payloadOff;
  }
  if (o.cleanRoom !== undefined) {
    if (o.cleanRoom !== null && (typeof o.cleanRoom !== 'object' || Array.isArray(o.cleanRoom))) return fieldError('cleanRoom', 'an object or null');
    value.cleanRoom = o.cleanRoom;
  }
  if (o.worktree !== undefined) {
    if (o.worktree !== null && (typeof o.worktree !== 'object' || Array.isArray(o.worktree))) return fieldError('worktree', 'an object or null');
    value.worktree = o.worktree as Worktree | null;
  }
  if (o.remoteControl !== undefined) {
    if (o.remoteControl !== null && (typeof o.remoteControl !== 'object' || Array.isArray(o.remoteControl))) return fieldError('remoteControl', 'an object or null');
    value.remoteControl = o.remoteControl as RemoteControl | null;
  }
  if (o.permissions !== undefined) {
    if (o.permissions !== null && (typeof o.permissions !== 'object' || Array.isArray(o.permissions))) return fieldError('permissions', 'an object or null');
    value.permissions = o.permissions as PermissionRules | null;
  }
  if (o.coauthor !== undefined) {
    if (typeof o.coauthor !== 'boolean') return fieldError('coauthor', 'true or false');
    value.coauthor = o.coauthor;
  }
  if (o.protected !== undefined) {
    if (typeof o.protected !== 'boolean') return fieldError('protected', 'true or false');
    value.protected = o.protected;
  }
  if (o.autostart !== undefined) {
    if (typeof o.autostart !== 'boolean') return fieldError('autostart', 'true or false');
    value.autostart = o.autostart;
  }
  if (o.effort !== undefined) {
    if (o.effort !== null && typeof o.effort !== 'string') return fieldError('effort', 'a string or null');
    value.effort = o.effort as Effort | null;
  }
  if (o.model !== undefined) {
    if (o.model !== null && typeof o.model !== 'string') return fieldError('model', 'a string or null');
    value.model = o.model;
  }
  if (o.keys !== undefined) {
    if (!isRecord(o.keys)) return fieldError('keys', 'an object');
    value.keys = o.keys as Record<string, string | null>;
  }
  if (o.provider !== undefined) {
    if (!isProvider(o.provider)) return fieldError('provider', `one of ${PROVIDERS.join(', ')}`);
    value.provider = o.provider;
  }
  if (o.switchNow !== undefined) {
    if (typeof o.switchNow !== 'boolean') return fieldError('switchNow', 'true or false');
    value.switchNow = o.switchNow;
  }
  return { ok: true, value };
}

function parseUserMessage(o: Record<string, unknown>): Parsed<UserMessageRequest> {
  const { to, subject, body, inReplyTo } = o;
  if (typeof to !== 'string') return fieldError('to', 'a string');
  if (typeof body !== 'string') return fieldError('body', 'a string');
  if (subject !== undefined && typeof subject !== 'string') return fieldError('subject', 'a string');
  if (inReplyTo !== undefined && typeof inReplyTo !== 'string') return fieldError('inReplyTo', 'a string');
  const value: UserMessageRequest = { to, body };
  if (subject !== undefined) value.subject = subject;
  if (inReplyTo !== undefined) value.inReplyTo = inReplyTo;
  return { ok: true, value };
}

function rawToString(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

/** Answers an upgrade request that must not become a WebSocket: a plain HTTP response, then the socket goes. */
function rejectUpgrade(socket: Duplex, status: number, contentType: string, body: string, extra: string[] = []): void {
  const head = [
    `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? 'Error'}`,
    'Connection: close',
    `Content-Type: ${contentType}`,
    `Content-Length: ${Buffer.byteLength(body)}`,
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: same-origin',
    'X-Frame-Options: DENY',
    ...extra,
  ];
  socket.once('finish', () => socket.destroy());
  socket.end(head.join('\r\n') + '\r\n\r\n' + body);
}

export function createWebServer(options: WebOptions): WebServer {
  /** When the page last asked auto-review to look at GitHub by hand. */
  let lastReviewLook = 0;
  const { hub, terminals, log } = options;
  const nameRe = new RegExp(AGENT_NAME_PATTERN);
  const tokenDigest = sha256(options.browserToken);
  const hookHandler = createHookHandler({ hub, resolveToken: options.resolveToken, statusLine: options.statusLine, link: options.piLink, room: options.piRoom, now: options.statusLineNow, log: log.child('hook') });
  const mcpHandler = createMcpHandler({
    hub,
    resolveToken: options.resolveToken,
    tasks: options.tasks,
    ...(options.docking === undefined ? {} : { docking: options.docking }),
    missions: options.missions,
    review: options.review,
    missionLog: options.missionLog,
    knowledge: options.knowledgeStore,
    board: options.board,
    liveries: options.liveries,
    relief: options.relief,
    autoReview: options.autoReviewRunner,
    featureOff: (id) => options.features?.isOn(id) === false,
    log: log.child('mcp'),
    version: () => options.info().version,
  });

  const allowedNames = new Set<string>(['127.0.0.1', 'localhost', '::1']);
  for (const entry of options.allowedHosts) {
    const listed = listedHost(entry);
    if (listed !== '') allowedNames.add(listed);
  }
  if (!WILDCARD_HOSTS.includes(options.host)) allowedNames.add(listedHost(options.host));

  const staticRoot = options.staticDir === null ? null : resolvePath(options.staticDir);
  const clients = new Set<Client>();
  const servers: Server[] = [];
  let pingTimer: NodeJS.Timeout | null = null;
  let started: Promise<{ host: string; port: number }> | null = null;
  let closing: Promise<void> | null = null;

  /* ---------------------------------------------------------------- checks of contract 3.2 */

  const tokenMatches = (candidate: string): boolean => timingSafeEqual(sha256(candidate), tokenDigest);

  /** Requests that came in on the local socket. */
  const viaSocket = new WeakSet<IncomingMessage>();
  const tcpToken = options.localSocket === undefined;

  const restAuthorized = (req: IncomingMessage): boolean => {
    if (viaSocket.has(req)) return true;
    if (!tcpToken) return false;
    const token = bearerToken(req.headers.authorization);
    return token !== null && tokenMatches(token);
  };

  const wsAuthorized = (req: IncomingMessage): boolean => {
    if (viaSocket.has(req)) return true;
    if (!tcpToken) return false;
    const offered = req.headers['sec-websocket-protocol'];
    if (typeof offered !== 'string') return false;
    for (const entry of offered.split(',')) {
      const protocol = entry.trim();
      if (protocol.startsWith(WS_TOKEN_PROTOCOL_PREFIX)) return tokenMatches(protocol.slice(WS_TOKEN_PROTOCOL_PREFIX.length));
    }
    return false;
  };

  const hostAllowed = (hostHeader: string | undefined): boolean => {
    const name = hostHeader === undefined ? null : hostName(hostHeader);
    return name !== null && allowedNames.has(name);
  };

  /** Browser routes need an Origin that is this very server; hooks, MCP, uplinks and docks never get one from their senders, so any Origin is a web page. */
  const originAllowed = (req: IncomingMessage, kind: RouteKind): boolean => {
    const origin = req.headers.origin;
    if (origin === undefined) return true;
    if (kind === 'hook' || kind === 'mcp' || kind === 'egress' || kind === 'uplink' || kind === 'dock') return false;
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return false;
    }
    const host = req.headers.host ?? '';
    return url.host.toLowerCase() === host.toLowerCase() && hostAllowed(url.host);
  };

  /* ---------------------------------------------------------------- REST */

  function broadcast(event: HubEvent): void {
    if (clients.size === 0) return;
    try {
      const text = JSON.stringify(event);
      for (const client of clients) sendRaw(client, text, false);
    } catch (e) {
      log.error('broadcast failed', e);
    }
  }

  const snapshot = (): StateSnapshot => ({
    agents: hub.views(),
    activity: hub.activity(),
    info: options.info(),
    poll: hub.poll(),
    governor: hub.governor(),
    propellant: options.propellant?.view() ?? NO_PROPELLANT,
    schedules: options.schedules?.list() ?? [],
    uplinks: options.uplinks?.list() ?? [],
    tasks: options.tasks?.list() ?? [],
    missions: options.missions?.list() ?? [],
    ...(options.room === undefined ? {} : { room: options.room.view() }),
    ...(options.tabName === undefined ? {} : { tabName: options.tabName.view() }),
    ...(options.pageMode === undefined ? {} : { pageMode: options.pageMode.view() }),
    downlink: options.downlink?.view() ?? { unread: 0, items: [] },
    livery: options.liveries?.view(),
    docking: options.docking?.view(),
    relief: options.relief?.view(),
    features: options.features?.view(),
    rollout: options.rollout?.view(),
    engineUpdates: options.engineUpdates?.view(),
  });

  const sendHubError = (res: ServerResponse, e: unknown): void => {
    const info = hubErrorInfo(e);
    if (info) {
      sendApiError(res, ERROR_STATUS[info.code], info.message, info.code, info.field, info.code === 'rate_limited' ? { 'Retry-After': String(info.retryAfter ?? 60) } : {}, {
        ...(info.retryAfter === undefined ? {} : { retryAfter: info.retryAfter }),
        ...(info.diagnostics === undefined ? {} : { diagnostics: info.diagnostics }),
      });
      return;
    }
    log.error('request failed', e);
    sendApiError(res, 500, 'internal error', 'internal');
  };

  const hasBody = (req: IncomingMessage): boolean =>
    req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length'] ?? 0) > 0;

  const isJsonRequest = (req: IncomingMessage): boolean =>
    (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() === 'application/json';

  /** The JSON object in the body, or null after the error answer went out. */
  const jsonObject = async (req: IncomingMessage, res: ServerResponse, limit = MAX_REST_BODY_BYTES): Promise<Record<string, unknown> | null> => {
    const body = await readBody(req, limit);
    if (!body.ok) {
      if (body.reason === 'too_large') sendApiError(res, 413, 'request body too large', 'too_large');
      else res.destroy();
      return null;
    }
    let value: unknown = null;
    try {
      value = JSON.parse(body.body.toString('utf8'));
    } catch {
      // answered below, like a body that parses to something else than an object
    }
    if (!isRecord(value)) {
      sendApiError(res, 400, 'request body must be a JSON object', 'bad_request');
      return null;
    }
    return value;
  };

  const agentName = (res: ServerResponse, raw: string | undefined): string | null => {
    if (raw !== undefined && nameRe.test(raw)) return raw;
    sendNotFound(res, 'unknown agent');
    return null;
  };

  /** /api/agents/<name>/files, file and git: Hangar and Recorder. The query is read here; the checks of the path are theirs. */
  const matchWorkspace = (s: string[]): ApiRoute | null => {
    const { hangar, recorder } = options;
    const query = (req: IncomingMessage): URLSearchParams => new URL(req.url ?? '/', 'http://localhost').searchParams;
    const run = (res: ServerResponse, work: (name: string) => Promise<unknown>): Promise<void> | void => {
      const name = agentName(res, s[2]);
      if (name !== null) return work(name).then((answer) => sendJson(res, 200, answer));
    };
    if (hangar && s.length === 4 && s[3] === 'files') {
      return { allow: ['GET'], run: (req, res) => run(res, (name) => hangar.list(name, query(req).get('path') ?? '')) };
    }
    if (hangar && s.length === 4 && s[3] === 'file') {
      return {
        allow: ['GET', 'PUT', 'POST'],
        run: async (req, res) => {
          if (req.method === 'GET') return run(res, (name) => hangar.read(name, query(req).get('path') ?? ''));
          const body = await jsonObject(req, res, HANGAR_BODY_MAX_BYTES);
          if (body) await run(res, (name) => (req.method === 'PUT' ? hangar.save(name, body) : hangar.create(name, body)));
        },
      };
    }
    const review = options.review;
    if (review && s[3] === 'review' && s.length >= 4 && s.length <= 6) {
      const director = { kind: 'user' } as const;
      if (s.length === 4) return { allow: ['GET'], run: (_req, res) => run(res, (name) => review.view(name)) };
      if (s[4] === 'notes' && s.length === 5) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const name = agentName(res, s[2]);
            if (name === null) return;
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await review.addNote(director, name, body));
          },
        };
      }
      if (s[4] === 'notes' && s.length === 6) {
        return {
          allow: ['PATCH', 'DELETE'],
          run: async (req, res) => {
            const name = agentName(res, s[2]);
            if (name === null) return;
            if (req.method === 'DELETE') {
              await review.remove(name, s[5] ?? '');
              res.writeHead(204);
              res.end();
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await review.update(name, s[5] ?? '', body));
          },
        };
      }
      if (s.length === 5 && (s[4] === 'verdict' || s[4] === 'ask')) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const name = agentName(res, s[2]);
            if (name === null) return;
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await (s[4] === 'verdict' ? review.verdict(name, body) : review.ask(name, body)));
          },
        };
      }
      return null;
    }
    if (recorder && s[3] === 'git' && s.length === 4) return { allow: ['GET'], run: (_req, res) => run(res, (name) => recorder.status(name)) };
    if (recorder && s[3] === 'git' && s.length === 5 && s[4] === 'log') return { allow: ['GET'], run: (_req, res) => run(res, (name) => recorder.log(name)) };
    if (recorder && s[3] === 'git' && s.length === 5 && s[4] === 'diff') {
      return { allow: ['GET'], run: (req, res) => run(res, (name) => recorder.diff(name, query(req).get('path') ?? '', query(req).get('staged') === '1')) };
    }
    if (recorder && s[3] === 'git' && s.length === 5 && s[4] === 'commit') {
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) await run(res, (name) => recorder.commit(name, body));
        },
      };
    }
    return null;
  };

  const matchApi = (s: string[]): ApiRoute | null => {
    if (s.length === 2 && s[1] === 'state') {
      return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, snapshot()) };
    }
    if (s.length === 3 && s[1] === 'cleanroom' && s[2] === 'flavors') {
      const flavors = options.cleanRoomFlavors;
      if (!flavors) return null;
      return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, await flavors()) };
    }
    if (s.length === 2 && s[1] === 'engines') {
      const engines = options.engines;
      if (!engines) return null;
      return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, await engines()) };
    }
    // GET /api/engines/<provider>/models[?refresh=1]: the models of one engine with a model field (Model lists)
    if (s.length === 4 && s[1] === 'engines' && s[3] === 'models') {
      const lists = options.engineModels;
      if (!lists) return null;
      const provider = s[2] ?? '';
      return {
        allow: ['GET'],
        run: async (req, res) => {
          if (!(PROVIDERS as readonly string[]).includes(provider) || PROVIDER_INFO[provider as Provider].model === null) return sendApiError(res, 404, `no engine with a model field is called "${provider}"`, 'not_found', 'provider');
          const refresh = new URL(req.url ?? '/', 'http://localhost').searchParams.get('refresh') === '1';
          sendJson(res, 200, await lists(provider as Provider, refresh));
        },
      };
    }
    // Engine updates (docs/engine-updates-spec.md): install a newer release, go back to the image's copy, or let them update by themselves
    if (s[1] === 'engines' && ((s.length === 4 && (s[3] === 'update' || s[3] === 'image')) || (s.length === 3 && s[2] === 'auto'))) {
      const engine = s[2] ?? '';
      const what = s[3] ?? 'auto';
      return {
        allow: [what === 'auto' ? 'PUT' : 'POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (!body) return;
          const updates = options.engineUpdates;
          if (!updates) return sendApiError(res, 409, 'engine updates are not available here', 'conflict');
          try {
            if (what === 'auto') sendJson(res, 200, await updates.setAuto(body.enabled));
            else if (what === 'image') sendJson(res, 200, await updates.useImage(engine));
            else sendJson(res, 202, updates.update(engine, body.version));
          } catch (error) {
            if (error instanceof UpdateError) sendApiError(res, error.code === 'bad_request' ? 400 : 409, error.message, error.code);
            else throw error;
          }
        },
      };
    }
    if (s.length === 2 && s[1] === 'agents') {
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (!body) return;
          const parsed = parseHire(body);
          if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
          else sendJson(res, 201, await hub.hire(parsed.value));
        },
      };
    }
    if (s.length === 2 && s[1] === 'messages') {
      return {
        allow: ['POST'],
        run: async (req, res) => {
          // a long text (shared/longtext.ts) is up to a million characters: more room than any other form
          const body = await jsonObject(req, res, MAX_MESSAGE_BODY_BYTES);
          if (!body) return;
          const parsed = parseUserMessage(body);
          if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
          // the proxy says (and only over the local socket, which only the supervisor reaches) that a signed-in browser made this request
          else if (viaSocket.has(req) && req.headers['x-gonogo-director'] === 'web') sendJson(res, 201, hub.sendFromDirector(parsed.value, 'web'));
          else sendJson(res, 201, hub.sendFromUser(parsed.value));
        },
      };
    }
    // one message with its whole body: the state and the frames carry it cut
    if (s.length === 3 && s[1] === 'messages') {
      return {
        allow: ['GET'],
        run: (_req, res) => {
          const record = hub.message(s[2] ?? '');
          if (record === undefined) sendNotFound(res, 'unknown message');
          else sendJson(res, 200, record);
        },
      };
    }
    // CHECK NOW: the version check, now instead of in a day (room main: the other rooms run no check and answer that it is off)
    if (s.length === 3 && s[1] === 'rollout' && s[2] === 'check') {
      return {
        allow: ['POST'],
        run: async (_req, res) => {
          const rollout = options.rollout;
          if (rollout?.checkNow === undefined || !rollout.view().enabled) return sendApiError(res, 409, 'the update check is off here (GONOGO_UPDATE_CHECK, or this is not room main)', 'conflict');
          const { view, waitS } = await rollout.checkNow();
          sendJson(res, 200, waitS === null ? { rollout: view } : { rollout: view, waitS });
        },
      };
    }
    if (s.length === 3 && s[1] === 'update' && s[2] === 'undo') {
      return {
        allow: ['POST'],
        run: async (_req, res) => {
          if (!options.undoUpdate) return sendApiError(res, 409, 'undo is not available here', 'conflict');
          try {
            sendJson(res, 202, await options.undoUpdate());
          } catch (error) {
            if (error instanceof UpdateError) sendApiError(res, 409, error.message, error.code);
            else throw error;
          }
        },
      };
    }
    if (s.length === 2 && s[1] === 'update') {
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (!body) return;
          if (!options.update) return sendApiError(res, 409, 'update from the page is not available here', 'conflict');
          try {
            sendJson(res, 202, await options.update(body.version, body.unverified === true ? { unverified: true } : {}));
          } catch (error) {
            if (error instanceof UpdateError) sendApiError(res, error.code === 'bad_request' ? 400 : 409, error.message, error.code, error.code === 'bad_request' ? 'version' : undefined);
            else throw error;
          }
        },
      };
    }
    if (s.length === 2 && s[1] === 'reload') {
      return {
        allow: ['POST'],
        run: (_req, res) => {
          const answer = options.reload?.() ?? { ok: false as const, reason: 'reload is not available here' };
          if (answer.ok) sendJson(res, 202, { ok: true, note: answer.note });
          else sendApiError(res, 409, answer.reason, 'conflict');
        },
      };
    }
    if (s.length === 2 && s[1] === 'governor') {
      return {
        allow: ['PUT'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (!body) return;
          const parsed = parseGovernor(body);
          if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
          else {
            const view = hub.setGovernor(parsed.value);
            // the Max Q control and the runtime settings are one value: a restart keeps what was set here
            try {
              options.settings?.store.set('maxWorking', 'room', parsed.value.limit === null ? '' : String(parsed.value.limit));
            } catch (error) {
              log.warn('could not keep Max Q in the room settings', error);
            }
            sendJson(res, 200, view);
          }
        },
      };
    }
    if (s.length === 2 && s[1] === 'cost') {
      // what the ledger says, priced: room, agents and days with the kinds of token apart. An estimate, never a bill (docs/features/cost.md)
      return {
        allow: ['GET'],
        run: (req, res) => {
          const propellant = options.propellant;
          if (!propellant?.report) return sendNotFound(res);
          const asked = new URL(req.url ?? '/', 'http://x').searchParams.get('days');
          const days = asked === null ? 14 : Number(asked);
          if (!Number.isInteger(days) || days < 1 || days > 31) return sendApiError(res, 400, 'days is a whole number from 1 to 31', 'bad_request', 'days');
          sendJson(res, 200, propellant.report(days), { 'Cache-Control': 'no-store' });
        },
      };
    }
    if (s.length === 2 && s[1] === 'propellant') {
      return {
        allow: ['PUT'],
        run: async (req, res) => {
          const propellant = options.propellant;
          if (!propellant) {
            sendNotFound(res);
            return;
          }
          const body = await jsonObject(req, res);
          if (!body) return;
          const parsed = parsePropellantRequest(body);
          if (!parsed.ok) {
            sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
            return;
          }
          const { budget, ...limits } = parsed.value;
          let view = propellant.view();
          if (budget === undefined || Object.keys(limits).length > 0) view = await propellant.setLimits(limits);
          if (budget !== undefined) {
            view = await propellant.setBudget(budget);
            options.spendChanged?.();
          }
          broadcast({ t: 'propellant', propellant: view });
          sendJson(res, 200, view);
        },
      };
    }
    if (s[1] === 'triggers' && s.length === 2) {
      const triggers = options.triggers;
      if (!triggers) return null;
      return {
        allow: ['GET'],
        run: async (req, res) => {
          const q = new URL(req.url ?? '/', 'http://localhost').searchParams;
          const kind = q.get('kind');
          const source = q.get('source');
          const outcome = q.get('outcome');
          const limit = q.get('limit');
          if (kind !== null && !(TRIGGER_KINDS as readonly string[]).includes(kind)) return sendApiError(res, 400, `kind is one of ${TRIGGER_KINDS.join(', ')}`, 'bad_request', 'kind');
          if (source !== null && !/^[A-Za-z0-9_.:@-]{1,40}$/.test(source)) return sendApiError(res, 400, 'source is the id of a webhook, a schedule or a linked server', 'bad_request', 'source');
          if (outcome !== null && !/^[A-Za-z0-9_]{1,20}$/.test(outcome)) return sendApiError(res, 400, 'outcome is one word', 'bad_request', 'outcome');
          if (limit !== null && !(/^\d{1,3}$/.test(limit) && Number(limit) >= 1 && Number(limit) <= 500)) return sendApiError(res, 400, 'limit is a number from 1 to 500', 'bad_request', 'limit');
          sendJson(res, 200, { triggers: await triggers.list({ ...(kind === null ? {} : { kind: kind as (typeof TRIGGER_KINDS)[number] }), ...(source === null ? {} : { source }), ...(outcome === null ? {} : { outcome }), ...(limit === null ? {} : { limit: Number(limit) }) }) });
        },
      };
    }
    if (s[1] === 'prices' && s.length <= 3) {
      const prices = options.prices;
      if (!prices) return null;
      if (s.length === 2) {
        return {
          allow: ['GET', 'PUT'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, prices.view());
              return;
            }
            const body = await jsonObject(req, res);
            if (!body) return;
            const parsed = parsePricesRequest(body);
            if (!parsed.ok) {
              sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
              return;
            }
            const view = await prices.replace(parsed.models, typeof body.currency === 'string' ? body.currency : undefined);
            // a price changed: the whole history is priced again
            options.spendChanged?.();
            if (options.propellant) broadcast({ t: 'propellant', propellant: options.propellant.view() });
            sendJson(res, 200, view);
          },
        };
      }
      return {
        allow: ['DELETE'],
        run: async (_req, res) => {
          const prefix = s[2] ?? '';
          if (!new RegExp(PRICE_PREFIX_PATTERN).test(prefix)) {
            sendApiError(res, 400, 'invalid prefix', 'bad_request', 'prefix');
            return;
          }
          if (!(await prices.remove(prefix))) {
            sendApiError(res, 404, `no price of your own for "${prefix}"`, 'not_found');
            return;
          }
          options.spendChanged?.();
          if (options.propellant) broadcast({ t: 'propellant', propellant: options.propellant.view() });
          sendJson(res, 200, prices.view());
        },
      };
    }
    if (s[1] === 'schedules' && s.length <= 4) {
      const schedules = options.schedules;
      if (!schedules) return null;
      if (s.length === 2) {
        return {
          allow: ['GET', 'POST'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, schedules.list());
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await schedules.create(body));
          },
        };
      }
      const id = s[2] ?? '';
      if (s.length === 3) {
        return {
          allow: ['PATCH', 'DELETE'],
          run: async (req, res) => {
            if (req.method === 'DELETE') {
              await schedules.remove(id);
              res.writeHead(204);
              res.end();
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await schedules.update(id, body));
          },
        };
      }
      if (s[3] === 'run') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await schedules.run(id)) };
      return null;
    }
    if (s[1] === 'uplinks' && s.length <= 4) {
      const uplinks = options.uplinks;
      if (!uplinks) return null;
      if (s.length === 2) {
        return {
          allow: ['GET', 'POST'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, uplinks.list());
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await uplinks.create(body));
          },
        };
      }
      const id = s[2] ?? '';
      if (s.length === 3) {
        return {
          allow: ['PATCH', 'DELETE'],
          run: async (req, res) => {
            if (req.method === 'DELETE') {
              await uplinks.remove(id);
              res.writeHead(204);
              res.end();
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await uplinks.update(id, body));
          },
        };
      }
      if (s[3] === 'rotate') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await uplinks.rotate(id)) };
      if (s[3] === 'test') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await uplinks.test(id)) };
      return null;
    }
    // Docking 2, S5: what the Director marked shareable for docked stations (his own login): GET lists, PUT sets one entry or claim for exactly the docks named
    if (s[1] === 'dock-shares' && s.length === 2) {
      const docking = options.docking;
      if (!docking) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
          if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "what is shared with a linked server is seen and set from your own login", 'forbidden');
          if (req.method === 'GET') return sendJson(res, 200, { shares: docking.shares() });
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await docking.setShare(body.kind, body.id, body.docks));
        },
      };
    }
    // Docking 2: hand-offs that wait for the Director, with the whole text that would leave; his answer is go or no, and `always` sets that station to allow
    if (s[1] === 'handoff-requests' && (s.length === 2 || (s.length === 4 && s[3] === 'answer'))) {
      const docking = options.docking;
      if (!docking) return null;
      return {
        allow: s.length === 2 ? ['GET'] : ['POST'],
        run: async (req, res) => {
          const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
          if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "what FLIGHT wants to send is shown to your own login", 'forbidden');
          if (s.length === 2) return sendJson(res, 200, { requests: docking.asks() });
          const body = await jsonObject(req, res);
          if (!body) return;
          if (typeof body.go !== 'boolean') return sendApiError(res, 400, 'go is true or false', 'bad_request', 'go');
          sendJson(res, 200, await docking.answerAsk(s[2] ?? '', body.go, body.always === true));
        },
      };
    }
    // Docking 2: the links of this station (counts, states and cleaned titles) and the trail of one
    if (s[1] === 'links' && s.length <= 4) {
      const docking = options.docking;
      if (!docking) return null;
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, { links: docking.linkViews() }) };
      const id = s[2] ?? '';
      // return, recall, accept: the Director's own decisions (his login), each on one link
      if (s.length === 4 && ['return', 'recall', 'accept'].includes(s[3] ?? '')) {
        const action = s[3] as 'return' | 'recall' | 'accept';
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "a task is given back, recalled or accepted from your own login", 'forbidden');
            const body = await jsonObject(req, res);
            if (!body) return;
            const view = action === 'accept' ? await docking.acceptDelivery(id) : action === 'return' ? await docking.returnTask(id, body.reason) : await docking.recallTask(id, body.reason);
            sendJson(res, 200, { link: view });
          },
        };
      }
      return {
        allow: ['GET'],
        run: (_req, res) => {
          const trail = docking.linkTrail(id);
          if (trail === null) return sendApiError(res, 404, 'unknown link', 'not_found');
          sendJson(res, 200, { trail });
        },
      };
    }
    if (s[1] === 'docking' && s.length <= 4) {
      const docking = options.docking;
      if (!docking) return null;
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, docking.view()) };
      const id = s[2] ?? '';
      // what left for a station, as it left: the Director's own login only (a key or a terminal login is told nothing)
      if (s.length === 3 && id === 'outbound') {
        return {
          allow: ['GET'],
          run: (req, res) => {
            const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "what left for a linked server is shown to your own login", 'forbidden');
            const dock = new URL(req.url ?? '/', 'http://x').searchParams.get('dock') ?? '';
            sendJson(res, 200, { dock, entries: /^[0-9a-f]{32}$/.test(dock) ? docking.outbound(dock) : [] });
          },
        };
      }
      // the layout of the network goes to the Director's own login (or this machine's socket): a key, a terminal and anything else is told nothing
      if (s.length === 3 && id === 'addresses') {
        return {
          allow: ['GET'],
          run: (req, res) => {
            const actor = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            const hints = docking.hints();
            sendJson(res, 200, actor === 'session' || actor === 'socket' ? hints : { addresses: [], container: hints.container });
          },
        };
      }
      if (s.length === 3 && (id === 'code' || id === 'pair')) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, id === 'code' ? docking.createCode(body) : await docking.pair(body));
          },
        };
      }
      // the Director asks a docked station's shared knowledge himself
      if (s.length === 4 && s[3] === 'knowledge') {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "a request for another server's knowledge is made from your own login", 'forbidden');
            const body = await jsonObject(req, res);
            if (!body) return;
            const dockName = docking.view().docks.find((d) => d.id === id)?.name;
            sendJson(res, 200, await docking.askKnowledge(dockName, body.query));
          },
        };
      }
      // what a station may do (send without asking, take tasks, accept at once): read by the Director's login, set with it
      if (s.length === 4 && s[3] === 'rules') {
        return {
          allow: ['GET', 'PATCH'],
          run: async (req, res) => {
            const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "what a linked server may do is set from your own login", 'forbidden');
            if (req.method === 'GET') return sendJson(res, 200, { rules: docking.rules(id) });
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, { rules: docking.setRules(id, body) });
          },
        };
      }
      if (s.length === 3) {
        return {
          allow: ['DELETE', 'PATCH'],
          run: async (req, res) => {
            if (req.method === 'DELETE') return sendJson(res, 200, await docking.undock(id));
            // the address a dock is called at: the Director's own login, like pairing
            const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
            if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "the address of a linked server is changed from your own login", 'forbidden');
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await docking.setAddress(id, body));
          },
        };
      }
      if (s[3] !== 'handoff') return null;
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, typeof body.mission === 'string' ? { link: await docking.handOffMission(id, body) } : await docking.handOff(id, body));
        },
      };
    }
    if (s[1] === 'tasks' && s.length <= 3) {
      const tasks = options.tasks;
      if (!tasks) return null;
      const director = { kind: 'user' } as const;
      if (s.length === 2) {
        return {
          allow: ['GET', 'POST'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, tasks.list());
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await tasks.create(director, body));
          },
        };
      }
      const id = s[2] ?? '';
      return {
        allow: ['PATCH', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'DELETE') {
            await tasks.remove(id);
            res.writeHead(204);
            res.end();
            return;
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await tasks.update(director, id, body));
        },
      };
    }
    if (s[1] === 'tab-name' && s.length === 2) {
      const tabName = options.tabName;
      if (!tabName) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, tabName.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await tabName.set(body.name));
        },
      };
    }
    if (s[1] === 'page-mode' && s.length === 2) {
      const pageMode = options.pageMode;
      if (!pageMode) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, pageMode.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await pageMode.set(body.mode));
        },
      };
    }
    if (s[1] === 'room' && s.length === 2) {
      const room = options.room;
      if (!room) return null;
      return {
        allow: ['GET', 'PUT', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, room.view());
          if (req.method === 'DELETE') {
            const part = new URL(req.url ?? '/', 'http://localhost').searchParams.get('part');
            if (part !== null && part !== 'all' && part !== 'desks') return sendApiError(res, 400, 'part must be all or desks', 'bad_request', 'part');
            const rev = Number(new URL(req.url ?? '/', 'http://localhost').searchParams.get('rev'));
            if (!Number.isSafeInteger(rev) || rev < 0 || new URL(req.url ?? '/', 'http://localhost').searchParams.get('rev') === null) return sendApiError(res, 400, 'rev must be the revision the room was seen at', 'bad_request', 'rev');
            return sendJson(res, 200, await room.reset(part === 'desks' ? 'desks' : 'all', rev));
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await room.save(body));
        },
      };
    }
    // the closing checklist of one mission: the Director's routes (an agent token never reaches these); each answers the whole mission
    if (s[1] === 'missions' && s[3] === 'ritual' && s.length <= 5) {
      const missions = options.missions;
      if (!missions) return null;
      const director = { kind: 'user' } as const;
      const id = s[2] ?? '';
      if (s.length === 4) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body === null) return;
            if (Object.keys(body).some((k) => k !== 'text')) return sendApiError(res, 400, 'only text is accepted', 'bad_request', 'text');
            sendJson(res, 200, await missions.update(director, id, { ritual: { add: body.text } }));
          },
        };
      }
      const raw = s[4] ?? '';
      return {
        allow: ['PATCH', 'DELETE'],
        run: async (req, res) => {
          if (!/^\d{1,2}$/.test(raw)) return sendApiError(res, 404, 'this mission has no closing item with that number', 'not_found', 'index');
          const index = Number(raw);
          if (req.method === 'DELETE') return sendJson(res, 200, await missions.update(director, id, { ritual: { remove: index } }));
          const body = await jsonObject(req, res);
          if (body === null) return;
          if (Object.keys(body).some((k) => k !== 'done' && k !== 'text')) return sendApiError(res, 400, 'only done and text are accepted', 'bad_request', 'ritual');
          sendJson(res, 200, await missions.update(director, id, { ritual: { index, ...(body.done === undefined ? {} : { done: body.done }), ...(body.text === undefined ? {} : { text: body.text }) } }));
        },
      };
    }
    // the template of the room's closing checklist (`<home>/ritual.md`): read by any session, written with step-up
    if (s.length === 2 && s[1] === 'ritual-template') {
      const template = options.ritualTemplate;
      if (!template) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, await template.view());
          const body = await jsonObject(req, res);
          if (body === null) return;
          if (Object.keys(body).some((k) => k !== 'text')) return sendApiError(res, 400, 'only text is accepted', 'bad_request', 'text');
          sendJson(res, 200, await template.set(body.text));
        },
      };
    }
    if (s[1] === 'missions' && s.length <= 3) {
      const missions = options.missions;
      if (!missions) return null;
      const director = { kind: 'user' } as const;
      if (s.length === 2) {
        return {
          allow: ['GET', 'POST'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, missions.list());
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await missions.create(director, body));
          },
        };
      }
      const id = s[2] ?? '';
      return {
        allow: ['PATCH', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'DELETE') {
            const unlink = new URL(req.url ?? '/', 'http://localhost').searchParams.get('unlink') === '1';
            await missions.remove(id, unlink);
            res.writeHead(204);
            res.end();
            return;
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await missions.update(director, id, body));
        },
      };
    }
    // POST /api/log/:id/recheck: the Director's RECHECK (an agent's tool has no such call)
    if (s[1] === 'log' && s.length === 4 && s[3] === 'recheck' && options.missionLog) {
      const missionLog = options.missionLog;
      return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await missionLog.recheck(s[2] ?? '')) };
    }
    const semantic = options.semantic;
    // Search by meaning: GET the status, PUT the endpoint (behind a step-up, scope full), POST test
    if (semantic && s[1] === 'semantic' && s.length <= 3) {
      if (s.length === 2) {
        return {
          allow: ['GET', 'PUT'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              sendJson(res, 200, semantic.status());
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await semantic.setConfig(body));
          },
        };
      }
      if (s[2] === 'test') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await semantic.test()) };
    }
    // the managed Ollama: POST {action: start|stop} (behind a step-up), GET the last lines it wrote
    if (semantic && s[1] === 'semantic' && s[2] === 'managed' && s.length <= 4) {
      if (s.length === 3) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await semantic.managedAction(body.action));
          },
        };
      }
      if (s[3] === 'logs') return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, { lines: semantic.managedLogs() }) };
    }
    const knowledge = options.knowledgeStore;
    // the Director's Knowledge routes (docs/knowledge-spec.md 0b.4): a write answers the whole repository as it is now
    if (knowledge && s[1] === 'knowledge') {
      /** The JSON object of a request that may have none. */
      const optionalBody = async (req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | null> => (hasBody(req) ? jsonObject(req, res) : {});
      const post = (run: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => ({ allow: ['POST'], run });
      const repoId = s[2] ?? '';
      if (s.length === 2) return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, await knowledge.view(await (options.knowledgeAgents?.() ?? Promise.resolve({})))) };
      if (s.length === 3 && repoId === 'bind') {
        return post(async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await knowledge.bind({ repoId: body.repoId, path: body.path, action: body.action }));
        });
      }
      if (s.length === 4 && s[3] === 'recheck') return post(async (_req, res) => sendJson(res, 200, await knowledge.recheck(repoId)));
      if (s.length === 4 && s[3] === 'claims') {
        return post(async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 201, await knowledge.addClaim(repoId, { statement: body.statement, anchors: body.anchors }));
        });
      }
      if (s.length === 4 && s[3] === 'move') {
        return post(async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await knowledge.move(repoId, { from: body.from, action: body.action }));
        });
      }
      if (s.length === 5 && s[3] === 'claims') {
        const claimId = s[4] ?? '';
        return {
          allow: ['PUT', 'DELETE'],
          run: async (req, res) => {
            if (req.method === 'DELETE') {
              sendJson(res, 200, await knowledge.deleteClaim(repoId, claimId));
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await knowledge.updateClaim(repoId, claimId, { statement: body.statement, anchors: body.anchors, state: body.state }));
          },
        };
      }
      if (s.length === 6 && s[3] === 'proposals' && (s[5] === 'trial' || s[5] === 'accept' || s[5] === 'reject')) {
        const pid = s[4] ?? '';
        const what = s[5];
        return post(async (req, res) => {
          const body = await optionalBody(req, res);
          if (body === null) return;
          sendJson(res, 200, what === 'trial' ? await knowledge.trial(repoId, pid) : what === 'accept' ? await knowledge.accept(repoId, pid) : await knowledge.reject(repoId, pid, { reason: body.reason }));
        });
      }
    }
    // POST /api/log/:id/promote: the claim made from an entry's anchors
    if (knowledge && options.missionLog && s[1] === 'log' && s.length === 4 && s[3] === 'promote') {
      const missionLog = options.missionLog;
      return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await knowledge.promote(missionLog.get(s[2] ?? ''))) };
    }
    if (s[1] === 'log' && s.length <= 3) {
      const missionLog = options.missionLog;
      if (!missionLog) return null;
      if (s.length === 2) {
        return {
          allow: ['GET', 'POST'],
          run: async (req, res) => {
            if (req.method === 'GET') {
              const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
              const q = params.get('q') ?? '';
              // the page asks for words alone while a key is typed (`meaning=0`): only a settled query is sent to the embedding endpoint
              sendJson(res, 200, params.get('meaning') === '0' ? missionLog.search(q) : await missionLog.searchMeaning(q, undefined, 'user'));
              return;
            }
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await missionLog.create('user', body));
          },
        };
      }
      const id = s[2] ?? '';
      if (id === 'chart') return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, missionLog.chart()) };
      return {
        allow: ['GET', 'PUT', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'GET') {
            await missionLog.verify(id);
            sendJson(res, 200, missionLog.get(id));
            return;
          }
          if (req.method === 'DELETE') {
            await missionLog.remove(id);
            res.writeHead(204);
            res.end();
            return;
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await missionLog.update(id, body, null));
        },
      };
    }
    if (s[1] === 'board' && s.length === 2) {
      const board = options.board;
      if (!board) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') {
            sendJson(res, 200, board.get());
            return;
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await board.write('user', body));
        },
      };
    }
    if (s[1] === 'black-box' && s.length === 2) {
      const blackBox = options.blackBox;
      if (!blackBox) return null;
      return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, blackBox.view()) };
    }
    if (s[1] === 'liveries' || s[1] === 'livery') {
      const liveries = options.liveries;
      if (!liveries) return null;
      if (s.length === 2 && s[1] === 'liveries') return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, liveries.view()) };
      if (s.length === 2) {
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await liveries.select(body));
          },
        };
      }
      if (s.length !== 3 || s[1] !== 'liveries') return null;
      if (s[2] === 'design') {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, liveries.design(body));
          },
        };
      }
      return { allow: ['DELETE'], run: async (_req, res) => sendJson(res, 200, await liveries.remove(s[2] ?? '')) };
    }
    if (s[1] === 'models' && s.length <= 4) {
      const models = options.models;
      if (!models) return null;
      /** A change goes to every page and terminal as a frame, so their chips follow. */
      const changed = async (run: Promise<Extract<HubEvent, { t: 'models' }>['models']>): Promise<Extract<HubEvent, { t: 'models' }>['models']> => {
        const view = await run;
        broadcast({ t: 'models', models: view });
        return view;
      };
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, models.view()) };
      // PUT /api/models/engine and /api/models/effort: the room's default engine, and its default effort for Claude Code
      if (s.length === 3 && (s[2] === 'engine' || s[2] === 'effort')) {
        const key = s[2];
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await changed(key === 'engine' ? models.setEngine(body.engine) : models.setEffort(body.effort)));
          },
        };
      }
      // PUT /api/models/sandbox: the room's default Clean Room flavor ({ sandbox }) and engine ({ engine }), either or both; a flavor whose runtime the engine does not list, and an engine whose program does not answer, are refused
      if (s.length === 3 && s[2] === 'sandbox') {
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (!body) return;
            const flavor = body.sandbox;
            const engine = body.engine;
            const hasEngine = 'engine' in body;
            const hasFlavor = 'sandbox' in body || !hasEngine;
            const isEngine = typeof engine === 'string' && (CLEAN_ROOM_ENGINES as readonly string[]).includes(engine);
            const isFlavor = typeof flavor === 'string' && (CLEAN_ROOM_FLAVORS as readonly string[]).includes(flavor);
            // a bad value answers with its own field before anything is saved
            if (hasEngine && !isEngine && engine !== null) return sendJson(res, 200, await changed(models.setSandboxEngine(engine)));
            if (hasFlavor && !isFlavor && flavor !== null && flavor !== undefined) return sendJson(res, 200, await changed(models.setSandbox(flavor)));
            const target: CleanRoomEngine = isEngine ? (engine as CleanRoomEngine) : hasEngine ? 'docker' : (models.sandboxEngine() ?? 'docker');
            if (target === 'sbx' && isFlavor && flavor !== 'microvm') return sendApiError(res, 400, 'Docker Sandboxes (sbx) are always a microVM: the sandbox type of the room can only be microvm with them', 'bad_request', 'sandbox');
            // an engine alone keeps the room's type: that type needs a runtime on the new engine too
            const checked = isFlavor ? (flavor as CleanRoomFlavor) : hasFlavor ? undefined : models.sandbox();
            const checkFlavor = checked !== undefined && checked !== 'docker' && target !== 'sbx';
            const probe = options.cleanRoomFlavors;
            if (probe && ((isEngine && engine !== 'docker') || checkFlavor)) {
              const have = await probe(target);
              if (isEngine && engine !== 'docker' && have.engines?.[target] !== true) return sendApiError(res, 400, `${CLEAN_ROOM_ENGINE_LABELS[target]} does not answer ("${target} version" failed${target === 'sbx' ? ', or gonogo runs in a container' : ''}): not installed`, 'bad_request', 'engine');
              if (checkFlavor && !have.available[checked]) {
                const needs = `the ${checked} sandbox needs the ${CLEAN_ROOM_ENGINE_LABELS[target]} runtime ${String(CLEAN_ROOM_RUNTIMES[target][checked])}, and ${CLEAN_ROOM_ENGINE_LABELS[target]} does not list it`;
                return isFlavor ? sendApiError(res, 400, `${needs}: not installed`, 'bad_request', 'sandbox') : sendApiError(res, 400, `the room's sandbox type: ${needs}; change the type first`, 'bad_request', 'engine');
              }
            }
            if (hasEngine) await models.setSandboxEngine(engine);
            sendJson(res, 200, await changed(hasFlavor ? models.setSandbox(flavor) : Promise.resolve(models.view())));
          },
        };
      }
      // PUT /api/models/mode: the room's default permission mode; bypassPermissions needs confirmBypass: true, as a hire does
      if (s.length === 3 && s[2] === 'mode') {
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (!body) return;
            // a mode that works without asking is set from the Director's own login, never by a key or a terminal
            if (body.mode === 'auto' || body.mode === 'bypassPermissions') {
              const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
              if (actorHeader !== 'session' && actorHeader !== 'token' && actorHeader !== 'socket') return sendApiError(res, 403, "a room default that works without asking is set from your own login, not by a key or a terminal", 'forbidden');
            }
            sendJson(res, 200, await changed(models.setMode(body.mode, body.confirmBypass)));
          },
        };
      }
      // PUT /api/models/positions/<id>: the model of a position
      if (s.length === 4) {
        if (s[2] !== 'positions') return null;
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            // `provider` names the engine; none is Claude Code, as before
            if (body) sendJson(res, 200, await changed(models.setPosition(s[3] ?? '', body.model, body.provider ?? 'claude')));
          },
        };
      }
      return {
        allow: ['PUT'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          // the router has decoded the segment already: decoding again made a lone % throw (a 500)
          if (body) sendJson(res, 200, await changed(models.set(s[2] ?? '', body.model)));
        },
      };
    }
    // GET /api/payload-defaults; PUT or DELETE /api/payload-defaults/servers/<name> (body: the server); POST /api/payload-defaults/skills (body: path); DELETE /api/payload-defaults/skills/<name>
    if (s[1] === 'payload-defaults' && s.length <= 4) {
      const defaults = options.payloadDefaults;
      if (!defaults) return null;
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, defaults.view()) };
      if (s[2] === 'servers' && s.length === 4) {
        const name = s[3] ?? '';
        return {
          allow: ['PUT', 'DELETE'],
          run: async (req, res) => {
            if (req.method === 'DELETE') return sendJson(res, 200, await defaults.removeServer(name));
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await defaults.setServer(name, body));
          },
        };
      }
      if (s[2] === 'skills' && s.length === 3) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 201, await defaults.addSkill(body.path));
          },
        };
      }
      if (s[2] === 'skills' && s.length === 4) return { allow: ['DELETE'], run: async (_req, res) => sendJson(res, 200, await defaults.removeSkill(s[3] ?? '')) };
      return null;
    }
    // GET /api/room-keys; PUT /api/room-keys/<NAME> ({ value?, cleanRoom? }); DELETE /api/room-keys/<NAME>
    if (s[1] === 'room-keys' && s.length <= 3) {
      const roomKeys = options.roomKeys;
      if (!roomKeys) return null;
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, roomKeys.view()) };
      const name = s[2] ?? '';
      return {
        allow: ['PUT', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'DELETE') return sendJson(res, 200, await roomKeys.remove(name));
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await roomKeys.set(name, body));
        },
      };
    }
    // GET /api/settings; PUT /api/settings/<key> ({ scope: 'room' | 'global', value: string | null }): who asked comes from the supervisor, over the local socket only
    if (s[1] === 'settings' && s.length <= 3) {
      const cfg = options.settings;
      if (!cfg) return null;
      if (s.length === 2) return { allow: ['GET'], run: (_req, res) => sendJson(res, 200, { keys: cfg.store.view() }) };
      const key = s[2] ?? '';
      if (!isSettingKey(key)) return null;
      return {
        allow: ['PUT'],
        run: async (req, res) => {
          const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
          const actor = typeof actorHeader === 'string' && /^(session|token|socket|tui|key:[0-9a-f]{1,12})$/.test(actorHeader) ? actorHeader : 'unknown';
          if (SETTING_KEYS[key].sensitive && actor !== 'session') return sendApiError(res, 403, `${key} is changed from your own login, not by a key or a terminal`, 'forbidden');
          const body = await jsonObject(req, res);
          if (!body) return;
          const scope = body.scope;
          const value = body.value;
          if (scope !== 'room' && scope !== 'global') return sendApiError(res, 400, 'scope is room or global', 'bad_request', 'scope');
          if (value !== null && typeof value !== 'string') return sendApiError(res, 400, 'value is text, or null to reset', 'bad_request', 'value');
          try {
            const done = cfg.store.set(key, scope, value);
            // the log keeps who, what and the old and new value; a command is cut to its program and nothing after it
            const shown = (text: string | null): string => (text === null ? 'default' : key === 'agentCmd' ? commandProgram(text) : JSON.stringify(text));
            cfg.audit('config', `setting ${key} (${scope}) by ${actor}: ${shown(done.before)} -> ${shown(done.after)}`);
            cfg.apply();
            if (scope === 'global') cfg.announce();
            sendJson(res, 200, { row: done.row });
          } catch (error) {
            if (error instanceof SettingsError) return sendApiError(res, error.kind === 'conflict' ? 409 : 400, error.message, error.kind, 'value');
            throw error;
          }
        },
      };
    }
    // GET /api/project-folder; PUT /api/project-folder ({ dir: string | null }): only the Director's own login session may change it, who asked comes from the supervisor over the local socket
    if (s[1] === 'project-folder' && s.length === 3 && s[2] === 'check') {
      // a dry run of the PUT for the field of the page, before anything is saved: reveals only what the shape check and the warning say about a path
      const folder = options.projectFolder;
      if (!folder) return null;
      return {
        allow: ['GET'],
        run: (req, res) => {
          // it says whether a path exists on this computer: the Director's own (a session, or the browser token of an install with no account), not a key's to ask
          const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
          if (actorHeader !== 'session' && actorHeader !== 'token') return sendApiError(res, 403, "the folders of this computer are asked from your own login", 'forbidden');
          sendJson(res, 200, folder.store.check(new URL(req.url ?? '/', 'http://x').searchParams.get('dir') ?? ''));
        },
      };
    }
    if (s[1] === 'project-folder' && s.length === 2) {
      const folder = options.projectFolder;
      if (!folder) return null;
      const view = (): Record<string, unknown> => ({ ...folder.store.get(), boss: folder.boss() });
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, view());
          const actorHeader = viaSocket.has(req) ? req.headers['x-gonogo-actor'] : undefined;
          const actor = typeof actorHeader === 'string' && /^(session|token|socket|tui|key:[0-9a-f]{1,12})$/.test(actorHeader) ? actorHeader : 'unknown';
          // the Director: his login session, or the browser token of an install that has no account yet (the same two the Director's messages are taken from)
          if (actor !== 'session' && actor !== 'token') return sendApiError(res, 403, "the project folder is changed from your own login: agents start in it", 'forbidden');
          const body = await jsonObject(req, res);
          if (!body) return;
          if (body.dir !== null && typeof body.dir !== 'string') return sendApiError(res, 400, 'dir is the whole path of a folder, or null for the default', 'bad_request', 'dir');
          try {
            const done = folder.store.set(body.dir);
            folder.audit('config', `project folder by ${actor}: ${JSON.stringify(done.before)} -> ${JSON.stringify(done.after)}${done.warning === null ? '' : ` (${done.warning})`}`);
            folder.changed?.();
            sendJson(res, 200, { ...view(), note: 'The agents that run keep their folder; a new or restarted agent starts in this one.' });
          } catch (error) {
            if (error instanceof FolderError) return sendApiError(res, 400, error.message, 'bad_request', 'dir');
            throw error;
          }
        },
      };
    }
    if (s[1] === 'permissions' && s.length === 2) {
      const rules = options.permissions;
      if (!rules) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, rules.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await rules.set(body));
        },
      };
    }
    if (s[1] === 'relay' && s.length <= 4) {
      const relay = options.relay;
      if (!relay) return null;
      if (s.length === 2) return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, relay.view()) };
      const name = s[2] ?? '';
      if (s.length === 4) return s[3] === 'test' ? { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await relay.test(name)) } : null;
      return {
        allow: ['PUT', 'DELETE'],
        run: async (req, res) => {
          if (req.method === 'DELETE') {
            sendJson(res, 200, await relay.remove(name));
            return;
          }
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await (name === 'forward' ? relay.forward(body) : name === 'phone' ? relay.setPhone(body) : relay.set(name, body)));
        },
      };
    }
    if ((s[1] === 'hold-all' || s[1] === 'resume-all') && s.length === 2) {
      return { allow: ['POST'], run: (_req, res) => sendJson(res, 200, s[1] === 'hold-all' ? hub.holdAll() : hub.resumeAll()) };
    }
    // Telegram and several rooms (telegramroute.ts): another room of this install offers this one an update that replies to something this room sent. Only over the
    // local socket, and only with the key the supervisor gave every room.
    if (s[1] === 'telegram' && s[2] === 'route' && s.length === 3) {
      const route = options.telegramRoute;
      if (!route) return null;
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const given = req.headers[ROUTE_KEY_HEADER];
          if (!viaSocket.has(req) || !sameKey(typeof given === 'string' ? given : undefined, route.key)) return sendApiError(res, 404, 'not found', 'not_found');
          const body = await jsonObject(req, res, ROUTE_BODY_MAX_BYTES);
          if (body) sendJson(res, 200, route.take(body));
        },
      };
    }
    if (s[1] === 'global-mcp' && s.length === 2) {
      const global = options.globalMcp;
      if (!global) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, await global.view());
          const body = await jsonObject(req, res);
          if (!body) return;
          await global.store.set(body);
          sendJson(res, 200, await global.view());
        },
      };
    }
    if (s[1] === 'auto-review' && s[2] === 'jobs' && /^rv\d{1,9}$/.test(s[3] ?? '') && (s.length === 4 || (s.length === 5 && (s[4] === 'post' || s[4] === 'skip')))) {
      const runner = options.autoReviewRunner;
      const id = s[3] ?? '';
      if (!runner) return null;
      if (s.length === 4) return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, { draft: await runner.draft(id) }) };
      // a click on the page: a key may not post or skip (the comment appears under the Director's own login)
      return {
        allow: ['POST'],
        run: async (req, res) => {
          if (s[4] === 'skip') {
            await runner.end(id, 'skipped', 'skipped by you');
            return sendJson(res, 200, { ok: true });
          }
          sendJson(res, 200, { job: await runner.post(id) });
        },
      };
    }
    if (s[1] === 'auto-review' && (s.length === 2 || (s.length === 3 && s[2] === 'poll'))) {
      const review = options.autoReview;
      if (!review) return null;
      if (s.length === 3) {
        return {
          allow: ['POST'],
          run: async (_req, res) => {
            // a hand on the key cannot drain the GitHub API: one look every 30 s
            if (Date.now() - lastReviewLook < 30_000) return sendApiError(res, 429, 'looked a moment ago: wait 30 seconds', 'rate_limited');
            lastReviewLook = Date.now();
            await review.pollNow();
            sendJson(res, 200, review.view());
          },
        };
      }
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, review.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await review.set(body));
        },
      };
    }
    if (s[1] === 'egress' && s.length === 2) {
      const egress = options.egressSettings;
      if (!egress) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, egress.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await egress.set(body));
        },
      };
    }
    if (s[1] === 'coauthor' && s.length === 2) {
      const coauthor = options.coauthor;
      if (!coauthor) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, coauthor.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await coauthor.set(body));
        },
      };
    }
    if (s[1] === 'rules' && s.length === 2) {
      const rules = options.rules;
      if (!rules) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, rules.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await rules.set(body));
        },
      };
    }
    if (s[1] === 'subagents' && s.length === 2) {
      const subagents = options.subagents;
      if (!subagents) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, subagents.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await subagents.set(body));
        },
      };
    }
    if (s[1] === 'autoupdate' && (s.length === 2 || (s.length === 3 && s[2] === 'skip'))) {
      const auto = options.autoUpdate;
      if (!auto) return null;
      if (s.length === 3) {
        return {
          allow: ['POST'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await auto.skip(typeof body.version === 'string' ? body.version : ''));
          },
        };
      }
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, auto.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await auto.set(body));
        },
      };
    }
    if (s[1] === 'startup' && s.length === 2) {
      const startup = options.startup;
      if (!startup) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, startup.view());
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await startup.set(body));
        },
      };
    }
    if (s[1] === 'features' && s.length === 2) {
      const features = options.features;
      if (!features) return null;
      return {
        allow: ['GET', 'PUT'],
        run: async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, features.view());
          const body = await jsonObject(req, res);
          if (!body) return;
          // without `confirm` the answer is the plan and nothing changes; with it the same plan is worked out again and applied
          if (body.confirm !== true) return sendJson(res, 200, { applied: false, plan: features.plan(body), ...features.view() });
          const done = await features.apply(body);
          sendJson(res, 200, { applied: true, plan: done.plan, ...done.view });
        },
      };
    }
    if (s[1] === 'relief' && s.length <= 4) {
      const relief = options.relief;
      if (!relief) return null;
      if (s.length === 2) return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, relief.view()) };
      // the rules and STOP CREW (docs/hire-fire-spec.md): a browser session with the full scope; the step-up is asked before, by stepUpReason
      if (s.length === 3 && s[2] === 'rules') {
        return {
          allow: ['PUT'],
          run: async (req, res) => {
            const body = await jsonObject(req, res);
            if (body) sendJson(res, 200, await relief.setRules(body));
          },
        };
      }
      if (s.length === 3 && s[2] === 'stop-crew') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, (await relief.stopCrew()).view) };
      // browser token only, like every /api route: an agent's token never reaches here, so the boss cannot answer its own request
      if (s.length !== 4 || (s[3] !== 'go' && s[3] !== 'no-go')) return null;
      const verdict = s[3];
      return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await relief.decide(s[2] ?? '', verdict, { kind: 'user' })) };
    }
    if (s[1] === 'downlink' && s.length <= 3) {
      const downlink = options.downlink;
      if (!downlink) return null;
      if (s.length === 2) return { allow: ['GET'], run: async (_req, res) => sendJson(res, 200, downlink.view()) };
      if (s[2] === 'read-all') return { allow: ['POST'], run: async (_req, res) => sendJson(res, 200, await downlink.readAll()) };
      const action = s[2] === 'read' || s[2] === 'archive' ? s[2] : null;
      if (action === null) return null;
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const body = await jsonObject(req, res);
          if (body) sendJson(res, 200, await (action === 'read' ? downlink.read(body) : downlink.archive(body)));
        },
      };
    }
    if (s[1] === 'poll' && s.length <= 3) {
      const action = s[2];
      if (s.length === 2) {
        return {
          allow: ['POST', 'DELETE'],
          run: async (req, res) => {
            if (req.method === 'DELETE') {
              hub.clearPoll();
              res.writeHead(204);
              res.end();
              return;
            }
            // the Director's Poll button may send no body: that is the default set
            const body = hasBody(req) ? await jsonObject(req, res) : {};
            if (!body) return;
            const parsed = parsePoll(body);
            if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
            else sendJson(res, 201, hub.startPoll(parsed.value));
          },
        };
      }
      if (action === 'hold' || action === 'abort') {
        return {
          allow: ['POST'],
          run: (_req, res) => sendJson(res, 200, action === 'hold' ? hub.holdPoll() : hub.abortPoll()),
        };
      }
      return null;
    }
    if (s[1] !== 'agents') return null;
    const workspace = s.length >= 4 ? matchWorkspace(s) : null;
    if (workspace) return workspace;
    if (s.length === 3) {
      return {
        allow: ['PATCH', 'DELETE'],
        run: async (req, res) => {
          const name = agentName(res, s[2]);
          if (name === null) return;
          if (req.method === 'DELETE') {
            const choice = new URL(req.url ?? '/', 'http://localhost').searchParams.get('worktree');
            if (choice !== null && choice !== 'keep' && choice !== 'delete') return sendApiError(res, 400, 'worktree is keep or delete', 'bad_request', 'worktree');
            const discard = choice === 'delete' && options.worktrees?.has(name) === true ? options.worktrees : null;
            await hub.remove(name);
            // the console is gone either way: a refusal of git is an answer, not an error
            if (discard === null) {
              res.writeHead(204);
              res.end();
            } else sendJson(res, 200, { worktree: await discard.discard(name) });
            return;
          }
          const body = await jsonObject(req, res);
          if (!body) return;
          const parsed = parseEdit(body);
          if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
          else sendJson(res, 200, await hub.edit(name, parsed.value));
        },
      };
    }
    if (s.length === 4 && (s[3] === 'stop' || s[3] === 'restart')) {
      return {
        allow: ['POST'],
        run: async (_req, res) => {
          const name = agentName(res, s[2]);
          if (name === null) return;
          sendJson(res, 200, await (s[3] === 'stop' ? hub.stop(name) : hub.restart(name)));
        },
      };
    }
    if (s.length === 4 && (s[3] === 'memory' || s[3] === 'reflect') && options.massBudget) {
      const massBudget = options.massBudget;
      return {
        allow: [s[3] === 'memory' ? 'GET' : 'POST'],
        run: async (_req, res) => {
          const name = agentName(res, s[2]);
          if (name !== null) sendJson(res, s[3] === 'memory' ? 200 : 201, await (s[3] === 'memory' ? massBudget.view(name) : massBudget.reflect(name)));
        },
      };
    }
    if (s.length === 4 && (s[3] === 'resume' || s[3] === 'hold')) {
      return {
        allow: ['POST'],
        run: (_req, res) => {
          const name = agentName(res, s[2]);
          if (name !== null) sendJson(res, 200, s[3] === 'hold' ? hub.hold(name) : hub.resume(name));
        },
      };
    }
    if (s.length === 4 && s[3] === 'worktree' && options.worktrees) {
      const worktrees = options.worktrees;
      return {
        allow: ['GET'],
        run: async (_req, res) => {
          const name = agentName(res, s[2]);
          if (name === null) return;
          if (!worktrees.has(name)) return sendNotFound(res, 'that agent has no worktree');
          sendJson(res, 200, await worktrees.status(name));
        },
      };
    }
    if (s.length === 4 && s[3] === 'telemetry') {
      return {
        allow: ['GET'],
        run: (_req, res) => {
          const name = agentName(res, s[2]);
          if (name !== null) sendJson(res, 200, { calls: options.telemetry?.calls(name) ?? [] });
        },
      };
    }
    // what the agent said last: the same text its terminal shows, so keyMayDo refuses it to a key that may not see the terminal
    if (s.length === 4 && s[3] === 'said') {
      return {
        allow: ['GET'],
        run: (_req, res) => {
          const name = agentName(res, s[2]);
          if (name !== null) sendJson(res, 200, hub.lastSaid(name));
        },
      };
    }
    if (s.length === 4 && s[3] === 'answer') {
      return {
        allow: ['POST'],
        run: async (req, res) => {
          const name = agentName(res, s[2]);
          if (name === null) return;
          const body = await jsonObject(req, res);
          if (!body) return;
          const parsed = parseAnswer(body);
          if (!parsed.ok) sendApiError(res, 400, parsed.error, 'bad_request', parsed.field);
          else sendJson(res, 200, hub.answer(name, parsed.value));
        },
      };
    }
    return null;
  };

  const handleApi = async (req: IncomingMessage, res: ServerResponse, segments: string[]): Promise<void> => {
    if (!restAuthorized(req)) {
      sendUnauthorized(res);
      return;
    }
    if (!options.isReady()) {
      sendApiError(res, 503, 'starting', 'unavailable');
      return;
    }
    const route = matchApi(segments);
    if (!route) {
      sendNotFound(res);
      return;
    }
    // a feature the Director switched off answers as a route that is not there, before its handler runs
    const owner = featureOfRoute(segments.slice(1));
    if (owner !== null && options.features?.isOn(owner) === false) {
      sendApiError(res, 404, `"${options.features.label(owner)}" is off`, 'feature_off');
      return;
    }
    const method = req.method ?? 'GET';
    if (!route.allow.includes(method)) {
      sendMethodNotAllowed(res, route.allow.join(', '));
      return;
    }
    if ((method === 'POST' || method === 'PATCH' || method === 'PUT') && hasBody(req) && !isJsonRequest(req)) {
      sendApiError(res, 415, 'content type must be application/json', 'unsupported');
      return;
    }
    try {
      await route.run(req, res);
    } catch (e) {
      sendHubError(res, e);
    }
  };

  /* ---------------------------------------------------------------- static client (contract 3.7) */

  const statOrNull = async (path: string): Promise<Stats | null> => {
    try {
      return await stat(path);
    } catch {
      return null;
    }
  };

  /**
   * The descriptor is opened here and closed in `finally`, never left to a stream: a stream that pipeline() refuses because
   * the client is already gone is never destroyed, so the descriptor it opened stays open for good, and enough of those end
   * the process with EMFILE.
   */
  const sendFile = async (req: IncomingMessage, res: ServerResponse, root: string, file: string, size: number): Promise<void> => {
    const underAssets = file.startsWith(join(root, 'assets') + sep);
    const head = {
      'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': size,
      'Cache-Control': underAssets ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.method === 'HEAD') {
      res.writeHead(200, head);
      res.end();
      return;
    }
    if (res.destroyed) return;
    const handle = await open(file, 'r');
    try {
      res.writeHead(200, head);
      await pipeline(handle.createReadStream(), res);
    } catch (e) {
      log.debug('static file stream failed', e);
      res.destroy();
    } finally {
      await handle.close();
    }
  };

  const serveStatic = async (req: IncomingMessage, res: ServerResponse, segments: string[]): Promise<void> => {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendMethodNotAllowed(res, ALLOW_BY_KIND.static);
      return;
    }
    if (staticRoot === null) {
      sendText(res, 404, 'not found');
      return;
    }
    const relative = segments.join('/');
    // the manifest of the installed app: the name and the colours are the room's own, so it is made here and not kept as a file
    if (relative === 'manifest.webmanifest') {
      const body = Buffer.from(JSON.stringify(manifestOf(options.liveries?.view() ?? null)));
      res.writeHead(200, { 'Content-Type': MIME['.webmanifest'] as string, 'Content-Length': body.length, 'Cache-Control': 'no-cache' });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }
    const file = resolvePath(staticRoot, relative === '' ? 'index.html' : relative);
    // shortcut: a symlink inside the static directory is followed; the directory is the client build, which holds none
    if (!file.startsWith(staticRoot + sep)) {
      sendText(res, 404, 'not found');
      return;
    }
    const info = await statOrNull(file);
    if (info?.isFile()) {
      await sendFile(req, res, staticRoot, file, info.size);
      return;
    }
    // a client route (no file extension, nothing there) gets the app; a directory or a missing asset is a 404
    if (info === null && extname(segments[segments.length - 1] ?? '') === '') {
      const index = join(staticRoot, 'index.html');
      const indexInfo = await statOrNull(index);
      if (indexInfo?.isFile()) {
        await sendFile(req, res, staticRoot, index, indexInfo.size);
        return;
      }
    }
    sendText(res, 404, 'not found');
  };

  /**
   * POST /uplink/:id: outside /api and the browser token. The sender proves itself with the uplink's secret (uplinks.ts), the
   * Host and Origin checks of handleRequest ran before, and an unknown or disabled id is the same 404 as a path that is not there.
   */
  const handleUplink = async (req: IncomingMessage, res: ServerResponse, segments: string[]): Promise<void> => {
    const uplinks = options.uplinks;
    const id = segments[1];
    if (!uplinks || segments.length !== 2 || !id || options.features?.isOn('uplink') === false) {
      sendNotFound(res);
      return;
    }
    if (!options.isReady()) {
      sendApiError(res, 503, 'starting', 'unavailable');
      return;
    }
    if (req.method !== 'POST') {
      sendMethodNotAllowed(res, ALLOW_BY_KIND.uplink);
      return;
    }
    const body = await readBody(req, UPLINK_BODY_MAX_BYTES);
    if (!body.ok) {
      if (body.reason === 'too_large') sendApiError(res, 413, 'request body too large', 'too_large');
      else res.destroy();
      return;
    }
    try {
      const done = uplinks.deliver(id, body.body, req.headers);
      // a ping or a challenge gets its answer with 200; a message that was made gets 202
      if ('answer' in done) sendJson(res, 200, done.answer);
      else sendJson(res, 202, done);
    } catch (e) {
      sendHubError(res, e);
    }
  };

  /**
   * /dock/<route>: another station's calls, outside /api and the browser token. They prove themselves with a signature
   * (docking.ts); the Host and Origin checks of handleRequest ran before.
   */
  const handleDock = async (req: IncomingMessage, res: ServerResponse, segments: string[]): Promise<void> => {
    const docking = options.docking;
    const route = segments[1] ?? '';
    // /dock/link/<id>: the repair route (what this station holds of one link), GET
    const repair = segments.length === 3 && route === 'link' && /^dl_[0-9a-f]{16}$/.test(segments[2] ?? '');
    if (!docking || (segments.length !== 2 && !repair) || !Object.hasOwn(DOCK_ROUTES, route) || options.features?.isOn('docking') === false) {
      sendNotFound(res);
      return;
    }
    if (!options.isReady()) {
      sendApiError(res, 503, 'starting', 'unavailable');
      return;
    }
    if (req.method !== (repair ? 'GET' : DOCK_ROUTES[route])) {
      sendMethodNotAllowed(res, repair ? 'GET' : (DOCK_ROUTES[route] ?? 'POST'));
      return;
    }
    const body = await readBody(req, DOCK_BODY_MAX_BYTES);
    if (!body.ok) {
      if (body.reason === 'too_large') sendApiError(res, 413, 'request body too large', 'too_large');
      else res.destroy();
      return;
    }
    try {
      // the address this call was reached at: the proxy says it (over the local socket); a call that arrived directly was reached at its own Host. A sender's own copy is never believed.
      const reached = viaSocket.has(req) && typeof req.headers['x-gonogo-reached'] === 'string' ? req.headers['x-gonogo-reached'] : String(req.headers.host ?? '').toLowerCase();
      sendJson(res, 200, await docking.handle(repair ? `link/${segments[2]}` : route, req.method, req.url ?? '', { ...req.headers, 'x-gonogo-reached': reached }, body.body));
    } catch (e) {
      sendHubError(res, e);
    }
  };

  /* ---------------------------------------------------------------- one HTTP request */

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    // A Clean Room agent reaches the hooks and MCP by the host's name for containers: no other route may be reached by it.
    const viaContainer = !hostAllowed(req.headers.host) && hostName(req.headers.host ?? '') === CLEAN_ROOM_HOST;
    if (!viaContainer && !hostAllowed(req.headers.host)) {
      sendText(res, 403, 'forbidden host');
      return;
    }
    const segments = parseTarget(req.url);
    const kind = segments === null ? null : classify(segments);
    if (viaContainer && kind !== 'hook' && kind !== 'mcp' && kind !== 'egress') {
      sendText(res, 403, 'forbidden host');
      return;
    }
    if (segments === null || kind === null) {
      sendText(res, 404, 'not found');
      return;
    }
    if (kind !== 'static') res.setHeader('Cache-Control', 'no-store');
    const method = req.method ?? 'GET';
    const staticRead = kind === 'static' && (method === 'GET' || method === 'HEAD');
    if (!staticRead && !originAllowed(req, kind)) {
      sendText(res, 403, 'forbidden origin');
      return;
    }
    // a preflight carries no token and gets no CORS headers: nothing here answers it
    if (method === 'OPTIONS') {
      sendMethodNotAllowed(res, ALLOW_BY_KIND[kind]);
      return;
    }

    switch (kind) {
      case 'hook':
        if (segments.length === 3 && segments[1] && segments[2]) await hookHandler(req, res, segments[1], segments[2]);
        else sendNotFound(res);
        return;
      case 'mcp':
        if (segments.length === 1) await mcpHandler(req, res);
        else sendNotFound(res);
        return;
      case 'egress':
        // the token in the path is the whole credential (egress.ts); nothing else of the request is looked at here
        if (options.egress) await options.egress.handle(req, res);
        else sendNotFound(res);
        return;
      case 'ws':
        // a real WebSocket never gets here (it is an upgrade); this is a plain GET, a probe or a mistake
        if (!restAuthorized(req) && !wsAuthorized(req)) sendUnauthorized(res);
        else if (!options.isReady()) sendApiError(res, 503, 'starting', 'unavailable');
        else if (segments.length !== 1) sendNotFound(res);
        else if (method !== 'GET') sendMethodNotAllowed(res, ALLOW_BY_KIND.ws);
        else sendApiError(res, 400, 'this endpoint needs a WebSocket upgrade', 'bad_request');
        return;
      case 'uplink':
        await handleUplink(req, res, segments);
        return;
      case 'dock':
        await handleDock(req, res, segments);
        return;
      case 'api':
        await handleApi(req, res, segments);
        return;
      case 'static':
        await serveStatic(req, res, segments);
        return;
    }
  };

  const onRequest = (req: IncomingMessage, res: ServerResponse): void => {
    // a late write to a response whose socket is gone emits 'error' on it; without a listener that ends the process
    res.on('error', (e) => log.debug('response error', e));
    void handleRequest(req, res).catch((e: unknown) => {
      log.error('request failed', e);
      if (res.headersSent) res.destroy();
      else sendApiError(res, 500, 'internal error', 'internal');
    });
  };

  /* ---------------------------------------------------------------- WebSocket (contract 3.4) */

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: WS_MAX_FRAME_BYTES,
    // the client offers the token as a second protocol; selecting only the real one keeps the secret out of the response
    handleProtocols: (protocols) => (protocols.has(WS_SUBPROTOCOL) ? WS_SUBPROTOCOL : false),
  });
  wss.on('error', (e) => log.error('websocket server error', e));

  const sendRaw = (client: Client, data: string | Buffer, binary: boolean): void => {
    const { ws } = client;
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
      // the browser reconnects and gets a fresh snapshot, so dropping the slow reader loses nothing
      ws.close(WS_CLOSE_BACKPRESSURE, 'too slow');
      setTimeout(() => ws.terminate(), 2000).unref();
      return;
    }
    ws.send(data, { binary }, (err) => {
      if (err) log.debug('websocket send failed', err);
    });
  };

  const sendFrame = (client: Client, frame: ServerFrame): void => sendRaw(client, JSON.stringify(frame), false);

  const sendError = (client: Client, message: string, ref: NonNullable<ErrorFrame['ref']>): void =>
    sendFrame(client, { t: 'error', message, ref });

  const sendOutput = (client: Client, seq: number, chunk: Uint8Array): void => {
    const frame = Buffer.allocUnsafe(5 + chunk.length);
    frame[0] = WS_BINARY_OUTPUT;
    frame.writeUInt32BE(seq, 1);
    frame.set(chunk, 5);
    sendRaw(client, frame, true);
  };

  const releaseAttachment = (client: Client): void => {
    client.attachment?.detach();
    client.attachment = null;
    client.attached = null;
  };

  /** Makes this socket's size the pty's size, and tells every socket attached to that agent when it changed. */
  const takeSize = (agent: string, size: Size): void => {
    const before = terminals.info(agent);
    if (!before?.running || (before.cols === size.cols && before.rows === size.rows)) return;
    terminals.resize(agent, size.cols, size.rows);
    const after = terminals.info(agent);
    if (!after || (after.cols === before.cols && after.rows === before.rows)) return;
    for (const other of clients) {
      if (other.attached?.agent === agent) sendFrame(other, { t: 'size', agent, cols: after.cols, rows: after.rows });
    }
  };

  const onAttach = async (client: Client, frame: Record<string, unknown>): Promise<void> => {
    const { seq, agent } = frame;
    if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0 || seq > 0xffffffff || typeof agent !== 'string') {
      sendError(client, 'bad frame', 'attach');
      return;
    }
    if (!nameRe.test(agent) || !hub.views().some((v) => v.name === agent)) {
      sendError(client, 'unknown agent', 'attach');
      return;
    }
    const token = (client.attachToken += 1);
    releaseAttachment(client);
    const size = fitSize(frame.cols, frame.rows);
    if (size) {
      client.size = size;
      takeSize(agent, size);
    }
    const listener: OutputListener = (chunk) => {
      if (client.attachToken !== token) return;
      try {
        sendOutput(client, seq, chunk);
      } catch (e) {
        log.error('terminal output could not be sent', e);
      }
    };
    let attachment: Attachment;
    try {
      attachment = await terminals.attach(agent, listener);
    } catch (e) {
      log.error('terminal attach failed', e);
      if (client.attachToken === token) sendError(client, 'could not attach', 'attach');
      return;
    }
    if (client.closed || client.attachToken !== token) {
      attachment.detach();
      return;
    }
    client.attachment = attachment;
    client.attached = { agent, seq };
    const snap = attachment.snapshot;
    sendFrame(client, {
      t: 'snapshot',
      seq,
      agent,
      generation: snap.generation,
      cols: snap.cols,
      rows: snap.rows,
      running: snap.running,
      data: snap.data,
    });
    attachment.start();
  };

  const onInput = (client: Client, frame: Record<string, unknown>): void => {
    const { agent, data, binary } = frame;
    if (typeof agent !== 'string' || typeof data !== 'string' || (binary !== undefined && typeof binary !== 'boolean')) {
      sendError(client, 'bad frame', 'input');
      return;
    }
    if (client.attached?.agent !== agent) {
      sendError(client, 'not attached to that agent', 'input');
      return;
    }
    if (!terminals.write(agent, binary === true ? Buffer.from(data, 'latin1') : data)) return;
    let effect: InputEffect = 'none';
    try {
      effect = hub.onUserInput(agent, data);
    } catch (e) {
      log.error('hub.onUserInput failed', e);
    }
    // only a keystroke a person made owns the size: focus, mouse and terminal replies arrive as input too (contract 3.4)
    if (effect !== 'none' && client.size) takeSize(agent, client.size);
  };

  const onResize = (client: Client, frame: Record<string, unknown>): void => {
    const { agent } = frame;
    if (typeof agent !== 'string' || client.attached?.agent !== agent) {
      sendError(client, 'not attached to that agent', 'resize');
      return;
    }
    const size = fitSize(frame.cols, frame.rows);
    if (!size) {
      sendError(client, 'bad size', 'resize');
      return;
    }
    client.size = size;
    takeSize(agent, size);
  };

  const onMessage = async (client: Client, data: RawData, isBinary: boolean): Promise<void> => {
    let frame: unknown = null;
    if (!isBinary) {
      try {
        frame = JSON.parse(rawToString(data));
      } catch {
        // falls through to the bad frame answer
      }
    }
    if (!isRecord(frame)) {
      sendError(client, 'bad frame', 'frame');
      return;
    }
    switch (frame.t) {
      case 'attach':
        await onAttach(client, frame);
        return;
      case 'detach':
        client.attachToken += 1;
        releaseAttachment(client);
        return;
      case 'input':
        onInput(client, frame);
        return;
      case 'resize':
        onResize(client, frame);
        return;
      default:
        sendError(client, 'bad frame', 'frame');
    }
  };

  const onConnection = (ws: WebSocket): void => {
    ws.on('error', (e) => log.warn('websocket error', e));
    const client: Client = { ws, alive: true, attached: null, attachment: null, attachToken: 0, size: null, closed: false };
    clients.add(client);
    ws.on('pong', () => {
      client.alive = true;
    });
    ws.on('message', (data, isBinary) => {
      void onMessage(client, data, isBinary).catch((e: unknown) => {
        log.error('websocket frame failed', e);
        sendError(client, 'internal error', 'frame');
      });
    });
    ws.on('close', () => {
      client.closed = true;
      client.attachToken += 1;
      clients.delete(client);
      try {
        releaseAttachment(client);
      } catch (e) {
        log.error('terminal detach failed', e);
      }
    });
    try {
      sendFrame(client, { t: 'state', state: snapshot() });
    } catch (e) {
      log.error('could not send the state snapshot', e);
      ws.terminate();
    }
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    // after 'upgrade' the raw socket has no error listener: a reset during the handshake would end the process
    socket.on('error', noop);
    try {
      // the order of contract 3.2: Host, Origin, token, ready; a path that is not /ws is a 404 like it is for a request
      const segments = parseTarget(req.url);
      if (!hostAllowed(req.headers.host)) {
        rejectUpgrade(socket, 403, 'text/plain', 'forbidden host');
      } else if (segments === null) {
        rejectUpgrade(socket, 404, 'text/plain', 'not found');
      } else if (!originAllowed(req, 'ws')) {
        rejectUpgrade(socket, 403, 'text/plain', 'forbidden origin');
      } else if (classify(segments) !== 'ws' || segments.length !== 1) {
        rejectUpgrade(socket, 404, 'text/plain', 'not found');
      } else if (req.method !== 'GET') {
        rejectUpgrade(socket, 405, 'text/plain', 'method not allowed', ['Allow: GET']);
      } else if (!wsAuthorized(req)) {
        rejectUpgrade(socket, 401, 'application/json', '{"error":"unauthorized","code":"unauthorized"}', ['WWW-Authenticate: Bearer']);
      } else if (!options.isReady()) {
        rejectUpgrade(socket, 503, 'application/json', '{"error":"starting","code":"unavailable"}');
      } else {
        socket.removeListener('error', noop);
        wss.handleUpgrade(req, socket, head, onConnection);
      }
    } catch (e) {
      log.error('upgrade failed', e);
      socket.on('error', noop);
      socket.destroy();
    }
  };

  /* ---------------------------------------------------------------- lifecycle */

  const createHttpServer = (onSocket = false): Server => {
    const server = createServer((req, res) => {
      if (onSocket) viaSocket.add(req);
      onRequest(req, res);
    });
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (onSocket) viaSocket.add(req);
      onUpgrade(req, socket, head);
    });
    return server;
  };

  /** The unix socket: its directory 0700 and the socket 0600; a stale file from a crashed run is replaced (the home lock says nobody else is here). */
  const listenSocket = async (path: string): Promise<void> => {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    chmodSync(dirname(path), 0o700);
    try {
      // a socket from a crashed run, or any file in its place (never a directory, and a symlink is removed, not followed)
      if (!lstatSync(path).isDirectory()) rmSync(path, { force: true });
    } catch {
      // none there
    }
    const server = createHttpServer(true);
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen({ path }, () => {
        server.removeListener('error', reject);
        server.on('error', (e) => log.error('http socket error', e));
        resolve();
      });
    });
    chmodSync(path, 0o600);
  };

  const listenOn = (server: Server, port: number, host: string): Promise<void> =>
    new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port, host }, () => {
        server.removeListener('error', reject);
        server.on('error', (e) => log.error('http server error', e));
        resolve();
      });
    });

  const closeHttp = (server: Server): Promise<void> =>
    new Promise((resolve) => {
      const force = setTimeout(() => server.closeAllConnections(), 1000);
      server.close(() => {
        clearTimeout(force);
        resolve();
      });
      server.closeIdleConnections();
    });

  const startListening = async (): Promise<{ host: string; port: number }> => {
    const primary = createHttpServer();
    servers.push(primary);
    await listenOn(primary, options.port, options.host);
    const address = primary.address();
    if (address === null || typeof address === 'string') throw new Error('the web server has no address');
    if (needsLoopbackTwin(options.host)) {
      const twin = createHttpServer();
      servers.push(twin);
      try {
        await listenOn(twin, address.port, '127.0.0.1');
      } catch (e) {
        await closeHttp(primary);
        throw e;
      }
    }
    if (options.localSocket !== undefined) {
      try {
        await listenSocket(options.localSocket);
      } catch (e) {
        await Promise.all(servers.map(closeHttp));
        throw new Error(`the local socket ${options.localSocket} could not be made (${e instanceof Error ? e.message : String(e)}); a unix socket path is limited to about 100 characters`);
      }
    }
    pingTimer = setInterval(() => {
      for (const client of [...clients]) {
        try {
          if (!client.alive) {
            client.ws.terminate();
            continue;
          }
          client.alive = false;
          client.ws.ping();
        } catch (e) {
          log.debug('websocket ping failed', e);
        }
      }
    }, WS_PING_INTERVAL_MS);
    pingTimer.unref();
    return { host: address.address, port: address.port };
  };

  const waitClosed = (client: Client): Promise<void> =>
    new Promise((resolve) => {
      if (client.ws.readyState === WebSocket.CLOSED) resolve();
      else client.ws.once('close', () => resolve());
    });

  const closeAll = async (): Promise<void> => {
    if (pingTimer) clearInterval(pingTimer);
    const open = [...clients];
    for (const client of open) client.ws.close(WS_CLOSE_GOING_AWAY, 'server shutting down');
    let giveUp: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all(open.map(waitClosed)),
      new Promise<void>((resolve) => {
        giveUp = setTimeout(resolve, 1000);
      }),
    ]);
    clearTimeout(giveUp);
    for (const client of open) client.ws.terminate();
    await Promise.all(servers.map(closeHttp));
    wss.close();
  };

  return {
    listen: () => (started ??= startListening()),
    close: () => (closing ??= closeAll()),
    broadcast,
  };
}
