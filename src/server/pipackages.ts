/**
 * The pi extensions gonogo ships (docs/features/pi-extras.md, scripts/pi-packages.mjs): today cc-safety-net, which blocks destructive commands.
 * They come inside gonogo's own package. At each start they are copied into the agent's folder, which a Clean Room mounts at the same path, so an
 * agent downloads nothing and ~/.pi is not touched.
 *
 * An agent must still start: files that are missing or cannot be copied, or a pi that cannot load them, leave the extension out and say so. pi itself would
 * exit on an extension it cannot load.
 */
import { execFile } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Logger } from '../shared/protocol.js';
import { DIR_MODE, FILE_MODE } from './constants.js';

/** The feature that switches it (src/shared/features.ts). */
export const PI_SAFETY_NET = 'pi-safety-net';
export const PI_PACKAGES_DIR = 'pi-packages';
const SAFETY_NET = 'cc-safety-net';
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

/** What pi is started with: the extensions that come before gonogo's own, and their environment. */
export interface PiPackages {
  extensions: string[];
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

const probes = new Map<string, Promise<string | null>>();

/**
 * Why this pi cannot load the extension, or null when it can or could not be asked (only a clear "no" leaves it out). pi exits 0 either way, so its error
 * output is read. Asked once per pi and package version, with an empty HOME and no key.
 */
function loadProblem(pi: string, file: string, version: string, env: Record<string, string | undefined>): { first: boolean; problem: Promise<string | null> } {
  let mtime = 0;
  try {
    mtime = statSync(pi).mtimeMs;
  } catch {
    // gone since it was found: asked anyway
  }
  const key = `${pi}\0${mtime}\0${version}`;
  const known = probes.get(key);
  if (known !== undefined) return { first: false, problem: known };
  const ask = async (): Promise<string | null> => {
    const home = await mkdtemp(join(tmpdir(), 'gonogo-pi-probe-'));
    try {
      const { stderr, answered } = await new Promise<{ stderr: string; answered: boolean }>((done) => {
        execFile(pi, ['--list-models', '--no-extensions', '--extension', file], { cwd: home, timeout: PROBE_MS, maxBuffer: 4 * 1024 * 1024, env: { PATH: env.PATH, LANG: env.LANG, HOME: home, NO_COLOR: '1', PI_OFFLINE: '1' } }, (error, _out, err) => done({ stderr: err, answered: error === null || typeof error.code === 'number' }));
      });
      if (!answered) probes.delete(key);
      return stderr.split('\n').find((line) => line.includes('Failed to load extension'))?.trim().slice(0, 300) ?? null;
    } finally {
      await rm(home, { recursive: true, force: true }).catch(() => undefined);
    }
  };
  const problem = ask().catch(() => null);
  probes.set(key, problem);
  return { first: true, problem };
}

/**
 * Puts the packages in the agent's folder and gives what pi is started with. The folder is deleted and written again at each start: an edit does not last,
 * and a link put in its place is removed, not followed. `pi`: the pi to try the extension with; null for a Clean Room, whose pi is in its image.
 */
export async function preparePiPackages(options: { agentDir: string; on: boolean; pi: string | null; env: Record<string, string | undefined>; problem(text: string): void; log: Logger; source?: string }): Promise<PiPackages> {
  const { agentDir, log } = options;
  const source = options.source ?? BUNDLED;
  const none: PiPackages = { extensions: [], env: {} };
  const dir = join(agentDir, PI_PACKAGES_DIR);
  try {
    await rm(dir, { recursive: true, force: true });
    if (!options.on) return none;
    const version = piPackageVersions(source).find((line) => line.startsWith(`${SAFETY_NET} `));
    if (version === undefined) {
      log.warn('the safety net for pi is missing from this install, so pi agents start without it: reinstall gonogo');
      return none;
    }
    const home = join(dir, 'safety-net');
    await mkdir(home, { recursive: true, mode: DIR_MODE });
    await cp(join(source, SAFETY_NET), join(dir, SAFETY_NET), { recursive: true });
    await writeFile(join(home, 'policy.json'), JSON.stringify(SAFETY_POLICY, null, 2), { mode: FILE_MODE });
    const extension = join(dir, SAFETY_NET, 'dist', 'pi', 'index.js');
    if (options.pi !== null) {
      const { first, problem } = loadProblem(options.pi, extension, version, options.env);
      const why = await problem;
      if (why !== null) {
        log.warn(`${version} left out: ${why}`);
        if (first) options.problem(`pi agents start without the safety net (${version}): this pi cannot load it. Destructive commands are not blocked; your tool rules still apply. ${why}`);
        return none;
      }
    }
    return {
      extensions: [extension],
      env: {
        CC_SAFETY_NET_HOME: home,
        // its log of blocked calls: in <agent>/.cc-safety-net, not the user's home
        CC_SAFETY_NET_AUDIT_HOME: agentDir,
        CC_SAFETY_NET_AUDIT_SCOPE: 'blocked',
        // a policy file in the repository may only make it stricter
        CC_SAFETY_NET_PROJECT_TIGHTEN_ONLY: '1',
        CC_SAFETY_NET_BLOCK_ON_HOOK_FAILURE: '1',
      },
    };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    log.warn(`the safety net for pi could not be prepared: ${text}`);
    options.problem(`A pi agent started without the safety net: ${text}. Destructive commands are not blocked; your tool rules still apply.`);
    return none;
  }
}
