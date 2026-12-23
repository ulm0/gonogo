/**
 * Engine updates (docs/engine-updates-spec.md): in the Docker install, a newer Claude Code, pi or opencode from npm, installed on
 * the Director's click into the data folder, next to the image's own copy.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, symlink } from 'node:fs/promises';
import { delimiter, dirname, join, resolve } from 'node:path';
import { BUNDLED_ENGINES, type BundledEngine, type EngineUpdatesView, type Logger, PROVIDER_INFO } from '../shared/protocol.js';
import { AGENTS_FILE, DIR_MODE, ENGINE_CHECK_TIMEOUT_MS, ENGINE_INSTALL_TIMEOUT_MS, ENGINE_MIN_AGE_MS, ENGINE_PACKAGES, ENGINE_PROBE_TIMEOUT_MS, ENGINE_REGISTRY_MAX_BYTES, ENGINE_REGISTRY_URL, ENGINES_FILE, FILE_MODE, nullLogger, ROLLOUT_EVERY_MS } from './constants.js';
import { isRecord } from './hooks.js';
import { findOnPath } from './providers.js';
import { isNewer, readCapped } from './rollout.js';
import { replaceFile } from './safewrite.js';
import { installerEnv, UpdateError } from './updater.js';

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

/** Removes each link that would hide the image's copy: one that leads nowhere, or whose copy is not newer. Every start runs it. */
export async function pruneLinks(dir: string, env: NodeJS.ProcessEnv, run: Run = execRun): Promise<void> {
  for (const engine of BUNDLED_ENGINES) {
    const link = linkPath(dir, engine);
    try {
      readlinkSync(link);
    } catch {
      continue;
    }
    const copy = linkedVersion(dir, engine);
    const image = copy === null ? null : await imageVersion(dir, engine, env, run);
    if (copy === null || (image !== null && !isNewer(copy, image))) rmSync(link, { force: true });
  }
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
  /** Installs the offered release of one engine and returns at once; the view then says how it goes. Throws UpdateError. */
  update(engine: unknown, version: unknown): EngineUpdatesView;
  /** Back to the image's copy: removes the link, keeps the files. Throws UpdateError. */
  useImage(engine: unknown): EngineUpdatesView;
  /** Turns updates by themselves on or off; on, a release on offer installs at once. Throws UpdateError. */
  setAuto(enabled: unknown): Promise<EngineUpdatesView>;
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
  let auto = false;
  let saving: Promise<void> = Promise.resolve();
  let checkRunning: Promise<EngineUpdatesView> | null = null;
  let timer: NodeJS.Timeout | undefined;
  let closed = false;
  let installing: Promise<void> | null = null;
  const jobs: Partial<Record<BundledEngine, { state: 'installing' | 'done' | 'failed'; target: string; previous: string; reason?: string }>> = {};

  // shortcut: usedBy is read when a view is built, so a new hire shows at the next check or page load
  const view = (): EngineUpdatesView => {
    const used = usedEngines(options.homes());
    return {
      checking: options.checking,
      checkedAt,
      auto,
      engines: BUNDLED_ENGINES.map((engine) => {
        const copy = linkedVersion(options.dir, engine);
        const image = images[engine] ?? null;
        const current = copy ?? image;
        const found = latest[engine];
        const newer = options.checking && found !== undefined && current !== null && isNewer(found, current);
        return { engine, current, image, updated: copy !== null, latest: newer ? found : null, usedBy: used[engine], state: 'idle', ...jobs[engine] };
      }),
    };
  };

  const tell = (): EngineUpdatesView => {
    const now = view();
    if (!closed) options.emit(now);
    return now;
  };

  // one write at a time, each of what is known when it runs
  const save = (): Promise<void> =>
    (saving = saving
      .then(() => replaceFile(cache, JSON.stringify({ version: 1, checkedAt, latest, auto }, null, 2), FILE_MODE))
      .catch((error: unknown) => log.warn(`could not save ${ENGINES_FILE}: ${error instanceof Error ? error.message : String(error)}`)));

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
          // a release after the one a result speaks of takes its place
          const job = jobs[engine];
          if (found !== null && job !== undefined && job.state !== 'installing' && job.target !== found) delete jobs[engine];
        } catch (error) {
          log.debug(`the check for a newer ${engine} got no answer: ${error instanceof Error ? error.name : 'error'}`);
        }
      }),
    );
    checkedAt = options.now();
    await save();
    tell();
    autoNext();
    return view();
  }

  const check = (): Promise<EngineUpdatesView> => (options.checking ? (checkRunning ??= ask().finally(() => (checkRunning = null))) : Promise.resolve(view()));
  const due = (): boolean => checkedAt === null || options.now() - checkedAt >= ROLLOUT_EVERY_MS || checkedAt > options.now();

  const named = (engine: unknown): BundledEngine => {
    const name = BUNDLED_ENGINES.find((known) => known === engine);
    if (name === undefined) throw new UpdateError('bad_request', 'no such engine');
    if (installing !== null) throw new UpdateError('conflict', 'an engine is already installing');
    return name;
  };

  /** Deletes every copy but the one now linked and the one before it: a running console may still read that one. */
  async function prune(engine: BundledEngine, version: string, before: string | null): Promise<void> {
    const base = join(options.dir, engine);
    const others = (await readdir(base)).filter((name) => STABLE.test(name) && name !== version);
    // no link before this install (the image's copy ran): the newest other folder is the one consoles may still hold
    const keep = before ?? others.reduce<string | undefined>((best, name) => (best === undefined || isNewer(name, best) ? name : best), undefined);
    for (const name of others) if (name !== keep) await rm(join(base, name), { recursive: true, force: true });
  }

  async function install(engine: BundledEngine, version: string): Promise<void> {
    const bin = PROVIDER_INFO[engine].bin;
    const prefix = join(options.dir, engine, version);
    const program = join(prefix, 'bin', bin);
    const npmCache = join(options.dir, '.cache');
    const before = linkedVersion(options.dir, engine);
    // a copy that already answers is used as it is: a console may be running it
    if ((await versionAt(run, program, options.env)) !== version) {
      try {
        await rm(prefix, { recursive: true, force: true });
        await mkdir(prefix, { recursive: true, mode: DIR_MODE });
        const args = ['install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', `${ENGINE_PACKAGES[engine]}@${version}`];
        await run('npm', args, { ...installerEnv(options.env), npm_config_cache: npmCache });
        const got = await versionAt(run, program, options.env);
        if (got !== version) throw new Error(`the new program answers ${got ?? 'nothing'}, not ${version}`);
      } catch (error) {
        await rm(prefix, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      } finally {
        // every release would stay on the volume otherwise
        await rm(npmCache, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    const link = linkPath(options.dir, engine);
    const temp = `${link}.${process.pid}.tmp`;
    await mkdir(dirname(link), { recursive: true, mode: DIR_MODE });
    await rm(temp, { force: true });
    await symlink(`../${engine}/${version}/bin/${bin}`, temp);
    await rename(temp, link);
    await prune(engine, version, before === version ? null : before).catch((error: unknown) => log.warn(`could not delete old copies of ${engine}: ${error instanceof Error ? error.message : String(error)}`));
  }

  /** Starts the install and returns at once; the view says how it goes. */
  const begin = (name: BundledEngine, version: string, previous: string): EngineUpdatesView => {
    const job = { target: version, previous };
    jobs[name] = { state: 'installing', ...job };
    installing = install(name, version)
      .then(
        () => {
          jobs[name] = { state: 'done', ...job };
        },
        (error: unknown) => {
          const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0]!.slice(0, 200).replace(/\.+$/, '');
          log.warn(`could not install ${name} ${version}: ${reason}`);
          jobs[name] = { state: 'failed', ...job, reason };
        },
      )
      .finally(() => {
        installing = null;
        tell();
        autoNext();
      });
    return tell();
  };

  /**
   * With updates by themselves on: the next release on offer for an engine in use. Never a new major version, and not one that
   * already has a result (a failed one waits for a newer release or a click).
   */
  function autoNext(): void {
    if (!auto || closed || installing !== null) return;
    for (const row of view().engines) {
      if (row.usedBy === 0 || row.state !== 'idle' || row.latest === null || row.current === null) continue;
      if (row.latest.split('.')[0] !== row.current.split('.')[0]) continue;
      begin(row.engine, row.latest, row.current);
      return;
    }
  }

  const settled = async (): Promise<void> => {
    await checkRunning?.catch(() => undefined);
    // one install can start the next
    while (installing !== null) await installing;
    await saving;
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
          auto = saved.auto === true;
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
    update(engine, version) {
      const name = named(engine);
      if (typeof version !== 'string' || !STABLE.test(version)) throw new UpdateError('bad_request', 'version must be x.y.z');
      const row = view().engines.find((entry) => entry.engine === name);
      if (row?.latest !== version || row.current === null) throw new UpdateError('conflict', `${version} is not the release on offer`);
      return begin(name, version, row.current);
    },
    useImage(engine) {
      const name = named(engine);
      rmSync(linkPath(options.dir, name), { force: true });
      delete jobs[name];
      // or the next check would take again what was just left
      if (auto) {
        auto = false;
        void save();
      }
      return tell();
    },
    async setAuto(enabled) {
      if (typeof enabled !== 'boolean') throw new UpdateError('bad_request', 'enabled must be true or false');
      if (enabled && !options.checking) throw new UpdateError('conflict', 'the update check is off here');
      auto = enabled;
      await save();
      autoNext();
      return tell();
    },
    start() {
      if (!options.checking || closed) return;
      const tick = (): void => {
        if (closed) return;
        if (due()) void check();
        else autoNext();
        timer = setTimeout(tick, CHECK_TICK_MS);
        timer.unref();
      };
      tick();
    },
    settled,
    async close() {
      closed = true;
      clearTimeout(timer);
      // not an install: it can take minutes, and the next click redoes one that was cut off
      await checkRunning?.catch(() => undefined);
      await saving;
    },
  };
}
