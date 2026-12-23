/**
 * Engine updates (docs/engine-updates-spec.md). A fake registry and a fake npm: nothing here reaches the network. Which release is
 * offered, who uses an engine, the daily check, and what an install, going back and a start do to the files.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createEngineUpdates, execRun, pickRelease, pruneLinks, type Run, usedEngines } from '../src/server/engineupdate.js';
import type { EngineUpdatesView } from '../src/shared/protocol.js';
import { createLogger } from '../src/server/constants.js';
import { UpdateError } from '../src/server/updater.js';

const made: string[] = [];
const temp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
afterAll(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const NOW = Date.parse('2026-12-23T12:00:00Z');
const OLD = '2026-12-01T00:00:00Z';
const doc = (latest: string, time: Record<string, string>, deprecated: string[] = []) => ({
  'dist-tags': { latest },
  time,
  versions: Object.fromEntries(Object.keys(time).map((v) => [v, deprecated.includes(v) ? { deprecated: 'no' } : {}])),
});

describe('which release is offered', () => {
  it('takes the newest stable release that is a day old', () => {
    expect(pickRelease(doc('2.0.2', { '2.0.0': OLD, '2.0.1': '2026-12-22T00:00:00Z', '2.0.2': '2026-12-23T11:00:00Z' }), NOW)).toBe('2.0.1');
  });

  it('skips pre-releases, deprecated versions and versions above the latest tag', () => {
    expect(pickRelease(doc('2.0.2', { '2.0.1': OLD, '2.0.2-beta.1': OLD, '2.0.2': OLD, '3.0.0': OLD }, ['2.0.2']), NOW)).toBe('2.0.1');
  });

  it('compares versions by number, not by letter', () => {
    expect(pickRelease(doc('2.0.10', { '2.0.9': OLD, '2.0.10': OLD }), NOW)).toBe('2.0.10');
  });

  it('waits an hour past the day, so what a release pulls in is a day old too', () => {
    const published = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
    expect(pickRelease(doc('2.0.1', { '2.0.0': OLD, '2.0.1': published(24.5) }), NOW)).toBe('2.0.0');
    expect(pickRelease(doc('2.0.1', { '2.0.0': OLD, '2.0.1': published(25) }), NOW)).toBe('2.0.1');
  });

  it('answers null for anything else', () => {
    for (const bad of [null, 'x', {}, { time: {}, versions: {} }, { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } }]) expect(pickRelease(bad, NOW)).toBeNull();
  });
});

describe('who uses an engine', () => {
  const home = (agents: unknown): string => {
    const dir = temp('gg-room-');
    writeFileSync(join(dir, 'agents.json'), typeof agents === 'string' ? agents : JSON.stringify({ version: 1, agents }));
    return dir;
  };

  it('counts every room, claude for an agent with no provider, and skips a roster it cannot read', () => {
    const homes = [
      home([{ name: 'a' }, { name: 'b', provider: 'pi' }]),
      home('{ not json'),
      home([{ name: 'c', provider: 'codex' }, { name: 'd', provider: 'pi' }]),
      join(tmpdir(), 'gg-no-such-room'),
    ];
    expect(usedEngines(homes)).toEqual({ claude: 1, pi: 2, opencode: 0 });
  });
});

vi.mock('node:child_process', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:child_process')>();
  return { ...real, spawn: vi.fn(real.spawn) };
});

const PKG = { claude: '@anthropic-ai/claude-code', pi: '@earendil-works/pi-coding-agent', opencode: '@opencode/cli' };

/** An image with three engines, a registry that names `latest`, and an npm that only writes a program that answers a version. */
function rig(options: { npm?: 'ok' | 'fail' | 'wrong' | 'hang' | 'mute'; checking?: boolean; registry?: 'hang' } = {}) {
  const root = temp('gg-eng-');
  const dir = join(root, 'engines');
  const image = join(root, 'image');
  const homeDir = join(root, 'home');
  mkdirSync(image);
  mkdirSync(homeDir);
  writeFileSync(join(homeDir, 'agents.json'), JSON.stringify({ version: 1, agents: [{ name: 'a' }] }));
  const says = new Map<string, string>(); // program path -> what --version answers
  for (const [bin, version] of [['claude', '2.1.325'], ['pi', '1.6.0'], ['opencode', '2.4.1']] as const) {
    writeFileSync(join(image, bin), '');
    chmodSync(join(image, bin), 0o755);
    says.set(join(image, bin), version);
  }
  const latest: Record<string, string> = { [PKG.claude]: '2.1.356' };
  const installs: string[][] = [];
  const emitted: EngineUpdatesView[] = [];
  const logged: string[] = [];
  const untilStopped = (signal: AbortSignal | null | undefined) =>
    new Promise<never>((_, reject) => {
      if (signal?.aborted) reject(new Error('stopped'));
      signal?.addEventListener('abort', () => reject(new Error('stopped')));
    });
  const run: Run = async (file, args, _env, signal) => {
    if (file !== 'npm') {
      const version = says.get(file);
      if (version === undefined) throw new Error('ENOENT');
      // a new program that never answers --version
      if (version === 'mute') return untilStopped(signal);
      return `${version} (stand-in)\n`;
    }
    installs.push(args);
    if (options.npm === 'fail') throw new Error('npm ERR! ENOSPC', { cause: 'npm ERR! ENOSPC\nnpm ERR! write /data: no space left on device\n' });
    if (options.npm === 'hang') return untilStopped(signal);
    const prefix = args[args.indexOf('--prefix') + 1]!;
    const spec = args.at(-1)!;
    const bin = Object.entries(PKG).find(([, name]) => spec.startsWith(`${name}@`))![0];
    mkdirSync(join(prefix, 'bin'), { recursive: true });
    writeFileSync(join(prefix, 'bin', bin), '');
    says.set(join(prefix, 'bin', bin), options.npm === 'wrong' ? '0.0.0' : options.npm === 'mute' ? 'mute' : spec.slice(spec.lastIndexOf('@') + 1));
    return '';
  };
  const fetched: string[] = [];
  const fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    fetched.push(url);
    if (options.registry === 'hang') return untilStopped(init?.signal);
    const version = latest[decodeURIComponent(url.split('/').at(-1)!)];
    return version === undefined ? new Response('no', { status: 500 }) : Response.json(doc(version, { [version]: OLD }));
  };
  const env = { PATH: `${join(dir, 'bin')}:${image}` };
  // a second one over the same folders is gonogo after a restart
  const log = createLogger({ sink: (line) => void logged.push(line) });
  const restart = () => createEngineUpdates({ dir, homeDir, env, checking: options.checking ?? true, homes: () => [homeDir], fetch, now: () => NOW, run, emit: (view) => void emitted.push(view), log });
  return { updates: restart(), restart, dir, homeDir, env, run, says, latest, installs, fetched, emitted, logged };
}
const ready = async (r: ReturnType<typeof rig>) => {
  await r.updates.load();
  await r.updates.check();
  return r;
};
const claude = (r: ReturnType<typeof rig>) => r.updates.view().engines[0]!;

describe('the daily check', () => {
  it('offers a newer release and counts who uses it', async () => {
    expect(claude(await ready(rig()))).toMatchObject({ engine: 'claude', current: '2.1.325', image: '2.1.325', updated: false, latest: '2.1.356', usedBy: 1, state: 'idle' });
  });

  it('keeps what it knew when the registry does not answer, and saves it', async () => {
    const r = await ready(rig());
    delete r.latest[PKG.claude];
    await r.updates.check();
    expect(claude(r).latest).toBe('2.1.356');
    expect(JSON.parse(readFileSync(join(r.homeDir, 'engines.json'), 'utf8')).latest.claude).toBe('2.1.356');
  });

  it('does not ask when the check is off', async () => {
    const r = await ready(rig({ checking: false }));
    expect(r.fetched).toEqual([]);
    expect(claude(r).latest).toBeNull();
  });

  it('says which engines the registry has not answered for, until it does, and after a restart', async () => {
    const r = await ready(rig());
    const silent = () => r.updates.view().engines.filter((row) => row.unanswered).map((row) => row.engine);
    expect(silent()).toEqual(['pi', 'opencode']);
    const again = r.restart();
    await again.load();
    expect(again.view().engines.filter((row) => row.unanswered)).toHaveLength(2);
    Object.assign(r.latest, { [PKG.pi]: '1.6.0', [PKG.opencode]: '2.4.1' });
    await r.updates.check();
    expect(silent()).toEqual([]);
  });

  it('tells the page once the versions are read, for a page that connected before them', async () => {
    const r = rig();
    await r.updates.load();
    expect(r.emitted.at(-1)?.engines[0]).toMatchObject({ engine: 'claude', current: '2.1.325' });
  });

  it('does not count a check that closing cut off', async () => {
    const r = rig({ registry: 'hang' });
    await r.updates.load();
    void r.updates.check();
    await r.updates.close();
    expect(existsSync(join(r.homeDir, 'engines.json'))).toBe(false);
  });
});

const link = (r: ReturnType<typeof rig>) => join(r.dir, 'bin', 'claude');
const install = async (r: ReturnType<typeof rig>, version = '2.1.356') => {
  r.updates.update('claude', version);
  await r.updates.settled();
};

describe('an update from the page', () => {
  it('installs the offered release and links it for the next console', async () => {
    const r = await ready(rig());
    await install(r);
    expect(readlinkSync(link(r))).toBe('../claude/2.1.356/bin/claude');
    expect(claude(r)).toMatchObject({ current: '2.1.356', updated: true, latest: null, state: 'done', target: '2.1.356', previous: '2.1.325' });
    // --before: what the release pulls in is a day old as well. --allow-scripts: the engine's own, which links its program
    expect(r.installs[0]).toEqual(['install', '--global', '--prefix', join(r.dir, 'claude', '2.1.356'), '--no-audit', '--no-fund', `--allow-scripts=${PKG.claude}`, '--before=2026-12-22T12:00:00.000Z', `${PKG.claude}@2.1.356`]);
  });

  it.each(['fail', 'wrong'] as const)('leaves the old copy when the install is %s', async (npm) => {
    const r = await ready(rig({ npm }));
    await install(r);
    expect(existsSync(link(r))).toBe(false);
    expect(existsSync(join(r.dir, 'claude', '2.1.356'))).toBe(false);
    expect(claude(r)).toMatchObject({ current: '2.1.325', latest: '2.1.356', state: 'failed', target: '2.1.356', previous: '2.1.325', reason: expect.any(String) });
  });

  it('logs what npm printed, when an install fails', async () => {
    const r = await ready(rig({ npm: 'fail' }));
    await install(r);
    expect(r.logged.join('\n')).toContain('no space left on device');
  });

  it('refuses what it did not offer, and a second install', async () => {
    const r = await ready(rig());
    expect(() => r.updates.update('claude', '9.9.9')).toThrow(UpdateError);
    expect(() => r.updates.update('codex', '2.1.356')).toThrow(UpdateError);
    await expect(r.updates.useImage('codex')).rejects.toThrow(UpdateError);
    expect(r.updates.update('claude', '2.1.356').engines[0]).toMatchObject({ state: 'installing', target: '2.1.356' });
    expect(() => r.updates.update('claude', '2.1.356')).toThrow(/already/);
    await expect(r.updates.useImage('claude')).rejects.toThrow(/already/);
    await r.updates.settled();
  });

  it('goes back to the image copy, and downloads a copy no program runs again: it may be half written, or changed', async () => {
    const r = await ready(rig());
    await install(r);
    await r.updates.useImage('claude');
    expect(existsSync(link(r))).toBe(false);
    expect(claude(r)).toMatchObject({ current: '2.1.325', updated: false, latest: '2.1.356', state: 'idle' });
    const program = join(r.dir, 'claude', '2.1.356', 'bin', 'claude');
    writeFileSync(program, 'changed');
    await install(r);
    expect(r.installs).toHaveLength(2);
    expect(readFileSync(program, 'utf8')).toBe('');
    expect(claude(r)).toMatchObject({ current: '2.1.356', updated: true });
  });

  /** As a console that launcher.ts started from this copy. */
  const whileRunning = async (copy: string, body: () => Promise<void>): Promise<void> => {
    const running = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { env: { GONOGO_ENGINE_COPY: copy } });
    await once(running, 'spawn');
    try {
      await body();
    } finally {
      running.kill();
      await once(running, 'exit');
    }
  };

  it.runIf(process.platform === 'linux')('never downloads over a copy a running program names: links it if it answers, else leaves it', async () => {
    const r = await ready(rig());
    await install(r);
    await r.updates.useImage('claude');
    const copy = join(r.dir, 'claude', '2.1.356');
    await whileRunning(copy, async () => {
      await install(r);
      expect(r.installs).toHaveLength(1);
      expect(claude(r).current).toBe('2.1.356');
      await r.updates.useImage('claude');
      r.says.delete(join(copy, 'bin', 'claude'));
      await install(r);
      expect(r.installs).toHaveLength(1);
      expect(claude(r)).toMatchObject({ current: '2.1.325', state: 'failed', reason: expect.stringContaining('running console') });
      expect(existsSync(join(copy, 'bin', 'claude'))).toBe(true);
    });
  });

  it('keeps the copy in use and the one before', async () => {
    const r = await ready(rig());
    for (const version of ['2.1.356', '2.1.357', '2.1.358']) {
      r.latest[PKG.claude] = version;
      await r.updates.check();
      await install(r, version);
    }
    expect(readdirSync(join(r.dir, 'claude')).sort()).toEqual(['2.1.357', '2.1.358']);
  });

  it.runIf(process.platform === 'linux')('keeps a copy that a running program names', async () => {
    const r = await ready(rig());
    await install(r);
    const then = async (version: string) => {
      r.latest[PKG.claude] = version;
      await r.updates.check();
      await install(r, version);
      return readdirSync(join(r.dir, 'claude')).sort();
    };
    await whileRunning(join(r.dir, 'claude', '2.1.356'), async () => {
      await then('2.1.357');
      expect(await then('2.1.358')).toEqual(['2.1.356', '2.1.357', '2.1.358']);
    });
    expect(await then('2.1.359')).toEqual(['2.1.358', '2.1.359']);
  });

  it('is stopped when gonogo closes, leaves no half copy, and is not counted as tried', async () => {
    const r = await ready(rig({ npm: 'hang' }));
    await r.updates.setAuto(true);
    await vi.waitFor(() => expect(r.installs).toHaveLength(1));
    const tried = () => JSON.parse(readFileSync(join(r.homeDir, 'engines.json'), 'utf8')).tried;
    // written before npm starts: if gonogo dies under it, the next start does not install it again
    expect(tried()).toEqual({ claude: '2.1.356' });
    await r.updates.close();
    expect(existsSync(join(r.dir, 'claude', '2.1.356'))).toBe(false);
    expect(tried()).toEqual({});
  });

  it('does not wait out a version probe when gonogo closes', async () => {
    const r = await ready(rig({ npm: 'mute' }));
    r.updates.update('claude', '2.1.356');
    await vi.waitFor(() => expect(r.installs).toHaveLength(1));
    await r.updates.close();
    expect(existsSync(join(r.dir, 'claude', '2.1.356'))).toBe(false);
  });
});

describe.runIf(process.platform !== 'win32')('the program that installs', () => {
  const env = { PATH: '/usr/bin:/bin' };

  it('gives what the program said, or why it failed', async () => {
    await expect(execRun('sh', ['-c', 'echo 1.2.3'], env)).resolves.toBe('1.2.3\n');
    await expect(execRun('sh', ['-c', 'echo "npm warn old" >&2; echo "npm error code E404" >&2; exit 1'], env)).rejects.toThrow('npm error code E404');
    await expect(execRun('/nonexistent/npm', [], env)).rejects.toThrow(/ENOENT/);
  });

  it('gives what a failed install script printed, not only the exit code npm leads with', async () => {
    // npm 11's lines for a script that exits 1
    const npm = (...printed: string[]) => ['code 1', 'path /p', 'command failed', 'command sh -c node p.js', ...printed, 'A complete log of this run can be found in: /x'].map((line) => `echo 'npm error ${line}' >&2`).join('; ') + '; exit 1';
    await expect(execRun('sh', ['-c', npm('no binary for this CPU')], env)).rejects.toThrow('npm error no binary for this CPU');
    await expect(execRun('sh', ['-c', npm('file:///p.js:3', 'throw new Error(x)', 'Error: no binary for this CPU', '    at p.js:3')], env)).rejects.toThrow('npm error Error: no binary for this CPU');
    // and all of it goes with the error, for the log
    await expect(execRun('sh', ['-c', npm('no binary')], env)).rejects.toMatchObject({ cause: expect.stringContaining('npm error command sh -c node p.js') });
  });

  it('rejects, and raises nothing on its own, when the system has no file descriptor left', async () => {
    // what Node gives then: no pipes, and an error event after
    vi.mocked(spawn).mockImplementationOnce(() => {
      const child = new EventEmitter() as ChildProcess;
      process.nextTick(() => child.emit('error', new Error('spawn sh EMFILE')));
      return child;
    });
    await expect(execRun('sh', [], env)).rejects.toThrow('EMFILE');
  });

  it('settles when it is killed, though something that left its group still holds the pipes', { timeout: 10_000 }, async () => {
    const started = join(temp('gg-run-'), 'pid');
    const stop = new AbortController();
    // a process in a group of its own, with this program's stdout and stderr
    const leave = `const left = require('node:child_process').spawn('sleep', ['30'], { detached: true, stdio: 'inherit' }); require('node:fs').writeFileSync(${JSON.stringify(started)}, left.pid + '\\n'); setInterval(() => {}, 1000)`;
    const running = execRun(process.execPath, ['-e', leave], env, stop.signal);
    await vi.waitFor(() => expect(readFileSync(started, 'utf8')).toContain('\n'));
    try {
      stop.abort();
      await expect(running).rejects.toThrow();
    } finally {
      process.kill(Number(readFileSync(started, 'utf8')), 'SIGKILL');
    }
  });

  it('is killed with what it started, though it ignores SIGTERM as npm does', { timeout: 10_000 }, async () => {
    const started = join(temp('gg-run-'), 'pid');
    const stop = new AbortController();
    const running = execRun('sh', ['-c', `trap '' TERM; sleep 60 & echo $! > "${started}"; wait`], env, stop.signal);
    await vi.waitFor(() => expect(readFileSync(started, 'utf8')).toContain('\n'));
    stop.abort();
    await expect(running).rejects.toThrow();
    const alive = (): boolean => {
      const pid = Number(readFileSync(started, 'utf8'));
      try {
        process.kill(pid, 0);
      } catch {
        return false;
      }
      // a zombie has ended and only waits to be reaped, which this machine's PID 1 takes seconds over
      return process.platform !== 'linux' || !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8'));
    };
    await vi.waitFor(() => expect(alive()).toBe(false));
  });
});

describe('a start', () => {
  it.each([['2.1.300', false], ['2.1.325', false], ['2.1.400', true]] as const)('keeps a link to %s only when it is newer than the image', async (version, kept) => {
    const r = rig();
    const program = join(r.dir, 'claude', version, 'bin', 'claude');
    mkdirSync(dirname(program), { recursive: true });
    writeFileSync(program, '');
    r.says.set(program, version);
    mkdirSync(join(r.dir, 'bin'), { recursive: true });
    symlinkSync(`../claude/${version}/bin/claude`, link(r));
    await pruneLinks(r.dir, r.env, r.run);
    expect(existsSync(link(r))).toBe(kept);
  });

  it('removes a link that leads nowhere', async () => {
    const r = rig();
    mkdirSync(join(r.dir, 'bin'), { recursive: true });
    symlinkSync('../claude/9.9.9/bin/claude', link(r));
    await pruneLinks(r.dir, r.env, r.run);
    expect(() => readlinkSync(link(r))).toThrow();
  });
});

describe('updates by themselves', () => {
  const hire = (r: ReturnType<typeof rig>, ...providers: string[]): void => writeFileSync(join(r.homeDir, 'agents.json'), JSON.stringify({ version: 1, agents: providers.map((provider, i) => ({ name: `a${i}`, provider })) }));
  const installed = (r: ReturnType<typeof rig>) => r.installs.map((args) => args.at(-1));
  const on = async (r: ReturnType<typeof rig>) => {
    await r.updates.setAuto(true);
    await r.updates.settled();
  };

  it('are off until turned on, and stay as set across a restart', async () => {
    const r = await ready(rig());
    expect(r.updates.view().auto).toBe(false);
    expect(r.installs).toEqual([]);
    await on(r);
    const again = r.restart();
    await again.load();
    expect(again.view().auto).toBe(true);
    await again.setAuto(false);
    const third = r.restart();
    await third.load();
    expect(third.view().auto).toBe(false);
  });

  it('refuse anything but true or false, and turning on where the check is off', async () => {
    const r = await ready(rig());
    for (const bad of [undefined, 'true', 1]) await expect(r.updates.setAuto(bad)).rejects.toThrow('enabled must be true or false');
    await expect((await ready(rig({ checking: false }))).updates.setAuto(true)).rejects.toThrow('the update check is off');
  });

  it('install what the check finds, one engine after another, only for engines in use', async () => {
    const r = rig();
    hire(r, 'claude', 'pi');
    Object.assign(r.latest, { [PKG.pi]: '1.11.0', [PKG.opencode]: '2.6.7' });
    await r.updates.load();
    await on(r);
    await r.updates.check();
    await r.updates.settled();
    expect(installed(r)).toEqual([`${PKG.claude}@2.1.356`, `${PKG.pi}@1.11.0`]);
    expect(claude(r)).toMatchObject({ current: '2.1.356', state: 'done' });
  });

  it('take what is already on offer when turned on', async () => {
    const r = await ready(rig());
    await on(r);
    expect(claude(r).current).toBe('2.1.356');
  });

  it('take at start what was found before a restart', async () => {
    const r = rig();
    writeFileSync(join(r.homeDir, 'engines.json'), JSON.stringify({ version: 1, checkedAt: NOW, latest: { claude: '2.1.356' }, auto: true }));
    await r.updates.load();
    r.updates.start();
    await r.updates.settled();
    expect(claude(r).current).toBe('2.1.356');
    await r.updates.close();
  });

  it('leave a new major version to the click', async () => {
    const r = rig();
    r.latest[PKG.claude] = '3.0.0';
    await on(await ready(r));
    expect(r.installs).toEqual([]);
    expect(claude(r).latest).toBe('3.0.0');
  });

  it('do not try a failed release again, but take the next one', async () => {
    const r = await ready(rig({ npm: 'fail' }));
    await on(r);
    await r.updates.check();
    await r.updates.settled();
    expect(r.installs).toHaveLength(1);
    r.latest[PKG.claude] = '2.1.357';
    await r.updates.check();
    await r.updates.settled();
    expect(r.installs).toHaveLength(2);
  });

  it('do not try a failed release again after a restart, until turned off and on', async () => {
    const r = await ready(rig({ npm: 'fail' }));
    await on(r);
    await r.updates.close();
    const again = r.restart();
    await again.load();
    again.start();
    await again.settled();
    expect(r.installs).toHaveLength(1);
    await again.setAuto(false);
    await again.setAuto(true);
    await again.settled();
    expect(r.installs).toHaveLength(2);
    await again.close();
  });

  it('are not left on or off unsaved: a choice that cannot be written is refused', async () => {
    const r = await ready(rig());
    rmSync(join(r.homeDir, 'engines.json'));
    mkdirSync(join(r.homeDir, 'engines.json'));
    await expect(r.updates.setAuto(true)).rejects.toThrow(/could not save/);
    await r.updates.settled();
    expect(r.updates.view().auto).toBe(false);
    expect(r.installs).toEqual([]);
  });

  it('say so when going back cannot write that they are off', async () => {
    const r = await ready(rig());
    await on(r);
    rmSync(join(r.homeDir, 'engines.json'));
    mkdirSync(join(r.homeDir, 'engines.json'));
    await expect(r.updates.useImage('claude')).rejects.toThrow(/could not save/);
    expect(existsSync(link(r))).toBe(false);
    expect(r.updates.view().auto).toBe(false);
  });

  it('are turned off by going back to the image copy, so it is not taken again', async () => {
    const r = await ready(rig());
    await on(r);
    await r.updates.useImage('claude');
    await r.updates.check();
    await r.updates.settled();
    expect(r.updates.view().auto).toBe(false);
    expect(claude(r).current).toBe('2.1.325');
    expect(r.installs).toHaveLength(1);
    const again = r.restart();
    await again.load();
    expect(again.view().auto).toBe(false);
  });
});
