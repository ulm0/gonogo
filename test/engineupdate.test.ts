/**
 * Engine updates (docs/engine-updates-spec.md). A fake registry and a fake npm: nothing here reaches the network. Which release is
 * offered, who uses an engine, the daily check, and what an install, going back and a start do to the files.
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEngineUpdates, pickRelease, pruneLinks, type Run, usedEngines } from '../src/server/engineupdate.js';
import { UpdateError } from '../src/server/updater.js';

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

  it('answers null for anything else', () => {
    for (const bad of [null, 'x', {}, { time: {}, versions: {} }, { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } }]) expect(pickRelease(bad, NOW)).toBeNull();
  });
});

describe('who uses an engine', () => {
  const home = (agents: unknown): string => {
    const dir = mkdtempSync(join(tmpdir(), 'gg-room-'));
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

const PKG = { claude: '@anthropic-ai/claude-code', pi: '@earendil-works/pi-coding-agent', opencode: '@opencode/cli' };

/** An image with three engines, a registry that names `latest`, and an npm that only writes a program that answers a version. */
function rig(options: { npm?: 'ok' | 'fail' | 'wrong'; checking?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'gg-eng-'));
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
  const run: Run = async (file, args) => {
    if (file !== 'npm') {
      const version = says.get(file);
      if (version === undefined) throw new Error('ENOENT');
      return `${version} (stand-in)\n`;
    }
    installs.push(args);
    if (options.npm === 'fail') throw new Error('npm ERR! ENOSPC');
    const prefix = args[args.indexOf('--prefix') + 1]!;
    const spec = args.at(-1)!;
    const bin = Object.entries(PKG).find(([, name]) => spec.startsWith(`${name}@`))![0];
    mkdirSync(join(prefix, 'bin'), { recursive: true });
    writeFileSync(join(prefix, 'bin', bin), '');
    says.set(join(prefix, 'bin', bin), options.npm === 'wrong' ? '0.0.0' : spec.slice(spec.lastIndexOf('@') + 1));
    return '';
  };
  const fetched: string[] = [];
  const fetch = async (url: string): Promise<Response> => {
    fetched.push(url);
    const version = latest[decodeURIComponent(url.split('/').at(-1)!)];
    return version === undefined ? new Response('no', { status: 500 }) : Response.json(doc(version, { [version]: OLD }));
  };
  const env = { PATH: `${join(dir, 'bin')}:${image}` };
  // a second one over the same folders is gonogo after a restart
  const restart = () => createEngineUpdates({ dir, homeDir, env, checking: options.checking ?? true, homes: () => [homeDir], fetch, now: () => NOW, run, emit: () => {} });
  return { updates: restart(), restart, dir, homeDir, env, run, says, latest, installs, fetched };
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
    expect(r.installs[0]).toEqual(['install', '--global', '--prefix', join(r.dir, 'claude', '2.1.356'), '--no-audit', '--no-fund', `${PKG.claude}@2.1.356`]);
  });

  it.each(['fail', 'wrong'] as const)('leaves the old copy when the install is %s', async (npm) => {
    const r = await ready(rig({ npm }));
    await install(r);
    expect(existsSync(link(r))).toBe(false);
    expect(existsSync(join(r.dir, 'claude', '2.1.356'))).toBe(false);
    expect(claude(r)).toMatchObject({ current: '2.1.325', latest: '2.1.356', state: 'failed', target: '2.1.356', previous: '2.1.325', reason: expect.any(String) });
  });

  it('refuses what it did not offer, and a second install', async () => {
    const r = await ready(rig());
    expect(() => r.updates.update('claude', '9.9.9')).toThrow(UpdateError);
    expect(() => r.updates.update('codex', '2.1.356')).toThrow(UpdateError);
    expect(() => r.updates.useImage('codex')).toThrow(UpdateError);
    expect(r.updates.update('claude', '2.1.356').engines[0]).toMatchObject({ state: 'installing', target: '2.1.356' });
    expect(() => r.updates.update('claude', '2.1.356')).toThrow(/already/);
    expect(() => r.updates.useImage('claude')).toThrow(/already/);
    await r.updates.settled();
  });

  it('goes back to the image copy, and links a copy that is there without npm', async () => {
    const r = await ready(rig());
    await install(r);
    r.updates.useImage('claude');
    expect(existsSync(link(r))).toBe(false);
    expect(claude(r)).toMatchObject({ current: '2.1.325', updated: false, latest: '2.1.356', state: 'idle' });
    await install(r);
    expect(r.installs).toHaveLength(1);
    expect(claude(r)).toMatchObject({ current: '2.1.356', updated: true });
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

  it('are turned off by going back to the image copy, so it is not taken again', async () => {
    const r = await ready(rig());
    await on(r);
    r.updates.useImage('claude');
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
