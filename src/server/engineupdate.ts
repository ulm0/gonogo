/**
 * Engine updates (docs/engine-updates-spec.md): in the Docker install, a newer Claude Code, pi or opencode from npm, installed on
 * the Director's click into the data folder, next to the image's own copy.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readlinkSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';
import { BUNDLED_ENGINES, type BundledEngine, type EngineUpdatesView, type Logger, PROVIDER_INFO } from '../shared/protocol.js';
import { AGENTS_FILE, ENGINE_CHECK_TIMEOUT_MS, ENGINE_INSTALL_TIMEOUT_MS, ENGINE_MIN_AGE_MS, ENGINE_PACKAGES, ENGINE_PROBE_TIMEOUT_MS, ENGINE_REGISTRY_MAX_BYTES, ENGINE_REGISTRY_URL, ENGINES_FILE, FILE_MODE, nullLogger, ROLLOUT_EVERY_MS } from './constants.js';
import { isRecord } from './hooks.js';
import { findOnPath } from './providers.js';
import { isNewer, readCapped } from './rollout.js';
import { replaceFile } from './safewrite.js';
import { installerEnv } from './updater.js';

const STABLE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const CHECK_TICK_MS = 60 * 60 * 1000;

/** Runs a program without a shell: its stdout, or an error with the first line that says what went wrong. */
export type Run = (file: string, args: string[], env: Record<string, string>) => Promise<string>;

const execRun: Run = (file, args, env) =>
  new Promise((done, fail) => {
    const timeout = args[0] === '--version' ? ENGINE_PROBE_TIMEOUT_MS : ENGINE_INSTALL_TIMEOUT_MS;
    execFile(file, args, { env, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error === null) return done(stdout);
      const line = stderr.split('\n').find((text) => text.trim() !== '' && !/^npm warn/i.test(text));
      fail(new Error(line?.trim() ?? error.message));
    });
  });

async function versionAt(run: Run, file: string, env: NodeJS.ProcessEnv): Promise<string | null> {
  try {
    return /\d{1,6}\.\d{1,6}\.\d{1,6}/.exec(await run(file, ['--version'], installerEnv(env)))?.[0] ?? null;
  } catch {
    return null;
  }
}

/** The image's own copy of each engine: the first one on PATH that is not in the engines folder. */
async function imageVersion(dir: string, engine: BundledEngine, env: NodeJS.ProcessEnv, run: Run): Promise<string | null> {
  const links = resolve(dir, 'bin');
  const path = (env.PATH ?? '').split(delimiter).filter((entry) => resolve(entry) !== links).join(delimiter);
  const file = findOnPath(PROVIDER_INFO[engine].bin, path);
  return file === null ? null : versionAt(run, file, env);
}

const linkPath = (dir: string, engine: BundledEngine): string => join(dir, 'bin', PROVIDER_INFO[engine].bin);

/** The version a new console gets from the engines folder, or null when its link is absent or leads nowhere. */
function linkedVersion(dir: string, engine: BundledEngine): string | null {
  try {
    const link = linkPath(dir, engine);
    const version = readlinkSync(link).split('/')[2] ?? '';
    return STABLE.test(version) && existsSync(link) ? version : null;
  } catch {
    return null;
  }
}

/** The newest stable release of a full npm packument that is old enough, is not deprecated and is not above the `latest` tag. */
export function pickRelease(doc: unknown, now: number): string | null {
  if (!isRecord(doc)) return null;
  const { versions, time, 'dist-tags': tags } = doc;
  if (!isRecord(versions) || !isRecord(time) || !isRecord(tags) || typeof tags.latest !== 'string') return null;
  let best: string | null = null;
  for (const [version, meta] of Object.entries(versions)) {
    if (!STABLE.test(version) || isNewer(version, tags.latest) || (isRecord(meta) && meta.deprecated !== undefined)) continue;
    if (!(now - Date.parse(String(time[version])) >= ENGINE_MIN_AGE_MS)) continue;
    if (best === null || isNewer(version, best)) best = version;
  }
  return best;
}

/** Hired agents by engine, over these room homes; an agent with no provider runs claude. A roster that cannot be read counts nothing. */
export function usedEngines(homes: readonly string[]): Record<BundledEngine, number> {
  const used: Record<BundledEngine, number> = { claude: 0, pi: 0, opencode: 0 };
  for (const home of homes) {
    try {
      const roster: unknown = JSON.parse(readFileSync(join(home, AGENTS_FILE), 'utf8'));
      if (!isRecord(roster) || !Array.isArray(roster.agents)) continue;
      for (const agent of roster.agents) {
        const provider = isRecord(agent) ? (agent.provider ?? 'claude') : null;
        const engine = BUNDLED_ENGINES.find((name) => name === provider);
        if (engine !== undefined) used[engine] += 1;
      }
    } catch {
      // no roster yet, or a broken one: the room's own start says so
    }
  }
  return used;
}

export interface EngineUpdatesOptions {
  /** GONOGO_ENGINES_DIR. */
  dir: string;
  /** engines.json lives here. */
  homeDir: string;
  env: NodeJS.ProcessEnv;
  /** The daily check is on (GONOGO_UPDATE_CHECK, --no-update-check). */
  checking: boolean;
  /** The room homes whose agents count. */
  homes: () => string[];
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => number;
  run?: Run;
  emit: (view: EngineUpdatesView) => void;
  log?: Logger;
}

export interface EngineUpdates {
  /** Reads engines.json and asks the image's copies for their versions. */
  load(): Promise<void>;
  view(): EngineUpdatesView;
  check(): Promise<EngineUpdatesView>;
  /** Checks when a day has passed, as rollout.start does. */
  start(): void;
  /** Resolves when no check or install is running. */
  settled(): Promise<void>;
  close(): Promise<void>;
}

export function createEngineUpdates(options: EngineUpdatesOptions): EngineUpdates {
  const log = options.log ?? nullLogger;
  const run = options.run ?? execRun;
  const cache = join(options.homeDir, ENGINES_FILE);
  const images: Partial<Record<BundledEngine, string>> = {};
  const latest: Partial<Record<BundledEngine, string>> = {};
  let checkedAt: number | null = null;
  let checkRunning: Promise<EngineUpdatesView> | null = null;
  let timer: NodeJS.Timeout | undefined;
  let closed = false;

  // shortcut: usedBy is read when a view is built, so a new hire shows at the next check or page load
  const view = (): EngineUpdatesView => {
    const used = usedEngines(options.homes());
    return {
      checking: options.checking,
      checkedAt,
      engines: BUNDLED_ENGINES.map((engine) => {
        const copy = linkedVersion(options.dir, engine);
        const image = images[engine] ?? null;
        const current = copy ?? image;
        const found = latest[engine];
        const newer = options.checking && found !== undefined && current !== null && isNewer(found, current);
        return { engine, current, image, updated: copy !== null, latest: newer ? found : null, usedBy: used[engine], state: 'idle' };
      }),
    };
  };

  const tell = (): EngineUpdatesView => {
    const now = view();
    if (!closed) options.emit(now);
    return now;
  };

  /** One GET for each engine. A refusal, a timeout or a long answer leaves what was known; the try still counts. */
  async function ask(): Promise<EngineUpdatesView> {
    await Promise.all(
      BUNDLED_ENGINES.map(async (engine) => {
        try {
          const url = ENGINE_REGISTRY_URL + ENGINE_PACKAGES[engine].replace('/', '%2F');
          const res = await options.fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ENGINE_CHECK_TIMEOUT_MS) });
          if (!res.ok) await res.body?.cancel().catch(() => undefined);
          const text = res.ok ? await readCapped(res, ENGINE_REGISTRY_MAX_BYTES) : null;
          const found = text === null ? null : pickRelease(JSON.parse(text), options.now());
          if (found !== null) latest[engine] = found;
        } catch (error) {
          log.debug(`the check for a newer ${engine} got no answer: ${error instanceof Error ? error.name : 'error'}`);
        }
      }),
    );
    checkedAt = options.now();
    await replaceFile(cache, JSON.stringify({ version: 1, checkedAt, latest }, null, 2), FILE_MODE).catch((error: unknown) => log.warn(`could not save ${ENGINES_FILE}: ${error instanceof Error ? error.message : String(error)}`));
    return tell();
  }

  const check = (): Promise<EngineUpdatesView> => (options.checking ? (checkRunning ??= ask().finally(() => (checkRunning = null))) : Promise.resolve(view()));
  const due = (): boolean => checkedAt === null || options.now() - checkedAt >= ROLLOUT_EVERY_MS || checkedAt > options.now();
  const settled = async (): Promise<void> => {
    await checkRunning?.catch(() => undefined);
  };

  return {
    async load() {
      try {
        const saved: unknown = JSON.parse(await readFile(cache, 'utf8'));
        if (isRecord(saved) && saved.version === 1 && isRecord(saved.latest)) {
          for (const engine of BUNDLED_ENGINES) {
            const found = saved.latest[engine];
            if (typeof found === 'string' && STABLE.test(found)) latest[engine] = found;
          }
          if (typeof saved.checkedAt === 'number' && Number.isFinite(saved.checkedAt)) checkedAt = saved.checkedAt;
        }
      } catch {
        // no file yet, or one that is not ours: the next check makes it
      }
      await Promise.all(
        BUNDLED_ENGINES.map(async (engine) => {
          const version = await imageVersion(options.dir, engine, options.env, run);
          if (version !== null) images[engine] = version;
        }),
      );
    },
    view,
    check,
    start() {
      if (!options.checking || closed) return;
      const tick = (): void => {
        if (closed) return;
        if (due()) void check();
        timer = setTimeout(tick, CHECK_TICK_MS);
        timer.unref();
      };
      tick();
    },
    settled,
    async close() {
      closed = true;
      clearTimeout(timer);
      await settled();
    },
  };
}
