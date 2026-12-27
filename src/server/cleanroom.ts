/**
 * Clean Room (docs/clean-room-spec.md): an agent that runs in a container on its own git worktree. This file reads the
 * setting, checks Docker and the repository, makes the worktree once and builds the `docker run` arguments. The launcher
 * puts them together with the files and the environment of a Claude Code start.
 */
import { idsFromCgroup, idsFromMountinfo, selfProbe } from './selfid.js';
import type { SelfProbe } from './selfid.js';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { existsSync } from 'node:fs';
import { lstat, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { CLEAN_ROOM_DIR, CLEAN_ROOM_ENGINE_LABELS, CLEAN_ROOM_ENGINES, CLEAN_ROOM_FLAVORS, CLEAN_ROOM_RUNTIMES, cleanRoomBranch, takesCleanRoom } from '../shared/protocol.js';
import type { AgentRecord, CleanRoom, CleanRoomEngine, CleanRoomFlavor, CleanRoomFlavors, Logger, Provider } from '../shared/protocol.js';
import { cwdInWorktree, ensureWorktree, messageOf, run, topOf } from './worktree.js';
export { ensureWorktree };
import type { Env } from './worktree.js';
import { updatedEngine } from './providers.js';
import {
  CLEAN_ROOM_DEFAULT_IMAGE,
  CLEAN_ROOM_HOME_DIR,
  CLEAN_ROOM_HOST,
  CLEAN_ROOM_IMAGE_ENV,
  CLEAN_ROOM_IMAGE_PATTERN,
  CLEAN_ROOM_NETWORK_ENV,
  CLEAN_ROOM_NETWORK_PATTERN,
  CLEAN_ROOM_NETWORK_SELF,
  CLEAN_ROOM_PROBE_MS,
  CLEAN_ROOM_RUNTIMES_ENV,
  DIR_MODE,
  FILE_MODE,
} from './constants.js';

export type CleanRoomCheck = { ok: true; cleanRoom: CleanRoom } | { ok: false; error: string };

const IMAGE_RE = new RegExp(CLEAN_ROOM_IMAGE_PATTERN);
const NETWORK_RE = new RegExp(CLEAN_ROOM_NETWORK_PATTERN);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The one reader of a Clean Room setting: the hub uses it for hire and edit, home.ts for the roster file. `{}` is the default image. */
export function parseCleanRoom(value: unknown, provider: Provider | undefined): CleanRoomCheck {
  if (!isRecord(value)) return { ok: false, error: 'cleanRoom must be an object' };
  if (!takesCleanRoom(provider)) return { ok: false, error: 'a sandbox runs Claude Code, pi and opencode agents only' };
  const unknown = Object.keys(value).find((key) => key !== 'image' && key !== 'flavor' && key !== 'engine' && key !== 'egress');
  if (unknown !== undefined) return { ok: false, error: `cleanRoom has no field "${unknown}"` };
  const { image, flavor, engine, egress } = value;
  if (image !== undefined && (typeof image !== 'string' || !IMAGE_RE.test(image))) return { ok: false, error: 'the image must be a Docker image name or id (letters, digits and . _ / : @ -)' };
  if (flavor !== undefined && !(CLEAN_ROOM_FLAVORS as readonly unknown[]).includes(flavor)) return { ok: false, error: `the flavor must be one of: ${CLEAN_ROOM_FLAVORS.join(', ')}` };
  if (engine !== undefined && !(CLEAN_ROOM_ENGINES as readonly unknown[]).includes(engine)) return { ok: false, error: `the engine must be one of: ${CLEAN_ROOM_ENGINES.join(', ')}` };
  if (engine === 'sbx' && flavor !== undefined && flavor !== 'microvm') return { ok: false, error: 'Docker Sandboxes (sbx) are always a microVM: leave the flavor out, or set it to microvm' };
  if (egress !== undefined && typeof egress !== 'boolean') return { ok: false, error: 'cleanRoom.egress must be true or false' };
  return { ok: true, cleanRoom: { ...(image === undefined ? {} : { image }), ...(flavor === undefined ? {} : { flavor: flavor as CleanRoomFlavor }), ...(engine === undefined ? {} : { engine: engine as CleanRoomEngine }), ...(egress === undefined ? {} : { egress }) } };
}

/** The flavor an agent runs in: its own, else the room's default, else docker. With sbx the wall is a microVM whatever this says (effectiveFlavor). */
export const cleanRoomFlavor = (cleanRoom: CleanRoom, roomDefault: CleanRoomFlavor | undefined): CleanRoomFlavor => cleanRoom.flavor ?? roomDefault ?? 'docker';

/** The engine an agent runs in: its own, else the room's default, else docker. */
export const cleanRoomEngine = (cleanRoom: CleanRoom, roomDefault: CleanRoomEngine | undefined): CleanRoomEngine => cleanRoom.engine ?? roomDefault ?? 'docker';

/** Why sbx cannot run here, or null: with gonogo in a container (GONOGO_CLEANROOM_NETWORK) there is no host for it to start a microVM on. */
export const sbxProblem = (env: Env): string | null =>
  env[CLEAN_ROOM_NETWORK_ENV]?.trim() ? `Docker Sandboxes (sbx) cannot run with gonogo in a container (${CLEAN_ROOM_NETWORK_ENV} is set): sbx starts a microVM on the host, which gonogo in a container cannot drive; use docker, podman or nerdctl` : null;

/** Where an engine's runtimes are listed, for the message of a missing one. */
const RUNTIME_LIST: Readonly<Record<CleanRoomEngine, string>> = { docker: '"docker info"', podman: '"podman info"', nerdctl: CLEAN_ROOM_RUNTIMES_ENV, sbx: 'sbx' };
const missingRuntime = (flavor: CleanRoomFlavor, engine: CleanRoomEngine, runtime: string): string => `the ${flavor} sandbox needs the ${CLEAN_ROOM_ENGINE_LABELS[engine]} runtime ${runtime}, and ${RUNTIME_LIST[engine]} does not list it: not installed`;

/**
 * The runtime names an engine has, plus the ones the operator declares (GONOGO_CLEANROOM_RUNTIMES), or why they could not be read. docker: `docker info` Runtimes;
 * podman: its one OCI runtime (`podman info`), which also says whether it runs rootless; nerdctl lists none, so only its default and the declared ones count; sbx takes none.
 */
export async function dockerRuntimes(env: Env, engine: CleanRoomEngine = 'docker'): Promise<{ names: string[]; note?: string; rootless?: boolean }> {
  const declared = (env[CLEAN_ROOM_RUNTIMES_ENV] ?? '').split(',').map((n) => n.trim()).filter((n) => /^[A-Za-z0-9._-]{1,64}$/.test(n));
  if (engine === 'sbx') return { names: [] };
  // a declared runtime is still verified at create (createVerified): nothing starts on runc in its place
  if (engine === 'nerdctl') return { names: [...new Set(['io.containerd.runc.v2', ...declared])] };
  try {
    if (engine === 'podman') {
      const info: unknown = JSON.parse(await run(engine, ['info', '--format', 'json'], env));
      const host = isRecord(info) && isRecord(info.host) ? info.host : {};
      const own = isRecord(host.ociRuntime) && typeof host.ociRuntime.name === 'string' ? [host.ociRuntime.name] : [];
      return { names: [...new Set([...own, ...declared])], rootless: isRecord(host.security) && host.security.rootless === true };
    }
    const parsed: unknown = JSON.parse(await run(engine, ['info', '--format', '{{json .Runtimes}}'], env));
    return { names: [...new Set([...(isRecord(parsed) ? Object.keys(parsed) : []), ...declared])] };
  } catch (error) {
    return { names: declared, note: `"${engine} info" failed: ${messageOf(error)}` };
  }
}

/** What the page shows: which engines answer (`<program> version`, in parallel), and each flavor, whether the room's engine has its runtime. sbx is always a microVM. */
export async function cleanRoomFlavors(env: Env, roomDefault: CleanRoomFlavor | undefined, roomEngine?: CleanRoomEngine): Promise<CleanRoomFlavors> {
  const engine = roomEngine ?? 'docker';
  const answers = CLEAN_ROOM_ENGINES.map((e) => (e === 'sbx' && sbxProblem(env) !== null ? Promise.resolve(false) : run(e, ['version'], env, CLEAN_ROOM_PROBE_MS).then(() => true, () => false)));
  const [{ names, note }, ...up] = await Promise.all([dockerRuntimes(env, engine), ...answers]);
  const table = CLEAN_ROOM_RUNTIMES[engine];
  const available = (engine === 'sbx' ? { docker: false, gvisor: false, microvm: true } : Object.fromEntries(CLEAN_ROOM_FLAVORS.map((f) => [f, table[f] === null || names.includes(table[f] as string)]))) as Record<CleanRoomFlavor, boolean>;
  const engines = Object.fromEntries(CLEAN_ROOM_ENGINES.map((e, i) => [e, up[i] === true])) as Record<CleanRoomEngine, boolean>;
  return { available, default: roomDefault ?? 'docker', ...(note === undefined ? {} : { note }), engines, engine };
}

/** Why a flavor cannot be used on an engine, or null: its runtime is not one the engine lists, or it is the microVM, which cannot share gonogo's network (the bridge mode that it needs is not built yet). sbx takes no runtime. Never a fallback to runc. */
export function flavorProblem(flavor: CleanRoomFlavor, runtimes: readonly string[], network: string | null, engine: CleanRoomEngine = 'docker'): string | null {
  const runtime = CLEAN_ROOM_RUNTIMES[engine][flavor];
  if (runtime === null) return null;
  if (!runtimes.includes(runtime)) return missingRuntime(flavor, engine, runtime);
  if (flavor === 'microvm' && (network === null || network === 'host' || network.startsWith('container:'))) return 'the microvm sandbox cannot start yet: Kata cannot join gonogo\'s network (GONOGO_CLEANROOM_NETWORK=container:<gonogo>), and the bridge network mode it needs (GONOGO_CLEANROOM_NETWORK=bridge:<network>) is not built';
  return null;
}

/** How each engine reports the runtime a container really got; an empty or other answer refuses the start. Run for real: docker and podman (runc, runsc), nerdctl 2 (io.containerd.runc.v2, io.containerd.runsc.v1). */
const RUNTIME_FIELD: Readonly<Record<Exclude<CleanRoomEngine, 'sbx'>, string[]>> = {
  docker: ['--format', '{{.HostConfig.Runtime}}'],
  podman: ['--format', '{{.OCIRuntime}}'],
  nerdctl: ['--mode=native', '--format', '{{.Runtime.Name}}'],
};

/**
 * A flavor with a runtime is created, then checked, and only then started: `<engine> create` with the arguments of the run, `<engine> inspect` of what the engine
 * really chose (RUNTIME_FIELD), and the start is `<engine> start -a -i <container>`. A container whose runtime is not the one asked for (or that the engine
 * refused to create) is removed and the start is refused with the reason: never runc in place of the wall that was chosen. `args` is the output of buildDockerArgs.
 */
export async function createVerified(args: readonly string[], runtime: string, container: string, env: Env, engine: Exclude<CleanRoomEngine, 'sbx'> = 'docker'): Promise<string[]> {
  if (args[0] !== 'run') throw new Error('createVerified takes the arguments of docker run');
  try {
    await run(engine, ['create', ...args.slice(1)], env);
  } catch (error) {
    await removeContainer(container, env, engine);
    throw new Error(`${CLEAN_ROOM_ENGINE_LABELS[engine]} could not create the sandbox container with the runtime ${runtime}: ${messageOf(error)}`);
  }
  let got = '';
  try {
    got = (await run(engine, ['inspect', ...RUNTIME_FIELD[engine], container], env)).trim();
  } catch (error) {
    await removeContainer(container, env, engine);
    throw new Error(`could not check the runtime of the sandbox container: ${messageOf(error)}`);
  }
  if (got !== runtime) {
    await removeContainer(container, env, engine);
    throw new Error(`the sandbox container has the runtime ${JSON.stringify(got)}, not ${runtime}: it was removed and nothing started`);
  }
  return ['start', '-a', '-i', container];
}

/** The agent's own image, else GONOGO_CLEANROOM_IMAGE, else the project's `ghcr.io/ulm0/gonogo`. */
export function cleanRoomImage(cleanRoom: CleanRoom, env: Env): string {
  const image = cleanRoom.image ?? (env[CLEAN_ROOM_IMAGE_ENV]?.trim() || CLEAN_ROOM_DEFAULT_IMAGE);
  if (!IMAGE_RE.test(image)) throw new Error(`${CLEAN_ROOM_IMAGE_ENV} is not a Docker image name: ${JSON.stringify(image)}`);
  return image;
}

/**
 * An engine updated from the page (docs/engine-updates-spec.md), for the default image: the engines folder, mounted read-only at
 * its own path, and the copy's program. A custom image, a command with a path and an engine that was not updated keep what they had.
 */
export function engineCopy(dir: string | undefined, image: string, program: string): { mount: string; program: string; copy: string } | undefined {
  const updated = image === CLEAN_ROOM_DEFAULT_IMAGE ? updatedEngine(dir, program) : undefined;
  return updated === undefined ? undefined : { mount: dir as string, ...updated };
}

/**
 * GONOGO_CLEANROOM_NETWORK, or null when unset. Only `container:<name>`: the container shares gonogo's network and its
 * hosts file, where host.docker.internal must name 127.0.0.1. Another network would need a private address, and Claude
 * Code blocks HTTP hooks to those. `container:self` is gonogo's own container by its host name, which Docker sets to the
 * container's short id unless `hostname` is set, so compose needs no fixed container name.
 */
/**
 * gonogo's own container, by the rule of the update path (selfid.ts): the id its own files name (mountinfo, cgroup), and only when they name exactly ONE. Two ids are two
 * containers and nothing is guessed. With none, the host name counts only when it is itself a container id (12 to 64 hex characters, what Docker sets by default): under
 * `network_mode: host` the host name is the HOST's. Anything else is refused with what to set.
 */
const ownContainerFix = "set GONOGO_CLEANROOM_NETWORK=container:<the name of gonogo's own container>";

export function ownContainerRef(probe: SelfProbe = selfProbe.current, host: string = hostname()): string {
  const fix = `set ${CLEAN_ROOM_NETWORK_ENV}=container:<the name of gonogo's own container> instead of container:self`;
  let ids: string[] = [];
  try {
    ids = [...new Set([...idsFromMountinfo(probe.mountinfo()), ...idsFromCgroup(probe.cgroup())])];
  } catch {
    // the files cannot be read: below
  }
  if (ids.length > 1) throw new Error(`${CLEAN_ROOM_NETWORK_ENV}=container:self cannot tell which container is gonogo's own: its files name ${ids.length} (${ids.map((id) => id.slice(0, 12)).join(', ')}); ${fix}`);
  if (ids.length === 1) return ids[0] as string;
  if (/^[0-9a-f]{12,64}$/.test(host)) return host;
  throw new Error(`${CLEAN_ROOM_NETWORK_ENV}=container:self cannot tell which container is gonogo's own: its files name none and the host name ${JSON.stringify(host.slice(0, 40))} is not a container id; ${fix}`);
}

export function cleanRoomNetwork(env: Env, host?: string): string | null {
  const raw = env[CLEAN_ROOM_NETWORK_ENV]?.trim();
  if (!raw) return null;
  const value = raw === CLEAN_ROOM_NETWORK_SELF ? `container:${host ?? ownContainerRef()}` : raw;
  if (!NETWORK_RE.test(value)) throw new Error(`${CLEAN_ROOM_NETWORK_ENV} must be ${CLEAN_ROOM_NETWORK_SELF} or container:<name of gonogo's own container>, not ${JSON.stringify(raw)}`);
  return value;
}

/**
 * With gonogo in a container, the host's Docker mounts a Clean Room's folders by their paths on the host, so gonogo's
 * home must be a bind mount from the same path of the host. `mounts` is `.Mounts` of `docker inspect`. Null when it is.
 */
export function sameMountError(mounts: unknown, homeDir: string, container: string): string | null {
  const covers = (dest: string): boolean => homeDir === dest || homeDir.startsWith(dest.endsWith('/') ? dest : `${dest}/`);
  const mount = (Array.isArray(mounts) ? mounts : [])
    .filter(isRecord)
    .filter((m) => typeof m.Destination === 'string' && covers(m.Destination))
    .sort((a, b) => String(b.Destination).length - String(a.Destination).length)[0];
  if (mount?.Type === 'bind' && mount.Source === mount.Destination) return null;
  return `gonogo's home ${homeDir} is not mounted into the container ${container} from the same path of the host: the host's Docker mounts a sandbox's folders by their host paths, so mount it as -v ${homeDir}:${homeDir}`;
}

/** The engine is there and answers: `<program> version` exits 0 only then (for docker, only when its daemon answers). */
export async function checkDocker(env: Env, engine: CleanRoomEngine = 'docker'): Promise<void> {
  try {
    await run(engine, ['version'], env);
  } catch (error) {
    throw new Error(`A sandbox needs ${CLEAN_ROOM_ENGINE_LABELS[engine]}, and "${engine} version" failed: ${messageOf(error)}`);
  }
}

/** The top folder of the git repository that holds `dir`. */
export const repoRoot = (dir: string, env: Env): Promise<string> => topOf(dir, env, 'A sandbox needs');

/** What the hub asks at hire and edit: null when the engine works and `dir` is in a repository, else why not. */
export async function checkCleanRoom(dir: string, env: Env, flavor?: CleanRoomFlavor, engine: CleanRoomEngine = 'docker'): Promise<string | null> {
  try {
    if (engine === 'sbx' && sbxProblem(env) !== null) return sbxProblem(env);
    cleanRoomNetwork(env);
    await checkDocker(env, engine);
    // a flavor asked for by name: its runtime must be there (the room's default is checked when it is set, and again at every start, where the microVM's missing network mode is refused too)
    const runtime = flavor === undefined ? null : CLEAN_ROOM_RUNTIMES[engine][flavor];
    if (flavor !== undefined && runtime !== null && !(await dockerRuntimes(env, engine)).names.includes(runtime)) return missingRuntime(flavor, engine, runtime);
    await repoRoot(dir, env);
    return null;
  } catch (error) {
    return messageOf(error);
  }
}

export interface CleanRoomPlace {
  /** The worktree, on the host and in the container. */
  worktree: string;
  /** Where the agent starts: the worktree, plus the agent's own folder below the repository's top. */
  cwd: string;
  /** The container's HOME and CLAUDE_CONFIG_DIR: its Claude config, trust and sessions. */
  home: string;
  /** The container's name, one per worktree: a start or an exit removes the container of that name. */
  container: string;
  /** `container:<gonogo's container>` from GONOGO_CLEANROOM_NETWORK, `host` when that container runs with `network_mode: host`, or null: the host's network through host.docker.internal. */
  network: string | null;
  /** The program that runs it; absent: docker. */
  engine?: CleanRoomEngine;
  /** Rootless podman: `--userns keep-id`, so the owner's uid owns what the agent writes in the worktree. */
  keepId?: boolean;
}

/** `gonogo-<name>-<hash of the worktree path>`: two gonogo homes on one Docker never share a name. */
export const containerName = (worktree: string): string =>
  `gonogo-${basename(worktree)}-${createHash('sha256').update(worktree).digest('hex').slice(0, 12)}`;

/**
 * `docker rm -f`: with `-t` the docker CLI does not pass signals on, so a stopped console's container would keep running
 * after its docker process ended. Called after every exit and before every start. Never fails: no such container is fine.
 */
export async function removeContainer(name: string, env: Env, engine: CleanRoomEngine = 'docker'): Promise<void> {
  await run(engine, ['rm', '-f', name], env).catch(() => undefined);
}

/**
 * Why a Clean Room cannot start here, or null. Rooms of the supervisor listen on loopback only, which the Docker bridge cannot reach from a
 * host on Linux (it only worked when gonogo ran with --host 0.0.0.0): outside a container, on Linux, without GONOGO_CLEANROOM_NETWORK, it is
 * refused (docs/single-mode-spec.md, 8). Docker Desktop forwards host.docker.internal to the host's loopback (not tried), and gonogo in Docker
 * joins its own network. Only a room under the supervisor (GONOGO_SUPERVISOR_PID) is refused.
 */
export function cleanRoomHostProblem(env: Env, platform: string, inContainer: boolean, network: string | null): string | null {
  if (env.GONOGO_SUPERVISOR_PID === undefined || network !== null || inContainer || platform !== 'linux') return null;
  return 'A sandbox needs gonogo in Docker (it joins gonogo\'s network), or Docker Desktop: a room listens on loopback only, which the Docker bridge on Linux cannot reach';
}

/** Everything a start needs on disk: Docker checked, the worktree there, the container's home made. `base` is agents/<name>. */
export async function prepareCleanRoom(agent: AgentRecord, homeDir: string, base: string, env: Env, roomDefault?: CleanRoomFlavor, roomEngine?: CleanRoomEngine): Promise<CleanRoomPlace> {
  const engine = cleanRoomEngine(agent.cleanRoom ?? {}, roomEngine);
  const noSbx = engine === 'sbx' ? sbxProblem(env) : null;
  if (noSbx !== null) throw new Error(noSbx);
  const network = cleanRoomNetwork(env);
  // sbx reaches the host's loopback through its own proxy (sbx policy allow network localhost:<port>), so the bridge's limit is not its own
  const refused = engine === 'sbx' ? null : cleanRoomHostProblem(env, process.platform, existsSync('/.dockerenv') || existsSync('/run/.containerenv'), network);
  if (refused !== null) throw new Error(refused);
  await checkDocker(env, engine);
  // fail closed: a flavor whose runtime is gone, or the microVM, is refused here; the start never falls back to runc
  const flavor = cleanRoomFlavor(agent.cleanRoom ?? {}, roomDefault);
  const runtimes = await dockerRuntimes(env, engine);
  const problem = flavorProblem(flavor, runtimes.names, network, engine);
  if (problem !== null) throw new Error(problem);
  let hostNet = false;
  if (network !== null) {
    const self = network.slice('container:'.length);
    let mounts: unknown;
    try {
      mounts = JSON.parse(await run(engine, ['inspect', '--format', '{{json .Mounts}}', self], env));
    } catch (error) {
      throw new Error(`${CLEAN_ROOM_NETWORK_ENV} names the container ${self}, and "${engine} inspect" failed: ${messageOf(error)}`);
    }
    const error = sameMountError(mounts, homeDir, self);
    if (error !== null) throw new Error(error);
    // with `network_mode: host` gonogo has the host's network and so a Clean Room that joins gonogo's network gets the host's: it is joined as `--network host` (the same reach as gonogo itself), with the name host.docker.internal on 127.0.0.1
    // inspected by the id that was resolved, and what Docker answers must be that very container (an Id that starts with it): a name or a short prefix never stands for another
    const answer = await run(engine, ['inspect', '--format', '{{.Id}} {{.HostConfig.NetworkMode}}', self], env).then((out) => out.trim().split(/\s+/), () => ['', '']);
    if (/^[0-9a-f]{12,64}$/.test(self) && !(answer[0] ?? '').startsWith(self)) throw new Error(`${CLEAN_ROOM_NETWORK_ENV} names the container ${self}, and Docker answered with another container (${(answer[0] ?? '').slice(0, 12) || 'none'}): ${ownContainerFix}`);
    hostNet = answer[1] === 'host';
    // The Clean Room shares this container's hosts file; keeping the name (not 127.0.0.1) keeps the Host rule: hooks and MCP only. (With host networking it is told the name by --add-host.)
    const address = hostNet ? '127.0.0.1' : await lookup(CLEAN_ROOM_HOST).then((found) => found.address, () => 'nothing');
    if (!address.startsWith('127.')) throw new Error(`${CLEAN_ROOM_HOST} names ${address} in the container ${self}, not 127.0.0.1: start it with --add-host ${CLEAN_ROOM_HOST}:127.0.0.1 (compose.yaml has it)`);
  }
  const top = await realpath(await repoRoot(agent.dir, env));
  const worktree = join(homeDir, CLEAN_ROOM_DIR, agent.name);
  await ensureWorktree(top, worktree, cleanRoomBranch(agent.name), env);
  const cwd = await cwdInWorktree(top, worktree, agent.dir);
  const container = containerName(worktree);
  await removeContainer(container, env, engine);
  const home = join(base, CLEAN_ROOM_HOME_DIR);
  await mkdir(home, { recursive: true, mode: DIR_MODE });
  // The container can write the agent's folder: a link planted there would make gonogo write trust into a file outside it.
  for (const path of [home, join(home, '.claude.json')]) {
    if ((await lstat(path).catch(() => null))?.isSymbolicLink()) throw new Error(`${path} is a symbolic link, and a sandbox never follows one out of its folder: delete it`);
  }
  return { worktree, cwd, home, container, network: hostNet ? 'host' : network, engine, ...(engine === 'podman' && runtimes.rootless === true ? { keepId: true } : {}) };
}

/** The URL an agent in a container reaches gonogo by: the loopback host of the server's URL becomes the host's name. */
export const containerUrl = (hubUrl: string): string => hubUrl.replace(/^http:\/\/(?:127\.0\.0\.1|\[::1\])/, `http://${CLEAN_ROOM_HOST}`);

/**
 * `docker run` for one agent: the worktree and the agent's own folder at the same paths, nothing else, as the owner's
 * uid. The worktree's `.git` file is read-only: rewritten, it could point the owner's next git command in the worktree
 * at a config (core.fsmonitor) that runs a program on the host. Variables are named without a value, so docker reads them from its own environment and no secret is on the
 * command line. `command` is the program to run inside and its arguments: the program goes in `--entrypoint`, because the
 * project's own image has `gonogo` as its entrypoint, and HOME and CLAUDE_CONFIG_DIR are set because the image points the
 * second one at a folder this user cannot write.
 */
export interface RunInput {
  image: string;
  /** The sandbox flavor: gvisor and microvm add `--runtime <name>` (the engine's name for it, CLEAN_ROOM_RUNTIMES), docker adds nothing. */
  flavor?: CleanRoomFlavor;
  uid: number;
  gid: number;
  place: CleanRoomPlace;
  agentDir: string;
  /** Names of variables of docker's own environment to pass on. */
  names: readonly string[];
  command: readonly [string, ...string[]];
  /** From engineCopy. */
  engines?: { mount: string; program: string } | undefined;
}

/** The folders a Clean Room mounts: none may hold a colon, which the engines read as the end of the path. */
const mountsOf = (input: RunInput): string[] => {
  const paths = [input.place.worktree, input.agentDir, ...(input.engines === undefined ? [] : [input.engines.mount])];
  for (const path of paths) if (path.includes(':')) throw new Error(`the path ${path} has a colon, which docker cannot mount`);
  return paths;
};

/** `<engine> run` (docker, podman, nerdctl take the same flags) for one agent; podman rootless adds `--userns keep-id`. */
export function buildDockerArgs(input: RunInput): string[] {
  const { place } = input;
  mountsOf(input);
  const runtime = CLEAN_ROOM_RUNTIMES[place.engine ?? 'docker'][input.flavor ?? 'docker'];
  return [
    'run', '--rm', '-i', '-t', '--init',
    ...(runtime === null ? [] : ['--runtime', runtime]),
    '--name', place.container,
    '--user', `${input.uid}:${input.gid}`,
    // rootless podman refuses keep-id with --network container:<gonogo> (runc cannot mount /sys across user namespaces), so it joins gonogo's user namespace too: the agent's uid is gonogo's.
    // shortcut: run only with gonogo's container started with --userns keep-id; without it podman 4.9 refused the join ("non-matching mapping"), revisit when gonogo-in-podman is set up for real
    ...(place.keepId === true ? ['--userns', place.network?.startsWith('container:') === true ? place.network : 'keep-id'] : []),
    // the container shares gonogo's network namespace (and so its edge network): it needs no capability, and a setuid program in the image must not gain one
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    ...(place.network === null ? ['--add-host', `${CLEAN_ROOM_HOST}:host-gateway`] : place.network === 'host' ? ['--network', 'host', '--add-host', `${CLEAN_ROOM_HOST}:127.0.0.1`] : ['--network', place.network]),
    '-e', `HOME=${place.home}`,
    '-e', `CLAUDE_CONFIG_DIR=${place.home}`,
    ...input.names.flatMap((name) => ['-e', name]),
    '-v', `${place.worktree}:${place.worktree}`,
    '-v', `${join(place.worktree, '.git')}:${join(place.worktree, '.git')}:ro`,
    '-v', `${input.agentDir}:${input.agentDir}`,
    ...(input.engines === undefined ? [] : ['-v', `${input.engines.mount}:${input.engines.mount}:ro`]),
    '-w', place.cwd,
    '--entrypoint', input.engines?.program ?? input.command[0],
    input.image,
    ...input.command.slice(1),
  ];
}

/**
 * Docker Sandboxes (sbx, docs/features/clean-room.md): a microVM per agent. `create` is run once before the start, with the same folders at their own paths and
 * `.git` read-only; the pty then runs `exec`, whose variables come from `envFile` (never on a command line), a file outside every folder the sandbox mounts.
 * shortcut: written from the sbx CLI reference and never run (no KVM where it was written); verify on a host with sbx before calling it supported.
 */
export function buildSbxArgs(input: RunInput & { envFile: string }): { create: string[]; exec: string[] } {
  const { place } = input;
  const mounts = mountsOf(input);
  if (mounts.some((dir) => input.envFile === dir || input.envFile.startsWith(`${dir}/`))) throw new Error(`the env file ${input.envFile} is inside a folder the sandbox mounts`);
  return {
    create: [
      'create', '--name', place.container, '-t', input.image,
      '-e', `HOME=${place.home}`, '-e', `CLAUDE_CONFIG_DIR=${place.home}`,
      'shell', place.worktree, `${join(place.worktree, '.git')}:ro`, input.agentDir,
      ...(input.engines === undefined ? [] : [`${input.engines.mount}:ro`]),
    ],
    exec: ['exec', '-i', '-t', '-u', `${input.uid}:${input.gid}`, '-w', place.cwd, '--env-file', input.envFile, place.container, input.engines?.program ?? input.command[0], ...input.command.slice(1)],
  };
}

/** `NAME=value` lines for an env file: HOME and CLAUDE_CONFIG_DIR of the container, then the named variables that have a value. A line break cannot be carried: refused by name, never by value. */
export function envFileText(place: CleanRoomPlace, names: readonly string[], env: Env): string {
  const lines = [`HOME=${place.home}`, `CLAUDE_CONFIG_DIR=${place.home}`];
  for (const name of names) {
    const value = env[name];
    if (value === undefined) continue;
    if (/[\r\n]/.test(value)) throw new Error(`the variable ${name} holds a line break, which the env file of a Docker Sandbox cannot carry`);
    lines.push(`${name}=${value}`);
  }
  return `${lines.join('\n')}\n`;
}

/** The env file of an agent's Docker Sandbox: in gonogo's run folder, which no sandbox mounts. */
export const sbxEnvFile = (homeDir: string, name: string): string => join(homeDir, 'run', `sbx-${name}.env`);

/** Ports of gonogo already opened to sbx in this process: the rule is lasting, so it is asked for once. */
const sbxAllowed = new Set<string>();

/**
 * The pty's program and arguments for one Clean Room start. docker, podman and nerdctl: `<engine> run`, or create, verify and `start` for a flavor with a runtime.
 * sbx: the policy rule for gonogo's port, `sbx create`, the env file, then `sbx exec`. The env file is removed here when the start fails, and by the launcher when it ends.
 */
export async function cleanRoomStart(input: RunInput & { flavor: CleanRoomFlavor }, env: Env, sbx: { envFile: string; hubUrl: string; log: Pick<Logger, 'info' | 'warn'> }): Promise<{ file: CleanRoomEngine; args: string[] }> {
  const engine = input.place.engine ?? 'docker';
  if (engine !== 'sbx') {
    const runArgs = buildDockerArgs(input);
    const runtime = CLEAN_ROOM_RUNTIMES[engine][input.flavor];
    // a runtime of its own is verified before the agent's process starts; runc runs as it always did
    return { file: engine, args: runtime === null ? runArgs : await createVerified(runArgs, runtime, input.place.container, env, engine) };
  }
  const { create, exec } = buildSbxArgs({ ...input, envFile: sbx.envFile });
  // the sandbox reaches host.docker.internal through its proxy as localhost, which is closed until allowed: a lasting rule of the user's sbx policy; the agent token and the Host rule still guard every route
  const port = new URL(sbx.hubUrl).port || '80';
  if (!sbxAllowed.has(port)) {
    try {
      await run('sbx', ['policy', 'allow', 'network', `localhost:${port}`], env);
      sbxAllowed.add(port);
      sbx.log.info(`sbx policy: Docker Sandboxes may now reach gonogo on localhost:${port} (a lasting rule of your sbx policy)`);
    } catch (error) {
      sbx.log.warn(`could not allow Docker Sandboxes to reach gonogo on localhost:${port}; the agent may not reach its hooks: ${messageOf(error)}`);
    }
  }
  try {
    await mkdir(dirname(sbx.envFile), { recursive: true, mode: DIR_MODE });
    await writeFile(sbx.envFile, envFileText(input.place, input.names, env), { mode: FILE_MODE });
    await run('sbx', create, env);
  } catch (error) {
    await rm(sbx.envFile, { force: true });
    await removeContainer(input.place.container, env, 'sbx');
    throw new Error(`Docker Sandboxes could not create the sandbox: ${messageOf(error)}`);
  }
  return { file: 'sbx', args: exec };
}
