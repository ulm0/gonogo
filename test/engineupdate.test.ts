/**
 * Engine updates (docs/engine-updates-spec.md). A fake registry and a fake npm: nothing here reaches the network. Which release is
 * offered, who uses an engine, the daily check, and what an install, going back and a start do to the files.
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEngineUpdates, pickRelease, type Run, usedEngines } from '../src/server/engineupdate.js';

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
  const updates = createEngineUpdates({ dir, homeDir, env, checking: options.checking ?? true, homes: () => [homeDir], fetch, now: () => NOW, run, emit: () => {} });
  return { updates, dir, homeDir, env, run, says, latest, installs, fetched };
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
