/**
 * gonogo shared contract. Types and const arrays only: no imports, no runtime dependencies.
 *
 * This file is compiled twice: by the client (DOM lib, bundler resolution, NO @types/node) and by the server
 * (NodeNext). So it must not mention Node types (Buffer, NodeJS.*, http.*) or DOM types. Use Uint8Array and
 * Record<string, string | undefined> instead.
 *
 * Owner: contract author. Builders import from here and never edit it. If a type is wrong or missing, say so in
 * the build report; do not fork a private copy of it.
 *
 * Part 1: const arrays and shared values. Part 2: wire types (browser <-> server). Part 3: server-internal
 * module contracts (hub, launcher, terminal host, home, hooks), so that the parts compile against one definition.
 * docs/contract.md says what each member means and who calls it.
 */

/* ------------------------------------------------------------------------------------------------------------
 * Part 1. Const arrays and shared values
 * ---------------------------------------------------------------------------------------------------------- */

export const PROTOCOL_VERSION = 1;

/** The five states of the design. Wire and code spelling: needs_you (label: "needs you"). */
export const AGENT_STATES = ['starting', 'idle', 'working', 'needs_you', 'stopped'] as const;
export type AgentState = (typeof AGENT_STATES)[number];

/** Passed to `claude --permission-mode` verbatim. `default` is accepted by claude 2.1.325 (alias of `manual`). */
export const PERMISSION_MODES = ['default', 'acceptEdits', 'auto', 'bypassPermissions'] as const;
/** The modes in which an agent runs commands without asking the person. */
export const UNATTENDED_MODES: ReadonlySet<string> = new Set(['auto', 'bypassPermissions']);
export type PermissionMode = (typeof PERMISSION_MODES)[number];

/** Why an agent is in needs_you. The human text is AgentView.needsReason. */
export const NEEDS_KINDS = ['startup_dialog', 'permission', 'dialog', 'input', 'redline'] as const;
export type NeedsKind = (typeof NEEDS_KINDS)[number];

/** Operation in progress that freezes state changes until it ends. */
export const TRANSITIONS = ['stopping', 'restarting', 'removing'] as const;
export type Transition = (typeof TRANSITIONS)[number];

/** Why delivery to an agent is paused: something the user did, an unconfirmed pointer, or a Redline trip. */
export const HELD_KINDS = ['draft', 'unconfirmed', 'redline'] as const;
export type HeldKind = (typeof HELD_KINDS)[number];

/**
 * What runs in the pty (Engine Bay, docs/engine-bay-spec.md). 'claude' is Claude Code with hooks and the MCP tools;
 * 'custom' is any command (a terminal with a lamp: no messages, no hooks); the rest are other agent CLIs.
 */
/** The rules of the room (docs/features/door.md): the text, its size, the limit, and when it was saved (null when there are none). */
export interface RulesView {
  text: string;
  bytes: number;
  max: number;
  updatedAt: number | null;
}
export const PROVIDERS = ['claude', 'gemini', 'antigravity', 'codex', 'opencode', 'qwen', 'grok', 'kimi', 'crush', 'pi', 'copilot', 'cursor', 'custom'] as const;
export type Provider = (typeof PROVIDERS)[number];

/** How far an adapter was checked: run against a model, checked against the installed program only, or written from its docs. */
export type ProviderCheck = 'run' | 'local' | 'docs';
export interface ProviderInfo {
  label: string;
  /** The program looked up on PATH; '' for custom (the owner types the command). */
  bin: string;
  /** working, idle and needs_you come from hooks (a Max Q slot, the Redline detectors); otherwise from output activity. */
  hooks: boolean;
  /** Gets the gonogo MCP tools: it can receive mail and vote. Without them it gets no mail. */
  mcp: boolean;
  /** The permission modes this engine has; one that is missing is never offered (modeFor). null: gonogo sets none, the mode stays 'default'. */
  modes: Readonly<Partial<Record<PermissionMode, ModeInfo>>> | null;
  /** Who asks and refuses: one line for the form. */
  modesBy: string;
  /**
   * Payload (docs/payload-spec.md): 'all' takes MCP servers and skills, 'servers' MCP servers only, null nothing.
   * shortcut: Codex, opencode and Copilot take none (Codex would put env values on its command line, the other two use
   * file shapes not checked), upgrade when one of them is checked against a real run.
   */
  payload: 'all' | 'servers' | null;
  check: ProviderCheck;
  /** The CLI takes `--model <name>` (docs/engine-bay-spec.md says where each was checked): the names it suggests, possibly none. null: no model field. Hints only, never a list to keep up to date. */
  model: readonly string[] | null;
  /** The vendor's documented install command, copied from its page `docs`; null when none was checked. gonogo never runs it. */
  install: string | null;
  /** The vendor's page that says how to install it; '' for the custom command. */
  docs: string;
}
/** One permission mode as an engine has it: `flags` is what gonogo passes to its CLI, and what the form shows. */
export interface ModeInfo {
  label: string;
  hint: string;
  flags?: readonly string[];
}
const OWN_RULES = 'gonogo sets no permission mode for this engine: its own settings apply.';
const BYPASS = 'Runs every tool without asking';
const GATE_RULES = 'Your tool permissions come before the mode.';
const MODES: Readonly<Record<'claude' | 'gemini' | 'antigravity' | 'codex' | 'opencode' | 'pi', ProviderInfo['modes']>> = {
  claude: {
    default: { label: 'ASK', hint: 'Asks before edits and most commands; reading in its folder does not ask', flags: ['--permission-mode', 'default'] },
    acceptEdits: { label: 'ACCEPT EDITS', hint: 'Edits files in its working folder without asking, and runs mkdir, mv, cp and the like there; asks before other commands', flags: ['--permission-mode', 'acceptEdits'] },
    auto: { label: 'AUTO', hint: 'Claude decides which tool calls are safe to run without asking and asks about the rest', flags: ['--permission-mode', 'auto'] },
    bypassPermissions: { label: 'BYPASS', hint: BYPASS, flags: ['--permission-mode', 'bypassPermissions'] },
  },
  gemini: {
    default: { label: 'ASK', hint: 'Gemini asks before edits and commands', flags: ['--approval-mode', 'default'] },
    acceptEdits: { label: 'ACCEPT EDITS', hint: 'Edits files without asking; Gemini asks about the rest', flags: ['--approval-mode', 'auto_edit'] },
    bypassPermissions: { label: 'BYPASS', hint: BYPASS, flags: ['--approval-mode', 'yolo'] },
  },
  antigravity: {
    default: { label: 'AGY DEFAULT', hint: 'The mode saved in agy; with none saved, agy uses its Auto where it is available', flags: [] },
    acceptEdits: { label: 'ACCEPT EDITS', hint: 'Edits files in the workspace without asking; agy asks before commands', flags: ['--mode', 'accept-edits'] },
    auto: { label: 'AUTO', hint: 'agy judges each command and runs the safe ones; where Auto is not available it asks', flags: ['--mode', 'auto'] },
    bypassPermissions: { label: 'BYPASS', hint: BYPASS, flags: ['--dangerously-skip-permissions'] },
  },
  codex: {
    default: { label: 'CODEX DEFAULT', hint: 'The sandbox and approvals of your own codex settings', flags: [] },
    acceptEdits: { label: 'WORKSPACE', hint: 'Edits files and runs commands inside its sandbox without asking; asks you to leave it', flags: ['--sandbox', 'workspace-write', '--ask-for-approval', 'on-request', '-c', 'approvals_reviewer="user"'] },
    bypassPermissions: { label: 'BYPASS', hint: 'No sandbox and no questions', flags: ['--dangerously-bypass-approvals-and-sandbox'] },
  },
  // pi and opencode: what toolgate.ts decides (and opencodeplugin.ts, for folders outside its own). No 'auto': nothing there judges a call.
  opencode: {
    default: { label: 'ASK', hint: 'Reads files in its folder without asking, .env files too; asks before commands, edits, the web, other tools and other folders' },
    acceptEdits: { label: 'ACCEPT EDITS', hint: 'As Ask, but edits files in its working folder without asking; every command still asks' },
    bypassPermissions: { label: 'BYPASS', hint: 'Runs tools without asking unless a deny or ask rule matches; still asks about folders outside its own, language server calls and a call it keeps repeating' },
  },
  pi: {
    default: { label: 'ASK', hint: 'Reads any file without asking, .env files too; asks before commands, edits, the web and other tools' },
    acceptEdits: { label: 'ACCEPT EDITS', hint: 'As Ask, but edits files in its working folder without asking; every command still asks' },
    bypassPermissions: { label: 'BYPASS', hint: 'Runs every tool without asking unless a deny or ask rule matches or the safety net blocks it' },
  },
};
/** What the models of a Claude subscription start with in pi (pi-claude-code, docs/features/pi-extras.md). */
export const CLAUDE_CODE_PREFIX = 'claude-code/';
/** What pi-claude-code refuses in the agent's environment: with one of these Claude Code would not use the subscription. */
export const CLAUDE_CODE_CONFLICTS: readonly string[] = ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_FOUNDRY_API_KEY', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];

export const PROVIDER_INFO: Readonly<Record<Provider, ProviderInfo>> = {
  claude: { label: 'Claude Code', bin: 'claude', hooks: true, mcp: true, modes: MODES.claude, modesBy: 'Claude Code enforces this.', payload: 'all', check: 'run', model: ['sonnet', 'opus', 'haiku', 'fable'], install: 'npm install -g @anthropic-ai/claude-code@latest', docs: 'https://code.claude.com/docs/en/setup' },
  gemini: { label: 'Gemini CLI', bin: 'gemini', hooks: true, mcp: true, modes: MODES.gemini, modesBy: 'Gemini CLI enforces this. It has no auto mode.', payload: 'servers', check: 'local', model: ['auto', 'pro', 'flash', 'flash-lite'], install: 'npm install -g @google/gemini-cli', docs: 'https://github.com/google-gemini/gemini-cli' },
  // hooks and mcp are false until a start can load them from the agent's own folder (docs/facts/antigravity.md): agy reads hooks.json and mcp_config.json only from .agents/, ~/.gemini/config/ and plugins.
  antigravity: { label: 'Antigravity CLI', bin: 'agy', hooks: false, mcp: false, modes: MODES.antigravity, modesBy: 'agy enforces this. A toolPermission saved in its own settings can change it.', payload: null, check: 'local', model: [], install: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', docs: 'https://antigravity.google/docs/getting-started' },
  codex: { label: 'Codex', bin: 'codex', hooks: false, mcp: true, modes: MODES.codex, modesBy: 'Codex enforces this.', payload: null, check: 'docs', model: [], install: 'npm install -g @openai/codex', docs: 'https://github.com/openai/codex' },
  opencode: { label: 'opencode', bin: 'opencode', hooks: true, mcp: true, modes: MODES.opencode, modesBy: `opencode has no permission modes: gonogo decides what to ask or refuse, through its plugin. ${GATE_RULES}`, payload: 'all', check: 'run', model: [], install: 'curl -fsSL https://opencode.ai/v2/install | bash', docs: 'https://opencode.ai/docs/' },
  qwen: { label: 'Qwen Code', bin: 'qwen', hooks: false, mcp: false, modes: null, modesBy: OWN_RULES, payload: null, check: 'docs', model: null, install: 'curl -fsSL https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.sh | bash', docs: 'https://github.com/QwenLM/qwen-code' },
  grok: { label: 'Grok CLI', bin: 'grok', hooks: false, mcp: false, modes: null, modesBy: OWN_RULES, payload: null, check: 'docs', model: null, install: 'curl -fsSL https://raw.githubusercontent.com/superagent-ai/grok-cli/main/install.sh | bash', docs: 'https://github.com/superagent-ai/grok-cli' },
  kimi: { label: 'Kimi CLI', bin: 'kimi', hooks: false, mcp: true, modes: null, modesBy: OWN_RULES, payload: 'servers', check: 'docs', model: [], install: null, docs: 'https://moonshotai.github.io/kimi-cli/' },
  crush: { label: 'Crush', bin: 'crush', hooks: false, mcp: false, modes: null, modesBy: OWN_RULES, payload: null, check: 'docs', model: null, install: 'brew install charmbracelet/tap/crush', docs: 'https://github.com/charmbracelet/crush' },
  pi: { label: 'pi', bin: 'pi', hooks: true, mcp: true, modes: MODES.pi, modesBy: `pi has no permission modes: gonogo asks and refuses, through its extension. ${GATE_RULES} pi's project trust is something else: it decides which files of the project pi loads.`, payload: 'all', check: 'run', model: ['sonnet', 'haiku'], install: 'curl -fsSL https://pi.dev/install.sh | sh', docs: 'https://pi.dev/' },
  copilot: { label: 'Copilot CLI', bin: 'copilot', hooks: false, mcp: true, modes: null, modesBy: OWN_RULES, payload: null, check: 'docs', model: null, install: 'curl -fsSL https://gh.io/copilot-install | bash', docs: 'https://github.com/github/copilot-cli' },
  cursor: { label: 'Cursor Agent', bin: 'cursor-agent', hooks: false, mcp: false, modes: null, modesBy: OWN_RULES, payload: null, check: 'docs', model: [], install: 'curl https://cursor.com/install -fsS | bash', docs: 'https://cursor.com/docs/cli/overview' },
  custom: { label: 'Custom command', bin: '', hooks: false, mcp: false, modes: null, modesBy: OWN_RULES, payload: null, check: 'run', model: null, install: null, docs: '' },
};

/** The mode an agent on this engine runs in: 'auto' where nothing judges the calls is accept edits (what it always did there), and an engine without modes is 'default'. Never a looser one. */
export function modeFor(provider: Provider | undefined, mode: PermissionMode): PermissionMode {
  const { modes } = providerInfo(provider);
  if (modes?.[mode] !== undefined) return mode;
  return mode === 'auto' && modes?.acceptEdits !== undefined ? 'acceptEdits' : 'default';
}

/**
 * Effort: how hard an agent thinks. Claude Code `--effort <level>` (`claude --help` 2.1.325), pi `--thinking <level>` (1.6.0, the same
 * names and more), opencode the `variant` of its model (2.4.1, in its config; only with a model set: a variant goes with one). agy lists `--effort` in its
 * help but the levels it takes were not read, so it has none here.
 */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
export const takesEffort = (provider: Provider): boolean => provider === 'claude' || provider === 'pi' || provider === 'opencode';
/** A restart resumes the last session: Claude Code by its session id, pi by its own (`--session-id`), opencode by the id its plugin reports (`--session`). */
export const resumesSession = (provider: Provider | undefined): boolean => ['claude', 'pi', 'opencode'].includes(provider ?? 'claude');
/** Clean Room (docs/features/clean-room.md): the image ships claude, pi and opencode, and gonogo starts each of them the same way in it. */
export const takesCleanRoom = (provider: Provider | undefined): boolean => ['claude', 'pi', 'opencode'].includes(provider ?? 'claude');
/** Propellant and cost (docs/features/propellant.md): Claude Code from its transcripts, pi and opencode from the replies their extension reports. */
export const reportsSpend = (provider: Provider | undefined): boolean => ['claude', 'pi', 'opencode'].includes(provider ?? 'claude');
/** Tool permissions (docs/features/permissions.md): Claude Code in its settings, pi and opencode through gonogo's tool gate in their extension. */
export const takesPermissions = (provider: Provider | undefined): boolean => ['claude', 'pi', 'opencode'].includes(provider ?? 'claude');

/** An engine's own session id (opencode `ses_...`): one argument after `--session`, never a flag. */
export const ENGINE_SESSION_PATTERN = '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$';
/** Model field of the hire form and the roster: a CLI model name or alias, passed as `--model <name>`. A leading dash would be read as a flag. */
export const MODEL_PATTERN = '^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,99}$';
/** Why a model name does not suit this engine, or null. opencode 2 takes its model only as `provider/model` (as `opencode models` lists it) in its config, and drops any other name. */
export const modelFormProblem = (provider: Provider, model: string): string | null =>
  provider === 'opencode' && !/^[^/]+\/.+$/.test(model) ? 'opencode takes a model as provider/model, as opencode models lists it (for example anthropic/claude-opus-5-5)' : null;
/**
 * Clearance (docs/engine-bay-spec.md): environment variables the Director sets for one agent, usually API keys. Upper case
 * names; a value is printable ASCII without a space. At most KEYS_MAX per agent. The values never leave the server.
 */
export const KEY_NAME_PATTERN = '^[A-Z][A-Z0-9_]{0,63}$';
export const KEY_VALUE_PATTERN = '^[\\x21-\\x7e]{1,4096}$';
export const KEYS_MAX = 16;
/**
 * Names that are allowed but change who a program trusts: a CA file or bundle another one reads, with a proxy in the way, can read the agent's TLS (an Anthropic
 * token included). The key forms warn on them and do not refuse them (a company proxy needs exactly this). Text for the form, or null.
 */
export const keyWarning = (name: string): string | null =>
  name === 'ENV'
    ? 'ENV names a file that an interactive sh runs when it starts. It is a common application setting (ENV=production), so it is allowed; set it to a path only for a file you control.'
    : name === 'NODE_EXTRA_CA_CERTS' || name === 'SSL_CERT_FILE' || name === 'SSL_CERT_DIR'
      ? `${name} adds a certificate authority that this agent's programs will trust. With a proxy in the way, whoever holds that authority can read the agent's TLS traffic, Anthropic tokens included. Set it only for a CA you control.`
      : null;
/** Names the form suggests for a key: the variables `pi --help` (1.5.2) lists, then the Amazon Bedrock ones (docs/facts/bedrock.md). Hints, not a list. */
export const KEY_SUGGESTIONS = [
  'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'XAI_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY',
  'CLAUDE_CODE_USE_BEDROCK', 'AWS_REGION', 'AWS_BEARER_TOKEN_BEDROCK', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_PROFILE', 'ANTHROPIC_MODEL',
] as const;
/** Absent in an old roster record means 'claude'. */
export const providerInfo = (provider: Provider | undefined): ProviderInfo => PROVIDER_INFO[provider ?? 'claude'];

/** T-minus: the Director's pre-flight go/no-go poll. open -> go (all voted go) | hold (any no-go, or the Director holds) | aborted. */
export const POLL_STATUSES = ['open', 'go', 'hold', 'aborted'] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];
export const POLL_VOTES = ['go', 'no-go'] as const;
export type PollVote = (typeof POLL_VOTES)[number];

/**
 * The hook events registered in every per-agent settings file, in this order. SessionStart is absent: http hooks
 * cannot use it. SubagentStart and SubagentStop (docs/subagents-spec.md) only tell; neither can block. PostToolUseFailure is a "working" heartbeat next to PostToolUse (a tool the user allowed may fail).
 */
export const HOOK_EVENTS = [
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'Stop',
  'StopFailure',
  'SubagentStart',
  'SubagentStop',
] as const;
export type HookEvent = (typeof HOOK_EVENTS)[number];

/** Name of the MCP server in mcp.json. Tool names seen by claude are mcp__gonogo__<tool>. */
export const MCP_SERVER_NAME = 'gonogo';
/** Clean Room (docs/clean-room-spec.md): the worktrees live in <home>/cleanroom/<name> on the branch gonogo/<name>. */
export const CLEAN_ROOM_DIR = 'cleanroom';
export const cleanRoomBranch = (name: string): string => `gonogo/${name}`;
/** Worktrees (docs/worktrees-spec.md): a plain worktree lives in <home>/worktrees/<name>, on the same branch name as a Clean Room. */
export const WORKTREE_DIR = 'worktrees';
/** The online documentation: the one address every install surface (startup, --help, doctor, the page) links to. The site has one version only, so the link is not versioned. */
export const DOCS_URL = 'https://gonogo.ulm0.com/';
export const MCP_TOOL_NAMES = ['send_message', 'list_roster', 'read_messages', 'go_nogo', 'task_list', 'task_create', 'task_update', 'task_handoff', 'station_suggest', 'knowledge_ask', 'mission_list', 'mission_create', 'mission_update', 'log_write', 'log_search', 'log_read', 'knowledge_propose', 'knowledge_list', 'board_read', 'board_write', 'livery_submit', 'hire_agent', 'review_read', 'review_note', 'start_agent', 'fire_agent'] as const;

/** Message outcome shown in the activity strip. See contract section 5 for the exact rules and notes. */
export const ACTIVITY_STATUSES = ['queued', 'held', 'delivered', 'read', 'undelivered', 'to_user'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/** Window-title glyph class. idle = U+2733 "✳", working = U+25D0/U+25D1, unknown = anything else or no title yet. */
export const TITLE_GLYPHS = ['idle', 'working', 'unknown'] as const;
export type TitleGlyph = (typeof TITLE_GLYPHS)[number];

/** Dialog kinds the terminal host can recognise on screen. */
export const DIALOG_KINDS = ['theme', 'login', 'trust', 'bypass', 'api_key', 'resume', 'permission', 'menu'] as const;
export type DialogKind = (typeof DIALOG_KINDS)[number];

/** Which flag carries the session id on a start. */
export const SESSION_FLAGS = ['session-id', 'resume'] as const;
export type SessionFlag = (typeof SESSION_FLAGS)[number];

/**
 * Error codes of the REST API and of HubError. HTTP status: 400, 401, 403, 404, 409, 413, 415, 500, and 503 for
 * `unavailable` (the web layer answers it while the hub has not started yet; the hub itself never throws it).
 */
export const API_ERROR_CODES = [
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'too_large',
  'unsupported',
  'internal',
  'unavailable',
  'rate_limited',
  'feature_off',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** What a chunk of browser input did to the draft latch (contract 4.6). `Hub.onUserInput` returns it; web.ts uses it for size ownership. */
export const INPUT_EFFECTS = ['set', 'clear', 'none'] as const;
export type InputEffect = (typeof INPUT_EFFECTS)[number];

/** Names no agent may use: they are recipient aliases. */
export const RESERVED_NAMES = ['user', 'boss'] as const;

/* ---- limits shared by the hire form and the server ---- */
export const AGENT_NAME_PATTERN = '^[a-z0-9][a-z0-9-]{0,31}$';
export const AGENT_NAME_MAX = 32;
export const ROLE_MAX_CHARS = 4000;
export const DIR_MAX_CHARS = 1024;
export const SUBJECT_MAX_CHARS = 200;
export const BODY_MAX_CHARS = 20000;
export const MAX_AGENTS = 24;
/** Launch Window limits. The name goes into the subject of every message the schedule sends. */
export const SCHEDULE_NAME_MAX_CHARS = 60;
export const SCHEDULES_MAX = 50;
export const CRON_MAX_CHARS = 100;
/** Every message of a schedule has a subject that starts with this and the schedule's name. */
export const scheduleSubject = (name: string, subject: string): string => `Launch Window: ${name}${subject === '' ? '' : `: ${subject}`}`;

/** Uplink limits. The name goes into the subject of every message a delivery makes. */
export const UPLINK_NAME_MAX_CHARS = 60;
export const UPLINKS_MAX = 20;
/** How many recent deliveries an uplink keeps. */
export const UPLINK_DELIVERIES_MAX = 20;

/** Flight Plan limits and words (docs/flight-plan-spec.md). Open means any status but done. */
export const TASK_STATUSES = ['todo', 'doing', 'review', 'done', 'blocked'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_TITLE_MAX_CHARS = 200;
export const TASK_DETAIL_MAX_CHARS = 4000;
/** The text of one note a caller adds; the server adds the time and who. */
export const TASK_NOTE_MAX_CHARS = 200;
export const TASKS_OPEN_MAX = 500;
/** The message an agent gets when a task is assigned to it. */
/** Missions (docs/missions-spec.md): the statuses a mission moves between (any to any), and the limits of its fields. */
export const MISSION_STATUSES = ['planned', 'active', 'paused', 'done', 'aborted'] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];
export const MISSION_NAME_MAX_CHARS = 80;
export const MISSION_GOAL_MAX_CHARS = 2000;
export const MISSION_NOTE_MAX_CHARS = 200;
export const MISSIONS_OPEN_MAX = 50;
/** The closing ritual of a mission: at most this many items of at most this many characters. */
export const RITUAL_ITEMS_MAX = 20;
export const RITUAL_ITEM_MAX_CHARS = 200;
export const missionSubject = (name: string): string => `Mission: ${name}`;
export const taskSubject = (id: string, title: string): string => `Flight Plan: ${id} assigned to you: ${title}`;
/** Mission Log limits (docs/mission-log-spec.md). A tag is lowercase; the search never returns more than LOG_SEARCH_MAX hits. */
export const LOG_TITLE_MAX_CHARS = 200;
export const LOG_BODY_MAX_CHARS = 20_000;
export const LOG_ENTRIES_MAX = 2000;
export const LOG_TAGS_MAX = 8;
export const LOG_TAG_PATTERN = '^[a-z0-9][a-z0-9._-]{0,29}$';
export const LOG_QUERY_MAX_CHARS = 200;
export const LOG_SEARCH_MAX = 20;
/** Knowledge anchors on an entry (docs/features/knowledge-anchors.md): a literal text that must be in, or not in, a file of a repository. */
export const LOG_ANCHORS_MAX = 5;
export const LOG_ANCHOR_TEXT_MAX_CHARS = 200;
export const LOG_ANCHOR_FILE_MAX_CHARS = 300;
export const LOG_ANCHOR_ROOT_MAX_CHARS = 1024;
/** Plot Board (docs/plot-board-spec.md): the one plan of the room, `board.md`. At most this many characters. */
export const BOARD_MAX_CHARS = 10_000;
/** Black Box (docs/black-box-spec.md): what an event records, and how long its line is. `audit` is the Black Box's own note. */
export const AUDIT_KINDS = ['crew', 'redline', 'poll', 'answer', 'plan', 'uplink', 'config', 'audit'] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];
export const AUDIT_TEXT_MAX_CHARS = 200;
/** How a part of the server tells the Black Box of an event: names, ids and words of the server, never a text somebody wrote. */
export type AuditRecord = (kind: AuditKind, text: string) => void;
/** Downlink (docs/downlink-spec.md): what besides a message to the Director lands in his inbox. */
export const DOWNLINK_EVENT_KINDS = ['redline', 'notice', 'tminus', 'launch-window', 'uplink', 'flight-plan', 'livery', 'relief', 'permission', 'mission', 'review', 'startup', 'update', 'semantic', 'security'] as const;
export type DownlinkEventKind = (typeof DOWNLINK_EVENT_KINDS)[number];
/** How a part of the server tells the inbox of something the Director should see (`Downlink.post`). */
/** What a `permission` or `relief` event is about, for the buttons of a phone (docs/phone-approvals-spec.md): the dialog of an agent, or a hire request. */
export type DownlinkRef = { kind: 'permission'; agent: string; seq: number } | { kind: 'relief'; id: string };
export type DownlinkNotify = (kind: DownlinkEventKind, text: string, ref?: DownlinkRef) => void;
/** Phone approvals (Flight Rules): where a pending permission or hire request is sent to the Director's phone. `remote-control` starts nothing by itself: it allows `remoteControl` on an agent. */
export const PHONE_MODES = ['off', 'telegram', 'remote-control', 'both'] as const;
export type PhoneMode = (typeof PHONE_MODES)[number];
/** What an uplink understands: `generic` is any sender that signs its JSON, the others are the services of Relay (docs/relay-spec.md). */
export const UPLINK_KINDS = ['generic', 'github', 'linear', 'slack', 'telegram'] as const;
export type UplinkKind = (typeof UPLINK_KINDS)[number];
/** Slack and Linear make the signing secret themselves: the uplink takes theirs at create (and with Edit), it does not make one. */
export const UPLINK_GIVEN_SECRET_KINDS: readonly UplinkKind[] = ['linear', 'slack'];
/** Relay (docs/relay-spec.md): where Downlink items can be sent, and which of them. `message` is a message to the Director. */
export const RELAY_SERVICES = ['slack', 'telegram'] as const;
export type RelayService = (typeof RELAY_SERVICES)[number];
export const RELAY_FORWARD_KINDS = ['message', 'redline', 'tminus', 'flight-plan'] as const;
export type RelayForwardKind = (typeof RELAY_FORWARD_KINDS)[number];
/** Every message of an uplink has this subject. */
export const uplinkSubject = (name: string): string => `Uplink: ${name}`;
/** Body length sent to browsers inside ActivityItem; the log keeps the whole text. */
export const ACTIVITY_WIRE_BODY_CHARS = 2000;
/** Activity items a browser keeps (newest first). */
export const ACTIVITY_CLIENT_MAX = 200;

/* ---- wire constants ---- */
export const WS_PATH = '/ws';
export const API_PREFIX = '/api';
/**
 * WebSocket auth: the browser token travels in the Sec-WebSocket-Protocol request header, never in the URL (reverse
 * proxies log the request line, query string included, on every connect):
 *   new WebSocket(url, [WS_SUBPROTOCOL, WS_TOKEN_PROTOCOL_PREFIX + token])
 * The server selects WS_SUBPROTOCOL only, so the secret is not echoed. REST auth: Authorization: Bearer <browser token>.
 */
export const WS_SUBPROTOCOL = 'gonogo.v1';
export const WS_TOKEN_PROTOCOL_PREFIX = 'token.';
/**
 * The client splits one terminal input (a big paste) into pieces of at most this many UTF-16 code units, never between
 * the two halves of a surrogate pair, so that no frame comes near WS_MAX_FRAME_BYTES (constants.ts).
 */
export const WS_INPUT_CHUNK_CHARS = 32 * 1024;
/** The printed URL carries the token once, as http://host:port/#token=<64 hex>. The client moves it to storage and removes the fragment. */
export const TOKEN_FRAGMENT_KEY = 'token';
export const TOKEN_STORAGE_KEY = 'gonogo.token';
/**
 * Binary WebSocket frames (server to client) carry terminal bytes:
 *   byte 0      = WS_BINARY_OUTPUT (1)
 *   bytes 1..4  = attach seq, unsigned 32-bit big endian (the seq of the AttachFrame this output belongs to)
 *   bytes 5..   = raw pty output
 * The client drops a binary frame whose seq is not the current attach seq.
 */
export const WS_BINARY_OUTPUT = 1;

/* ---- client behaviour constants (shared so tests and UI agree) ---- */
export const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 10000] as const;
/** After this many failed reconnects in a row the pane says the server is gone (it keeps retrying at the last delay). */
export const RECONNECT_SERVER_GONE_AFTER = 3;
export const RESIZE_DEBOUNCE_MS = 120;
export const ENVELOPE_MS = 1400;
/** The store drops an envelope this long after it started. */
export const ENVELOPE_KEEP_MS = 2000;
/** The sequence chart: how far back an agent's state history reaches, and how many changes it keeps. */
export const HISTORY_WINDOW_MS = 600_000;
export const HISTORY_MAX = 60;
export const DOING_MAX_CHARS = 120;
export const FLOOR_COLUMNS = 4;
export const FLOOR_MIN_DESKS = 8;

/** Colours per state: used by the floor (SVG) and the UI (CSS) so both agree. Each is >= 4.5:1 on #232733 and on #1c1f27. */
export const STATE_COLORS: Record<AgentState, string> = {
  starting: '#8da2ff',
  idle: '#6fd49a',
  working: '#ffc857',
  needs_you: '#ff6b6b',
  stopped: '#8b93a7',
};
export const STATE_LABELS: Record<AgentState, string> = {
  starting: 'starting',
  idle: 'idle',
  working: 'working',
  needs_you: 'needs you',
  stopped: 'stopped',
};

/* ------------------------------------------------------------------------------------------------------------
 * Part 2. Wire types (browser <-> server) and persisted shapes
 * ---------------------------------------------------------------------------------------------------------- */

/** The room's keys as the page may see them: names, never a value (docs/features/room-keys.md). */
export interface RoomKeysView {
  keys: Array<{ name: string; /** ms epoch the value was set */ at: number; /** A Clean Room agent gets this key too. */ cleanRoom: boolean }>;
}

/** One MCP server of a Payload, in the shape of Claude Code's mcp.json: stdio has command, args and env; http and sse have url and headers. */
export interface McpServer {
  /** Absent means 'stdio'. */
  type?: 'stdio' | 'http' | 'sse';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}
/** Capabilities chosen for one agent (docs/payload-spec.md). Stored in agents.json in plain text, env and header values included. */
export interface Payload {
  /** Server name to config. The name is lowercase letters, digits, - and _ (at most 32); "gonogo" is reserved. */
  mcpServers?: Record<string, McpServer>;
  /** Absolute paths of skill folders (each holds a SKILL.md). Claude Code agents only. */
  skills?: string[];
}
/**
 * The room's Payload defaults an agent switches off (docs/payload-spec.md): server names and skill folder names. An agent-level field of its own, not part of
 * `Payload`, so that an older gonogo reading agents.json (it ignores a field it does not know) still starts after a downgrade.
 */
export interface PayloadOff {
  mcpServers?: string[];
  skills?: string[];
}
/** One MCP server of the room's Payload defaults as the page may see it: never an argument, a value of env or headers, or a query. */
export interface PayloadDefaultServer {
  name: string;
  type: 'stdio' | 'http' | 'sse';
  /** The command of a stdio server, or the origin (scheme and host) of a remote one. */
  target: string;
  /** How many arguments a stdio server has (their text can hold a token, so it is not shown). */
  args: number;
  /** The names of its env variables or headers (never their values). */
  names: string[];
}
export interface PayloadDefaultSkill {
  /** The folder's name: what an agent's own skill of the same name replaces and what it switches off. */
  name: string;
  path: string;
}
/** The room's Payload defaults for the page (Flight Rules, and the Payload fold of an agent). */
export interface PayloadDefaults {
  mcpServers: PayloadDefaultServer[];
  skills: PayloadDefaultSkill[];
}
/** The sandbox flavors of the Clean Room: how strong the wall is. CLEAN_ROOM_RUNTIMES is the one table of the runtime each engine names for one; the server, the checks and the page read it. */
export const CLEAN_ROOM_FLAVORS = ['docker', 'gvisor', 'microvm'] as const;
export type CleanRoomFlavor = (typeof CLEAN_ROOM_FLAVORS)[number];
/** The program that runs a Clean Room (its sandbox engine), apart from how strong the wall is (the flavor). The id is also the program's name on PATH. */
export const CLEAN_ROOM_ENGINES = ['docker', 'podman', 'nerdctl', 'sbx'] as const;
export type CleanRoomEngine = (typeof CLEAN_ROOM_ENGINES)[number];
export const CLEAN_ROOM_ENGINE_LABELS: Readonly<Record<CleanRoomEngine, string>> = { docker: 'Docker', podman: 'Podman', nerdctl: 'containerd (nerdctl)', sbx: 'Docker Sandboxes (sbx)' };
/** The runtime each engine names for a flavor (null: its own, runc, no --runtime flag). Docker Sandboxes take no runtime: every one is a microVM (effectiveFlavor). */
export const CLEAN_ROOM_RUNTIMES: Readonly<Record<CleanRoomEngine, Readonly<Record<CleanRoomFlavor, string | null>>>> = {
  docker: { docker: null, gvisor: 'runsc', microvm: 'io.containerd.kata.v2' },
  podman: { docker: null, gvisor: 'runsc', microvm: 'kata' },
  nerdctl: { docker: null, gvisor: 'io.containerd.runsc.v1', microvm: 'io.containerd.kata.v2' },
  sbx: { docker: null, gvisor: null, microvm: null },
};
/** The wall an agent really gets: Docker Sandboxes are always a microVM, whatever flavor is set. The step-up ranking reads this one. */
export const effectiveFlavor = (engine: CleanRoomEngine, flavor: CleanRoomFlavor): CleanRoomFlavor => (engine === 'sbx' ? 'microvm' : flavor);
/** Which engines answer and which flavors the room's engine has a runtime for: the page shows the others as not installed, and the server refuses them. */
export interface CleanRoomFlavors {
  /** `docker` is always there; a flavor whose runtime the room's engine does not list is false. */
  available: Record<CleanRoomFlavor, boolean>;
  /** The room's default flavor. */
  default: CleanRoomFlavor;
  /** Why the list could not be read (Docker down): every flavor but `docker` is then unavailable. */
  note?: string;
  /** Whether `<program> version` answers, per engine (sbx is false with gonogo in a container). Absent from an older server. */
  engines?: Record<CleanRoomEngine, boolean>;
  /** The room's default engine. Absent from an older server: docker. */
  engine?: CleanRoomEngine;
}
/** Clean Room: the agent runs in a container on its own git worktree. `image` replaces GONOGO_CLEANROOM_IMAGE for this agent; `flavor` replaces the room's default sandbox flavor (absent: the room's). */
export interface CleanRoom {
  image?: string;
  flavor?: CleanRoomFlavor;
  /** The program that runs it; absent: the room's (docker when none). */
  engine?: CleanRoomEngine;
  /** The Anthropic API key stays out of this container (docs/features/egress.md): true, false, or absent to follow the room's setting. */
  egress?: boolean;
}
/** One user-scope MCP server of Claude Code as the page may see it: never an argument, a header or an env value. */
export interface GlobalMcpServer {
  name: string;
  type: 'stdio' | 'http' | 'sse';
  /** The command of a stdio server, or the origin (scheme and host) of a remote one. */
  target: string;
  /** Set when a room default of the same name replaces it for the agents of this room. */
  overriddenBy: 'room' | null;
}
/** The room's switches for the global servers: host agents (on by default) and Clean Room agents (off by default). */
export interface GlobalMcp {
  host: boolean;
  cleanRoom: boolean;
}
/** What the page shows: the switches, the servers that are read from the user's own config, and where they come from. */
export interface GlobalMcpView extends GlobalMcp {
  source: string;
  servers: GlobalMcpServer[];
  /** Names added since the last start that looked, with their targets: still in the config, for the banner. */
  added?: Array<{ name: string; target: string; was?: string }>;
}
/** Auto-review (docs/auto-review-spec.md): the room's setting. Off by default; turning it on or changing what it watches needs a step-up. */
export interface AutoReviewSettings {
  enabled: boolean;
  /** Post a finished review without the Director's click. Needs a step-up. */
  autoPost: boolean;
  /** `owner/repo` of the repos watched. */
  repos: string[];
  /** GitHub logins whose pull requests are reviewed; empty means the room's own gh login only. */
  authors: string[];
  /** The roster positions that review (default rso and retro). */
  positions: string[];
  model: string | null;
  maxUsdPerPr: number;
  maxUsdPerDay: number;
  maxLines: number;
  maxFiles: number;
  focus: string;
  ignorePaths: string[];
}
export type AutoReviewStatus = 'queued' | 'running' | 'done' | 'posted' | 'skipped' | 'superseded' | 'failed';
/** One review job: a pull request head. Skipped ones say why. */
export interface AutoReviewJob {
  id: string;
  /** `owner/repo#N@sha`: the dedupe key. */
  key: string;
  repo: string;
  pr: number;
  sha: string;
  title: string;
  status: AutoReviewStatus;
  reason?: string;
  /** Skipped by the eligibility gate (judged again at the next poll), not by the Director or a failure. */
  gate?: boolean;
  /** The Flight Plan task of the job, once it has one, and the mission that holds its cap. */
  task?: string;
  mission?: string;
  /** The reviewer agents of the job (made for it, removed when they submit or the job ends). */
  reviewers?: string[];
  /** The reviewers that have submitted. */
  submitted?: string[];
  /** The review comment on GitHub, once posted. */
  url?: string;
  at: number;
}
/** What the reviewers of one job wrote, cleaned: the draft the Director reads before POST. */
export interface AutoReviewDraft {
  job: string;
  repo: string;
  pr: number;
  sha: string;
  parts: Array<{ position: string; summary: string; findings: Array<{ file: string; line: number; severity: string; text: string }>; dropped: string[] }>;
  /** Dollars the job's mission has spent (an estimate), when known. */
  usd?: number;
  /** The job spent more than its per-PR cap (the cap is soft): it is never auto-posted, only posted by a click. */
  overCap?: boolean;
}
export interface AutoReviewView {
  settings: AutoReviewSettings;
  /** Newest first. */
  jobs: AutoReviewJob[];
  lastPoll: { at: number; error: string | null } | null;
}
/** The room's egress setting: a Clean Room agent holds no Anthropic API key, a proxy of gonogo's holds it. Off by default. */
export interface EgressSettings {
  anthropic: boolean;
}
/** Worktree: the agent starts in its own git worktree and branch of the repository of `dir`, on the host. No fields yet (an object so one can come later without a migration). */
export type Worktree = Record<string, never>;
export interface WorktreeStatus {
  path: string;
  branch: string;
  /** The folder is made (an agent that never started has none). */
  exists: boolean;
  /** Uncommitted changes in it. */
  dirty: boolean;
  /** Commits on the branch that the repository's checked-out branch does not have. */
  ahead: number;
  /** The branch is in the checked-out branch already. */
  merged: boolean;
}

/** Remote Control: the agent is started with `--remote-control`, so the Director can approve in the Claude app. No fields yet. Claude Code only, never with a Clean Room. */
export type RemoteControl = Record<string, never>;
/**
 * Tool permissions (docs/features/permissions.md): what an agent's harness may do without asking (`allow`), must ask about (`ask`)
 * or may never do (`deny`), as Claude Code's own rules (`Bash`, `Edit`, `Bash(git:*)`, `WebFetch(domain:example.com)`). Claude Code only.
 * Lists are never empty: a list with no entry is absent, and an agent with none has no `permissions`.
 */
export const PERMISSION_LISTS = ['allow', 'ask', 'deny'] as const;
export type PermissionList = (typeof PERMISSION_LISTS)[number];
export type PermissionRules = Partial<Record<PermissionList, string[]>>;
/** One rule: a tool name, then an optional specifier in parentheses on one line. A leading `mcp__gonogo` is gonogo's own and is refused. */
export const PERMISSION_RULE_PATTERN = '^[A-Za-z][A-Za-z0-9_.-]{0,99}(\\([^\\x00-\\x1f\\x7f]{1,200}\\))?$';
export const PERMISSION_RULES_MAX = 50;
/** The tools the form lists first. Hints, not a list: any rule that matches the pattern is taken. */
export const COMMON_TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch'] as const;
/** Flight Rules: the rules of every Claude Code agent that has none of its own. */
export interface PermissionDefaults {
  permissions: PermissionRules;
}
/**
 * Start again after a server restart (docs/autostart-spec.md): `boss` starts only the boss (the default, as always), `running` starts the
 * agents that were running when the server stopped (the boss first, then waves), `off` starts nobody. `carryOn` sends one message to an
 * agent that was cut in the middle of a turn.
 */
/**
 * Subagents (docs/subagents-spec.md): `allow` leaves Claude Code as it is, `limit` caps the helpers running at once (CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS;
 * Claude Code does not apply it under ultracode), `none` denies the Agent tool. One setting for the room, Claude Code agents only.
 */
export const SUBAGENT_MODES = ['allow', 'limit', 'none'] as const;
export type SubagentMode = (typeof SUBAGENT_MODES)[number];
export const SUBAGENT_LIMIT_MAX = 20;
export interface SubagentSettings {
  mode: SubagentMode;
  /** Used when the mode is `limit`; kept when it is not. */
  limit: number;
}
/** Co-author (docs/coauthor-spec.md): the room's switch for the `Co-Authored-By: <agent> (gonogo)` line an agent's commits carry. On by default. */
export interface CoauthorSettings {
  enabled: boolean;
  /** The footer of the pull requests an agent writes: Claude Code's `attribution.pr` is set to PR_FOOTER (src/server/launcher.ts). On by default. */
  prFooter: boolean;
}
/** The line every pull request an agent writes ends with, in place of Claude Code's own. */
export const PR_FOOTER = `🤖 Generated with [gonogo](${DOCS_URL})`;
export const STARTUP_POLICIES = ['boss', 'running', 'off'] as const;
export type StartupPolicy = (typeof STARTUP_POLICIES)[number];
export interface StartupSettings {
  policy: StartupPolicy;
  carryOn: boolean;
  /** The boss may start a stopped agent with `start_agent` (default on). */
  bossMayStart: boolean;
}
/** ALL STOP and ALL RESUME: who was held or resumed, and who was left alone (stopped, at a dialog, without hooks). */
export interface HoldAllResult {
  held: string[];
  skipped: string[];
}
export interface ResumeAllResult {
  resumed: string[];
}
/** An agent that was running when the server last stopped (run-state.json), and whether it was in a turn. */
export interface RunEntry {
  name: string;
  working: boolean;
}
/** Subagents (docs/subagents-spec.md): what the hooks say of the helpers a Claude Code agent started. `types` is each running one's `agent_type`, by name and count. */
export interface SubagentsView {
  running: number;
  started: number;
  types: Record<string, number>;
}
/** One agent as stored in <home>/agents.json (inside RosterFile). */
export interface AgentRecord {
  name: string;
  role: string;
  /** Absolute path as typed (normalised with path.resolve). Checked on hire and edit, and again at every start. */
  dir: string;
  mode: PermissionMode;
  /** UUID passed to --session-id / --resume. Updated when a UserPromptSubmit hook reports a different session_id (after /clear). */
  sessionId: string;
  /** Desk index on the floor. The boss is always 0. */
  desk: number;
  boss: boolean;
  createdAt: number;
  /** Id of a roster position (src/shared/positions.ts); absent for a custom role. Only sets the accent colour and the call sign shown. */
  position?: string;
  /** Absent means 'claude'. */
  provider?: Provider;
  /** Provider 'custom' only: the command to run, a JSON array of strings or words separated by spaces (same rules as GONOGO_AGENT_CMD). */
  command?: string;
  /** Auto-review's reviewer: read-only for the job. No global or room MCP servers, no keys, no skills, and the tools that write or reach out are denied. */
  reviewOnly?: true;
  /** Absent means none. Never an empty object. */
  payload?: Payload;
  /** Room Payload defaults this agent switches off. Absent means none. */
  payloadOff?: PayloadOff;
  /** Absent means the agent runs on the host. Claude Code agents only. */
  cleanRoom?: CleanRoom;
  /** Absent means the agent starts in `dir`. Never together with cleanRoom. */
  worktree?: Worktree;
  /** Absent means off. */
  remoteControl?: RemoteControl;
  /** Absent means the room's rules (Flight Rules), or none. Claude Code only. */
  permissions?: PermissionRules;
  /** Absent means it follows the room's startup policy; `false` is never started again by it. */
  autostart?: false;
  /** Absent follows the room's co-author setting; `false` keeps the co-author line off for this agent. */
  coauthor?: false;
  /** The Director stopped this agent and it has not been started since: FLIGHT's `start_agent` is refused. Cleared by any start. */
  stoppedBy?: 'director';
  /** Engine Bay: the model passed as `--model` (MODEL_PATTERN); absent means the CLI's own default. Only for a provider with PROVIDER_INFO.model. */
  model?: string;
  /** Claude Code only: `--effort` at every start; absent means the CLI's own. */
  effort?: Effort;
  /** Clearance: the names of the keys set for this agent and the ms epoch each was set. The values live in keys.json, never here. Absent means none. */
  keys?: Record<string, number>;
  /**
   * An engine that names its own sessions (opencode `ses_...`): the session to resume, valid while `for` is still `sessionId` (a switch gives
   * a new sessionId, so the old engine's session is not resumed). Set from the session id its hooks report. Absent: a new session.
   */
  engineSession?: { for: string; id: string };
  /** Hired by the boss on its own, inside the Relief rules (docs/hire-fire-spec.md), not by the Director's hand or GO. Set by Relief's call only, never by a request. */
  hiredBy?: 'boss';
  /** The Director marked it: the boss's `fire_agent` never stops it. Absent: it can be stopped (only the boss is fixed). */
  protected?: true;
}
export interface RosterFile {
  version: 1;
  agents: AgentRecord[];
}

/** Hold: the needsReason of an agent the Director put on hold (a Redline trip by hand, cleared by resume). */
export const HOLD_REASON = 'on hold';
/** A hold, with or without the reason it was put on ("on hold: task t9 reached the cap its link allows"). */
export const isHoldReason = (reason: string | null | undefined): boolean => reason === HOLD_REASON || (typeof reason === 'string' && reason.startsWith(`${HOLD_REASON}: `));

/** Telemetry: one tool call of an agent, from its PreToolUse and PostToolUse (or PostToolUseFailure) hooks. */
export interface ToolCall {
  /** ms epoch of the PreToolUse hook. */
  at: number;
  /** null while no Post hook came (still running, or interrupted). */
  ms: number | null;
  tool: string;
  /** One line, like AgentView.doing ("Bash: npm test"). */
  summary: string;
  failed: boolean;
}

/** Telemetry keeps this many calls per agent, in memory and in telemetry.jsonl. */
export const TELEMETRY_PER_AGENT = 200;

export interface HeldInfo {
  kind: HeldKind;
  /**
   * Exact text for the floor and the strip: "held: text in ana's input", "held: pointer not confirmed within 2 s", or
   * (unconfirmed, no hook ever reached the hub from this process) "held: no hook has reached gonogo from ana; is its folder trusted?".
   */
  text: string;
}

export interface ExitSummary {
  code: number | null;
  signal: number | null;
  at: number;
  /** true when the user (or shutdown) asked for it. */
  requested: boolean;
  /** One line for the UI: "exited with code 1: No conversation found with session ID: ..." */
  text: string;
}

/** One state change of an agent, for the sequence chart. */
export interface StateChange {
  state: AgentState;
  /** ms epoch (server time). */
  at: number;
}

/** What browsers see of an agent. The hub sends a whole AgentView in every AgentFrame. */
export interface AgentView {
  name: string;
  role: string;
  dir: string;
  mode: PermissionMode;
  desk: number;
  boss: boolean;
  /** `boss` when FLIGHT hired it by rule (the roster tile shows "hired by flight"), and when (ms epoch). */
  hiredBy?: 'boss';
  hiredAt?: number;
  /** ms epoch of its hire: older messages with its name are of another agent, since removed. Absent from an older server. */
  createdAt?: number;
  /** The Director protected it from `fire_agent` (FLIGHT is always protected). */
  protected?: boolean;
  state: AgentState;
  /** ms epoch of the last state change. */
  stateSince: number;
  needsKind: NeedsKind | null;
  /** Exact text, for example "startup dialog: answer it in the terminal" or "permission request: Bash: git push origin main". */
  needsReason: string | null;
  /** Which permission dialog is open: counts up with every PermissionRequest of this agent, null unless needsKind is 'permission'. `AnswerRequest.needSeq` names it. */
  needSeq: number | null;
  /** The agent's pi keeps a direct line to gonogo: a NO-GO can carry a reason. Absent: no. */
  linked?: true;
  /** Non-null while a stop, restart or remove is running. Routing treats 'stopping' and 'removing' as stopped. */
  transition: Transition | null;
  /** The user typed text into this agent's input and has not pressed Enter or Ctrl-C yet, and the box has not been empty for a second (30 min expiry). A lone Escape does not end it. */
  draft: boolean;
  /** Set when queued mail cannot be delivered because of the draft latch or an unconfirmed pointer. */
  held: HeldInfo | null;
  /** Messages waiting for a pointer (status queued or held). */
  queued: number;
  /** The roster differs from the running configuration (role, dir or mode edited): restart to apply. */
  dirty: boolean;
  /** Counts spawns of this agent in this server run; 0 = never started. A change tells the client to re-attach. */
  generation: number;
  exit: ExitSummary | null;
  /** Roster position id, or null. */
  position: string | null;
  provider: Provider;
  /** The custom command as stored, or null. */
  command: string | null;
  /** The payload as stored (env and header values included), or null. */
  payload: Payload | null;
  /** The room's Payload defaults this agent switches off, or null. */
  payloadOff: PayloadOff | null;
  /** The Clean Room as stored, or null: the branch and the worktree path follow from the name (cleanRoomBranch, CLEAN_ROOM_DIR). */
  cleanRoom: CleanRoom | null;
  /** The worktree setting as stored, or null: the branch and the path follow from the name (worktreeBranch, worktreePath). */
  worktree: Worktree | null;
  /** Remote Control as stored, or null. */
  remoteControl: RemoteControl | null;
  /** The agent's own tool rules as stored, or null (the room's apply, if any). */
  permissions: PermissionRules | null;
  /** false: the room's startup policy does not start this agent again. */
  autostart: boolean;
  /** false: this agent's commits carry no co-author line (the room's setting decides otherwise). */
  coauthor: boolean;
  /** The model as stored, or null for the CLI's default. */
  model: string | null;
  /** The effort as stored, or null for the CLI's own. Only Claude Code takes one. */
  effort: Effort | null;
  /** Clearance: key name to when it was set. Names only: a value is never sent to a browser. */
  keys: Record<string, number>;
  /**
   * What the agent last did, one line for its console tile: the tool call of the latest PreToolUse hook, formatted like
   * the permission reason without its prefix ("Bash: npm test -- export"), at most DOING_MAX_CHARS. null before the
   * first tool call of this process and for a custom agent.
   */
  doing: string | null;
  /** The subagents of this agent that are running now (SubagentStart without a Stop yet, silent for less than 30 minutes), and how many started in this process. */
  subagents: SubagentsView;
  /**
   * State changes, oldest first: every change of the last HISTORY_WINDOW_MS plus the one before them (so the chart knows the
   * state at the left edge), at most HISTORY_MAX. Memory only; the last entry is the current state.
   */
  history: StateChange[];
  /**
   * Engine switch (docs/engine-switch-spec.md): the engine an edit asked for while the agent was working. It is applied (the agent
   * restarts on it) when the turn ends; its mail waits until then. null or absent: none pending (absent from an older server).
   */
  pendingEngine?: Provider | null;
  /**
   * ms epoch of the end of the last finished turn (a Stop hook), with or without a readable text; null before the first. It stays
   * across a restart of the agent and of gonogo, so it can be older than the newest message to the agent: compare the two. The text itself is not in the view: GET /api/agents/<name>/said. Absent from an older server.
   */
  answeredAt?: number | null;
}
/** What an agent said when a turn ended. */
export interface LastSaid {
  at: number;
  /** Plain text, at most BODY_MAX_CHARS. */
  text: string;
  truncated: boolean;
}
/**
 * GET /api/agents/<name>/said. `said` is the text of the last turn (its `at` equals the view's `answeredAt`), null when that turn had none
 * or there was no turn yet. `earlier` is what the agent said before that, newest first, without `said`: ANSWERS_KEPT texts in all.
 */
export interface SaidAnswers {
  said: LastSaid | null;
  earlier: LastSaid[];
}
/** The answers of one agent as <home>/answers.json keeps them, newest first. */
export interface SavedAnswers {
  name: string;
  answeredAt: number | null;
  said: LastSaid[];
}
/** What the hub needs of the answers file: what the last run left, and the whole set after every change. Neither throws or waits. */
export interface AnswerStore {
  saved(): SavedAnswers[];
  save(all: SavedAnswers[]): void;
}

/** One position's answer in a T-minus poll. */
export interface PollEntry {
  agent: string;
  vote: PollVote | null;
  /** One sentence from the agent, '' until it votes ('stopped' when its process ended during the poll). */
  reason: string;
  /** ms epoch of the vote, or null. */
  at: number | null;
}
/** The one poll the hub keeps in memory (never persisted). */
export interface PollView {
  id: number;
  startedAt: number;
  status: PollStatus;
  entries: PollEntry[];
  /** One line for the wall display, for example "waiting for guido, fido" or "no-go: simsup". */
  note: string;
  /** Static fire: what is under test. Absent on a T-minus poll. */
  subject?: string;
}
/** Max Q: a limit on how many agents work at once. limit null = off. */
export interface GovernorView {
  limit: number | null;
  /** Agents in state working now. */
  working: number;
  /** Messages from agents that wait only because the limit is reached. */
  holding: number;
}

/** Propellant: rolling token windows. day = 24 h, week = 7 days, month = 30 days. */
export const FUEL_WINDOWS = ['5h', 'day', 'week', 'month'] as const;
export type FuelWindow = (typeof FUEL_WINDOWS)[number];
/** A token limit per window; a missing window has no limit. */
export type FuelLimits = Partial<Record<FuelWindow, number>>;
export interface FuelGauge {
  /** Tokens counted in each window: input + cache creation + output (cache reads are not counted). */
  used: Record<FuelWindow, number>;
  limits: FuelLimits;
}
/** One window of the Claude plan, as Claude Code's status line reports it (docs/quota-spec.md). */
export interface PlanWindow {
  /** Percent of the window used, 0 to 1000 (over 100 is possible). */
  pct: number;
  /** Epoch ms when the window resets. */
  resetsAt: number;
}
/** The plan's own number: the windows still open, when the newest report came and from which agent. Absent without a source. */
export interface PlanQuota {
  fiveHour?: PlanWindow;
  sevenDay?: PlanWindow;
  at: number;
  source: string;
  /** The report is older than 15 minutes. */
  stale: boolean;
}
/** Token use of the room and of each agent that used any or has a limit. */
export interface PropellantView {
  room: FuelGauge;
  agents: Record<string, FuelGauge>;
  /** The plan quota from the status line; absent for an API-key or Bedrock room, or before the first report. */
  plan?: PlanQuota;
  /** The same use in dollars at list prices (docs/cost-spec.md). */
  cost: CostView;
}
/** A budget in dollars per window; a missing window has none. */
export type Budget = Partial<Record<FuelWindow, number>>;
export interface CostGauge {
  /** Dollars of the priced use in each window (an API-equivalent estimate, not a bill). */
  usd: Record<FuelWindow, number>;
  /** Tokens (input + cache creation + output) in each window that could not be priced: an old ledger line or a model with no price. */
  unpriced: Record<FuelWindow, number>;
  budget: Budget;
  /** Of `usd`, the dollars per window that are an ESTIMATE for models with no price (at the provider's highest price), not confirmed by the Director. Absent when there are none. */
  estimated?: Record<FuelWindow, number>;
}
/** One local calendar day of spend. */
export interface DayCost {
  /** YYYY-MM-DD in the server's local time. */
  date: string;
  usd: number;
  unpriced: number;
  byAgent: Record<string, number>;
}
/** What a mission or a task has cost, from the ledger lines that carry its id (the last 31 days kept), and the mission's budget. */
export interface SpendOf {
  usd: number;
  /** Tokens that could not be priced: an old ledger line or a model with no price. */
  unpriced: number;
  /** Dollars the mission may spend in all; absent when it has no budget (a task has none). */
  budget?: number;
}
/** One scope of GET /api/cost: the room, or one agent, or one day. */
export interface CostScope {
  /** Dollars of the priced use, an API-equivalent ESTIMATE at list prices (tokens times price), never a bill. This is the one basis of the headline, the budgets and Redline. */
  usd: number;
  /** The same dollars by kind of token. */
  usdSplit: { input: number; output: number; cacheWrite: number; cacheRead: number };
  /** The tokens that were priced, by kind. */
  tokens: { input: number; output: number; cacheWrite: number; cacheRead: number };
  /** Tokens (all kinds) that could not be priced: an old ledger line (no model). */
  unpriced: number;
  /** Of `usd`, the part that is an ESTIMATE for models with no price anywhere, charged at the provider's highest price: "estimated (unpriced)". */
  estimated?: number;
}
export interface CostAgentScope extends CostScope {
  /** Dollars the engine itself reported for its sessions in the window (at least this much), or null when it reported none: Claude Code's status line only. Shown beside the estimate, never added to it. */
  reported: number | null;
  /** What the agent has: a reported figure, an estimate only, or neither. */
  basis: 'reported' | 'estimated' | 'none';
  /** Sessions the engine reported on in the window. */
  sessions: number;
}
export interface CostRoomScope extends CostScope {
  /** The sum of the reported dollars of the agents that have any (not the room's total: see reportedAgents), or null when none does. */
  reported: number | null;
  reportedAgents: { have: number; of: number };
}
export interface CostDay extends CostScope {
  /** YYYY-MM-DD in the server's local time. */
  date: string;
  byAgent: Record<string, number>;
  /** Reported dollars that arrived that day, or null. */
  reported: number | null;
}
/** GET /api/cost?days=N (docs/features/cost.md): what the ledger says for the last N local calendar days. */
export interface CostReport {
  currency: string;
  /** Always true: nothing here is a bill. */
  estimate: true;
  /** A day is a LOCAL calendar day of the server (its time zone), from midnight to midnight. */
  dayBoundary: 'local';
  /** First and last day covered (YYYY-MM-DD, local). */
  from: string;
  to: string;
  room: CostRoomScope;
  agents: Record<string, CostAgentScope>;
  days: CostDay[];
  /** Models seen in the window that have no price (their tokens are in `unpriced`, never costed). */
  unpricedModels: string[];
  /** The same models with their estimate and whether the Director counted it against the budgets. */
  unpricedEstimates?: UnpricedEstimate[];
  /** True when the ledger was cut inside the window (it keeps 31 days), so the oldest days are short. */
  partial: boolean;
  /** Sessions the engines reported on in the window. */
  sessions: number;
  /** Epoch ms of the oldest ledger line that carries a model, so it can be priced; null when none does. */
  pricedSince: number | null;
  /** When the default prices were copied; the owner's own rows win over them. */
  priceAsOf: string;
  /** The days of the report by engine, provider and model, each with its agents. */
  breakdown?: FuelBreakdownRow[];
}
/** A model with no price in the table or the bundled snapshot: estimated at the provider's highest price, and counted against a dollar budget only once confirmed. */
export interface UnpricedEstimate {
  model: string;
  usd: number;
  confirmed: boolean;
}
/** One row of the use by engine, provider and model (an old ledger line says `unknown`). */
export interface FuelBreakdownRow {
  engine: string;
  provider: string;
  model: string;
  /** Input + cache write + output tokens, and the cache reads on their own. */
  tokens: number;
  cacheRead: number;
  /** Dollars of the priced use: an estimate at list prices. A free model is priced at 0. */
  usd: number;
  unpriced: number;
  /** The model has a price row of zeros: free to use, which is not the same as unpriced. */
  free: boolean;
  /** Claude Code, or pi through it (provider `claude-code`), with a claude.ai plan quota in the room: this use counts against the plan. Everything else is API or another provider. */
  claudePlan: boolean;
  /** The model has no price in the table or the snapshot: `usd` is an estimate at the provider's highest price. */
  estimated?: boolean;
  agents: Record<string, { tokens: number; usd: number; unpriced: number }>;
}
export interface CostView {
  room: CostGauge;
  agents: Record<string, CostGauge>;
  /** By mission id and by task id, for the ones that spent or have a budget. Absent from an older server. */
  missions?: Record<string, SpendOf>;
  tasks?: Record<string, SpendOf>;
  /** Docking: what the task of each linked task that has a cap has cost, by link id. */
  links?: Record<string, SpendOf>;
  /** The last 14 local calendar days, oldest first. */
  days: DayCost[];
  /** Epoch ms of the oldest ledger line that carries a model, so it can be priced; null when none does. */
  pricedSince: number | null;
  /** By window: the use by engine, provider and model, each with its agents. The room total is their sum. */
  breakdown?: Record<FuelWindow, FuelBreakdownRow[]>;
  /** The gauges of the engine and provider budgets, by `engine:<name>` / `provider:<name>`. */
  groups?: Record<string, CostGauge>;
  /** Models estimated at the provider's highest price, and whether each is counted against the budgets. */
  unpricedEstimates?: UnpricedEstimate[];
}

/** The history of triggers (docs/features/triggers.md): what fired by itself or came in from outside. `uplink` is a webhook delivery, `telegram` an update read by long polling, `schedule` a Launch Window run, `docking` a hand-off to or a call from a station. */
export const TRIGGER_KINDS = ['uplink', 'telegram', 'schedule', 'docking'] as const;
export type TriggerKind = (typeof TRIGGER_KINDS)[number];
export interface TriggerEntry {
  /** Epoch ms. */
  at: number;
  kind: TriggerKind;
  /** The id of what fired: an uplink (u1), a schedule (s1), a dock, or `telegram`. */
  source: string;
  /** Its name at that time. */
  name: string;
  /** The service of an uplink (github, slack, linear, telegram, generic). */
  service?: string;
  /** How it ended: the status of the message it made (queued, held, delivered, read, undelivered, to_user), or answered, ignored, refused, failed. */
  outcome: string;
  /** The first 160 characters of the payload, one line, secrets replaced; never a header or a whole body. */
  what: string;
  /** The id of the message it made. */
  message?: string;
  /** The agent it was sent to. */
  agent?: string;
  /** The reason, for a refusal or a failure (cut, secrets replaced). */
  note?: string;
}
/** GET /api/triggers?kind=&source=&outcome=&limit=. Newest first. */
export interface TriggerQuery {
  kind?: TriggerKind;
  source?: string;
  outcome?: string;
  limit?: number;
}

/** Launch Window: a message sent by itself on a cron rule (docs/launch-window-spec.md). One entry of schedules.json. */
export interface Schedule {
  /** s1, s2, ... */
  id: string;
  /** At most SCHEDULE_NAME_MAX_CHARS characters on one line. */
  name: string;
  /** Agent name or "boss". */
  to: string;
  /** The text after "Launch Window: <name>: " in the subject of the message; may be empty. */
  subject: string;
  body: string;
  /** Five-field cron rule (src/shared/cron.ts), in the server's local time zone. */
  rule: string;
  enabled: boolean;
  createdAt: number;
  /** ms epoch of the last run (a fire or Run now), or null. */
  lastRunAt: number | null;
  /** What the hub answered at the last run, one line, or null. */
  lastResult: string | null;
}
/** A schedule as browsers get it: with the time of its next fire (null when it is off). */
export interface ScheduleView extends Schedule {
  nextAt: number | null;
}

/** What became of one delivery: the hub's status for a message that was made, `refused` for one that was not, `answered` for a ping or a challenge that got its answer and made no message. */
export interface UplinkDelivery {
  at: number;
  status: ActivityStatus | 'refused' | 'answered';
  /** One line: the message id and what the hub said, or why it was refused. */
  note: string;
}
/** Uplink: a webhook that starts work (docs/uplink-spec.md). One entry of uplinks.json. */
export interface Uplink {
  /** u1, u2, ... */
  id: string;
  /** At most UPLINK_NAME_MAX_CHARS characters on one line. */
  name: string;
  kind: UplinkKind;
  /** Agent name or "boss". */
  to: string;
  /** 32 random bytes in hex, or the signing secret of the service for a slack or linear uplink. Browsers get it only in the answer to create and rotate. */
  secret: string;
  enabled: boolean;
  createdAt: number;
  /** Newest first, at most UPLINK_DELIVERIES_MAX. */
  deliveries: UplinkDelivery[];
}
/** An uplink as browsers get it: without the secret. */
export type UplinkView = Omit<Uplink, 'secret'>;
/** The answer to create and rotate: the one time the secret is shown. */
export interface UplinkCreated extends UplinkView {
  secret: string;
}

/** Relay: how the last send to a target went. */
export interface RelayLast {
  at: number;
  ok: boolean;
  /** One line, never a token. */
  note: string;
}
/** Relay: a target as browsers get it. The token is never sent back. */
export interface RelayTargetView {
  /** The Slack channel id or the Telegram chat id. */
  to: string;
  last: RelayLast | null;
}
/** Default models: the room's model for each engine that takes one (PROVIDER_INFO.model), applied when an agent has none of its own. Names only, never a secret. */
export interface ModelDefaults {
  models: Partial<Record<Provider, string>>;
  /** Position id to a model for a Claude Code agent in that position; wins over `models.claude`, loses to the agent's own model. Absent from an older server. */
  positions?: Record<string, string>;
  /** Position models of the other engines with a model setting (pi, opencode, ...): engine to position id to model; the same rule as `positions` for Claude Code. Absent from an older server. */
  enginePositions?: Partial<Record<Provider, Record<string, string>>>;
  /** The room's default engine: preselects the hire form, and is what a hire without an engine (Relief, hire_agent) gets. Absent means Claude Code. Never `custom`. */
  engine?: Provider;
  /** The room's default effort for a Claude Code console with none of its own. Absent means the CLI's own. */
  effort?: Effort;
  /** The room's default permission mode: preselects the hire form, and is what a hire without a mode gets (bypassPermissions never: it falls back to default there). Absent means default. Ignored by an engine without permission modes. */
  mode?: PermissionMode;
  /** The room's default sandbox flavor of the Clean Room, for an agent with none of its own. Absent means docker. */
  sandbox?: CleanRoomFlavor;
  /** The room's default sandbox engine, for an agent with none of its own. Absent means docker. */
  sandboxEngine?: CleanRoomEngine;
}

/** Telegram inbound (docs/features/relay.md): by long polling, by a webhook (uplink or one set on the bot), or off. `note` never holds a token. */
export interface TelegramInbound {
  mode: 'off' | 'polling' | 'webhook' | 'uplink' | 'error';
  note: string;
}
export interface RelayView {
  slack: RelayTargetView | null;
  telegram: RelayTargetView | null;
  /** The kinds of item that are sent to every target, in the order of RELAY_FORWARD_KINDS. */
  forward: RelayForwardKind[];
  /** Phone approvals: where permissions and hire requests go (default off). */
  phone: PhoneMode;
  /** How Telegram messages reach gonogo. Absent from an older server. */
  telegramInbound?: TelegramInbound;
}
/** PUT /api/relay/slack and /api/relay/telegram. `token` may be left out to keep the one saved. */
export interface RelayTargetRequest {
  token?: string;
  to: string;
}
/** PUT /api/relay/forward. */
export interface RelayForwardRequest {
  kinds: RelayForwardKind[];
}

/** Docking (docs/docking-spec.md): the shape of a station name. It is the part of "name@station" after the @, and name@station must fit the 64 characters of `to`. */
export const STATION_NAME_PATTERN = '^[a-z0-9][a-z0-9-]{0,30}$';
export const DOCKS_MAX = 8;
/** One agent of a docked station, as its roster says. */
export interface DockedAgent {
  name: string;
  /** At most ROSTER_ROLE_CHARS characters. */
  role: string;
  state: AgentState;
  boss: boolean;
}
/** One docked station as browsers get it: never the secret. */
export interface DockView {
  /** Docking 2: events of ours that wait for this station to ack them. */
  waiting?: number;
  /** Docking 2: what this station may do with that one. */
  rules?: DockRules;
  /** The station id of the other side. */
  id: string;
  /** What the other side calls itself: the part after the @ in "name@station". */
  name: string;
  url: string;
  /** The address was changed and the station there has not yet proved it holds this dock's secret: nothing but the roster is asked of it. */
  unverified?: boolean;
  since: number;
  /** `new` before the first pull, `ok` when the last pull answered, `down` when it did not. */
  status: 'new' | 'ok' | 'down';
  /** When the last pull answered, or null. */
  seenAt: number | null;
  /** Why the last pull failed, one line, or null. */
  error: string | null;
  agents: DockedAgent[];
}
export interface DockingView {
  /** This station's own name. */
  station: string;
  docks: DockView[];
}
/** GET /api/docking/addresses: for the Address box when the page was opened as localhost. Not part of the state: only a login session (or the local socket) is told. */
export interface DockHints {
  /** The addresses of this computer a station on the network may be able to reach, best first. Empty when none is known (or not told to this sender). */
  addresses: string[];
  /** gonogo runs in a container: its own addresses are not the host's. */
  container: boolean;
}
/** POST /api/docking/code: the public address of this station, as the other side will reach it. */
export interface DockCodeRequest {
  url: string;
}
/** The answer to POST /api/docking/code. The code holds a one-time token, so it is shown once. */
export interface DockCode {
  code: string;
  expiresAt: number;
  /** Said when the address in the code works only on this computer. */
  warning?: string;
}
/** POST /api/docking/pair: the code from the other side, and the public address of this station. */
export interface DockPairRequest {
  code: string;
  url: string;
}
/** POST /api/docking/:id/handoff: a task of this board, and the agent of that station that gets it (optional). */
export interface DockHandoffRequest {
  task: string;
  assignee?: string | null;
  /** The terms of the offer (docs/docking-collab-spec.md): when, how urgent, whether the other station may pass it on, and the most it may spend. */
  due?: string;
  priority?: LinkPriority;
  onward?: boolean;
  budget?: number;
}
/**
 * A Director's go that travels to a docked station (docs/director-approval-spec.md). Built by the home server from a message of
 * its Director (a record with `via`), never by an agent, and carried inside the signed body of `/dock/message`. Words only: it
 * grants nothing on either server.
 */
export interface DirectorApproval {
  /** The Director's message id at home, e.g. "m4271". */
  id: string;
  /** The home room id. */
  room: string;
  via: DirectorChannel;
  /** When the Director said it. */
  at: number;
  /** at + DIRECTOR_APPROVAL_TTL_MS. */
  expires: number;
  /** The Director's message, verbatim, at most DIRECTOR_APPROVAL_MAX_CHARS. */
  words: string;
  /** The message his inReplyTo names, the body at most DIRECTOR_APPROVAL_MAX_CHARS. */
  answering: { from: string; subject: string; body: string };
}
/** An approval as the receiving station keeps it on the delivered message: `station` is the name of the dock that relayed it. */
export interface ReceivedApproval extends DirectorApproval {
  station: string;
}
/** What the receiving station did with an approval: `accepted`, or dropped (the message itself is delivered all the same); `unsupported` is the home side's reading of an older receiver. */
export type ApprovalOutcome = 'accepted' | 'not-trusted' | 'expired' | 'used' | 'invalid' | 'unsupported';
/** What crosses a dock as a message: `from` is an agent name of the sending station, `to` an agent name or "boss" of the receiving one. */
export interface StationMessage {
  from: string;
  to: string;
  subject: string;
  body: string;
  /** The hops of the message when it left, which count towards the hop limit of the station that gets it. */
  hops: number;
  /** The home Director's go, attached by the home server (send_message `approval`); checked by docking.ts before it reaches the hub. */
  approval?: DirectorApproval;
}

/** Flight Plan: one task of the board (docs/flight-plan-spec.md). One entry of tasks.json. */
export interface Task {
  /** t1, t2, ... */
  id: string;
  /** At most TASK_TITLE_MAX_CHARS characters on one line. */
  title: string;
  /** At most TASK_DETAIL_MAX_CHARS characters; may be empty. */
  detail: string;
  status: TaskStatus;
  /** An agent name, or null. */
  assignee: string | null;
  /** "user" (the Director) or the name of the agent that made it. */
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  /** The history, oldest first: "2026-11-17 14:03 UTC ana: status doing". */
  notes: string[];
  /** Docking: the name of the station this task was handed off to. The task is then done here. */
  handedOff?: string;
  /** Missions: the one mission this task serves (ms1, ...). The mission's task list is derived from this field. */
  missionId?: string;
  /** The roster position this task is for (autoscale hires that position when enough unassigned todo tasks name it). Set only by the boss or the Director; never from a docked station. */
  position?: string;
  /** Docking 2: the one incoming link of this task (it was handed to this station), `dl_` and 16 hex. */
  link?: string;
  /** Docking 2: the links of this task to other stations (it was handed off), at most 10. */
  links?: string[];
  /** Docking 2: the notes of this task stay here: its status events leave without their text. */
  localNotes?: boolean;
  /** Docking 2: the other station gave this task back (it reopened here as todo), or this station gave it back (it is done here). */
  returned?: boolean;
}

/* ---- Docking 2: links (docs/docking-collab-spec.md) ---- */
export const LINK_STATES = ['offered', 'accepted', 'delivered', 'returned', 'recalled', 'done', 'detached', 'refused'] as const;
export type LinkState = (typeof LINK_STATES)[number];
export const LINK_PRIORITIES = ['low', 'normal', 'high'] as const;
export type LinkPriority = (typeof LINK_PRIORITIES)[number];
/** A deliverable: a link to where the work is, never its body. `ref` is checked by kind; a URL is never fetched. */
export const DELIVERABLE_KINDS = ['pr', 'branch', 'commit', 'file', 'url'] as const;
export interface Deliverable {
  kind: (typeof DELIVERABLE_KINDS)[number];
  ref: string;
  label: string;
}
/** What a dock may do, per station (docs/docking-collab-spec.md, section 4): `handoff: ask` shows the Director the full text before it leaves. */
export interface DockRules {
  handoff: 'ask' | 'allow';
  /** `off` refuses every task from this station; `auto` takes it. */
  incoming: 'auto' | 'off';
  /** A delivery closes the sender's task at once. */
  autoAccept: boolean;
  /** Hours of silence on an accepted link before this station's boss is told; 0 is never. */
  staleHours: number;
  /** Messages from this dock may carry its Director's go (docs/director-approval-spec.md): typed to the agent as his words. Default off; words only, never step-up, a gate or a poll. */
  trustApprovals: boolean;
  /** The boss of this station may ask this dock for knowledge with the `knowledge_ask` tool (an agent-started request that leaves for another station). Default off; the Director's own ask on the page needs no rule. */
  ask: boolean;
  /** This station answers this dock's knowledge requests, from the entries and claims the Director marked shareable for it only. Default off. */
  serve: boolean;
  /** This station tells the other what a task it holds for it has cost (dollars to the cent, an estimate, nothing else). Default off. */
  reportCost: boolean;
}
/** A hand-off that waits for the Director's answer: exactly what would leave. */
export interface HandoffAsk {
  id: string;
  dock: string;
  dockName: string;
  task: string;
  assignee: string | null;
  title: string;
  detail: string;
  due: string | null;
  priority: LinkPriority;
  onward: boolean;
  budget: number | null;
  at: number;
}
/** One entry of a trail: who, what, when. `by` is `<agent>@<station>`, never a bare name. */
export interface LinkEventView {
  link: string;
  /** `us` or `them`: whose event it is. */
  from: 'us' | 'them';
  seq: number;
  at: number;
  kind: string;
  by: string;
  text: string;
  status?: TaskStatus;
  attachments?: Deliverable[];
  /** A status that a station further on reported through this one: its name (display text only). */
  via?: string;
  /** On a `lost` event: the first `seq` it stands for (it covers `from` to `seq`). */
  first?: number;
}
/** One hop of a chain of hand-offs: display text, never an address. */
export interface ChainHop {
  station: string;
  task: string;
}
/** One link, for the cards and the board: counts, states and cleaned titles only. */
export interface LinkView {
  id: string;
  /** `task` (default) or `mission`: a mission is offered like a task and the receiver reports counts, never titles. */
  kind?: 'task' | 'mission';
  role: 'sender' | 'receiver';
  peer: string;
  peerName: string;
  /** The task on this station that the link is bound to. */
  mine: string;
  /** The task of the other station, or null before it said. */
  theirs: string | null;
  state: LinkState;
  /** The last status the receiver reported (or that this station's task has, as receiver). */
  peerStatus: TaskStatus | null;
  title: string;
  due: string | null;
  priority: LinkPriority;
  onward: boolean;
  budget: number | null;
  /** The stations above this one, from the first sender: `A/t4 → B/t9` (this station is the last). Display text, checked, never acted on. */
  chain?: ChainHop[];
  /** What a station further on last reported through this link, "ops: doing". */
  via?: string;
  /** A mission link: what the other station says of the mission, as counts only (`at lab: 3 of 5`). */
  progress?: { done: number; total: number; blocked: number; review: number; doing?: number };
  /** What the other station says the task cost there: an estimate at list prices, never a bill; `cap` is the budget it applied (null: it reports no cost). */
  cost?: { usd: number; estimate: true; cap?: number } | null;
  /** Events in the trail, and events of ours that wait to be acked. */
  events: number;
  waiting: number;
  updatedAt: number;
}
/** What left for one station, exactly as it left (the Director's Outbound view). */
export interface OutboundEntry {
  at: number;
  link: string;
  seq: number;
  kind: string;
  by: string;
  text: string;
  /** When the other station acked it, or null. */
  ackedAt: number | null;
}

/** Missions: a named goal with a status, a lead and a history; its tasks are the ones whose `missionId` is its id. One entry of missions.json. */
/** One line of the closing checklist of a mission. `from` says whose words it is: the room's template, the Director's own, or an agent's (the boss, when it made the mission). */
export interface RitualItem {
  /** One line of plain text, at most RITUAL_ITEM_MAX_CHARS characters, no control or bidi character. */
  text: string;
  done: boolean;
  from: 'room' | 'director' | 'agent' | 'repo';
  /** The agent that wrote it, when `from` is 'agent'. */
  agent?: string;
  /** Who ticked it and when, once it is ticked: always the Director ("user"). */
  by?: string;
  at?: number;
}

/** The template of the room's closing ritual, `<home>/ritual.md`: what the Director edits in Flight Rules. */
export interface RitualTemplateView {
  text: string;
  bytes: number;
  max: number;
  /** ms since the epoch the file was last written, or null when there is no file. */
  updatedAt: number | null;
}
export const RITUAL_TEMPLATE_MAX_BYTES = 8192;

export interface Mission {
  /** ms1, ms2, ...: never reused. */
  id: string;
  /** At most MISSION_NAME_MAX_CHARS characters on one line. */
  name: string;
  /** At most MISSION_GOAL_MAX_CHARS characters; may be empty. */
  goal: string;
  status: MissionStatus;
  /** An agent name (the boss at creation by default), or null. */
  lead: string | null;
  /** "user" (the Director) or the name of the agent that made it. */
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  /** When it last became active, or null. The current mission is the active one with the latest start. */
  startedAt: number | null;
  /** When it became done or aborted; null otherwise. */
  endedAt: number | null;
  /** One line per change, oldest first: "2026-11-18 14:03 UTC user: status active; kicked off". */
  history: string[];
  /** The closing checklist, copied when the mission was made; absent on a mission that predates it, or when there is no template. Printed, never a gate. */
  ritual?: RitualItem[];
  /** How many lines the template had when it had more than RITUAL_ITEMS_MAX (the rest was dropped). */
  ritualOmitted?: number;
  /** The git top level of a hired agent's folder in this room that this mission is about, or absent: checked when it is set and at every read. It only chooses the template of the checklist. */
  repo?: string;
}

/** Downlink: a message to the Director, with what the inbox keeps of it. The log keeps the whole body. */
export interface DownlinkMessage {
  type: 'message';
  /** m1, m2, ...: the id of the message. */
  id: string;
  at: number;
  from: string;
  subject: string;
  /** Cut to ACTIVITY_WIRE_BODY_CHARS. */
  body: string;
  truncated: boolean;
  inReplyTo: string | null;
  read: boolean;
  archived: boolean;
}
/** Downlink: something the server noticed that the Director should see. One short line. */
export interface DownlinkEvent {
  type: 'event';
  /** e1, e2, ...: never used twice, also after a restart. */
  id: string;
  at: number;
  kind: DownlinkEventKind;
  text: string;
  read: boolean;
  archived: boolean;
}
export type DownlinkItem = DownlinkMessage | DownlinkEvent;
/** The inbox as browsers get it, newest first. `unread` counts the items that are neither read nor archived. */
export interface DownlinkView {
  unread: number;
  items: DownlinkItem[];
}
/** POST /api/downlink/read and /api/downlink/archive. An id the inbox no longer holds is skipped. */
export interface DownlinkRequest {
  ids: string[];
}

/** Mission Log: what a `log` frame names of an entry. The text of an entry never travels in a frame. */
export interface LogHead {
  /** l1, l2, ... */
  id: string;
  title: string;
}
/** A claim of an entry about a repository (docs/features/knowledge-anchors.md): `present` = the file holds `text`, `absent` = the file (or, with no file, no tracked file) does not. `text` is literal, never a pattern. */
export interface LogAnchor {
  /** Absolute path of the git top level of the folder of an agent hired in this room: the writer's own, unless the Director wrote it. */
  root: string;
  /** Relative to `root`; required for `present`. Without it, `absent` searches every tracked file of the repository. */
  file?: string;
  text: string;
  mode: 'present' | 'absent';
  /** The branch the root was on when the anchor was written, set by the server. */
  branch?: string;
}
/** What the last check of an entry's anchors found. `stale` is "not confirmed", never "false"; `vacuous` is "check the path"; `unchecked` is "could not check". */
export interface LogAnchorState {
  state: 'ok' | 'stale' | 'vacuous' | 'unchecked';
  /** One line, written by gonogo: "not confirmed on main@abc1234 (2 files)", or why it could not be checked. Never text of the repository. */
  note: string;
  checkedAt: number;
}
/** Mission Log: one entry, one file `mission-log/<id>.md`. */
export interface LogEntry extends LogHead {
  body: string;
  /** Lowercase, at most LOG_TAGS_MAX. */
  tags: string[];
  /** "user" (the Director) or the name of the agent that wrote it. */
  author: string;
  createdAt: number;
  updatedAt: number;
  /** At most LOG_ANCHORS_MAX. */
  anchors?: LogAnchor[];
  /** Only with the feature "knowledge-anchors" on and anchors present; absent until a check has run. */
  anchorState?: LogAnchorState;
}
/** One result of a search: no body, a piece of it around the best match instead. */
export interface LogHit {
  id: string;
  title: string;
  author: string;
  tags: string[];
  updatedAt: number;
  snippet: string;
  anchorState?: LogAnchorState;
}
/** GET /api/log?q=: the ranked hits, or the newest entries when q is empty. `total` is every entry the log holds. */
/** GET /api/semantic: Search by meaning (docs/features/semantic-search.md). Never the text of an entry, never what the endpoint said. */
/** The Ollama that gonogo runs (Search by meaning, managed mode). */
export interface ManagedOllamaView {
  state: 'off' | 'unsupported' | 'downloading' | 'starting' | 'pulling' | 'ready' | 'error';
  reason: string;
  version: string;
  port: number | null;
  progress: { done: number; total: number } | null;
  rssMb: number | null;
  restarts: number;
  /** The Clean Rooms share gonogo's network: an agent in one can reach the server on 127.0.0.1. */
  shared: boolean;
  settings: { keepAlive: string; idleMinutes: number; threads: number; memoryMb: number };
}
export interface SemanticView {
  enabled: boolean;
  /** Has a setup been saved? A page that has none starts on the managed mode. */
  configured: boolean;
  mode: 'managed' | 'remote';
  /** An API key is saved for the remote endpoint; its value never comes back. */
  apiKeySet: boolean;
  /** The Director accepted that an agent in a Clean Room can reach the managed server (needed only when `managed.shared`). */
  acknowledged: boolean;
  managed: ManagedOllamaView | null;
  endpoint: string;
  model: string;
  confirmed: string | null;
  state: 'off' | 'idle' | 'indexing' | 'error' | 'cap';
  reason: string;
  indexed: number;
  total: number;
  dimension: number;
  used: number;
  cap: number;
}
/** PUT /api/semantic: the fields given change. `confirm` is the host that may get your notes when it is not this machine. */
export interface SemanticRequest {
  mode?: 'managed' | 'remote';
  /** Where the Clean Rooms share gonogo's network, the managed mode needs this: the Director has read that an agent in a Clean Room can reach the server. */
  acknowledge?: boolean;
  endpoint?: string;
  model?: string;
  confirm?: string;
  /** A key for an Ollama behind a proxy (sent as `Authorization: Bearer`, over https or to this machine); null or '' removes it. */
  apiKey?: string | null;
  /** The managed server: keep-alive of the model (`5m`), minutes idle before it stops, CPU threads, memory limit in MB (0: none). */
  keepAlive?: string;
  idleMinutes?: number;
  threads?: number;
  memoryMb?: number;
}
export interface LogSearch {
  total: number;
  hits: LogHit[];
  /** `meaning` when the ranking is words fused with meaning (the Director turned Search by meaning on and its index answered); absent for a word search. */
  mode?: 'meaning';
}
/** POST /api/log needs a title and a body; PUT /api/log/:id changes the fields it carries. */
export interface LogRequest {
  title?: string;
  body?: string;
  tags?: string[];
  /** Replaces the list; [] removes the anchors. Refused while "knowledge-anchors" is off. */
  anchors?: LogAnchor[];
}
/** Star Chart (docs/star-chart-spec.md): a node is an entry, a tag or an author. `id` is `entry:l1`, `tag:build` or `author:ana`; `ref` is the part after the colon. */
export interface ChartNode {
  id: string;
  kind: 'entry' | 'tag' | 'author';
  ref: string;
  /** The title of an entry, else the tag or the author as written. */
  label: string;
  /** An entry: 1 plus the entries that mention it. A tag or an author: how many entries have it. */
  weight: number;
}
/** `tag` and `author` go from an entry; `mention` from the entry whose text holds the id to the entry it names; `cooccur` joins two tags that share at least two entries. */
export interface ChartEdge {
  from: string;
  to: string;
  kind: 'tag' | 'author' | 'mention' | 'cooccur';
  weight: number;
}
/** GET /api/log/chart: the newest entries with their tags and authors. `total` is every entry the log holds, `shown` how many are drawn. */
export interface LogChart {
  total: number;
  shown: number;
  nodes: ChartNode[];
  edges: ChartEdge[];
}

/** Mass Budget (docs/mass-budget-spec.md): the size of an agent's memory.md against a soft limit, and the one backup made when it is asked to condense it. */
export interface MemoryView {
  /** false before the agent first started: the file is made then. */
  exists: boolean;
  bytes: number;
  /** null for a file too large to count. */
  lines: number | null;
  softLines: number;
  softBytes: number;
  /** Over either soft limit. */
  over: boolean;
  /** When memory.md was last written, ms epoch, or null. */
  changedAt: number | null;
  /** memory.md.bak: the copy made when the last request was sent. */
  backup: { bytes: number; at: number } | null;
}
/** POST /api/agents/:name/reflect: what the hub said of the message (`ok` false when it was not delivered, and then no backup was kept) and the file as it is now. */
export interface ReflectResult {
  send: SendResult;
  memory: MemoryView;
}

/** Plot Board: the plan as it is now. `author` is "user" (the Director) or the boss; null and `updatedAt` null while it was never written. */
export interface BoardView {
  text: string;
  /** Counts the writes; a write must name the revision it read. */
  revision: number;
  author: string | null;
  updatedAt: number | null;
}
/** PUT /api/board: the whole text, and the revision it was written from. */
export interface BoardRequest {
  text: string;
  revision: number;
}

/** Black Box: one recorded event. */
export interface AuditEvent {
  at: number;
  kind: AuditKind;
  text: string;
}
/** `ok`: events are committed to the repository; `missing`: no git program was found; `error`: git failed (`note` says how). */
export type AuditGitState = 'ok' | 'missing' | 'error';
/** GET /api/black-box: the newest events first, and what the Director needs to read the repository with git. */
export interface AuditView {
  git: AuditGitState;
  note: string;
  /** The repository folder. */
  dir: string;
  /** A command to paste in a terminal. */
  command: string;
  events: AuditEvent[];
}

/** Livery (docs/livery-spec.md): one look. `tokens` holds every token of src/shared/livery.ts. `author` is the agent that submitted it. */
export interface LiveryEntry {
  /** Names the file of a custom one: liveries/<slug>.json. */
  slug: string;
  name: string;
  description: string;
  builtin: boolean;
  author: string | null;
  tokens: Record<string, string>;
}
/** `current` is the slug every device shows. The ones that ship come first, then the custom ones by slug. */
export interface LiveryView {
  current: string;
  liveries: LiveryEntry[];
}
/** PUT /api/livery. */
export interface LiverySelectRequest {
  slug: string;
}
/** POST /api/liveries/design: `to` is an agent name or "boss" (the default). */
export interface LiveryDesignRequest {
  to?: string;
  brief: string;
}

/** Complete message record. One line of messages.jsonl (last line per id wins). */
export interface MessageRecord {
  /** m1, m2, ... */
  id: string;
  /** agent name or "user". */
  from: string;
  /** Intended recipient: agent name, or "user". "boss" is resolved to the boss's name before the record is made. */
  to: string;
  subject: string;
  body: string;
  inReplyTo: string | null;
  /** Server-stamped. user = 0, agent without trigger = 1, agent with trigger = max(trigger hops) + 1. */
  hops: number;
  at: number;
  status: ActivityStatus;
  /** Human reason shown next to the status (exact strings in contract section 5.8), or null. */
  note: string | null;
  updatedAt: number;
  /** Set by sendFromDirector only: the checked place the Director wrote this message from. Nothing else sets it. */
  via?: DirectorChannel;
  /** On a Director message (`via`): it was attached once as an approval (send_message `approval`) and cannot be again. */
  approvalUsed?: true;
  /** On a message from a docked station: the home Director's go it carried, checked by this station. */
  approval?: ReceivedApproval;
}
/** MessageRecord as sent to browsers: body cut to ACTIVITY_WIRE_BODY_CHARS. */
export interface ActivityItem extends MessageRecord {
  truncated: boolean;
}

export interface ServerInfo {
  protocol: number;
  version: string;
  /** Directory gonogo was started from: the default working directory in the hire form. */
  cwd: string;
  home: string;
  host: string;
  port: number;
  seed: boolean;
  /** GONOGO_AGENT_CMD as text, or null. */
  agentCmd: string | null;
  maxHops: number;
  startedAt: number;
  /** Providers whose program is on the server's PATH (GONOGO_AGENT_CMD counts for claude); custom is always listed. */
  installed: Provider[];
  /** IANA name of the server's time zone: the one Launch Window rules run in. */
  timeZone: string;
  /** `--public-url`: where the page is for people outside; webhook addresses shown for Uplink and Relay use it. Absent when not set. */
  publicUrl?: string;
}
export interface StateSnapshot {
  agents: AgentView[];
  /** Newest first, at most ACTIVITY_CLIENT_MAX. */
  activity: ActivityItem[];
  info: ServerInfo;
  poll: PollView | null;
  governor: GovernorView;
  propellant: PropellantView;
  schedules: ScheduleView[];
  uplinks: UplinkView[];
  tasks: Task[];
  /** Absent from an older server: the page then shows no missions. */
  missions?: Mission[];
  /** Absent from an older server: the page then shows today's layout. */
  room?: RoomView;
  /** Absent from an older server: the page then titles the tab `gonogo`. */
  tabName?: TabNameView;
  /** Absent from an older server: the page then shows the full Room view. */
  pageMode?: PageModeView;
  downlink: DownlinkView;
  /** Absent from an older server: the page then shows the Instrument look. */
  livery?: LiveryView;
  /** Absent from an older server and from one that runs without Docking: the page then shows no docks. */
  docking?: DockingView;
  /** Absent from an older server and from one that runs without Relief: the page then shows no hire requests. */
  relief?: ReliefView;
  /** Absent from an older server: the page then shows every feature on. */
  features?: FeaturesView;
  /** Absent from an older server: the page then shows no update note. */
  rollout?: RolloutView;
  /** Engine updates: Docker install, room main. */
  engineUpdates?: EngineUpdatesView;
}

/** How this gonogo was installed, from where its own file is. rpm: there is no rpm package, so such an install reads as npm (its file is under lib/node_modules) or other. */
export const INSTALL_KINDS = ['docker', 'npm', 'pnpm', 'brew', 'dlx', 'clone', 'other'] as const;
export type InstallKind = (typeof INSTALL_KINDS)[number];

/** The update the Director started from the page: install the new version, then reload. */
export interface UpdateView {
  state: 'idle' | 'running' | 'installed' | 'reloading' | 'hook-sent' | 'handed-off' | 'done' | 'failed';
  /** The version being installed, or null. */
  version: string | null;
  /** One line for the page. */
  note: string;
  /** The last lines of the installer's output (no environment, no token), at most 8. */
  tail: string[];
  /** The command that goes back to the version that was running, shown after an install. */
  rollback: string | null;
  /** Docker self-update: the last update went well and the old image is still there, so UNDO can put it back. */
  undo?: boolean;
  /** Docker self-update: the pulled image has no attestation (an older image, or not the official one: `unattested`) or gonogo could not check it (no GitHub login: `unchecked`): the Director may update anyway, by hand, knowing which. */
  verify?: 'unattested' | 'unchecked';
}

/** Rollout (docs/rollout-spec.md): the newest @ulm0/gonogo the daily check saw. */
/** One time window of the day, local time, 24 hours ("02:00" to "05:00"); an end before the start runs over midnight. */
export interface AutoUpdateWindow {
  from: string;
  to: string;
}

/** Auto-update (docs/features/update.md): the switch, the windows, what it will not take, and what it waits for. */
export interface AutoUpdateView {
  enabled: boolean;
  /** `env`: GONOGO_AUTO_UPDATE sets the switch and the page cannot change it. */
  source: 'file' | 'env';
  /** This install can update itself by Docker (the socket, a moving tag, room main). */
  available: boolean;
  unavailable: string | null;
  windows: AutoUpdateWindow[];
  /** Versions the Director chose to skip, and versions already tried once (never again). */
  skipped: string[];
  tried: string[];
  /** Why it turned itself off, when it did. */
  note: string | null;
  latest: string | null;
  /** The reason it is not updating right now, or null. */
  waiting: string | null;
  /** The update it will start (when nothing changes): the version and the time. */
  plan: { version: string; startsAt: number } | null;
}

/** The engines the Docker image carries, which the page can update (docs/engine-updates-spec.md). */
export const BUNDLED_ENGINES = ['claude', 'pi', 'opencode'] as const satisfies readonly Provider[];
export type BundledEngine = (typeof BUNDLED_ENGINES)[number];

export interface EngineUpdateRow {
  engine: BundledEngine;
  /** The registry did not answer the last check for this engine. */
  unanswered?: boolean;
  /** What a new console starts. */
  current: string | null;
  /** The image's own copy. */
  image: string | null;
  /** `current` is a copy downloaded from the page. */
  updated: boolean;
  /** Newer than `current`, else null. */
  latest: string | null;
  /** How many hired agents, in any room, run it. */
  usedBy: number;
  state: 'idle' | 'installing' | 'done' | 'failed';
  /** done and failed: the version tried. */
  target?: string;
  /** done and failed: what ran before. */
  previous?: string;
  /** failed. */
  reason?: string;
}

export interface EngineUpdatesView {
  checking: boolean;
  /** ms epoch of the last check, or null. */
  checkedAt: number | null;
  /** Updates by themselves: a release on offer installs without a click (never a new major version). Off unless the Director turns it on. */
  auto: boolean;
  engines: EngineUpdateRow[];
}

export interface RolloutView {
  /** The check is on (GONOGO_UPDATE_CHECK, --no-update-check). When off, `latest` stays what was saved before, or null. */
  enabled: boolean;
  /** This server's version. */
  current: string;
  /** The newest stable version the registry named, or null when none was read yet. */
  latest: string | null;
  /** ms epoch of the last try, or null. */
  checkedAt: number | null;
  /** `latest` is newer than `current`. */
  newer: boolean;
  /** The command that updates the way this gonogo was installed (what `gonogo update` prints). Only run by gonogo when the Director clicks Update and `canUpdate` is true. */
  command: string;
  /** How it was installed. Absent from an older server. */
  install?: InstallKind;
  /** One line about the install, for the page (for example that an rpm install is treated as npm). */
  installNote?: string;
  /** The page may offer an Update button: npm or pnpm global, or a container with an update hook (GONOGO_UPDATE_HOOK). */
  canUpdate?: boolean;
  /** Update recreates this container itself (the Docker socket is mounted), so the page asks before it stops the agents. */
  selfUpdate?: boolean;
  /** The update in progress or the last one. */
  update?: UpdateView;
}

/** One engine as `gonogo doctor` and GET /api/engines report it (Pad Check, docs/engine-bay-spec.md). */
export interface EngineCheck {
  provider: Provider;
  label: string;
  /** The program name looked up on PATH. */
  bin: string;
  /** Where it was found, or null. */
  path: string | null;
  /** First line of `<bin> --version`, or null (not found, no answer in time, nothing printed). */
  version: string | null;
  /** Claude Code only: whether its `--help` lists `--effort` (false: an effort setting stops the start), or null when it could not be asked. */
  effort?: boolean | null;
  /** pi only: the extensions gonogo gives it (`cc-safety-net 2.12.7`, `@earendil-works/pi-claude-code 0.1.0+53f46bb`); empty when they are missing from this install. */
  adds?: string[];
  /** The vendor's documented install command, or null when none was checked. Shown, never run. */
  install: string | null;
  docs: string;
}

/**
 * The models one engine offers, as GET /api/engines/<provider>/models answers them (docs/engine-bay-spec.md, Model lists). `cli`: read now
 * from the program itself (`pi --list-models`, `opencode models`), names as it takes them after `--model`; `static`: the engine has no
 * command that lists them, so these are the names PROVIDER_INFO suggests; `missing`: the program is not on the PATH; `error`: it was
 * asked and did not answer (the suggested names still come, and `error` says why). Any other name the engine accepts still works.
 */
export interface EngineModels {
  provider: Provider;
  source: 'cli' | 'static' | 'missing' | 'error';
  models: string[];
  /** The command that was run, for the page to name (`pi --list-models`), or null when none was. */
  command: string | null;
  /** First line of `<bin> --version` when it was read, else null. */
  version: string | null;
  /** Why the list could not be read (source `error`). */
  error?: string;
  /** When the list was read (ms epoch). */
  at: number;
}

/**
 * A message animation on the floor (client only; here so that store.ts and Floor.tsx import it from one place that has no
 * JSX). `from` and `to` are agent names or "user"; `startedAt` is Date.now() in the browser when the frame arrived.
 */
export interface Envelope {
  id: string;
  from: string;
  to: string;
  startedAt: number;
}

/**
 * Relief (docs/relief-spec.md): a hire that the boss asked for with `hire_agent`. It waits for the Director's GO, and only
 * then does the hub staff the agent, as the hire form does. `mode` is never above acceptEdits.
 */
export const RELIEF_MODES = ['default', 'acceptEdits', 'auto'] as const;
/** What a request may ask for: the modes above, and bypassPermissions, which only ever runs by rule in a Clean Room with `bypassInCleanRoom` on, and otherwise waits for the Director's GO (with his password). */
export const RELIEF_ASK_MODES = [...RELIEF_MODES, 'bypassPermissions'] as const;
/** The rules of the room for the boss's hires (docs/hire-fire-spec.md, `<home>/relief.json`). Everything is off or lowest by default; a bad or missing file reads as the defaults. */
export interface ReliefRules {
  /** Off: every hire waits for the Director's GO, as before. */
  autoApprove: boolean;
  /** Agents the boss hired by rule that exist now (running or stopped). */
  maxCrew: number;
  /** Dollars per day for the whole boss-hired crew; required (not null) when autoApprove is on. */
  crewBudgetUsd: number | null;
  /** Roster positions a rule hire may take; a free-text role is never auto-approved. */
  positions: string[];
  /** Engines a rule hire may use; empty means the room's default engine only. */
  engines: Provider[];
  /** The highest mode a rule hire may have. */
  maxMode: (typeof RELIEF_MODES)[number];
  /** The only way a rule hire may run in `auto` outside a Clean Room. */
  autoOnHost: boolean;
  /** Hires (not live agents) in the last hour. */
  ratePerHour: number;
  /** The boss may stop any agent that is not the boss and not `protected` (the Director: only FLIGHT is fixed). Off: `fire_agent` is refused. Turning it off needs no step-up. */
  mayStop: boolean;
  /** The boss may remove an agent with `fire_agent remove:true` (the record goes, the folder is archived). Off by default; turning it on needs the step-up. */
  mayRemove: boolean;
  /** Autoscale (docs/hire-fire-spec.md 9.3): `off`, `dry-run` (only writes to the Downlink what it would do) or `on` (needs autoApprove). Re-checked every tick: autoApprove off stops it at once. */
  autoscale: 'off' | 'dry-run' | 'on';
  /** Hire one agent of a position when at least this many unassigned todo tasks name it and no boss-hired agent of that position runs. */
  scaleUpTodo: number;
  /** Stop a boss-hired agent that has had no open task and no work for this many minutes (null: never). */
  idleStopMinutes: number | null;
  /** Remove a boss-hired agent that has been stopped this many hours (null: never; needs mayRemove). */
  removeStoppedHours: number | null;
  /** The only way the boss may grant `bypassPermissions` by rule: it also needs a Clean Room hire with egress on and no global MCP. Off by default; turning it on needs the step-up. */
  bypassInCleanRoom: boolean;
  /** Per engine, the model names a rule hire may name. A hire that names none follows the room's default model; one that names a model not listed here asks. */
  models: Partial<Record<Provider, string[]>>;
}
export const RELIEF_RULES_DEFAULT: ReliefRules = { autoApprove: false, maxCrew: 3, crewBudgetUsd: null, positions: [], engines: [], maxMode: 'acceptEdits', autoOnHost: false, ratePerHour: 3, mayStop: true, mayRemove: false, autoscale: 'off', scaleUpTodo: 3, idleStopMinutes: null, removeStoppedHours: null, bypassInCleanRoom: false, models: {} };
export interface ReliefRequest {
  /** `h1`, `h2`, ...; never used twice in one run. */
  id: string;
  /** The agent that asked: always the boss. */
  by: string;
  at: number;
  /** After this the request is gone and the boss is told. */
  expiresAt: number;
  name: string;
  /** Roster position id, or null for a role written by the boss. */
  position: string | null;
  /** The whole role text the new agent will get. */
  role: string;
  /** Resolved absolute path. */
  dir: string;
  provider: Provider;
  mode: PermissionMode;
  /** The request named no mode: this one is the room's default, and the card and the Downlink line say so. */
  modeFromRoom?: boolean;
  /** The boss is a Clean Room agent: the new agent is one too. */
  cleanRoom: CleanRoom | null;
  /** The sandbox flavor the new Clean Room agent will run in (the boss's own, else the room's default), and whether that is a weaker wall than the room's default: the card says both. */
  flavor?: CleanRoomFlavor;
  flavorBelowRoom?: boolean;
  /** The engine the new Clean Room agent will run in, when it is not docker. */
  engine?: CleanRoomEngine;
  /** The boss asked for the new agent to start in its own git worktree (the form's "Own git worktree"): checked when it was asked, and again when the hire runs. Absent or null: its own folder. */
  worktree?: Worktree | null;
  /** The model the boss named (Engine Bay), or absent: the engine's own default. */
  model?: string;
  /** The rule that sent this request to the Director instead of staffing it at once ("mode auto needs your GO: maxMode is acceptEdits"). Absent when autoApprove is off. */
  asks?: string;
}
export interface ReliefView {
  requests: ReliefRequest[];
  /** The room's rules and the names of the agents the boss hired by rule. Absent from an older server. */
  rules?: ReliefRules;
  crew?: string[];
}

/* ---- REST bodies ---- */
export interface HireRequest {
  name: string;
  role: string;
  dir: string;
  mode: PermissionMode;
  /** Required to be true when mode is bypassPermissions. */
  confirmBypass?: boolean;
  /** Roster position id. Unknown id: 400, field 'position'. */
  position?: string;
  /** Default 'claude'. */
  provider?: Provider;
  /** Required (non-empty, at most COMMAND_MAX_CHARS) when provider is 'custom'; refused otherwise. */
  command?: string;
  /** Auto-review's reviewer (set by gonogo itself): see AgentRecord.reviewOnly. */
  reviewOnly?: true;
  /** MCP servers and skills. Bad value: 400, field 'payload', 'payload.mcpServers' or 'payload.skills'. */
  payload?: Payload;
  /** Room Payload defaults to switch off for this agent (names only). Bad value: 400, field 'payloadOff'. */
  payloadOff?: PayloadOff;
  /** Run the agent in a container on its own worktree. Refused (400, field 'cleanRoom') for another engine, a bad image, no Docker or a directory outside a git repository. */
  cleanRoom?: CleanRoom;
  /** Start the agent in its own git worktree. Refused (400, field 'worktree') with cleanRoom, or for a directory outside a git repository. */
  worktree?: Worktree;
  /** Start the agent with --remote-control. Refused (400, field 'remoteControl') for another engine or with cleanRoom. */
  remoteControl?: RemoteControl;
  /** Tool rules for this agent. Refused (400, field 'permissions') for another engine or a bad rule. */
  permissions?: PermissionRules;
  /** false keeps the room's startup policy from starting this agent again; true (the default) follows it. */
  autostart?: boolean;
  /** false keeps the co-author line off for this agent; true (the default) follows the room's setting. */
  coauthor?: boolean;
  /** Claude Code only: passed as `--effort`. Refused (400, field 'effort') for another engine or a level that is not in EFFORTS. */
  effort?: Effort;
  /** Engine Bay: passed as `--model`. Empty text is no model. Refused (400, field 'model') for an engine without PROVIDER_INFO.model or a bad name. */
  model?: string;
  /** Clearance: key name to value, set for this agent only. Bad name or value: 400, field 'keys'. */
  keys?: Record<string, string>;
}
export interface EditRequest {
  /** Rename only while the agent is stopped (409 otherwise). */
  name?: string;
  role?: string;
  dir?: string;
  mode?: PermissionMode;
  confirmBypass?: boolean;
  /** A roster position id, or null to clear it. */
  position?: string | null;
  /**
   * Engine switch (docs/engine-switch-spec.md): run the agent on another engine. Never to or from `custom`. Settings the new
   * engine does not take are dropped, the model unless this request names one; the agent starts a new session. A stopped agent
   * just saves; an idle one restarts at once; a working one keeps the whole request pending until its turn ends (AgentView.pendingEngine).
   * The current engine cancels a pending switch.
   */
  provider?: Provider;
  /** With `provider`, or alone to force a pending switch: restart now, even in the middle of a turn. */
  switchNow?: boolean;
  /** Custom provider only. */
  command?: string;
  /** Replaces the whole payload; null removes it. */
  payload?: Payload | null;
  /** Replaces the room defaults this agent switches off; null brings them all back. */
  payloadOff?: PayloadOff | null;
  /** Replaces the Clean Room setting; null turns it off. */
  cleanRoom?: CleanRoom | null;
  /** Replaces the worktree setting; null turns it off (the worktree and branch are kept). */
  worktree?: Worktree | null;
  /** Replaces the Remote Control setting; null turns it off. */
  remoteControl?: RemoteControl | null;
  /** Replaces the agent's tool rules; null goes back to the room's. */
  permissions?: PermissionRules | null;
  /** false: the startup policy does not start this agent again; true follows the room's. */
  autostart?: boolean;
  /** false: the co-author line stays off for this agent; true follows the room's. */
  coauthor?: boolean;
  /** true: the boss may never fire this agent (the default for an agent that is not boss-hired); false lets it (clearing asks for the password). */
  protected?: boolean;
  /** A level of EFFORTS, or null for the CLI's own. */
  effort?: Effort | null;
  /** A model name, or null or empty text for the CLI's default. */
  model?: string | null;
  /** Key name to a new value, or to null to remove that key. Keys not named stay as they are. */
  keys?: Record<string, string | null>;
}
/** POST /api/poll. Default agents: every running agent except the boss. With `subject` it is a Static fire: SIMSUP and RETRO are asked, `agents` is refused. */
export interface PollRequest {
  agents?: string[];
  subject?: string;
}
/** Static fire: the positions it briefs. */
export const STATIC_FIRE_POSITIONS = ['simsup', 'retro'] as const;
/** PUT /api/governor. */
export interface GovernorRequest {
  limit: number | null;
}
/** PUT /api/propellant. Each scope given replaces its limits; {} clears them. */
export interface PropellantRequest {
  room?: FuelLimits;
  agents?: Record<string, FuelLimits>;
  /** Dollar budgets; same rules as the limits. */
  budget?: { /** Models with no price that count against the dollar budgets (the Director's confirmation); replaces the list, `[]` clears it. */ confirmUnpriced?: string[]; room?: Budget; agents?: Record<string, Budget>; /** Engine name (claude, pi, opencode) to its budget: the use of that engine; Redline holds only its agents. An empty budget clears it. */ engines?: Record<string, Budget>; /** Provider name (anthropic, opencode, openai) to its budget; Redline holds the agents whose latest reply used it. */ providers?: Record<string, Budget>; /** Mission id to dollars in all, or null to clear. */ missions?: Record<string, number | null>; /** Docking link id to dollars on that one linked task, or null to clear: held at the cap, never a Redline of the room or an agent. */ links?: Record<string, number | null> };
}
/** POST /api/schedules. */
export interface ScheduleRequest {
  name: string;
  to: string;
  subject?: string;
  body: string;
  rule: string;
  enabled?: boolean;
}
/** PATCH /api/schedules/:id: only the fields given change. */
export type SchedulePatch = Partial<ScheduleRequest>;
/** POST /api/uplinks. */
export interface UplinkRequest {
  name: string;
  to: string;
  kind?: UplinkKind;
  enabled?: boolean;
  /** Only for the kinds of UPLINK_GIVEN_SECRET_KINDS, where it is required at create: the secret of the service. */
  secret?: string;
}
/** PATCH /api/uplinks/:id: only the fields given change; the kind does not. */
export type UplinkPatch = Partial<Omit<UplinkRequest, 'kind'>>;
/** POST /api/tasks. */
export interface TaskRequest {
  title: string;
  detail?: string;
  assignee?: string | null;
  /** Missions: the mission it serves. An unknown id is 400. */
  missionId?: string;
}
/** PATCH /api/tasks/:id: only the fields given change; `note` adds a line to the history. */
export interface TaskPatch {
  status?: TaskStatus;
  assignee?: string | null;
  note?: string;
  /** A mission id, or null to unlink. An unknown id is 400. */
  missionId?: string | null;
}
/** POST /api/missions. */
export interface MissionRequest {
  name: string;
  goal?: string;
  /** An agent name or null; default the boss. */
  lead?: string | null;
}
/** PATCH /api/missions/:id: only the fields given change; `note` adds a line to the history. */
export interface MissionPatch {
  name?: string;
  goal?: string;
  status?: MissionStatus;
  lead?: string | null;
  note?: string;
}
/** The Director's answer to a permission prompt, given outside the terminal (POST /api/agents/:name/answer). */
export interface AnswerRequest {
  go: boolean;
  /** The dialog the answer is for (`AgentView.needSeq`). When it is not the open dialog, the answer is a 409 and nothing is typed. Absent: whatever dialog is open. */
  needSeq?: number;
  /** With `go: false`: why, for the agent. Only an agent with `AgentView.linked` can be told; for another it is a 409 and nothing is answered. At most ANSWER_REASON_MAX_CHARS. */
  reason?: string;
}
export const ANSWER_REASON_MAX_CHARS = 500;

export interface VoteResult {
  ok: boolean;
  note: string;
}
/** Where a message of the Director came from, when gonogo checked it: a browser session that is signed in (or the browser token of an install with no account yet), or his own private Telegram chat. Never from a request body. */
export type DirectorChannel = 'web' | 'telegram';

export interface UserMessageRequest {
  /** Agent name or "boss". Never "user". */
  to: string;
  subject?: string;
  body: string;
  inReplyTo?: string;
}
export interface SendResult {
  /** false when status is undelivered. */
  ok: boolean;
  id: string;
  /** Resolved recipient ("boss" becomes the boss's name). */
  to: string;
  status: ActivityStatus;
  note: string | null;
}
export interface ApiError {
  error: string;
  code: ApiErrorCode;
  /** Name of the offending request field, when there is one. */
  field?: string;
  /** rate_limited from Knowledge: seconds until it may be asked again. */
  retryAfter?: number;
  /** A 400 for text that is parsed (Knowledge anchors): what is wrong, with the line. */
  diagnostics?: Array<{ line: number; message: string }>;
  /** A 409 from a room stop: the room did not answer whether it is busy, and a repeat with `{"force":true}` stops it anyway. */
  needsForce?: boolean;
}

/* ---- the project folder of a room (docs/features/rooms.md, "Folders"): GET and PUT /api/project-folder ---- */

/** Where the agents of the room work: the folder in force and where it comes from, the folder gonogo was started in (the default Reset goes back to), and the boss with the folder it runs in. */
export interface ProjectFolderView {
  dir: string;
  source: 'set' | 'default';
  default: string;
  boss: { name: string; dir: string } | null;
  /** About the folder in force, set or default: it is or holds gonogo's own folder, or it is a broad one. Said next to the value; never a refusal. */
  warning?: string | null;
  /** After a write: what the change does and does not reach. */
  note?: string;
}

/** The dry run of a folder (GET /api/project-folder/check?dir=): whether it would be accepted, and the warning it would carry. Nothing is written. */
export interface ProjectFolderCheck {
  ok: boolean;
  /** The real path, when it is one. */
  dir?: string;
  /** Why not, in words. */
  reason?: string;
  warning: string | null;
}

/* ---- runtime settings (docs/runtime-settings-spec.md): GET /api/settings, PUT /api/settings/<key> ---- */

export type RuntimeSettingKey = 'maxHops' | 'maxWorking' | 'agentCmd' | 'cleanRoomImage' | 'scrubEnv' | 'logLevel' | 'station' | 'updateCheck';
export type RuntimeSettingScope = 'room' | 'global';
/** One setting as the room tells it: the effective text and where it comes from, what each layer holds, and when a change applies. */
export interface RuntimeSettingRow {
  key: RuntimeSettingKey;
  /** The environment variable the setting stands for. */
  env: string;
  /** `both`: this room's own value or the one for all rooms; `global`: only the one for all rooms. */
  scope: 'both' | 'global';
  applies: 'live' | 'next-start' | 'restart';
  /** Only the owner's own signed-in session may change it. */
  sensitive: boolean;
  /** The effective text; null: nothing is set anywhere, the built-in default. */
  value: string | null;
  source: 'room' | 'global' | 'env' | 'default';
  /** The environment's value, what Reset goes back to. */
  envValue: string | null;
  room: string | null;
  global: string | null;
}

/* ---- WebSocket: browser to server (JSON text frames) ---- */
export interface AttachFrame {
  t: 'attach';
  /** Chosen by the client, increases with every attach; echoed in the snapshot and in every binary frame. */
  seq: number;
  agent: string;
  /** The client's fitted size. When present and valid the pty is resized to it (this client becomes the size owner). */
  cols?: number;
  rows?: number;
}
export interface DetachFrame {
  t: 'detach';
}
export interface InputFrame {
  t: 'input';
  agent: string;
  /** What xterm.js onData gave (UTF-8 text) or, with binary=true, what onBinary gave (a string of 0-255 chars = raw bytes). */
  data: string;
  binary?: boolean;
}
export interface ResizeFrame {
  t: 'resize';
  agent: string;
  cols: number;
  rows: number;
}
export type ClientFrame = AttachFrame | DetachFrame | InputFrame | ResizeFrame;

/* ---- WebSocket: server to browser (JSON text frames; terminal bytes use binary frames, see WS_BINARY_OUTPUT) ---- */
export interface StateFrame {
  t: 'state';
  state: StateSnapshot;
}
export interface AgentFrame {
  t: 'agent';
  agent: AgentView;
}
/** Also sent for the OLD name when an agent is renamed, immediately before the AgentFrame of the new name. */
export interface AgentRemovedFrame {
  t: 'agent-removed';
  name: string;
}
/** New item, or the same id with a new status (replace by id). */
export interface ActivityFrame {
  t: 'activity';
  item: ActivityItem;
}
export interface SnapshotFrame {
  t: 'snapshot';
  seq: number;
  agent: string;
  generation: number;
  cols: number;
  rows: number;
  /** false when no process is running (data is the last screen of the previous process, or empty). */
  running: boolean;
  /** serialize() of the server mirror plus the mode fix-ups. Write it into a fresh xterm of cols x rows. */
  data: string;
}
/**
 * The size of the one pty changed (some browser resized it). Sent to every socket attached to that agent, the one that
 * caused it included (a client ignores a size equal to its own). A window that is not the size owner renders at this size
 * (term.resize) instead of fitting its own pane, so the repaint claude sends for the new size is not drawn into a grid
 * of another size.
 */
export interface SizeFrame {
  t: 'size';
  agent: string;
  cols: number;
  rows: number;
}
export interface ErrorFrame {
  t: 'error';
  message: string;
  ref?: 'attach' | 'input' | 'resize' | 'frame';
}
/** The poll changed (null = cleared). Also inside StateSnapshot. */
export interface PollFrame {
  t: 'poll';
  poll: PollView | null;
}
/** The limit, or the counts, changed. Also inside StateSnapshot. */
export interface GovernorFrame {
  t: 'governor';
  governor: GovernorView;
}
/** Token use or a limit changed. Also inside StateSnapshot. */
export interface PropellantFrame {
  t: 'propellant';
  propellant: PropellantView;
}
/** A schedule was made, changed, removed or ran; carries the whole list. Also inside StateSnapshot. */
export interface SchedulesFrame {
  t: 'schedules';
  schedules: ScheduleView[];
}
/** An uplink was made, changed, removed or received a delivery; carries the whole list. Also inside StateSnapshot. */
export interface UplinksFrame {
  t: 'uplinks';
  uplinks: UplinkView[];
}
/** A task was made, changed or removed; carries the whole list. Also inside StateSnapshot. */
export interface TasksFrame {
  t: 'tasks';
  tasks: Task[];
}
/** Room editor (docs/room-editor-spec.md): the blocks of the Room view, and how the consoles are ordered. `src/shared/layout.ts` works on them. */
export const BLOCK_IDS = ['mission', 'sequence', 'tminus', 'maxq', 'propellant', 'operations'] as const;
export type BlockId = (typeof BLOCK_IDS)[number];
export interface Block {
  id: BlockId;
  /** 0 to 11, from the left. */
  x: number;
  /** 0 and up, from the top, in rows. */
  y: number;
  w: number;
  h: number;
  /** Removed from the page; it keeps its place so that RESTORE puts it back. */
  hidden?: boolean;
}
export const DESK_SORTS = ['positions', 'state', 'name', 'manual'] as const;
export type DeskSort = (typeof DESK_SORTS)[number];
export interface DeskOrder {
  sort: DeskSort;
  /** Cell keys: `p:<position id>` for the cell of a position, `a:<name>` for an agent that has none. Used by `manual`. */
  order: string[];
}
/** Tab name: the title of the browser tab is `<name> · gonogo`. */
export const TAB_NAME_MAX_CHARS = 40;
export interface TabNameView {
  /** What the Director typed, or null. */
  name: string | null;
  /** The station name when GONOGO_STATION is set, else null: used while `name` is null. */
  fallback: string | null;
}
/** Push to the installed app (docs/features/mobile.md): what is pushed, and the devices that get it. */
export const PUSH_KINDS = ['message', 'redline', 'tminus', 'relief', 'permission', 'security'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export interface PushDevice {
  id: string;
  name: string;
  /** The device chose to see the sender and the first words, not the generic line. */
  snippet: boolean;
  at: number;
  /** It was made by the login session that asks. */
  mine: boolean;
}
export interface PushView {
  /** The VAPID public key (base64url) that a browser subscribes with. */
  publicKey: string;
  devices: PushDevice[];
}
/** The tab name changed; carries the whole view. Also inside StateSnapshot. */
export interface TabNameFrame {
  t: 'tabname';
  tabName: TabNameView;
}
/** Room view, Simple or Full: how much of it the page shows. It hides on the page only; nothing is switched off on the server. */
export type PageMode = 'simple' | 'full';
export const isPageMode = (value: unknown): value is PageMode => value === 'simple' || value === 'full';
export interface PageModeView {
  mode: PageMode;
}
/** Someone chose Simple or Full. Also inside StateSnapshot. */
export interface PageModeFrame {
  t: 'page-mode';
  pageMode: PageModeView;
}
/** The title of the tab without a count: `<name> · gonogo` with the Director's name or the station's, plain `gonogo` with neither. The page and the terminal client use it. */
export function tabTitle(view: TabNameView): string {
  const name = view.name ?? view.fallback;
  return name === null || name === '' ? 'gonogo' : `${name} · gonogo`;
}
/** The saved layout of the Room view: absent (`layout: null`) is today's page. `rev` grows with every save and every reset. */
export interface RoomView {
  rev: number;
  layout: { blocks: Block[]; desks: DeskOrder } | null;
}
/** The layout was saved or reset; carries the whole view. Also inside StateSnapshot. */
export interface RoomFrame {
  t: 'room';
  room: RoomView;
}
/** A mission was made, changed or removed; carries the whole list. Also inside StateSnapshot. */
export interface MissionsFrame {
  t: 'missions';
  missions: Mission[];
}
/** The inbox changed (an item came, was read or archived); carries the whole inbox. Also inside StateSnapshot. */
export interface DownlinkFrame {
  t: 'downlink';
  downlink: DownlinkView;
}
/** Entries of the Mission Log were written, changed or removed. Carries ids and titles only; a browser asks for the rest. */
export interface LogFrame {
  t: 'log';
  changed: LogHead[];
  removed: string[];
}
/**
 * Knowledge (docs/knowledge-spec.md section 0b): the claims of a repository, the Director's decisions about it, and what agents proposed.
 * Shared by the store and API (K1), the engine (K2), the CLI (K3) and the page (K4). Text in these types came from a repository or an
 * agent: the page shows it as text only, and none of it reaches a prompt.
 */
/** Where a claim is kept: gonogo's own store, a read-only `.gonogo/claims.md` of the repository, or a Mission Log entry's anchors (phase 1). */
export type ClaimSource = 'store' | 'repo' | 'log';
/** One anchor line of a claim: `<!-- @anchor ID brain:<glob> [!<glob>] /regex/[i] | "literal" [mode] -->`. `line` is its line in the file (1-based, 0 for a log anchor). */
export interface Leg {
  mode: 'present' | 'absent' | 'unique' | 'count' | 'each' | 'each!';
  /** Only with mode `count`. */
  count?: number;
  glob: string;
  excludes: string[];
  pattern: { kind: 'regex'; source: string; i: boolean } | { kind: 'literal'; text: string };
  line: number;
}
export interface Claim {
  /** `K-1`, `K-2`, ...: never used twice in a store. A repo file's own ids are kept as written. */
  id: string;
  statement: string;
  /** Free text; gonogo writes `director`, `agent-accepted`, `imported` and `log-anchor`. */
  authority: string;
  state: 'active' | 'proposed' | 'retired';
  /** YYYY-MM-DD. */
  date: string;
  source: ClaimSource;
  /** The origin: `proposed by ana`, `from l17`, a file name. */
  from?: string;
  legs: Leg[];
  /** What is wrong with the claim or its legs, with the line; a claim with diagnostics is `malformed`, never skipped. */
  diagnostics: Array<{ line: number; message: string }>;
}
export type LegState = 'ok' | 'stale' | 'vacuous' | 'unevaluated' | 'malformed';
/** The last evaluation of a claim in one checkout. Notes are written by gonogo, never copied from a repository. */
export interface ClaimResult {
  id: string;
  /** The top level of the checkout it ran in. */
  root: string;
  branch: string;
  /** Short commit. */
  commit: string;
  worst: LegState | 'unanchored';
  legs: Array<{ state: LegState; note: string }>;
  checkedAt: number;
}
/** An agent's suggestion. Never an active claim: it has no effect until the Director accepts it. `trial` and every result are for the Director only, never for the agent. */
export interface Proposal {
  /** p1, p2, ... per room and repository. */
  id: string;
  agent: string;
  branch: string;
  commit: string;
  at: number;
  statement: string;
  legs: Leg[];
  status: 'pending' | 'accepted' | 'rejected';
  reason?: string;
  trial?: ClaimResult;
}
/** One repository as the Knowledge block shows it. */
export interface KnowledgeRepo {
  repoId: string;
  label: string;
  /** A shallow clone: its root commit is not known, claims can be read, proposals and binding wait. */
  provisional: boolean;
  roots: Array<{ path: string; branch: string; bound: boolean; agents: string[] }>;
  claims: Claim[];
  results: ClaimResult[];
  proposals: Proposal[];
  /** Other repositories that look like this one (same remote, another root commit, or the reverse): MOVE claims here, or KEEP SEPARATE. */
  candidates: Array<{ repoId: string; label: string; why: string }>;
}
/** Numbers only: what a `knowledge` frame and a tile carry. */
export interface KnowledgeCounts {
  stale: number;
  vacuous: number;
  unevaluated: number;
  malformed: number;
  pending: number;
}
/** GET /api/knowledge. `enabled` is false while the feature is off (then `repos` is empty). `agents` is, per agent, how many Mission Log entries anchored to its own repository were last found not confirmed (the tile). */
export interface KnowledgeView {
  enabled: boolean;
  repos: KnowledgeRepo[];
  agents: Record<string, number>;
}
/** The Knowledge counts changed: numbers per repository id, no text. */
export interface KnowledgeFrame {
  t: 'knowledge';
  counts: Record<string, KnowledgeCounts>;
}
/** POST /api/knowledge/<repoId>/claims. `anchors` is the legs as typed, one anchor per line in the grammar; a bad one is a 400 with `field: 'anchors'` and `diagnostics`. */
export interface ClaimRequest {
  statement: string;
  anchors: string;
}
/** PUT /api/knowledge/<repoId>/claims/<id>: the fields given change. */
export interface ClaimPatch {
  statement?: string;
  anchors?: string;
  state?: 'active' | 'retired';
}
/** POST /api/knowledge/bind: bind a root to the repository it reports itself as, leave it alone (ignore), or take a bound root away (unbind). */
export interface KnowledgeBindRequest {
  repoId: string;
  path: string;
  action: 'bind' | 'ignore' | 'unbind';
}
/** POST /api/knowledge/<repoId>/move: take the claims of the candidate `from` here, or keep the two apart. */
export interface KnowledgeMoveRequest {
  from: string;
  action: 'move' | 'keep';
}
/** POST /api/knowledge/<repoId>/proposals/<pid>/reject. */
export interface KnowledgeRejectRequest {
  reason?: string;
}
/** POST /api/log/<id>/promote: the claim made from a log entry's anchors. */
export interface KnowledgePromoted {
  repoId: string;
  claim: Claim;
}
/** A station was docked or undocked, or a pull changed what is known of one; carries the whole view. Also inside StateSnapshot. */
export interface DockingFrame {
  t: 'docking';
  docking: DockingView;
}
/** The livery list or the chosen one changed; carries the whole view. Also inside StateSnapshot. */
export interface LiveryFrame {
  t: 'livery';
  livery: LiveryView;
}
/** The hire requests that wait for the Director changed; carries the whole view. Also inside StateSnapshot. */
/** Feature toggles (src/shared/features.ts): the ids that are off. Everything else is on, so a feature added later is on after an upgrade. */
export interface FeaturesView {
  off: string[];
}
/** A feature was switched; carries the whole view. Also inside StateSnapshot. */
export interface FeaturesFrame {
  t: 'features';
  features: FeaturesView;
}
export interface ReliefFrame {
  t: 'relief';
  relief: ReliefView;
}

/** The daily update check finished; carries the whole view. Also inside StateSnapshot. */
export interface EngineUpdatesFrame {
  t: 'engine-updates';
  engineUpdates: EngineUpdatesView;
}

export interface RolloutFrame {
  t: 'rollout';
  rollout: RolloutView;
}
/** The room's default models, engine and effort changed; carries the whole view. Not in the snapshot: the page asks `GET /api/models`. */
export interface ModelsFrame {
  t: 'models';
  models: ModelDefaults;
}
/** The server's own answer changed (the project folder, so the hire form's default): carries the whole info. Also inside StateSnapshot. */
export interface InfoFrame {
  t: 'info';
  info: ServerInfo;
}
/** The links changed (a new one, an event, an ack): carries the whole list. Not in the snapshot: the page asks `GET /api/links`. */
export interface LinksFrame {
  t: 'links';
  links: LinkView[];
}
export type ServerFrame =
  | LinksFrame
  | InfoFrame
  | ModelsFrame
  | TabNameFrame
  | PageModeFrame
  | RoomFrame
  | FeaturesFrame
  | MissionsFrame
  | ReliefFrame
  | RolloutFrame
  | EngineUpdatesFrame
  | DockingFrame
  | LiveryFrame
  | LogFrame
  | KnowledgeFrame
  | DownlinkFrame
  | TasksFrame
  | UplinksFrame
  | SchedulesFrame
  | PropellantFrame
  | PollFrame
  | GovernorFrame
  | StateFrame
  | AgentFrame
  | AgentRemovedFrame
  | ActivityFrame
  | SnapshotFrame
  | SizeFrame
  | ErrorFrame;
/** What the hub emits to browsers. cli.ts passes it to the web server's broadcast(). */
export type HubEvent = LinksFrame | InfoFrame | AgentFrame | AgentRemovedFrame | ActivityFrame | PollFrame | GovernorFrame | PropellantFrame | SchedulesFrame | UplinksFrame | TasksFrame | MissionsFrame | RoomFrame | TabNameFrame | PageModeFrame | DownlinkFrame | LogFrame | KnowledgeFrame | LiveryFrame | DockingFrame | ReliefFrame | RolloutFrame | EngineUpdatesFrame | FeaturesFrame | ModelsFrame;

/* ------------------------------------------------------------------------------------------------------------
 * Part 3. Server-internal contracts
 * ---------------------------------------------------------------------------------------------------------- */

export interface Logger {
  debug(message: string, ...extra: unknown[]): void;
  info(message: string, ...extra: unknown[]): void;
  warn(message: string, ...extra: unknown[]): void;
  error(message: string, ...extra: unknown[]): void;
  /** Same sink and level, message prefix "[prefix] ". */
  child(prefix: string): Logger;
}

/** An agent identity, derived from a per-start token. generation counts spawns of that agent in this server run. */
export interface AgentIdentity {
  agent: string;
  generation: number;
}

/* ---- terminal host and launcher ---- */

/** Exactly what the terminal host spawns. Produced by the launcher. */
export interface SpawnSpec {
  /** The engine the process is: the terminal reads its input box by that engine's own screen (Claude Code's `❯`, pi's rules, opencode's bar). Absent: Claude Code. */
  engine?: Provider;
  file: string;
  args: string[];
  /** The complete child environment (nothing else is inherited). */
  env: Record<string, string>;
  cwd: string;
  cols?: number;
  rows?: number;
}
export interface PreparedStart {
  spec: SpawnSpec;
  /** The flag actually used. */
  flag: SessionFlag;
  /** Value of GONOGO_TOKEN in spec.env. */
  token: string;
}
export interface SpawnRequest {
  agent: AgentRecord;
  generation: number;
  /** null = the launcher decides (transcript exists -> resume, else session-id). Non-null forces the flag (flip retry). */
  flag: SessionFlag | null;
}
export interface SpawnInfo {
  generation: number;
  flag: SessionFlag;
  pid: number;
}

/** What the terminal host reads off the mirror screen. */
export interface ScreenProbe {
  cols: number;
  rows: number;
  /** The single-line input box is on screen: a row starting with "❯" + U+00A0 between two rows holding a run of >= 20 "─". */
  promptBox: boolean;
  /** A known dialog or numbered menu is on screen, or null. */
  dialog: DialogKind | null;
  /** Text after the prompt glyph in the box row (trimmed), null when there is no box. May be a grey placeholder. */
  promptText: string | null;
  /** A modal with no numbered cursor (a text field, "Press Enter", "Esc to cancel") is on a screen with no prompt box. Read only by the 60 s safety net; absent from an older pty host. */
  modal?: boolean;
  /** Claude Code's screen says it is not signed in ("Not logged in · Run /login"). Absent from an older pty host. */
  signedOut?: boolean;
  /** Claude Code's screen says its credential was rejected ("authentication rejected (401)"). Absent from an older pty host. */
  authRejected?: boolean;
  /** opencode (2.4.1) says "No provider selected" or shows "Connect an integration": it has no model it may use. Absent from an older pty host. */
  noModel?: boolean;
}
/**
 * What Claude Code says about itself over OSC 7501 ("Program Status Protocol", terminal-config docs): a HINT from the agent's own terminal, which any process the agent runs can forge.
 * It may make gonogo more careful (hold mail, ask the Director), and never less: it never alone types, clears a dialog or needs_you, clears signed-out, or fires, restarts or hires.
 */
export const PROGRAM_STATES = ['working', 'idle', 'done', 'blocked', 'error'] as const;
export type ProgramState = (typeof PROGRAM_STATES)[number];
export interface ProgramStatus {
  state: ProgramState;
  /** With `blocked`: permission, question or auth; absent when a dialog is open without a kind. */
  kind?: 'permission' | 'question' | 'auth';
  /** ms epoch of the last report, and of the last change of state. */
  at: number;
  since: number;
}
export interface TitleInfo {
  /** The OSC 7501 report, when Claude Code sent one (see ProgramStatus: a hint, not a fact). Absent from an older pty host. */
  status?: ProgramStatus;
  glyph: TitleGlyph;
  /** Whole window title as set by OSC 0/2 ("✳ Claude Code"). */
  title: string;
  /** ms epoch when the glyph class last changed. */
  since: number;
  /** ms epoch when the title TEXT last changed: a live spinner changes it all the time, a frozen one never. Absent from an older pty host (then `since`). */
  textSince?: number;
}
export interface ExitInfo {
  /** Exit code, or null when killed by a signal. */
  code: number | null;
  signal: number | null;
  /** Spawn to exit, ms. */
  durationMs: number;
  /** stop() was called for this generation before it exited. */
  requested: boolean;
  /** Last <= 20 non-empty screen lines of the mirror, joined with \n, at most 2000 chars (crash reason such as "No conversation found ..."). */
  tail: string;
}
export type TerminalEvent =
  | { kind: 'ready'; name: string; generation: number; at: number }
  | { kind: 'title'; name: string; generation: number; glyph: TitleGlyph; title: string; at: number }
  | { kind: 'exit'; name: string; generation: number; info: ExitInfo; at: number };

export interface Snapshot {
  cols: number;
  rows: number;
  /** serialize() output followed by the remembered mode sequences (?1006, ?25, ?2031). Empty string when there is no mirror. */
  data: string;
  generation: number;
  running: boolean;
}
export type OutputListener = (chunk: Uint8Array) => void;
export interface Attachment {
  snapshot: Snapshot;
  /** The listener receives nothing before start() is called; then it receives exactly the output that came after the snapshot, in order, none missing, none twice. */
  start(): void;
  /** Idempotent. After detach() the listener is never called again. */
  detach(): void;
}
export interface TerminalInfo {
  running: boolean;
  generation: number;
  pid: number | null;
  cols: number;
  rows: number;
}

/** Options of createTerminalHost (owner: builder C; here so that cli.ts is written against one definition). */
export interface TerminalHostOptions {
  log?: Logger;
  /** Default Date.now. */
  now?: () => number;
  /** Default STOP_KILL_AFTER_MS (tests pass small values). */
  killAfterMs?: number;
  /** Default STOP_GIVEUP_AFTER_KILL_MS. */
  giveUpAfterKillMs?: number;
}

/**
 * Pty host with one headless mirror per agent (owner: builder C). Keyed by agent name. No method throws after spawn():
 * a pty call that throws (for example resize on a pty whose child exited: "ioctl(2) failed, EBADF") is caught and the
 * method returns false.
 */
export interface TerminalHost {
  /** Throws Error with a user-facing message when the pty cannot be spawned. A running process of the same name is an error. */
  spawn(name: string, generation: number, spec: SpawnSpec): { pid: number };
  /** SIGTERM to the process group, SIGKILL after STOP_KILL_AFTER_MS. Resolves after the 'exit' event handlers have run. Resolves at once when nothing runs (or the generation is not the running one). */
  stop(name: string, generation?: number): Promise<void>;
  stopAll(): Promise<void>;
  /** Raw write of user input. false when nothing runs, the process has exited or the pty write throws. */
  write(name: string, data: string | Uint8Array): boolean;
  /** Sanitise, then write ESC[200~ text ESC[201~ CR in ONE write. false when the generation is not running or bracketed paste is not enabled. */
  submit(name: string, generation: number, text: string): boolean;
  /** Clamp, resize pty and then mirror in the same tick. false when nothing runs, the process has exited or the pty resize throws (the mirror is then left alone). */
  resize(name: string, cols: number, rows: number): boolean;
  /**
   * Move the finished record of `oldName` (mirror, last screen, size, title) to `newName`, replacing a finished record
   * that `newName` may still have. false when either name has a live process or `oldName` has no record. Called through
   * the glue of HubIo.renameAgentFiles, so a renamed stopped agent keeps its last screen and no mirror is left behind.
   */
  rename(oldName: string, newName: string): boolean;
  /** Always resolves for a known name; with no mirror the snapshot is empty at the default or last size. */
  attach(name: string, listener: OutputListener): Promise<Attachment>;
  /** null when there is no mirror, or while written output is still unparsed (callers treat null as "try again later"). */
  screen(name: string): ScreenProbe | null;
  title(name: string): TitleInfo | null;
  /** Output bytes since the current spawn (0 when none). */
  outputBytes(name: string): number;
  info(name: string): TerminalInfo | null;
  /** Returns the unsubscribe function. Handlers run in order of subscription, synchronously. */
  onEvent(handler: (event: TerminalEvent) => void): () => void;
  /**
   * Drop the finished record of a removed agent (mirror with its scrollback, last screen, attachments), which otherwise
   * stays for the life of the server. A no-op for a name with no record or with a process still running. Never throws.
   * Optional so that fakes of the host need not provide it.
   */
  forget?(name: string): void;
  /** Every record the host knows (a finished one too), running or not. Optional: only the pty host and its client need it. */
  list?(): TerminalListItem[];
  /** Live reload: like spawn(), but it may wait for the answer of a pty host. When present, the server calls this one. */
  spawnAsync?(name: string, generation: number, spec: SpawnSpec): Promise<{ pid: number }>;
}

/** One record of a terminal host (live reload). */
export interface TerminalListItem {
  name: string;
  generation: number;
  pid: number | null;
  running: boolean;
  /** Bracketed paste is on: submit() would be accepted. */
  paste: boolean;
}

/** Options of createLauncher (owner: builder B; here so that cli.ts is written against one definition). */
export interface LauncherOptions {
  /** <home>, absolute. */
  homeDir: string;
  /** "http://127.0.0.1:7777" or "http://[::1]:7777": loopback only, no trailing slash. Read at every prepareStart. */
  hubUrl: () => string;
  /** Seed mode (contract 7.6). */
  seed: boolean;
  /** Environment to derive the child's from; default process.env. */
  env?: Record<string, string | undefined>;
  /** Replaces the claude executable and its leading args (contract 7.7). */
  /** A function: runtime settings change it between two agent starts. */
  agentCmd?: string[] | null | (() => string[] | null);
  /** Default CLAUDE_BIN. */
  claudeBin?: string;
  /** Live reload: where the hashes of the live tokens are saved (0600) and read at creation. Default none: tokens live in memory only. */
  tokensFile?: string | null;
  /** Clearance: the values of an agent's keys, put in that agent's environment only. Default none. */
  keys?: (name: string) => Record<string, string>;
  /** Room keys: the values every agent of the room gets, under the agent's own keys; for a Clean Room agent (`true`) only the ones marked for it. Default none. */
  roomKeys?: (cleanRoom: boolean) => Record<string, string>;
  /** Default models: the model of a provider that the room sets, used when an agent has no `model` of its own. Default none. */
  defaultModel?: (provider: Provider, position?: string) => string | undefined;
  /** Feature toggles: the MCP tools of features that are off; they are left out of `--allowedTools`. Default none. */
  toolsOff?: () => string[];
  /** The rules of the room (docs/features/door.md): appended to the role text of every engine that takes one. Default none. */
  rules?: () => string;
  /** Knowledge anchors: one line for the role text of that agent, naming a count and nothing taken from a repository, or ''. Awaited at each start. Default none. */
  knowledge?: (name: string) => Promise<string>;
  /** The room's default effort for a Claude Code console with none of its own. */
  defaultEffort?: () => Effort | undefined;
  /** The room's default sandbox flavor of the Clean Room. */
  defaultSandbox?: () => CleanRoomFlavor | undefined;
  /** The room's default sandbox engine of the Clean Room. */
  defaultSandboxEngine?: () => CleanRoomEngine | undefined;
  /** Tool permissions: the room's rules for a Claude Code agent that has none of its own. Default none. */
  defaultPermissions?: () => PermissionRules | undefined;
  /** Payload defaults: the room's MCP servers and skills for an agent outside a Clean Room, merged under the agent's own at each start (the agent wins). Default none. */
  payloadDefaults?: () => Payload | undefined;
  /** Co-author: the room's setting, read at each start. Default: on. */
  coauthor?: () => CoauthorSettings;
  /** Global MCP servers (globalmcp.ts): whether the user-scope servers of Claude Code are added to an agent's mcp.json, by host or Clean Room. Absent: none are. */
  globalMcp?: { enabled(cleanRoom: boolean): boolean; /** The servers just read at a start: a new name is told to the Director. */ saw?(servers: GlobalMcpServer[]): void };
  /** Egress (egress.ts): a Clean Room agent whose setting is on holds a placeholder, and this proxy holds the Anthropic key. Absent: no agent has it. */
  egress?: {
    /** The room's setting; an agent's own `cleanRoom.egress` wins. */
    enabled(): boolean;
    /** A token for this start; `key` gives the real key at each request. */
    issue(agent: string, key: () => string | undefined): string;
    revoke(agent: string): void;
    /** The path of the base URL for a token. */
    basePath(token: string): string;
  };
  /** Subagents: the room's setting, read at each start. Default: allowed. */
  subagents?: () => SubagentSettings;
  /** The pi extensions gonogo ships (pipackages.ts): whether a feature is on, and where to say that one was left out. Absent: none is given to pi. */
  piPackages?: { on(feature: string): boolean; problem(text: string): void; /** Default: the ones of this install. */ source?: string };
  log?: Logger;
}

export interface Launcher {
  /**
   * Writes agents/<name>/{settings.json,mcp.json,token,memory.md}, seeds and verifies trust in seed mode, issues a token for
   * (agent, generation), builds argv and env. Rejects with an Error with a user-facing message on failure (seed mode that
   * cannot record the folder trust rejects with "cannot record folder trust in <path>: <reason>").
   */
  prepareStart(agent: AgentRecord, opts: { generation: number; flag: SessionFlag | null }): Promise<PreparedStart>;
  resolveToken(token: string): AgentIdentity | null;
  /** Live reload: forget every saved token that is not one of these (name and generation). */
  keepTokens(live: Array<{ name: string; generation: number }>): void;
  /** Forget the token of that start and delete agents/<name>/token. No-op for an unknown or already revoked start. */
  revoke(name: string, generation: number): void;
  /** Rename <home>/agents/<old> to <new>. Rejects when <new> exists. Resolves when <old> does not exist. */
  renameAgentFiles(oldName: string, newName: string): Promise<void>;
  /**
   * The boss's removal: renames <home>/agents/<name> to `<name>.removed-<now>` and writes `removed-record.json` in it (the record without its keys: the Director can rebuild
   * the agent from it). Never deletes. A name with no folder gets an empty one. Rejects when it cannot. Absent: the hub refuses the boss's removal.
   */
  archiveAgentFiles(name: string, record: AgentRecord, now: number): Promise<{ archived: string }>;
  /** Engine switch: write agents/<name>/handoff.md from the old engine's transcript, for the new session (handoff.ts). Never rejects. */
  writeHandoff(from: AgentRecord, to: AgentRecord): Promise<void>;
  /** Absolute path of agents/<name>/memory.md. */
  memoryPath(name: string): string;
  /** Long text (shared/longtext.ts): writes agents/<name>/inbox-files/<id>-long-text.txt (0600; never through a link) and returns its absolute path. Throws when it cannot. */
  saveLongText?(name: string, id: string, text: string): string;
}

/* ---- home ---- */

export interface Home {
  readonly dir: string;
  /** 64 hex chars, read from <dir>/token (created with mode 0600 on first open). */
  readonly browserToken: string;
  /** <dir>/agents/<name> (not created). */
  agentDir(name: string): string;
  /** { version: 1, agents: [] } when the file does not exist. Throws Error (with the path) when it is corrupt. */
  loadRoster(): RosterFile;
  /** Atomic: temp file in the same directory, then rename. Mode 0600. */
  saveRoster(file: RosterFile): Promise<void>;
  /**
   * Appends one JSON line to messages.jsonl: the whole record the first time this process writes that id, afterwards only
   * { id, status, note, updatedAt } (the body is stored once). Writes are queued in order; failures are logged, never thrown.
   */
  appendMessage(record: MessageRecord): void;
  /** Resolves once every line appended so far is written (or failed and was logged). */
  messagesWritten(): Promise<void>;
  /** The last `limit` distinct ids found in the last MESSAGES_TAIL_BYTES of the file (lines folded by id), ordered by `at` ascending. */
  loadRecentMessages(limit: number): MessageRecord[];
  /** Highest N seen in ids "mN" in the tail of messages.jsonl (and of messages.jsonl.1 when the first has none), 0 when none. */
  lastMessageSeq(): number;
  /** Waits for every queued save and append, then removes <dir>/server.lock. Idempotent. Called last by stop() and on every failed start. */
  close(): Promise<void>;
}

/* ---- hooks ---- */

/** Fields claude 2.1.325 sends (all optional here; the hub reads defensively). */
export interface HookPayload {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  prompt_id?: string;
  permission_mode?: string;
  hook_event_name?: string;
  prompt?: string;
  tool_name?: string;
  tool_input?: unknown;
  message?: string;
  title?: string;
  notification_type?: string;
  stop_hook_active?: boolean;
  last_assistant_message?: string;
  [key: string]: unknown;
}
export interface HookInput {
  agent: string;
  generation: number;
  event: HookEvent;
  payload: HookPayload;
}
/** Body of the HTTP 200 reply. {} lets claude go on; Stop may answer {decision:'block', reason}. */
export interface HookReply {
  decision?: 'block';
  reason?: string;
}

/* ---- hub ---- */

export type TimerHandle = unknown;
export type DirCheck = { ok: true; path: string } | { ok: false; error: string };

/** Everything the hub needs from the outside world. cli.ts builds the real one; hub tests build a fake. */
export interface HubIo {
  /** The redline or hold text of each agent that has one, after every change (live reload keeps a hold across a restart). Optional. */
  saveHolds?(holds: Record<string, string>): void;
  /** Live reload: what kept running in the pty host and the saved holds, read once at start. Optional. */
  adoptable?(): Promise<{ running: Array<{ name: string; generation: number }>; holds: Record<string, string> }>;
  /** ms epoch. */
  now(): number;
  setTimer(fn: () => void, ms: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
  /** "m1", "m2", ... continuing after the highest id in the log. */
  newMessageId(): string;
  /** A random UUID v4. */
  newSessionId(): string;
  /** path must be absolute; ok:true carries the normalised path. */
  checkDirectory(path: string): Promise<DirCheck>;
  /** Clean Room: null when the engine (absent: the room's) answers and `dir` is inside a git repository, else the reason (one line). Optional for fakes. */
  checkCleanRoom?(dir: string, flavor?: CleanRoomFlavor, engine?: CleanRoomEngine): Promise<string | null>;
  /** Worktree: null when `dir` is inside a git repository, else the reason (one line). Optional for fakes. */
  checkWorktree?(dir: string): Promise<string | null>;
  /** Autostart: the room's startup settings, read at each server start. Absent: the boss only, with no carry-on. */
  startup?(): StartupSettings;
  /** Autostart: the agents that were running when the server last stopped, or null (no file, too old). */
  runSet?(): RunEntry[] | null;
  /** Autostart: an agent's process started or stopped, or its turn began or ended. Never throws, never waits. */
  markRun?(name: string, running: boolean, working: boolean): void;
  /** The last answers of each agent, across restarts. Optional for fakes: without it they are in memory only. */
  answers?: AnswerStore;
  /** Feature toggles: is a feature on? Absent: every feature is on. */
  featureOn?(id: string): boolean;
  loadRoster(): Promise<RosterFile>;
  saveRoster(file: RosterFile): Promise<void>;
  /** Last `limit` message records, oldest first. */
  loadHistory(limit: number): Promise<MessageRecord[]>;
  /** Append a record (every creation and every status change). */
  logMessage(record: MessageRecord): void;
  /** Resolves once every line given to logMessage so far is on disk (or failed and was logged). Optional for fakes. */
  messagesWritten?(): Promise<void>;
  /** The launcher renames agents/<old>; the glue in cli.ts also moves the terminal host's finished record (TerminalHost.rename) and the agent's keys. */
  renameAgentFiles(oldName: string, newName: string): Promise<void>;
  /**
   * The boss's removal: renames <home>/agents/<name> to `<name>.removed-<now>` and writes `removed-record.json` in it (the record without its keys: the Director can rebuild
   * the agent from it). Never deletes. A name with no folder gets an empty one. Rejects when it cannot. Absent: the hub refuses the boss's removal.
   */
  archiveAgentFiles?(name: string, record: AgentRecord, now: number): Promise<{ archived: string }>;
  /**
   * Long text (shared/longtext.ts): saves the whole of a Director's text that is too long for a message as a file in the agent's own folder,
   * named after the message id, and returns its absolute path. Throws when it cannot. Absent: such a text is refused as too long.
   */
  saveLongText?(agent: string, id: string, text: string): string;
  /** Engine switch: the last turns of the old engine, written for the new session (Launcher.writeHandoff). Optional for fakes. Never rejects. */
  writeHandoff?(from: AgentRecord, to: AgentRecord): Promise<void>;
  /** Clearance: where the values of an agent's keys are kept. The hub holds names only. Optional for fakes: without it keys are refused. */
  keys?: KeyStore;
  /**
   * Prepare files and spawn. Rejects when it cannot. The exit and ready events come back through Hub.onTerminalEvent.
   * Resolves only after the terminal host holds the new process, so a browser that attaches after the hub's AgentFrame
   * finds it (contract 4.9).
   */
  spawn(req: SpawnRequest): Promise<SpawnInfo>;
  /** Resolves after the exit event of that generation has been delivered to Hub.onTerminalEvent (or at once if it is not running). */
  stop(name: string, generation: number): Promise<void>;
  /** TerminalHost.submit. false = not written. */
  typePointer(name: string, generation: number, text: string): boolean;
  /** TerminalHost.write for that generation: raw keys for Hub.answer. false = not written. Optional for fakes. */
  press?(name: string, generation: number, data: string): boolean;
  /** The direct line to gonogo's extension inside pi (pilink.ts). Absent, or down: the terminal is typed into. */
  link?: PiLinkIo;
  /** Propellant: count the tokens of that agent's transcript since the last call (a Stop, or a tool call at most every METER_INTERVAL_MS). */
  meter?(name: string, generation: number, transcriptPath: string): void;
  /** Propellant for pi and opencode: the `usage` list their extension sends with a hook (propellant.ts reportedUsage reads it). Optional for fakes. */
  meterUsage?(name: string, generation: number, usage: unknown): void;
  /** Telemetry: a PreToolUse, PostToolUse or PostToolUseFailure hook of that agent's current process. Optional for fakes. */
  toolHook?(name: string, event: HookEvent, payload: Record<string, unknown>): void;
  /** An agent's Stop hook: its turn ended (Knowledge anchors recheck the repository of that agent). Optional for fakes. */
  stopped?(name: string): void;
  screen(name: string): ScreenProbe | null;
  title(name: string): TitleInfo | null;
  outputBytes(name: string): number;
  /** TerminalHost.forget: called once an agent was removed and its process has exited, so its terminal record can be freed. Optional for fakes. */
  forget?(name: string): void;
  /** To every connected browser. */
  emit(event: HubEvent): void;
  /** A fresh per-pointer token (`p7f3a1`) that the typed pointer carries and its UserPromptSubmit must show. Optional for fakes: none, no token. */
  nonce?(): string;
  /** Downlink: something the Director should see (a Redline trip, a T-minus result), one line. Optional for fakes. */
  notify?(kind: DownlinkEventKind, text: string, ref?: DownlinkRef): void;
  /** The Black Box: a decision the server made on a guess (a forced pointer), in server words: names, ids and counts, never a message's text. Optional for fakes. */
  audit?(kind: AuditKind, text: string): void;
  /** Docking: the stations this one is docked with. Optional: without it "name@station" is not an address. */
  dock?: DockLink;
  log: Logger;
}

/** What the hub needs of the direct line to pi. Each call is for one process (`generation`); false: not written. */
export interface PiLinkIo {
  up(name: string, generation: number): boolean;
  /** Hands pi a pointer as a user message. Its UserPromptSubmit hook confirms it, as for a typed one. */
  mail(name: string, generation: number, text: string): boolean;
  /** Answers the dialog of one tool call, and no other. */
  answer(name: string, generation: number, answer: { call: string; go: boolean; reason?: string }): boolean;
  /** The line does not do what it says: close it. The extension opens another. */
  drop(name: string, generation: number): void;
}

/** What the hub needs of Clearance: the secret values of an agent's keys (keys.json, mode 0600). */
export interface KeyStore {
  /** The values of one agent's keys as they are now: a copy. The hub reads them only to put them back when an edit cannot be saved. */
  values(name: string): Record<string, string>;
  /** Sets (string) or removes (null) keys of that agent; `fresh` starts from none (a hire). Rejects when the file cannot be written. */
  apply(name: string, patch: Record<string, string | null>, fresh?: boolean): Promise<void>;
  /** Moves the keys of a renamed agent. */
  rename(oldName: string, newName: string): Promise<void>;
  /** The agent was removed: its keys go. */
  remove(name: string): Promise<void>;
}

/** What the hub needs of Docking. */
export interface DockLink {
  /** The names of the docked stations. */
  stations(): string[];
  /** The agents of every docked station, as the last pull saw them (stations with none are left out). */
  rosters(): Array<{ station: string; agents: DockedAgent[] }>;
  /** Hands one message to a docked station. Never rejects: a station that cannot be reached is `ok: false` with the reason. */
  send(station: string, message: StationMessage): Promise<{ ok: boolean; note: string | null; approval?: ApprovalOutcome }>;
}

export interface HubOptions {
  /** Messages with hops above this go to the user instead (default 8, GONOGO_MAX_HOPS). */
  maxHops: number;
  /** Working directory of the boss when the roster is empty (the directory gonogo was started from, or the room's project folder: a function reads it live). */
  bossDir: string | (() => string);
  /** Max Q at start: at most this many agents work at once; null or absent = off (GONOGO_MAX_WORKING). */
  maxWorking?: number | null;
  /** Redline's automatic detectors (loop, error storm, ping-pong). Default true; GONOGO_REDLINE=off. Hub.trip works either way. */
  redline?: boolean;
  /** The room's default engine (Flight Rules): hired when a request names none. Default claude. */
  defaultEngine?: () => Provider;
}

export interface AgentSendRequest {
  /** Agent name, "boss" or "user". */
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  /** The id of a message the Director sent this agent, to go with a message to name@station as his go (the server builds it). */
  approval?: string;
}
export interface ReadMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
  inReplyTo: string | null;
  at: number;
  /** A message from a docked station that carried its Director's go, checked by this station. */
  approval?: ReceivedApproval;
}
export interface ReadMessagesResult {
  /** The messages in this result, which holds at most READ_MAX_MESSAGES of them (constants.ts). */
  count: number;
  messages: ReadMessage[];
  /** Present only when more unread messages are waiting than this result holds (they stay unread): how many. */
  remaining?: number;
  /** Present with `remaining`: one sentence that tells the agent to call read_messages again. */
  note?: string;
}
export interface RosterEntry {
  name: string;
  /** First 300 characters. */
  role: string;
  state: AgentState;
  boss: boolean;
  /** Roster position id, or null. */
  position: string | null;
}
export interface RosterResult {
  you: string;
  boss: string | null;
  agents: RosterEntry[];
  /** Always ["boss", "user"]. */
  specialRecipients: string[];
  /** Docking: the agents of every docked station, to be written to as "name@station". Absent when none is docked. */
  docked?: Array<{ station: string; agents: DockedAgent[] }>;
}

/**
 * The hub's public API (owner: builder A). Lifecycle methods are async and run one at a time per agent.
 * Every method that rejects a request throws an Error with name === 'HubError', a `code: ApiErrorCode` and an
 * optional `field: string`. Callers identify it by those properties (not by instanceof).
 */
export interface Hub {
  /** Load roster, create the boss on first run, mark every agent stopped, load history, start the boss, start the sweep timer. */
  start(): Promise<void>;
  /** Stop every agent (in parallel), clear timers. Does not touch the roster. */
  shutdown(): Promise<void>;
  /** Sorted by desk ascending (the boss first). */
  views(): AgentView[];
  /** Newest first, at most ACTIVITY_HUB_MAX (constants.ts) items. */
  activity(): ActivityItem[];
  /** What the agent said at the end of its last turn (null: none yet, or its engine did not report a text) and before that. HubError not_found for an unknown agent. */
  lastSaid(name: string): SaidAnswers;
  /** One message with its whole body (activity() cuts it), or undefined when the hub no longer has it. */
  message(id: string): MessageRecord | undefined;
  /** The messages an agent has not read yet, oldest first. They stay unread. */
  waiting(name: string): MessageRecord[];
  /** The direct line of a pi agent opened or closed (HubIo.link): its view and its waiting mail are looked at again. */
  linkChanged(name: string): void;
  /**
   * Validate, create, save, spawn. Resolves with the view after io.spawn resolved (state starting) or failed (state stopped,
   * exit.text "could not start: ..."). Once shutdown() has begun, hire, edit, restart, stop and remove reject with
   * HubError('conflict', 'the server is shutting down').
   */
  hire(req: HireRequest, meta?: { hiredBy: 'boss' }): Promise<AgentView>;
  /**
   * Save changes (role, dir, mode apply at the next start). Rename only while stopped; a rename emits an
   * AgentRemovedFrame for the old name and then an AgentFrame for the new one.
   */
  edit(name: string, req: EditRequest): Promise<AgentView>;
  /** Stop if running, then start. Also starts a stopped agent. */
  restart(name: string): Promise<AgentView>;
  /** The boss starts a stopped agent (the `start_agent` tool). Refused when it is running or on hold. `by` is the caller's name, for the Black Box. */
  startAgent(name: string, by: string): Promise<AgentView>;
  /**
   * The boss stops an agent it hired by rule (docs/hire-fire-spec.md): the process ends, the record, memory and worktree stay, and it can be started again (it is NOT marked stopped by the Director).
   * Refused: the boss, a protected one, one at a permission prompt or dialog, one with mail waiting.
   */
  fireAgent(name: string, by: string): Promise<AgentView>;
  /**
   * The boss removes an agent (docs/hire-fire-spec.md 9.2): the same refusals as fireAgent, and also an agent with keys of its own. A running one is stopped first. Its folder in
   * agents/ is renamed to `<name>.removed-<ms>` with a record of it (no keys), never deleted; its worktree and branch are left where they are. The Director's own remove is Hub.remove.
   */
  retireAgent(name: string, by: string): Promise<{ archived: string }>;
  /** ALL STOP: holds every agent that can be held (as `hold` does, one by one); the others are named in `skipped`. */
  holdAll(): HoldAllResult;
  /** ALL RESUME: resumes every agent that is on hold (a Redline trip is left for its own Resume). */
  resumeAll(): ResumeAllResult;
  /** A feature switch changed what holds mail back (Max Q): held messages read it again now and the governor is published. */
  refreshLimits(): void;
  stop(name: string): Promise<AgentView>;
  /** Stop, drop from the roster. The boss cannot be removed (409). Files on disk are kept. */
  remove(name: string): Promise<void>;
  /** from = "user", hops 0. Throws HubError on invalid input: bad_request for a user recipient, an empty or too long body or subject; not_found (field `to`) for an unknown recipient. */
  sendFromUser(req: UserMessageRequest): SendResult;
  /**
   * sendFromUser for a message that gonogo itself checked came from the Director (the route of the browser, or the Telegram kind of Uplink): when the
   * pointer for it is typed, his words go after it as a user turn (docs/features/relay.md). `said` is what to type when the body is not his text alone.
   */
  sendFromDirector(req: UserMessageRequest, channel: DirectorChannel, said?: string): SendResult;
  /**
   * Docking: a message that came from `station`. The record says it is from "<from>@<station>" and keeps the hops it came with.
   * Throws HubError: bad_request for a `to` that is "user" or has an @ (a station never writes to the Director or on to a third
   * station), an empty or too long body or subject or a `from` that is not an agent name; not_found (field `to`) for an unknown recipient.
   */
  sendFromStation(station: string, req: StationMessage): SendResult;
  /**
   * `generation` is the one of the caller's token (the MCP edge passes it). Throws HubError: bad_request for self, an empty
   * or too long body or subject; not_found (field `to`) for an unknown recipient; conflict when `generation` is not the
   * agent's current one or a stop, restart or remove is running ("this session has ended").
   */
  sendFromAgent(from: string, generation: number, req: AgentSendRequest): SendResult;
  /**
   * Unknown agent: { count: 0, messages: [] }. A stale generation or a running transition: HubError('conflict', 'this session has ended').
   * One result holds at most READ_MAX_MESSAGES messages or READ_MAX_CHARS characters of JSON; the rest stay unread (back in the
   * queue) and the result says how many (`remaining`).
   */
  readMessages(agent: string, generation: number): ReadMessagesResult;
  /** Unknown agent: HubError('not_found'). A stale generation or a running transition: HubError('conflict'). */
  rosterFor(agent: string, generation: number): RosterResult;
  /** Synchronous: the reply goes back inside the HTTP response. Never throws. */
  onHook(input: HookInput): HookReply;
  /**
   * Browser keystrokes for the draft latch. Called for every input frame that was written to a running agent. Returns the
   * effect of the chunk (contract 4.6) so that web.ts can tell a real keystroke from focus and mouse reports.
   */
  onUserInput(name: string, data: string): InputEffect;
  onTerminalEvent(event: TerminalEvent): void;
  /**
   * Live reload (docs/live-reload-spec.md): takes over agents that kept running in the pty host. For each one whose name is in the
   * roster: its generation is restored and the state comes from the screen (a dialog or a hold reads needs_you, never idle by
   * guess). `holds` is the saved redline text of each agent. Returns the names that are not in the roster (the caller stops them).
   */
  /** Live reload: the hub ends without stopping any agent (a hold stays in the saved file). */
  release(): void;
  /** Live reload: writes the holds now; throws HubError conflict when they cannot be saved (the reload is then refused). */
  saveHoldsNow(): void;
  adopt(running: Array<{ name: string; generation: number }>, holds: Record<string, string>): { adopted: string[]; unknown: string[] };
  /**
   * T-minus. Throws HubError: conflict when a poll is open or on hold ("clear it first"); bad_request for an unknown or stopped
   * agent (field 'agents') or when there is nobody to poll. Sends each polled agent a message from "user" (subject "T-minus:
   * go/no-go poll") that tells it to call go_nogo. Emits a PollFrame.
   */
  startPoll(req: PollRequest): PollView;
  /** The Director forces a hold (status 'hold'). conflict when no poll is open, or "the poll is already on hold". */
  holdPoll(): PollView;
  /** Ends the poll with status 'aborted' and tells the polled agents to stand by. conflict when there is no poll. */
  abortPoll(): PollView;
  /** Removes a finished (go, hold or aborted) poll from view; emits PollFrame with null. Never throws. */
  clearPoll(): void;
  /**
   * The go_nogo tool. `generation` is the caller's token generation (like sendFromAgent). Never throws: ok:false with a note
   * when there is no open poll, the caller is not in it, or the generation is stale. The first no-go turns the poll to hold.
   * When every entry voted go the poll is 'go' and the boss gets a message from "user" ("T-minus: all go").
   */
  vote(agent: string, generation: number, vote: PollVote, reason: string): VoteResult;
  /** Max Q. limit null = off, else 1..MAX_AGENTS (bad_request otherwise). Emits a GovernorFrame. */
  setGovernor(req: GovernorRequest): GovernorView;
  /** Runtime settings: the hop cap, from the next message on. */
  setMaxHops(value: number): void;
  /**
   * Answers the permission prompt of an agent in state needs_you with needsKind 'permission': go presses Enter (the first
   * option, Yes, is the highlighted one), no-go presses Escape. conflict when the agent is not asking for a permission.
   * The state changes when the agent's hooks report it, as after a key typed in the terminal.
   */
  answer(name: string, req: AnswerRequest): AgentView;
  governor(): GovernorView;
  poll(): PollView | null;
  /**
   * Redline: interrupts a working Claude agent (Escape), puts it in needs_you with needsKind 'redline' and holds its mail
   * until the Director resumes it. No-op for a stopped, custom or already tripped agent. not_found for an unknown name.
   */
  trip(name: string, reason: string): void;
  /**
   * Hold: the Director's own Redline trip, reason HOLD_REASON, no Downlink notice. conflict unless the agent is idle or
   * working with no transition (needs_you, held or tripped, starting, stopped), or when it has no hooks (custom, Codex and
   * the other output-only engines).
   */
  hold(name: string, reason?: string): AgentView;
  /** Clears a Redline trip; conflict when the agent is not tripped. */
  resume(name: string): AgentView;
}

/* ---- Hangar and Recorder (docs/hangar-spec.md, docs/recorder-spec.md): the files and the git of one agent's folder ---- */

/** The editor opens and saves a file of at most this many bytes. */
export const HANGAR_FILE_MAX_BYTES = 1024 * 1024;
export interface HangarEntry {
  name: string;
  kind: 'file' | 'dir' | 'link';
  /** Bytes of a file; 0 for the others. */
  size: number;
}
export interface HangarListing {
  /** The folder, relative to the agent's folder, with `/` between names; '' is the folder itself. */
  path: string;
  entries: HangarEntry[];
  /** The folder has more entries than the list holds. */
  truncated: boolean;
}
export interface HangarFile {
  path: string;
  text: string;
  size: number;
  /** A hash of the content: a save sends it back, and the server refuses when the file no longer has it. */
  etag: string;
}
export interface HangarSaved {
  path: string;
  size: number;
  etag: string;
}
/** A save carries the etag of the text it was opened from. */
export interface HangarSaveRequest {
  path: string;
  text: string;
  etag: string;
}
export interface HangarCreateRequest {
  path: string;
  text?: string;
}

export const RECORDER_MESSAGE_MAX_CHARS = 10_000;
export const RECORDER_LOG_MAX = 50;
export const RECORDER_SCOPES = ['all', 'staged'] as const;
export type RecorderScope = (typeof RECORDER_SCOPES)[number];
export interface RecorderFile {
  path: string;
  /** Letter of the index (`M`, `A`, `D`, `R`, `C`, `U`), a space when the index is as the last commit, `?` for an untracked file. */
  index: string;
  /** Letter of the working tree, a space, or `?` for an untracked file. */
  tree: string;
  /** The old path of a rename or a copy. */
  from?: string;
}
export interface RecorderAuthor {
  name: string;
  email: string;
}
/** `repo: false` is an answer, not an error: the folder is not what the Recorder can work on, and `reason` says why. */
export type RecorderStatus =
  | { repo: false; reason: string }
  | { repo: true; branch: string; files: RecorderFile[]; more: number; author: RecorderAuthor | null };
export interface RecorderDiff {
  diff: string;
  truncated: boolean;
}
export interface RecorderCommit {
  hash: string;
  author: string;
  /** ms epoch. */
  at: number;
  subject: string;
}
/* ---- Post-Flight Review (docs/review-spec.md) ---- */

/** The side of a diff a note is on: the old file (a removed or unchanged line) or the new one. */
export const REVIEW_SIDES = ['old', 'new'] as const;
export type ReviewSide = (typeof REVIEW_SIDES)[number];
export const REVIEW_TONES = ['info', 'warning', 'error'] as const;
export type ReviewTone = (typeof REVIEW_TONES)[number];
/** open: waiting for the agent; addressed: the agent answered; resolved: the Director closed it. */
export const REVIEW_STATUSES = ['open', 'addressed', 'resolved'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_VERDICTS = ['approved', 'changes'] as const;
export type ReviewVerdictKind = (typeof REVIEW_VERDICTS)[number];
export const REVIEW_BODY_MAX_CHARS = 2000;
/** The anchored line a note keeps, cut to this. */
export const REVIEW_TEXT_MAX_CHARS = 300;
/** Notes kept for one reviewed agent (resolved ones are trimmed first), and notes one review_note call may carry. */
export const REVIEW_NOTES_MAX = 200;
export const REVIEW_BATCH_MAX = 20;
/** The patch review_read gives on request is cut at this size, and a peer request lasts this long. */
export const REVIEW_PATCH_MAX_BYTES = 100 * 1024;
export const REVIEW_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;
/** The mail of REQUEST CHANGES is cut here. */
export const REVIEW_MAIL_MAX_CHARS = 4000;

/** One line of a diff: what it is, its number in the old and the new file (null on the side it is not on), and its text without the sign. */
export interface ReviewLine {
  kind: 'add' | 'del' | 'ctx';
  old: number | null;
  new: number | null;
  text: string;
}
export interface ReviewHunk {
  /** The `@@ -a,b +c,d @@` line. */
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: ReviewLine[];
}
export interface ReviewFileDiff {
  path: string;
  oldPath?: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed';
  binary: boolean;
  hunks: ReviewHunk[];
}
/** Where a note is in the diff now: exact (same line, same text), moved (its text is at another number on that side), outdated (not found), unknown (a diff cut short did not reach it). */
export interface ReviewPlace {
  state: 'exact' | 'moved' | 'outdated' | 'unknown';
  /** The line to draw it on: the note's own, or where its text moved to. */
  line: number;
}
/** One note on a line of an agent's diff, as the page and the tools get it. */
export interface ReviewNote {
  /** rn1, rn2, ...: never reused. */
  id: string;
  /** The reviewed console. */
  agent: string;
  path: string;
  side: ReviewSide;
  line: number;
  /** The text of the line when the note was made (at most REVIEW_TEXT_MAX_CHARS), copied by the server from the diff. */
  text: string;
  body: string;
  /** Absent on a reply. */
  tone?: ReviewTone;
  /** "user" (the Director) or the name of the agent that wrote it. */
  author: string;
  replyTo?: string;
  status: ReviewStatus;
  createdAt: number;
  updatedAt: number;
  place: ReviewPlace;
}
export interface ReviewVerdict {
  verdict: ReviewVerdictKind;
  at: number;
  /** A hash of the diff that was judged: when the diff changes the verdict is of an older diff. */
  diffHash: string;
  by: 'user';
}
/** What GET /api/agents/<name>/review answers: the diff against the last commit, the notes (open first) and the verdict. */
export interface ReviewView {
  /** False when the folder is not a git repository (then `reason` says why); the files are empty. */
  repo: boolean;
  reason?: string;
  files: ReviewFileDiff[];
  truncated: boolean;
  diffHash: string;
  notes: ReviewNote[];
  verdict: ReviewVerdict | null;
  /** The verdict was given on another diff than the one shown. */
  stale: boolean;
  /** Agents the Director asked to review this diff and that have not sent their notes yet. */
  asked: string[];
}
/** POST /api/agents/<name>/review/notes (the Director) and one item of review_note. A reply names `replyTo` and takes the place of its parent. */
export interface ReviewNoteRequest {
  path?: string;
  side?: ReviewSide;
  line?: number;
  body: string;
  tone?: ReviewTone;
  replyTo?: string;
}
/** What a verdict or an ask did: the id of the message, and for a verdict how many notes it carried. */
export interface ReviewSent {
  message: string;
  notes: number;
}
export interface RecorderCommitRequest {
  message: string;
  scope: RecorderScope;
}

/** One thing about how this install is set up that the Director should know (GET /api/exposure/findings, the banner under the top bar). Plain words; names, hosts and counts only. */
export interface ExposureFindingView {
  id: string;
  severity: 'high' | 'medium' | 'info';
  text: string;
  fix: string;
}
