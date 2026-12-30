/**
 * The pi extensions gonogo ships (docs/features/pi-extras.md, scripts/pi-packages.mjs): cc-safety-net, which blocks destructive commands,
 * two parts of pi-code, the todo list and /context, and pi-claude-code, the models of a Claude subscription, for an agent that has one of them. They come inside gonogo's own package. At each start they are copied into the agent's folder, which a
 * Clean Room mounts at the same path, so an agent downloads nothing and ~/.pi is not touched.
 *
 * An agent must still start: files that are missing or cannot be copied, or a pi that cannot load them, leave the extension out and say so. pi itself would
 * exit on an extension it cannot load. The one exception is an agent with a claude-code/ model that cannot work (claudeCodeRefusal).
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLAUDE_CODE_CONFLICTS } from '../shared/protocol.js';
import type { Logger } from '../shared/protocol.js';
import { DIR_MODE, FILE_MODE } from './constants.js';

/** The features that switch them (src/shared/features.ts). */
export const PI_SAFETY_NET = 'pi-safety-net';
export const PI_TODO = 'pi-todo';
export const PI_ROOM = 'pi-room';
export const PI_CLAUDE_CODE = 'pi-claude-code';
export const PI_OWN_EXTENSIONS = 'pi-own-extensions';
/**
 * pi's built-in extensions (1.6.0 to 1.12.0). `--no-extensions` keeps out the ones in ~/.pi and in the project, which run code and tools the gate does not
 * judge, but these too: gonogo needs `mcp` for its own tools. So each is named. shortcut: one that a later pi adds is missing until it is in this list
 * (test/pi-packages.test.ts compares it with the pi we ship).
 */
export const PI_BUILTINS = ['llama.cpp', 'codemode', 'tool-search', 'mcp'] as const;
const builtin = (name: string): string => `builtin:${name}`;
/** The arguments that start pi with its built-in extensions and none of the user's. */
export const PI_WITHOUT_OWN: readonly string[] = ['--no-extensions', ...PI_BUILTINS.flatMap((name) => ['--extension', builtin(name)])];
export const PI_PACKAGES_DIR = 'pi-packages';
/** Where `pnpm build` puts the packages: dist/pi-packages. A run from src has none. */
const BUNDLED = fileURLToPath(new URL('../pi-packages/', import.meta.url));
/** How long pi may take to say whether it loads an extension (0.8 to 2.9 s here, pi 1.6.0 and 1.12.0). */
const PROBE_MS = 20_000;

/**
 * cc-safety-net's own policy file. Its standard level, with two changes: in a linked git worktree, which is an agent's own, `git reset --hard` and
 * `git clean -fd` run; and `git rebase --abort` and `git merge --abort` run.
 */
const SAFETY_POLICY = {
  version: 1,
  safety: { level: 'standard', overrides: {} },
  workflow: { worktree_mode: true },
  destructive_command_protection: { enabled: true, overrides: { 'git.rebase-abort': 'off', 'git.merge-abort': 'off' }, allow_paths: [] },
  secret_protection: { enabled: true, overrides: {}, allow_paths: [], deny_paths: [] },
  audit: { retention_days: 7 },
};

/**
 * What pi loads of pi-code. pi does not start on two tools of one name, and gives two commands of one name others (todos:1), and the user may have pi-code
 * too: the todo tool and the commands are added when the session starts, and only those that nothing else has.
 */
const PI_CODE_ENTRY = `// Written by gonogo at every start of this agent: an edit is lost at the next start.
import context from "./extensions/context-usage.ts";
import todo from "./extensions/todo.ts";

export default function extras(pi: any): void {
  const tools: any[] = [];
  const commands: Array<[string, any]> = [];
  const held: any = { registerTool: (tool: any) => tools.push(tool), registerCommand: (name: string, command: any) => commands.push([name, command]) };
  const later = new Proxy(pi, { get: (target, key) => held[key] ?? target[key] });
  todo(later);
  context(later);
  pi.on("session_start", () => {
    const taken = new Set(pi.getAllTools().map((tool: any) => tool.name));
    for (const tool of tools.splice(0)) if (!taken.has(tool.name)) pi.registerTool(tool);
    // two of one name are listed as name:1 and name:2
    const named = new Set(pi.getCommands().map((command: any) => command.name.replace(/:\\d+$/, "")));
    for (const [name, command] of commands.splice(0)) if (!named.has(name)) pi.registerCommand(name, command);
  });
}
`;

interface Extra {
  feature: string;
  /** Its name in scripts/pi-packages.mjs, and its folder. */
  name: string;
  label: string;
  /** What pi loads, in its folder. */
  entry: string;
  /** Loaded before gonogo's own extension: you are not asked about a call it blocks anyway. */
  before: boolean;
  /** gonogo's own files for it, by their path in the agent's pi-packages. */
  files: Record<string, string>;
  /** What an agent without it lacks, for the Inbox. */
  without: string;
  env(agentDir: string): Record<string, string>;
}

const EXTRAS: readonly Extra[] = [
  {
    feature: PI_SAFETY_NET,
    name: 'cc-safety-net',
    label: 'the safety net',
    entry: 'dist/pi/index.js',
    before: true,
    files: { 'safety-net/policy.json': JSON.stringify(SAFETY_POLICY, null, 2) },
    without: ' Destructive commands are not blocked; your tool rules still apply.',
    env: (agentDir) => ({
      CC_SAFETY_NET_HOME: join(agentDir, PI_PACKAGES_DIR, 'safety-net'),
      // its log of blocked calls: in <agent>/.cc-safety-net, not the user's home
      CC_SAFETY_NET_AUDIT_HOME: agentDir,
      CC_SAFETY_NET_AUDIT_SCOPE: 'blocked',
      // a policy file in the repository may only make it stricter
      CC_SAFETY_NET_PROJECT_TIGHTEN_ONLY: '1',
      CC_SAFETY_NET_BLOCK_ON_HOOK_FAILURE: '1',
    }),
  },
  {
    feature: PI_CLAUDE_CODE,
    name: '@earendil-works/pi-claude-code',
    label: 'your Claude subscription',
    entry: 'src/index.ts',
    before: false,
    files: {},
    without: ' An agent with a claude-code/ model does not start.',
    env: () => ({}),
  },
  { feature: PI_TODO, name: 'pi-code', label: 'the todo list and /context', entry: 'gonogo.ts', before: false, files: { 'pi-code/gonogo.ts': PI_CODE_ENTRY }, without: '', env: () => ({}) },
];

/** What pi is started with: the extensions that come before and after gonogo's own, and their environment. */
export interface PiPackages {
  /** The user's own extensions load too: `--no-extensions` is not given. */
  own: boolean;
  before: string[];
  after: string[];
  env: Record<string, string>;
}

/** The packages of this install as `name version`; none when they are missing. */
export function piPackageVersions(source = BUNDLED): string[] {
  try {
    return Object.entries(JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8')) as Record<string, string>).map(([name, version]) => `${name} ${version}`);
  } catch {
    return [];
  }
}

/** The file of pi-claude-code in this install, for the model list; null when it is missing. */
export function claudeCodeExtension(source = BUNDLED): string | null {
  const file = join(source, '@earendil-works/pi-claude-code', 'src', 'index.ts');
  return existsSync(file) ? file : null;
}

/**
 * Why an agent with a claude-code/ model cannot start, or null. pi would start and fail at the first message, or say only "Model not found".
 * `env`: what the agent gets; in a sandbox its keys only. `claude`: whether the program is there; null for a sandbox, whose image has its own.
 */
export function claudeCodeRefusal(options: { model: string; on: boolean; env: Record<string, string | undefined>; claude: boolean | null; keyKeptOut: boolean }): string | null {
  const { model, env } = options;
  if (!options.on) return `${model} needs "pi: your Claude subscription", which is off: turn it on in Settings, Room, Features, or pick another model`;
  if (options.claude === false) return `${model} needs Claude Code, and claude is not on the PATH: install it, or pick another model`;
  // the extension refuses these itself: the CLAUDE_CODE_USE_ ones are flags, and "0" or "false" is off
  const set = CLAUDE_CODE_CONFLICTS.filter((name) => (name.startsWith('CLAUDE_CODE_USE_') ? !['', '0', 'false', 'no', 'off'].includes((env[name] ?? '').trim().toLowerCase()) : Boolean(env[name])));
  if (set.length > 0) return `${model} uses your Claude subscription, and ${set.join(', ')} ${set.length === 1 ? 'sends' : 'send'} Claude Code elsewhere: take ${set.length === 1 ? 'it' : 'them'} out of the agent's keys, the room's keys or gonogo's environment, or pick another model`;
  if (options.keyKeptOut) return `${model} uses your Claude subscription, which cannot go through the proxy that keeps the Anthropic API key out of this sandbox: choose "Leave it in the container" for this agent, remove the key, or pick an anthropic/ model`;
  return null;
}

const probes = new Map<string, Promise<string[]>>();
/** What the Director was told of a pi: once for each extension. */
const told = new Set<string>();

/**
 * What this pi says of the extensions it cannot load, a line each; none when it loads them all or could not be asked (only a clear "no" leaves one out). pi
 * exits 0 either way, so its error output is read. Asked once per `key` (pi and package versions), with an empty HOME and no key.
 */
function loadProblems(pi: string, extensions: readonly string[], key: string, env: Record<string, string | undefined>): Promise<string[]> {
  const known = probes.get(key);
  if (known !== undefined) return known;
  const ask = async (): Promise<string[]> => {
    const home = await mkdtemp(join(tmpdir(), 'gonogo-pi-probe-'));
    try {
      const { stderr, answered } = await new Promise<{ stderr: string; answered: boolean }>((done) => {
        execFile(pi, ['--list-models', '--no-extensions', ...extensions.flatMap((path) => ['--extension', path])], { cwd: home, timeout: PROBE_MS, maxBuffer: 4 * 1024 * 1024, env: { PATH: env.PATH, LANG: env.LANG, HOME: home, NO_COLOR: '1', PI_OFFLINE: '1' } }, (error, _out, err) => done({ stderr: err, answered: error === null || typeof error.code === 'number' }));
      });
      if (!answered) probes.delete(key);
      return stderr.split('\n').filter((line) => line.includes('Failed to load extension')).map((line) => line.trim().slice(0, 300));
    } finally {
      await rm(home, { recursive: true, force: true }).catch(() => undefined);
    }
  };
  const problems = ask().catch(() => []);
  probes.set(key, problems);
  return problems;
}

/** Deletes a folder, also one whose folders the agent made read-only: a chmod must not keep the safety net out of every later start. No link is followed. */
async function clear(dir: string): Promise<void> {
  const unlock = async (path: string): Promise<void> => {
    if (!(await lstat(path)).isDirectory()) return;
    await chmod(path, DIR_MODE);
    for (const name of await readdir(path)) await unlock(join(path, name));
  };
  await rm(dir, { recursive: true, force: true }).catch(async () => {
    await chmod(dirname(dir), DIR_MODE);
    await unlock(dir);
    await rm(dir, { recursive: true, force: true });
  });
}

/** The program and when it changed: a new pi is asked again. */
function piKey(pi: string): string {
  try {
    return `${pi}\0${statSync(pi).mtimeMs}`;
  } catch {
    // gone since it was found: asked anyway
    return pi;
  }
}

/**
 * Puts the packages that are on in the agent's folder and gives what pi is started with. The folder is deleted and written again at each start: an edit does
 * not last, and a link put in its place is removed, not followed. `pi`: the pi to try the extensions with; null for a Clean Room, whose pi is in its image.
 */
export async function preparePiPackages(options: { agentDir: string; on(feature: string): boolean; pi: string | null; env: Record<string, string | undefined>; problem(text: string): void; log: Logger; source?: string }): Promise<PiPackages> {
  const { agentDir, log } = options;
  const source = options.source ?? BUNDLED;
  const dir = join(agentDir, PI_PACKAGES_DIR);
  const versions = piPackageVersions(source);
  const cleared = await clear(dir).then(() => null, (error: unknown) => error);
  const ready: Array<Extra & { version: string; path: string }> = [];
  for (const extra of EXTRAS) {
    if (!options.on(extra.feature)) continue;
    const version = versions.find((line) => line.startsWith(`${extra.name} `));
    if (version === undefined) {
      // also after an update that removed the folder this gonogo runs from
      const text = `pi agents start without ${extra.label}: its files are missing from this install. Restart gonogo; if this comes back, reinstall it.${extra.without}`;
      log.warn(text);
      const tell = `${source}\0${extra.name}`;
      if (!told.has(tell)) options.problem(text);
      told.add(tell);
      continue;
    }
    try {
      if (cleared !== null) throw cleared;
      await mkdir(dir, { recursive: true, mode: DIR_MODE });
      await cp(join(source, extra.name), join(dir, extra.name), { recursive: true });
      for (const [file, text] of Object.entries(extra.files)) {
        await mkdir(dirname(join(dir, file)), { recursive: true, mode: DIR_MODE });
        await writeFile(join(dir, file), text, { mode: FILE_MODE });
      }
      ready.push({ ...extra, version, path: join(dir, extra.name, extra.entry) });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      log.warn(`${extra.label} for pi could not be prepared: ${text}`);
      options.problem(`A pi agent started without ${extra.label}: ${text}.${extra.without}`);
    }
  }
  const own = options.on(PI_OWN_EXTENSIONS);
  const builtins = own ? [] : PI_BUILTINS.map(builtin);
  const out: PiPackages = { own, before: [], after: [], env: {} };
  const pi = options.pi === null ? null : { file: options.pi, key: piKey(options.pi) };
  const problems = pi === null || ready.length + builtins.length === 0 ? [] : await loadProblems(pi.file, [...ready.map((extra) => extra.path), ...builtins], [pi.key, ...ready.map((extra) => extra.version), ...builtins].join('\0'), options.env);
  const leaveOut = (what: string, why: string, text: string): void => {
    log.warn(`${what} left out: ${why}`);
    const tell = `${pi?.key}\0${what}`;
    if (!told.has(tell)) options.problem(`${text} ${why}`);
    told.add(tell);
  };
  for (const extra of ready) {
    // the answer may be the one another agent got: its path differs in the agent's folder only
    const why = problems.find((line) => line.includes(`/${PI_PACKAGES_DIR}/${extra.name}/`));
    if (why === undefined) {
      (extra.before ? out.before : out.after).push(extra.path);
      Object.assign(out.env, extra.env(agentDir));
      continue;
    }
    leaveOut(extra.version, why, `pi agents start without ${extra.label} (${extra.version}): this pi cannot load it.${extra.without}`);
  }
  // last, as pi orders them itself
  for (const name of builtins) {
    const why = problems.find((line) => line.includes(`"${name}"`));
    if (why === undefined) out.after.push(name);
    else leaveOut(name, why, `pi agents start without pi's ${name}: this pi cannot load it. If they miss it, turn on "pi: load your own extensions", which starts pi with everything of its own.`);
  }
  return out;
}
