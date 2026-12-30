/**
 * Engine Bay (docs/engine-bay-spec.md): how each agent CLI other than Claude Code and the custom command is started.
 * Claude Code stays in launcher.ts as it was. An adapter names the arguments, the extra environment and the files it
 * needs in the agent's own folder; what the hub does with the CLI (hooks or output activity, mail or none) is
 * PROVIDER_INFO in protocol.ts. Nothing here touches the owner's project or the CLI's own home folder.
 */
import { execFile } from 'node:child_process';
import { accessSync, constants as fsConstants, existsSync, readlinkSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { BUNDLED_ENGINES, CLAUDE_CODE_PREFIX, DOCS_URL, MCP_SERVER_NAME, PROVIDER_INFO, PROVIDERS } from '../shared/protocol.js';
import type { BundledEngine, EngineCheck, HookEvent, McpServer, PermissionMode, Provider } from '../shared/protocol.js';
import { ENGINE_VERSION_CHARS, ENGINE_VERSION_MS, HOOK_PATH_PREFIX, HOOK_TIMEOUT_S, MCP_PATH } from './constants.js';
import { buildOpencodeConfig, buildOpencodeSettings, opencodeFreeModels, OPENCODE_CONFIG_FILE, OPENCODE_DATA_DIR, OPENCODE_PLUGIN_DIR, OPENCODE_PLUGIN_FILE, OPENCODE_PLUGIN_PACKAGE, OPENCODE_PLUGIN_PACKAGE_FILE, OPENCODE_PLUGIN_SOURCE, OPENCODE_ROLE_FILE, OPENCODE_SETTINGS_ENV, OPENCODE_SETTINGS_FILE } from './opencodeplugin.js';
import type { GatePolicy } from './toolgate.js';
import { piPackageVersions } from './pipackages.js';
import type { PiPackages } from './pipackages.js';
import { buildPiConfig, PI_CONFIG_ENV, PI_CONFIG_FILE, PI_EXTENSION_FILE, PI_EXTENSION_SOURCE, PI_SESSIONS_DIR } from './piextension.js';

export type OtherProvider = Exclude<Provider, 'claude' | 'custom'>;

export interface StartContext {
  name: string;
  mode: PermissionMode;
  /** The owner's role text alone, for a CLI without the gonogo tools. */
  role: string;
  /** ROLE_PREAMBLE with the role, for a CLI with them. */
  roleText: string;
  hubUrl: string;
  agentDir: string;
  /** The file that holds this start's token (mode 0600). */
  tokenFile: string;
  token: string;
  seed: boolean;
  /** Engine Bay: the model of the agent, passed as `--model`; none leaves the CLI's default. */
  model?: string;
  /** The agent's Payload servers (and the global ones, for an engine that takes them), in Claude's mcp.json shape; each adapter converts them. */
  servers?: Record<string, McpServer>;
  /** Payload skill folders, for an engine that loads skills (PROVIDER_INFO.payload 'all'). */
  skills?: string[];
  /** The agent's session id: an engine that can name its session resumes it at the next start. */
  sessionId?: string;
  /** An engine whose own session id is its own (opencode): the one to resume, recorded for this sessionId; none starts a new one. */
  engineSession?: string;
  /** The tool gate (toolgate.ts) for an engine whose extension enforces it (pi, opencode). */
  policy?: GatePolicy;
  /** Effort, for an engine that takes one (takesEffort). */
  effort?: string;
  /** Clean Room egress: the proxy's base URL for the Anthropic API (the container holds a placeholder key). */
  anthropicBaseUrl?: string;
  /** The room's subagent limit (subagents mode 'limit'), for an engine whose extension enforces it (opencode). */
  subagentLimit?: number | null;
  /** The pi extensions gonogo ships (pipackages.ts), in the agent's folder. */
  piPackages?: PiPackages;
  /** pi: the panel, the commands and the context of each turn (feature `pi-room`). */
  piRoom?: boolean;
}
export interface ProviderStart {
  args: string[];
  env: Record<string, string>;
  /** File name in the agent's folder to its content, written with mode 0600 before the start. */
  files: Record<string, string>;
  /** Payload servers the engine cannot run (a transport it lacks): the launcher says so. */
  skipped?: string[];
}

/** Gemini CLI hook event to the hub's own hook event: the hub handles both CLIs with one set of rules. */
export const GEMINI_HOOKS: Readonly<Record<string, HookEvent>> = {
  BeforeAgent: 'UserPromptSubmit',
  BeforeTool: 'PreToolUse',
  AfterTool: 'PostToolUse',
  Notification: 'Notification',
  AfterAgent: 'Stop',
};
export const GEMINI_SETTINGS_FILE = 'gemini-settings.json';
/** What gonogo passes for a permission mode: PROVIDER_INFO has it, so the form shows what is run. */
const modeFlags = (provider: Provider, mode: PermissionMode): readonly string[] => PROVIDER_INFO[provider].modes?.[mode]?.flags ?? [];

/**
 * Gemini CLI runs only command hooks, so each one runs this with `node -e`: it reads the hook input from stdin, forwards
 * the fields the hub reads to the hook URL with the token from the token file, and prints the hub's answer (a Stop
 * block becomes Gemini's AfterAgent block). The transcript path is not forwarded: Propellant reads only Claude's.
 * Any failure prints `{}`, which lets Gemini go on. No single quote inside: it is passed in single quotes.
 */
export const HOOK_SHIM = [
  'let d="";process.stdin.on("data",c=>d+=c).on("end",async()=>{try{',
  'const i=JSON.parse(d||"{}"),b={};',
  'for(const k of ["prompt","tool_name","tool_input","notification_type","message"])if(i[k]!==undefined)b[k]=i[k];',
  // AfterAgent: what the agent said, under the name Claude Code's Stop has for it
  'if(typeof i.prompt_response==="string")b.last_assistant_message=i.prompt_response;',
  'const t=require("fs").readFileSync(process.argv[2],"utf8").trim();',
  'const r=await fetch(process.argv[1],{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+t},',
  `body:JSON.stringify(b),signal:AbortSignal.timeout(${HOOK_TIMEOUT_S * 1000})});`,
  'process.stdout.write(r.ok?await r.text():"{}")}catch{process.stdout.write("{}")}})',
].join('');

/**
 * Plan quota (docs/quota-spec.md): Claude Code runs this as the agent's status line with `node -e`. It reads the status-line JSON from
 * stdin, keeps ONLY `rate_limits`, the session id and the session's total cost (`cost.total_cost_usd`): nothing else of it leaves the process (no
 * cwd, transcript path or name), and posts them to
 * argv[1] with the agent's token (GONOGO_TOKEN, which claude has in its environment). argv[2], when given, is the Director's own
 * status-line command: it gets the same JSON and its output is what is shown; else one short line. Any failure still prints a line.
 * No single quote inside: it is passed in single quotes.
 */
export const STATUS_LINE_SHIM = [
  'let d="";process.stdin.on("data",c=>d+=c).on("end",async()=>{let o="";',
  'try{const j=JSON.parse(d||"{}"),r=j.rate_limits,c=j.cost&&j.cost.total_cost_usd,s=j.session_id;',
  'const w=r&&(r.seven_day||r.five_hour);if(w&&typeof w.used_percentage==="number")o="plan "+Math.round(w.used_percentage)+"%"+(r.seven_day?" wk":" 5h");',
  'const g=typeof c==="number"&&typeof s==="string";if(r||g)await fetch(process.argv[1],{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+process.env.GONOGO_TOKEN},',
  'body:JSON.stringify(g?{rate_limits:r,session:s.slice(0,80),total:c,at:Date.now()}:{rate_limits:r}),signal:AbortSignal.timeout(3000)}).catch(()=>{})}catch{}',
  // detached: the whole process group is killed when the command exits or after 4 s, so a grandchild cannot hold the shim
  'if(process.argv[2])o=await new Promise(r=>{const c=require("child_process").spawn("sh",["-c",process.argv[2]],{detached:true,stdio:["pipe","pipe","ignore"]});let s="",n=0;',
  'const e=()=>{if(n++)return;clearTimeout(t);try{process.kill(-c.pid,"SIGKILL")}catch{}r(s.trim()||o)};const t=setTimeout(e,4000);',
  'c.stdout.on("data",x=>s+=x);c.on("exit",()=>setTimeout(e,100));c.on("error",e);c.stdin.on("error",()=>{});c.stdin.end(d)});',
  'process.stdout.write(o+"\\n")})',
].join('');

/** One shell word: Gemini runs a hook command through the shell. */
export const shellQuote = (word: string): string => `'${word.replace(/'/g, `'\\''`)}'`;

export function buildGeminiSettings(ctx: Pick<StartContext, 'hubUrl' | 'name' | 'tokenFile' | 'servers'>, node = process.execPath): Record<string, unknown> {
  const hooks: Record<string, unknown> = {};
  for (const [event, ours] of Object.entries(GEMINI_HOOKS)) {
    const url = `${ctx.hubUrl}${HOOK_PATH_PREFIX}${ctx.name}/${ours}`;
    const command = [node, '-e', HOOK_SHIM, url, ctx.tokenFile].map(shellQuote).join(' ');
    // Gemini's timeout is in milliseconds; the shim gives up one second earlier and answers {}.
    hooks[event] = [{ hooks: [{ type: 'command', command, timeout: (HOOK_TIMEOUT_S + 1) * 1000 }] }];
  }
  return {
    // trust: the gonogo tools run without a confirmation, like the --allowedTools of a Claude agent.
    // Payload servers come first and carry no `trust`: Gemini asks before their tools run. Its schema takes the mcp.json fields as they are.
    mcpServers: { ...ctx.servers, [MCP_SERVER_NAME]: { httpUrl: `${ctx.hubUrl}${MCP_PATH}`, headers: { Authorization: 'Bearer ${GONOGO_TOKEN}' }, trust: true } },
    hooks,
  };
}

// unused until a per-agent hooks.json location is verified (docs/facts/antigravity.md)
/**
 * Antigravity CLI (agy) hook event to the hub's own. Written from the vendor's hook page (docs/facts/antigravity.md), not from a run.
 * PreInvocation is the nearest of agy's events to a submitted prompt; its stdin carries `lastUserInput`.
 */
export const AGY_HOOKS: Readonly<Record<string, HookEvent>> = {
  PreInvocation: 'UserPromptSubmit',
  PreToolUse: 'PreToolUse',
  PostToolUse: 'PostToolUse',
  Stop: 'Stop',
};
export const AGY_HOOKS_FILE = 'agy-hooks.json';

/**
 * agy runs command hooks too: JSON on stdin in camelCase, JSON on stdout. This is HOOK_SHIM for it: it maps lastUserInput to
 * prompt and toolCall.name and args to tool_name and tool_input, sends a PostToolUse that has an `error` to PostToolUseFailure,
 * and turns the hub's Stop block into agy's Stop continue (the only decision that keeps agy going). A PreToolUse must answer
 * with a decision, so it says allow; any failure prints {} (a Stop or PostToolUse then lets agy go on).
 * No single quote inside: it is passed in single quotes.
 */
export const AGY_HOOK_SHIM = [
  'let d="";process.stdin.on("data",c=>d+=c).on("end",async()=>{let u=process.argv[1];const pre=u.endsWith("/PreToolUse");try{',
  'const i=JSON.parse(d||"{}"),b={},c=i.toolCall&&typeof i.toolCall==="object"?i.toolCall:{};',
  'if(i.lastUserInput!==undefined)b.prompt=i.lastUserInput;',
  'if(c.name!==undefined)b.tool_name=c.name;if(c.args!==undefined)b.tool_input=c.args;',
  'if(i.error&&u.endsWith("/PostToolUse"))u+="Failure";',
  'const t=require("fs").readFileSync(process.argv[2],"utf8").trim();',
  'const r=await fetch(u,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+t},',
  `body:JSON.stringify(b),signal:AbortSignal.timeout(${HOOK_TIMEOUT_S * 1000})});`,
  'const a=r.ok?JSON.parse(await r.text()):{};',
  'process.stdout.write(JSON.stringify(a.decision==="block"?{decision:"continue",reason:a.reason}:pre?{decision:"allow"}:{}))',
  '}catch{process.stdout.write(pre?"{\\"decision\\":\\"allow\\"}":"{}")}})',
].join('');

/** hooks.json for agy: the tool events take a matcher wrapper (every tool), the others a plain handler list. Its timeout is in seconds. */
export function buildAgyHooks(ctx: Pick<StartContext, 'hubUrl' | 'name' | 'tokenFile'>, node = process.execPath): Record<string, unknown> {
  const hooks: Record<string, unknown> = {};
  for (const [event, ours] of Object.entries(AGY_HOOKS)) {
    const url = `${ctx.hubUrl}${HOOK_PATH_PREFIX}${ctx.name}/${ours}`;
    const handler = { type: 'command', command: [node, '-e', AGY_HOOK_SHIM, url, ctx.tokenFile].map(shellQuote).join(' '), timeout: HOOK_TIMEOUT_S + 1 };
    hooks[event] = event === 'PreToolUse' || event === 'PostToolUse' ? [{ matcher: '*', hooks: [handler] }] : [handler];
  }
  return hooks;
}

/** The MCP entry for a CLI that reads Claude's mcp.json shape but may not expand variables: the token is written in. */
function mcpJson(ctx: StartContext, extra: Record<string, unknown> = {}): string {
  const server = { type: 'http', url: `${ctx.hubUrl}${MCP_PATH}`, headers: { Authorization: `Bearer ${ctx.token}` }, ...extra };
  return JSON.stringify({ mcpServers: { ...ctx.servers, [MCP_SERVER_NAME]: server } }, null, 2);
}

/**
 * Every start of these CLIs is a new session: none of them is resumed by gonogo.
 * shortcut: a restart loses the conversation, upgrade when a CLI's resume by id is checked against a real run.
 */
export function buildProviderStart(provider: OtherProvider, ctx: StartContext): ProviderStart {
  const file = (name: string): string => join(ctx.agentDir, name);
  // Every engine with a model setting but opencode takes `--model <name>` (PROVIDER_INFO.model); the name is one argument, never a shell word. opencode 2 has no such flag: its model goes in its config.
  const model = ctx.model ? ['--model', ctx.model] : [];
  switch (provider) {
    case 'gemini':
      // GEMINI_CLI_SYSTEM_SETTINGS_PATH is read before the owner's ~/.gemini settings and wins over them; their login stays.
      return {
        args: [...modeFlags(provider, ctx.mode), ...(ctx.seed ? ['--skip-trust'] : []), ...model, '--prompt-interactive', ctx.roleText],
        env: { GEMINI_CLI_SYSTEM_SETTINGS_PATH: file(GEMINI_SETTINGS_FILE) },
        files: { [GEMINI_SETTINGS_FILE]: JSON.stringify(buildGeminiSettings(ctx), null, 2) },
      };
    case 'antigravity':
      // No hooks and no gonogo tools yet (see PROVIDER_INFO): a terminal with a lamp that knows the mode, the model and its role.
      // The role alone, without the preamble about tools it does not have. -i runs it as the first prompt and stays interactive.
      return { args: [...modeFlags(provider, ctx.mode), ...model, '-i', ctx.role], env: {}, files: {} };
    case 'codex':
      // -c overrides config.toml for this run only, so CODEX_HOME (and the owner's login in it) stays as it is.
      return {
        args: [
          '-c',
          `mcp_servers.${MCP_SERVER_NAME}.url=${JSON.stringify(`${ctx.hubUrl}${MCP_PATH}`)}`,
          '-c',
          `mcp_servers.${MCP_SERVER_NAME}.bearer_token_env_var="GONOGO_TOKEN"`,
          ...modeFlags(provider, ctx.mode),
          ...model,
          ctx.roleText,
        ],
        env: {},
        files: {},
      };
    case 'opencode': {
      // OPENCODE_CONFIG is merged over the owner's config; {env:...} is opencode's own substitution. gonogo's plugin (opencodeplugin.ts) brings
      // the hooks, mail at the end of a turn and the tool gate; the role is an instructions file, so a resumed session does not get it again as a prompt.
      const { config, names, skipped } = buildOpencodeConfig({ hubUrl: ctx.hubUrl, pluginPath: file(OPENCODE_PLUGIN_DIR), rolePath: file(OPENCODE_ROLE_FILE), servers: ctx.servers, skills: ctx.skills, model: ctx.model, effort: ctx.effort, anthropicBaseUrl: ctx.anthropicBaseUrl });
      const settings = buildOpencodeSettings({ ownDir: ctx.agentDir ?? '', hubUrl: ctx.hubUrl, name: ctx.name, servers: names, subagentLimit: ctx.subagentLimit ?? null, policy: ctx.policy ?? { mode: ctx.mode, rules: {}, allowed: [], cwd: '/', home: '/' } });
      return {
        // --standalone: a server of its own for this agent, not the shared background service (which would serve every agent with one environment)
        args: ['--standalone', ...(ctx.engineSession ? ['--session', ctx.engineSession] : [])],
        // no --model: opencode 2 has none; the model is in the config (opencodeModel)
        // no silent free model: opencode's free models only when the Director chose one (an opencode/... model); otherwise a provider with no
        // credential for this agent fails as provider.no-route (the plugin reports it, the hub asks the Director) instead of running on a free model
        // highlights: after any update opencode 2 opens "What's new" over its input, and a pointer typed then is lost (merged over the owner's cli.json)
        // session.permissions: with "autoaccept" in the owner's cli.json opencode's TUI would answer the gate's questions itself
        env: { OPENCODE_CONFIG: file(OPENCODE_CONFIG_FILE), [OPENCODE_SETTINGS_ENV]: file(OPENCODE_SETTINGS_FILE), XDG_DATA_HOME: file(OPENCODE_DATA_DIR), OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_CLI_CONFIG_CONTENT: '{"highlights":false,"session":{"permissions":"prompt"}}', ...(opencodeFreeModels(ctx.model) ? {} : { OPENCODE_DISABLE_FREE_MODELS: '1' }) },
        files: {
          [OPENCODE_CONFIG_FILE]: JSON.stringify(config, null, 2),
          [OPENCODE_PLUGIN_PACKAGE_FILE]: OPENCODE_PLUGIN_PACKAGE,
          [OPENCODE_PLUGIN_FILE]: OPENCODE_PLUGIN_SOURCE,
          [OPENCODE_SETTINGS_FILE]: JSON.stringify(settings, null, 2),
          [OPENCODE_ROLE_FILE]: ctx.roleText,
        },
        ...(skipped.length > 0 ? { skipped } : {}),
      };
    }
    case 'kimi':
      return { args: ['--mcp-config-file', file('kimi-mcp.json'), ...model], env: {}, files: { 'kimi-mcp.json': mcpJson(ctx) } };
    case 'copilot':
      return { args: ['--additional-mcp-config', `@${file('copilot-mcp.json')}`], env: {}, files: { 'copilot-mcp.json': mcpJson(ctx, { tools: ['*'] }) } };
    case 'pi': {
      // pi 1.6: gonogo's own extension (piextension.ts) brings the MCP servers, the hooks and mail at the end of a turn. The role with the preamble about
      // the gonogo tools goes in as Claude Code's does; the sessions live in the agent's folder and a session id names the one to resume.
      const { config, skipped } = buildPiConfig({ hubUrl: ctx.hubUrl, name: ctx.name, servers: ctx.servers, policy: ctx.policy ?? { mode: ctx.mode, rules: {}, allowed: [], cwd: '/', home: '/' }, claudeCode: ctx.model?.startsWith(CLAUDE_CODE_PREFIX), room: ctx.piRoom });
      const session = ctx.sessionId ? ['--session-dir', file(PI_SESSIONS_DIR), '--session-id', ctx.sessionId] : [];
      return {
        // the safety net comes first: you are not asked about a call it blocks anyway
        args: [...(ctx.piPackages?.own === false ? ['--no-extensions'] : []), ...[...(ctx.piPackages?.before ?? []), file(PI_EXTENSION_FILE), ...(ctx.piPackages?.after ?? [])].flatMap((path) => ['--extension', path]), ...session, ...(ctx.seed ? ['--approve'] : []), '--append-system-prompt', ctx.roleText, ...(ctx.skills ?? []).flatMap((path) => ['--skill', path]), ...model, ...(ctx.effort ? ['--thinking', ctx.effort] : [])],
        env: { ...ctx.piPackages?.env, [PI_CONFIG_ENV]: file(PI_CONFIG_FILE) },
        files: { [PI_EXTENSION_FILE]: PI_EXTENSION_SOURCE, [PI_CONFIG_FILE]: JSON.stringify(config, null, 2) },
        ...(skipped.length > 0 ? { skipped } : {}),
      };
    }
    case 'cursor':
      return { args: model, env: {}, files: {} };
    case 'qwen':
    case 'grok':
    case 'crush':
      // No documented per-session MCP config and no checked way to pass a role: a terminal with a lamp, started by name.
      return { args: [], env: {}, files: {} };
  }
}

/** The path of `name` when it is an executable file in one of the PATH directories, else null. */
export function findOnPath(name: string, pathVar: string | undefined): string | null {
  if (name === '') return null;
  for (const dir of (pathVar ?? '').split(delimiter)) {
    if (dir === '') continue;
    try {
      const file = join(dir, name);
      accessSync(file, fsConstants.X_OK);
      if (statSync(file).isFile()) return file;
    } catch {
      // not in this directory
    }
  }
  return null;
}

/** Whether `name` is an executable file in one of the PATH directories (moved here from cli.ts). */
export const onPath = (name: string, pathVar: string | undefined): boolean => findOnPath(name, pathVar) !== null;

export const STABLE_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** Engine updates (docs/engine-updates-spec.md): the link in the engines folder that names the copy downloaded from the page. */
export const engineLink = (dir: string, engine: BundledEngine): string => join(dir, 'bin', PROVIDER_INFO[engine].bin);

/** The downloaded version a new console starts, or null when its link is absent or leads nowhere. */
export function linkedVersion(dir: string, engine: BundledEngine): string | null {
  try {
    const version = readlinkSync(engineLink(dir, engine)).split('/')[2] ?? '';
    return STABLE_VERSION.test(version) && existsSync(join(dir, engine, version, 'bin', PROVIDER_INFO[engine].bin)) ? version : null;
  } catch {
    return null;
  }
}

/**
 * `program` as updated from the page: the downloaded copy's own file and its folder, else undefined. The engines folder is on no
 * PATH, because agents can write it: only an engine's own name is ever taken from it.
 */
export function updatedEngine(dir: string | undefined, program: string): { program: string; copy: string } | undefined {
  const engine = BUNDLED_ENGINES.find((name) => PROVIDER_INFO[name].bin === program);
  if (!dir || engine === undefined) return undefined;
  const version = linkedVersion(dir, engine);
  if (version === null) return undefined;
  const copy = join(dir, engine, version);
  return { program: join(copy, 'bin', program), copy };
}

// A terminal sequence (colour, title) whole, then what is left of control, C1 and text-direction characters: the line goes to a terminal and a web page.
const TERMINAL_SEQUENCE = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?)/g;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Pad Check: the first line a program prints for `--version`, with terminal sequences and control characters taken out and cut short. */
export const versionLine = (output: string): string | null => {
  const line = output.split('\n').map((l) => l.replace(TERMINAL_SEQUENCE, '').replace(CONTROL, '').trim()).find((l) => l !== '');
  return line === undefined ? null : line.slice(0, ENGINE_VERSION_CHARS);
};

/** Versions already read, by path and modification time: a program that was updated is asked again, one that failed is asked every time. */
const versionCache = new Map<string, string>();

/**
 * `<file> --version`, no shell, a few seconds at most, and an environment of PATH, HOME and LANG only, so that no key or token of
 * gonogo's environment reaches a program that is merely asked its version. null when it did not answer or printed nothing.
 */
export async function versionOf(file: string, env: Record<string, string | undefined>): Promise<string | null> {
  const key = `${file}\0${statSync(file).mtimeMs}`;
  const known = versionCache.get(key);
  if (known !== undefined) return known;
  const output = await new Promise<string>((done) => {
    execFile(file, ['--version'], { timeout: ENGINE_VERSION_MS, maxBuffer: 64 * 1024, env: { PATH: env.PATH, HOME: env.HOME, LANG: env.LANG, NO_COLOR: '1' } }, (error, stdout) => done(error === null ? stdout : ''));
  });
  const line = versionLine(output);
  if (line !== null) versionCache.set(key, line);
  return line;
}

const effortCache = new Map<string, boolean | null>();

/**
 * Does this program's `--help` list `--effort`? An old claude exits at once on an option it does not know. null when it could not be asked
 * (not found, no answer in time): that never blocks a start, only a clear "no" does.
 */
export async function knowsEffort(file: string, env: Record<string, string | undefined>): Promise<boolean | null> {
  let key = file;
  try {
    key = `${file}\0${statSync(file).mtimeMs}`;
  } catch {
    // a bare name resolved by PATH: cached by name
  }
  const known = effortCache.get(key);
  if (known !== undefined) return known;
  const output = await new Promise<string | null>((done) => {
    execFile(file, ['--help'], { timeout: ENGINE_VERSION_MS, maxBuffer: 1024 * 1024, env: { PATH: env.PATH, HOME: env.HOME, LANG: env.LANG, NO_COLOR: '1' } }, (error, stdout) => done(error === null ? stdout : null));
  });
  const answer = output === null || output.trim() === '' ? null : /(^|\s)--effort\b/.test(output);
  if (answer !== null) effortCache.set(key, answer);
  return answer;
}

/** Pad Check: every engine but the custom command, where it was found and what it calls itself. Runs nothing but `--version`; never installs. */
export function checkEngines(env: Record<string, string | undefined>): Promise<EngineCheck[]> {
  return Promise.all(
    PROVIDERS.filter((provider) => provider !== 'custom').map(async (provider): Promise<EngineCheck> => {
      const { label, bin, install, docs } = PROVIDER_INFO[provider];
      const path = updatedEngine(env.GONOGO_ENGINES_DIR, bin)?.program ?? findOnPath(bin, env.PATH);
      return { provider, label, bin, path, version: path === null ? null : await versionOf(path, env).catch(() => null), install, docs, ...(provider === 'claude' && path !== null ? { effort: await knowsEffort(path, env) } : {}), ...(provider === 'pi' && path !== null ? { adds: piPackageVersions() } : {}) };
    }),
  );
}

/** What `gonogo doctor` prints: one line per engine, and under a missing one the vendor's install command to copy. */
export function formatDoctor(checks: readonly EngineCheck[], agentCmd: string | null, installNote: string | null = null, all = false): string {
  const lines = ['gonogo doctor: which agent CLIs are on the PATH', ''];
  let hidden = 0;
  for (const check of checks) {
    // the engines that are not installed are not news, except Claude Code (the default one): one line says how many, and --all lists them
    if (check.path === null && !all && check.provider !== 'claude') {
      hidden += 1;
      continue;
    }
    if (check.path !== null) {
      lines.push(`ok  ${check.label} (${check.bin})  ${check.version ?? 'no version printed'}  ${check.path}`);
      if (check.effort === false) lines.push('    this claude does not list --effort: an agent with an effort setting (its own or the room\'s) will not start; update claude or clear the effort');
      if (check.adds !== undefined) lines.push(check.adds.length > 0 ? `    pi extensions in this install: ${check.adds.join(', ')} (switches: Settings, Room, Features)` : '    the extensions gonogo adds are missing from this install: reinstall gonogo');
      continue;
    }
    lines.push(`--  ${check.label} (${check.bin})  not found`);
    lines.push(check.install === null ? `    no install command was checked; see ${check.docs}` : `    install: ${check.install}`);
    if (check.install !== null) lines.push(`    docs: ${check.docs}`);
  }
  if (hidden > 0) lines.push('', `${hidden} other ${hidden === 1 ? 'engine is' : 'engines are'} not installed (gonogo doctor --all)`);
  if (agentCmd !== null) lines.push('', `GONOGO_AGENT_CMD is set (${agentCmd}): it replaces claude.`);
  if (installNote !== null) lines.push('', installNote);
  lines.push('', 'doctor never runs an install command: copy the one you want. (Only the page\'s Update button installs gonogo itself, after your click.)', `docs: ${DOCS_URL}`);
  return lines.join('\n') + '\n';
}

/** ServerInfo.installed: what the hire form lists first. GONOGO_AGENT_CMD stands in for claude. */
export function installedProviders(path: string | undefined, agentCmd: boolean): Provider[] {
  return PROVIDERS.filter((p) => p === 'custom' || (p === 'claude' && agentCmd) || onPath(PROVIDER_INFO[p].bin, path));
}
