/**
 * The pi extensions gonogo ships (src/server/pipackages.ts, scripts/pi-packages.mjs): what a start of pi gets, and that an agent starts without them. The
 * last test runs the real pi (a devDependency) with the real cc-safety-net against a local stand-in for the hub and the model: nothing leaves the machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { copyPiPackages } from '../scripts/pi-packages.mjs';
import { createLauncher } from '../src/server/launcher.js';
import { formatDoctor } from '../src/server/providers.js';
import { piPackageVersions } from '../src/server/pipackages.js';
import type { AgentRecord, EngineCheck } from '../src/shared/protocol.js';
import { cleanRoomEnv, fakeDockerBin, makeRepo } from './clean-room-helpers.js';

const SID = '0b2f5c1e-6d3a-4f7e-9a1b-2c3d4e5f6a7b';
let shipped: string;
let tmp: string;

beforeAll(async () => {
  shipped = await mkdtemp(join(tmpdir(), 'gonogo-shipped-'));
  copyPiPackages(shipped);
});
afterAll(() => rm(shipped, { recursive: true, force: true }));
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'gonogo-pipk-'));
});
afterEach(() => rm(tmp, { recursive: true, force: true }));

const agent = (over: Partial<AgentRecord> = {}): AgentRecord => ({ name: 'ana', role: '', dir: tmp, mode: 'bypassPermissions', sessionId: SID, desk: 1, boss: false, createdAt: 1, provider: 'pi', ...over });
const agentDir = (): string => join(tmp, 'home', 'agents', 'ana');
/** A `pi` on a PATH of its own that runs this script. */
const fakePi = async (script: string): Promise<string> => {
  const bin = join(tmp, 'pibin');
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, 'pi'), `#!/bin/sh\n${script}\n`);
  await chmod(join(bin, 'pi'), 0o755);
  return `${bin}:/usr/bin:/bin`;
};
const setup = (over: { on?: boolean; source?: string; env?: Record<string, string>; hubUrl?: string } = {}) => {
  const problems: string[] = [];
  const launcher = createLauncher({
    homeDir: join(tmp, 'home'),
    hubUrl: () => over.hubUrl ?? 'http://127.0.0.1:7777',
    seed: false,
    env: over.env ?? { PATH: '/usr/bin:/bin', HOME: join(tmp, 'user') },
    coauthor: () => ({ enabled: false, prFooter: false }),
    piPackages: { on: (id) => id === 'pi-safety-net' && over.on !== false, problem: (text) => problems.push(text), source: over.source ?? shipped },
  });
  return { launcher, problems };
};
const extensions = (args: readonly string[]): string[] => args.flatMap((arg, i) => (args[i - 1] === '--extension' ? [arg] : []));

describe('the safety net of a pi agent', () => {
  it('is copied into the agent\'s folder and loaded before gonogo\'s own extension, with its own policy and environment', async () => {
    const { launcher, problems } = setup();
    const { spec } = await launcher.prepareStart(agent(), { generation: 1, flag: null });
    const net = join(agentDir(), 'pi-packages', 'cc-safety-net', 'dist', 'pi', 'index.js');
    expect(extensions(spec.args)).toStrictEqual([net, join(agentDir(), 'gonogo-pi.ts')]);
    expect(await readFile(net, 'utf8')).toBe(await readFile(join(shipped, 'cc-safety-net', 'dist', 'pi', 'index.js'), 'utf8'));
    expect(spec.env).toMatchObject({
      CC_SAFETY_NET_HOME: join(agentDir(), 'pi-packages', 'safety-net'),
      CC_SAFETY_NET_AUDIT_HOME: agentDir(),
      CC_SAFETY_NET_AUDIT_SCOPE: 'blocked',
      CC_SAFETY_NET_PROJECT_TIGHTEN_ONLY: '1',
      CC_SAFETY_NET_BLOCK_ON_HOOK_FAILURE: '1',
    });
    expect(JSON.parse(await readFile(join(agentDir(), 'pi-packages', 'safety-net', 'policy.json'), 'utf8'))).toMatchObject({ safety: { level: 'standard' }, workflow: { worktree_mode: true } });
    expect(problems).toStrictEqual([]);
  });

  it('is gone from the next start when the feature is off', async () => {
    await setup().launcher.prepareStart(agent(), { generation: 1, flag: null });
    const { spec } = await setup({ on: false }).launcher.prepareStart(agent(), { generation: 2, flag: null });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
    expect(Object.keys(spec.env).filter((name) => name.startsWith('CC_SAFETY_NET'))).toStrictEqual([]);
    expect(await stat(join(agentDir(), 'pi-packages')).catch(() => null)).toBeNull();
  });

  it('missing from the install: the agent starts without it', async () => {
    const { spec } = await setup({ source: join(tmp, 'none') }).launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
  });

  it('a link or an edit in the agent\'s folder is replaced, and what the link names is left alone', async () => {
    const outside = join(tmp, 'outside');
    await mkdir(outside);
    await writeFile(join(outside, 'mine.txt'), 'keep');
    await mkdir(agentDir(), { recursive: true });
    await symlink(outside, join(agentDir(), 'pi-packages'));
    await setup().launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(await readdir(outside)).toStrictEqual(['mine.txt']);
    const policy = join(agentDir(), 'pi-packages', 'safety-net', 'policy.json');
    await writeFile(policy, '{}');
    await setup().launcher.prepareStart(agent(), { generation: 2, flag: null });
    expect(await readFile(policy, 'utf8')).toContain('"standard"');
  });

  it('a pi that cannot load it starts without it, and the Director is told once', async () => {
    const log = join(tmp, 'asked');
    const PATH = await fakePi(`echo "$@" >> ${log}\nenv > ${log}.env\necho 'Error: Failed to load extension "x": boom' >&2`);
    const { launcher, problems } = setup({ env: { PATH, HOME: join(tmp, 'user'), OPENAI_API_KEY: 'sk-secret' } });
    for (const generation of [1, 2]) {
      const { spec } = await launcher.prepareStart(agent(), { generation, flag: null });
      expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
      expect(spec.env.CC_SAFETY_NET_HOME).toBeUndefined();
    }
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/without the safety net \(cc-safety-net \d.*Failed to load extension/);
    // pi was asked once, with no key and not in the user's home
    expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(1);
    expect(await readFile(`${log}.env`, 'utf8')).not.toMatch(/sk-secret|\/user\b/);
  });

  it('a pi that gives no answer keeps it: only a clear no leaves it out', async () => {
    const { launcher, problems } = setup({ env: { PATH: await fakePi('exit 3'), HOME: join(tmp, 'user') } });
    const { spec } = await launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(extensions(spec.args)).toHaveLength(2);
    expect(problems).toStrictEqual([]);
  });

  it('reaches a Clean Room: the files are in the mounted folder and the variables are passed by name', async () => {
    const repo = join(tmp, 'repo');
    await makeRepo(repo);
    const { launcher } = setup({ env: cleanRoomEnv(await fakeDockerBin(tmp), { HOME: join(tmp, 'user') }) });
    const { spec } = await launcher.prepareStart(agent({ dir: repo, cleanRoom: {} }), { generation: 1, flag: null });
    const named = spec.args.flatMap((arg, i) => (spec.args[i - 1] === '-e' ? [arg] : []));
    expect(named).toEqual(expect.arrayContaining(['CC_SAFETY_NET_HOME', 'CC_SAFETY_NET_AUDIT_HOME', 'CC_SAFETY_NET_AUDIT_SCOPE', 'CC_SAFETY_NET_PROJECT_TIGHTEN_ONLY', 'CC_SAFETY_NET_BLOCK_ON_HOOK_FAILURE']));
    expect(extensions(spec.args)[0]).toBe(join(agentDir(), 'pi-packages', 'cc-safety-net', 'dist', 'pi', 'index.js'));
  });

  it('doctor names it under pi, or says that it is missing', () => {
    const check: EngineCheck = { provider: 'pi', label: 'pi', bin: 'pi', path: '/usr/bin/pi', version: '1.12.0', install: null, docs: 'x' };
    expect(formatDoctor([{ ...check, adds: piPackageVersions(shipped) }], null)).toMatch(/gonogo adds: cc-safety-net \d+\.\d+\.\d+/);
    expect(formatDoctor([{ ...check, adds: piPackageVersions(join(tmp, 'none')) }], null)).toContain('missing from this install: reinstall gonogo');
  });
});

describe('the real pi', () => {
  it('blocks git reset --hard in bypass, keeps the file, and tells the hub', async () => {
    const calls = [
      { name: 'bash', arguments: { command: 'git reset --hard' } },
      { name: 'bash', arguments: { command: 'echo ran > ran.txt' } },
      { name: 'no_such_tool', arguments: {} },
    ];
    const hooks: Array<[string, unknown]> = [];
    let turn = 0;
    const server = createServer((req, res) => {
      let data = '';
      req.on('data', (chunk) => (data += chunk)).on('end', () => {
        const url = req.url ?? '';
        const body = data === '' ? {} : JSON.parse(data);
        const json = (value: unknown): void => void res.setHeader('Content-Type', 'application/json').end(JSON.stringify(value));
        if (url.startsWith('/hook/')) {
          hooks.push([url.split('/').at(-1) as string, body.tool_input]);
          json({});
        } else if (url.endsWith('/chat/completions')) {
          const call = calls[turn++];
          const delta = call === undefined ? { role: 'assistant', content: 'done' } : { role: 'assistant', tool_calls: [{ index: 0, id: `c${turn}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] };
          const chunk = (choice: unknown): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [choice] })}\n\n`;
          res.setHeader('Content-Type', 'text/event-stream');
          res.end(`${chunk({ index: 0, delta, finish_reason: null })}${chunk({ index: 0, delta: {}, finish_reason: call === undefined ? 'stop' : 'tool_calls' })}data: [DONE]\n\n`);
        } else if (req.method !== 'POST') {
          res.writeHead(405).end();
        } else if (body.id === undefined) {
          res.writeHead(202).end();
        } else {
          const result = body.method === 'initialize' ? { protocolVersion: body.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'g', version: '1' } } : body.method === 'tools/list' ? { tools: [] } : {};
          json({ jsonrpc: '2.0', id: body.id, result });
        }
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const repo = join(tmp, 'repo');
      const user = join(tmp, 'user');
      await makeRepo(repo);
      await writeFile(join(repo, 'a.txt'), 'my work\n');
      await mkdir(join(user, '.pi', 'agent'), { recursive: true });
      await writeFile(join(user, '.pi', 'agent', 'models.json'), JSON.stringify({ providers: { fake: { baseUrl: `${url}/v1`, apiKey: 'dummy', api: 'openai-completions', models: [{ id: 'm', name: 'm', contextWindow: 100000, maxTokens: 4000, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }] } } }));
      // the pi of the devDependencies, and its answer to the load probe as well
      const PATH = [join(import.meta.dirname, '..', 'node_modules', '.bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':');
      const { launcher, problems } = setup({ env: { PATH, HOME: user, PI_OFFLINE: '1' }, hubUrl: url });
      const { spec } = await launcher.prepareStart(agent({ dir: repo, model: 'fake/m' }), { generation: 1, flag: null });
      expect(problems).toStrictEqual([]);
      const out = await new Promise<string>((done, fail) => {
        const child = spawn(spec.file, [...spec.args, '--mode', 'json', '-p', 'go'], { cwd: spec.cwd, env: { ...spec.env, TMPDIR: tmp }, stdio: ['ignore', 'pipe', 'pipe'] });
        let text = '';
        child.stdout.on('data', (chunk) => (text += chunk));
        child.stderr.on('data', (chunk) => (text += chunk));
        child.on('error', fail).on('close', () => done(text));
      });
      expect(await readFile(join(repo, 'a.txt'), 'utf8'), out.slice(-3000)).toBe('my work\n');
      expect(await readFile(join(repo, 'ran.txt'), 'utf8')).toBe('ran\n');
      expect(hooks.filter(([event]) => event.includes('Tool'))).toStrictEqual([
        ['PreToolUse', { command: 'git reset --hard' }],
        ['PostToolUseFailure', { command: 'git reset --hard' }],
        ['PreToolUse', { command: 'echo ran > ran.txt' }],
        ['PostToolUse', { command: 'echo ran > ran.txt' }],
        ['PreToolUse', {}],
        ['PostToolUseFailure', {}],
      ]);
      // its log stays in the agent's folder
      expect(await readdir(user)).toStrictEqual(['.pi']);
      expect(execFileSync('find', [agentDir(), '-path', '*safety-net*', '-name', '*.jsonl'], { encoding: 'utf8' })).not.toBe('');
    } finally {
      server.close();
    }
  }, 90_000);
});
