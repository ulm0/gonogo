/**
 * The pi extensions gonogo ships (src/server/pipackages.ts, scripts/pi-packages.mjs): what a start of pi gets, and that an agent starts without them. The
 * last tests run the real pi (a devDependency) with the real extensions against a local stand-in for the hub and the model: nothing leaves the machine.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { copyPiPackages } from '../scripts/pi-packages.mjs';
import { createLauncher } from '../src/server/launcher.js';
import { formatDoctor } from '../src/server/providers.js';
import { mergePrices, resolvePrice } from '../src/shared/prices.js';
import { createEngineModelLists } from '../src/server/enginemodels.js';
import { claudeCodeExtension, PI_BUILTINS, piPackageVersions } from '../src/server/pipackages.js';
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
const setup = (over: { on?: string[]; seed?: boolean; source?: string; env?: Record<string, string>; hubUrl?: string; keys?: Record<string, string>; egress?: boolean; roomModel?: string } = {}) => {
  const problems: string[] = [];
  const launcher = createLauncher({
    homeDir: join(tmp, 'home'),
    hubUrl: () => over.hubUrl ?? 'http://127.0.0.1:7777',
    seed: over.seed === true,
    env: over.env ?? { PATH: '/usr/bin:/bin', HOME: join(tmp, 'user') },
    coauthor: () => ({ enabled: false, prFooter: false }),
    keys: () => over.keys ?? {},
    ...(over.roomModel === undefined ? {} : { defaultModel: () => over.roomModel }),
    ...(over.egress === undefined ? {} : { egress: { enabled: () => over.egress === true, issue: () => 'tok', revoke: () => undefined, basePath: (token: string) => `/egress/${token}/anthropic` } }),
    piPackages: { on: (id) => (over.on ?? ['pi-safety-net']).includes(id), problem: (text) => problems.push(text), source: over.source ?? shipped },
  });
  return { launcher, problems };
};
const allExtensions = (args: readonly string[]): string[] => args.flatMap((arg, i) => (args[i - 1] === '--extension' ? [arg] : []));
/** Those that are files: without pi's own, which start with `builtin:`. */
const extensions = (args: readonly string[]): string[] => allExtensions(args).filter((path) => !path.startsWith('builtin:'));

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
    const { spec } = await setup({ on: [] }).launcher.prepareStart(agent(), { generation: 2, flag: null });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
    expect(Object.keys(spec.env).filter((name) => name.startsWith('CC_SAFETY_NET'))).toStrictEqual([]);
    expect(await stat(join(agentDir(), 'pi-packages')).catch(() => null)).toBeNull();
  });

  it('missing from the install: the agent starts without it, and the Director is told once', async () => {
    const { launcher, problems } = setup({ source: join(tmp, 'none') });
    for (const generation of [1, 2]) {
      const { spec } = await launcher.prepareStart(agent(), { generation, flag: null });
      expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
    }
    expect(problems).toStrictEqual([expect.stringMatching(/without the safety net: its files are missing from this install\. Restart gonogo/)]);
  });

  it('a folder the agent made read-only does not keep it out of the next start, and a link in there is not followed', async () => {
    const { launcher, problems } = setup();
    await launcher.prepareStart(agent(), { generation: 1, flag: null });
    const outside = join(tmp, 'outside');
    await mkdir(outside, { mode: 0o755 });
    const packages = join(agentDir(), 'pi-packages');
    await symlink(outside, join(packages, 'link'));
    const policy = join(packages, 'safety-net', 'policy.json');
    await writeFile(policy, '{}');
    await chmod(join(packages, 'cc-safety-net', 'dist', 'pi'), 0o000);
    for (const path of [join(packages, 'cc-safety-net'), join(packages, 'safety-net'), packages, agentDir()]) await chmod(path, 0o555);
    const { spec } = await launcher.prepareStart(agent(), { generation: 2, flag: null });
    expect(problems).toStrictEqual([]);
    expect(extensions(spec.args)[0]).toBe(join(packages, 'cc-safety-net', 'dist', 'pi', 'index.js'));
    expect(await readFile(policy, 'utf8')).toContain('"standard"');
    expect((await stat(outside)).mode & 0o777).toBe(0o755);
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
    const PATH = await fakePi(`echo "$@" >> ${log}\nenv > ${log}.env\necho "Error: Failed to load extension \\"$4\\": boom" >&2`);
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
    expect(formatDoctor([{ ...check, adds: piPackageVersions(shipped) }], null)).toMatch(/pi extensions in this install: cc-safety-net \d+\.\d+\.\d+/);
    expect(formatDoctor([{ ...check, adds: piPackageVersions(join(tmp, 'none')) }], null)).toContain('missing from this install: reinstall gonogo');
  });
});

describe('the todo list and /context of a pi agent', () => {
  const entry = (): string => join(agentDir(), 'pi-packages', 'pi-code', 'gonogo.ts');

  it('come after gonogo\'s own extension, and only the named files of pi-code are there', async () => {
    const { launcher, problems } = setup({ on: ['pi-safety-net', 'pi-todo'] });
    const { spec } = await launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(extensions(spec.args).slice(1)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts'), entry()]);
    expect((await readdir(dirname(entry()), { recursive: true })).sort()).toStrictEqual(['LICENSE', 'extensions', 'extensions/context-usage.ts', 'extensions/internal', 'extensions/internal/string-enum.ts', 'extensions/todo.ts', 'gonogo.ts']);
    expect(problems).toStrictEqual([]);
  });

  it('have a switch of their own', async () => {
    const { spec } = await setup({ on: ['pi-todo'] }).launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts'), entry()]);
    expect(await readdir(join(agentDir(), 'pi-packages'))).toStrictEqual(['pi-code']);
  });

  it('one that this pi cannot load is left out alone, for every agent, and the Director is told once', async () => {
    const PATH = await fakePi('for a in "$@"; do case "$a" in */pi-code/*) echo "Error: Failed to load extension \\"$a\\": boom" >&2;; esac; done');
    const { launcher, problems } = setup({ on: ['pi-safety-net', 'pi-todo'], env: { PATH, HOME: join(tmp, 'user') } });
    for (const name of ['ana', 'bob']) {
      const { spec } = await launcher.prepareStart(agent({ name }), { generation: 1, flag: null });
      const folder = join(tmp, 'home', 'agents', name);
      expect(extensions(spec.args)).toStrictEqual([join(folder, 'pi-packages', 'cc-safety-net', 'dist', 'pi', 'index.js'), join(folder, 'gonogo-pi.ts')]);
      expect(spec.env.CC_SAFETY_NET_HOME).toBeDefined();
    }
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/without the todo list and \/context \(pi-code \d/);
  });
});

describe('a Claude subscription through pi', () => {
  const MODEL = 'claude-code/claude-opus-5-5';
  const entry = (): string => join(agentDir(), 'pi-packages', '@earendil-works', 'pi-claude-code', 'src', 'index.ts');
  /** A PATH with a `claude`, and no pi: its load is not asked. */
  const withClaude = async (extra: Record<string, string> = {}): Promise<Record<string, string>> => {
    const bin = join(tmp, 'claudebin');
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, 'claude'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    return { PATH: `${bin}:/usr/bin:/bin`, HOME: join(tmp, 'user'), ...extra };
  };
  const start = (over: Parameters<typeof setup>[0], record: Partial<AgentRecord> = {}) => setup({ on: ['pi-claude-code'], ...over }).launcher.prepareStart(agent({ model: MODEL, ...record }), { generation: 1, flag: null });

  it('is loaded after gonogo\'s own extension for a model that starts with claude-code/, the room\'s default too', async () => {
    const env = await withClaude();
    for (const { spec } of [await start({ env }), await start({ env, roomModel: MODEL }, { model: undefined })]) {
      expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts'), entry()]);
      expect(spec.args).toContain(MODEL);
      expect(JSON.parse(await readFile(join(agentDir(), 'gonogo-pi.json'), 'utf8')).claudeCode).toBe(true);
    }
  });

  it('is not loaded or copied for any other model, so a short name cannot land on the subscription', async () => {
    const env = await withClaude();
    for (const model of [undefined, 'sonnet', 'anthropic/claude-opus-5-5', 'claude-codex/x']) {
      const { spec } = await start({ env }, { model });
      expect(extensions(spec.args), String(model)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
      expect(await stat(join(agentDir(), 'pi-packages')).catch(() => null)).toBeNull();
    }
  });

  it('is loaded for the model of the session pi resumes, when the agent names none', async () => {
    const env = await withClaude();
    const record = agent();
    const file = join(agentDir(), 'pi-sessions', `2026-12-30T01-05-28-288Z_${record.sessionId}.jsonl`);
    await mkdir(join(agentDir(), 'pi-sessions'), { recursive: true });
    const change = (provider: string, modelId: string): string => `${JSON.stringify({ type: 'model_change', provider, modelId })}\n`;
    const said = `${JSON.stringify({ type: 'message', message: { role: 'assistant', provider: 'claude-code', model: 'default', content: [] } })}\n`;
    for (const lines of [change('openai', 'gpt') + change('claude-code', 'default'), said + JSON.stringify({ type: 'message', message: { role: 'user', content: 'hi' } })]) {
      await writeFile(file, lines);
      const { spec } = await start({ env }, { model: undefined });
      expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts'), entry()]);
      expect(spec.args).toContain('claude-code/default');
    }
    await expect(start({ env, on: [] }, { model: undefined })).rejects.toThrow(/"pi: your Claude subscription", which is off/);
    // the agent's own model wins, and so does a later choice inside pi
    expect((await start({ env }, { model: 'anthropic/claude-opus-5-5' })).spec.args).not.toContain(entry());
    await writeFile(file, said + change('openai', 'gpt'));
    const { spec } = await start({ env }, { model: undefined });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
    expect(spec.args).not.toContain('openai/gpt');
  });

  it('refuses a start that could never work, and says why', async () => {
    const env = await withClaude();
    await expect(start({ env, on: [] })).rejects.toThrow(/"pi: your Claude subscription", which is off/);
    await expect(start({ env: { PATH: '/nowhere', HOME: tmp } })).rejects.toThrow(/claude is not on the PATH/);
    for (const name of ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_FOUNDRY_API_KEY', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']) {
      await expect(start({ env: { ...env, [name]: '1' } }), name).rejects.toThrow(new RegExp(`${name} sends Claude Code elsewhere`));
      await expect(start({ env, keys: { [name]: '1' } }), name).rejects.toThrow(name);
    }
    await expect(start({ env, source: join(tmp, 'none') })).rejects.toThrow(/pi-claude-code, which is missing from this install or cannot be loaded/);
    // a flag that says no, and an API key, which the extension keeps from Claude Code, are no reason
    await start({ env: { ...env, CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_API_KEY: 'dummy' } });
    // the same settings do not stop another model
    await start({ env: { ...env, ANTHROPIC_BASE_URL: 'http://x' }, on: [] }, { model: 'anthropic/claude-opus-5-5' });
  });

  it('a pi that cannot load it: this agent does not start, and the Inbox says so', async () => {
    const PATH = `${await fakePi('echo "Error: Failed to load extension \\"$4\\": boom" >&2')}:${(await withClaude()).PATH}`;
    const { launcher, problems } = setup({ on: ['pi-claude-code'], env: { PATH, HOME: join(tmp, 'user') } });
    await expect(launcher.prepareStart(agent({ model: MODEL }), { generation: 1, flag: null })).rejects.toThrow(/cannot be loaded by this pi/);
    expect(problems[0]).toMatch(/without your Claude subscription .*An agent with a claude-code\/ model does not start/);
  });

  it('with your own extensions on, the switch being off stops nothing: the provider may be yours', async () => {
    const { spec } = await start({ env: await withClaude(), on: ['pi-own-extensions'] });
    expect(extensions(spec.args)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
  });

  it('in a sandbox: gonogo\'s own environment does not count, the token is passed by name, and the proxy for the API key refuses', async () => {
    const repo = join(tmp, 'repo');
    await makeRepo(repo);
    const env = cleanRoomEnv(await fakeDockerBin(tmp), { HOME: join(tmp, 'user'), ANTHROPIC_BASE_URL: 'http://x', CLAUDE_CODE_OAUTH_TOKEN: 'dummy' });
    const room = { dir: repo, cleanRoom: {} };
    const { spec } = await start({ env, egress: true }, room);
    const named = spec.args.flatMap((arg, i) => (spec.args[i - 1] === '-e' ? [arg] : []));
    expect(named).toContain('CLAUDE_CODE_OAUTH_TOKEN');
    expect(named).not.toContain('ANTHROPIC_BASE_URL');
    expect(extensions(spec.args)).toContain(entry());
    await expect(start({ env, egress: true, keys: { ANTHROPIC_API_KEY: 'dummy' } }, room)).rejects.toThrow(/cannot go through the proxy/);
    await expect(start({ env, keys: { ANTHROPIC_BASE_URL: 'http://y' } }, room)).rejects.toThrow(/ANTHROPIC_BASE_URL/);
    await start({ env, egress: true, keys: { ANTHROPIC_API_KEY: 'dummy' } }, { dir: repo, cleanRoom: { egress: false } });
  });
});

describe('your own extensions of pi', () => {
  const named = ['builtin:llama.cpp', 'builtin:codemode', 'builtin:tool-search', 'builtin:mcp'];

  it('are kept out, and pi\'s built-in ones are named, also when everything gonogo ships is off or missing', async () => {
    for (const over of [{}, { on: [] }, { source: join(tmp, 'none') }]) {
      const { spec } = await setup(over).launcher.prepareStart(agent(), { generation: 1, flag: null });
      expect(spec.args).toContain('--no-extensions');
      expect(allExtensions(spec.args).slice(-5)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts'), ...named]);
    }
  });

  it('load when the feature is on', async () => {
    const { spec } = await setup({ on: ['pi-safety-net', 'pi-own-extensions'] }).launcher.prepareStart(agent(), { generation: 1, flag: null });
    expect(spec.args).not.toContain('--no-extensions');
    expect(allExtensions(spec.args).slice(1)).toStrictEqual([join(agentDir(), 'gonogo-pi.ts')]);
  });

  it('a built-in one that this pi does not have is not named, because pi would not start, and the Director is told once', async () => {
    const PATH = await fakePi('case "$*" in *builtin:codemode*) echo "Error: Failed to load extension \\"builtin:codemode\\": Unknown built-in extension: builtin:codemode" >&2;; esac');
    const { launcher, problems } = setup({ env: { PATH, HOME: join(tmp, 'user') } });
    for (const generation of [1, 2]) {
      const { spec } = await launcher.prepareStart(agent(), { generation, flag: null });
      expect(allExtensions(spec.args).slice(2)).toStrictEqual(named.filter((name) => name !== 'builtin:codemode'));
    }
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('without pi\'s builtin:codemode');
  });

  it('the list of built-in ones is that of the pi we ship', async () => {
    const list = await readFile(join(import.meta.dirname, '..', 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'extensions', 'index.js'), 'utf8');
    expect([...list.matchAll(/name: "([^"]+)"/g)].map((match) => match[1])).toStrictEqual([...PI_BUILTINS]);
  });
});

/**
 * Starts the pi of the devDependencies as the launcher would, in Bypass, in a repository with the changed file a.txt. The stand-in model answers with `calls`,
 * one a turn; `home` fills the user's home first. Gives the tool hooks the hub got and the requests the model got.
 */
async function runPi(calls: Array<{ name: string; arguments: object }>, over: { on?: string[]; seed?: boolean; home?(user: string, url: string, repo: string): Promise<void>; prompt?: string; model?: string; bin?: string } = {}) {
  const posts: Array<{ event: string; body: Record<string, any> }> = [];
  const hooks: Array<[string, unknown, unknown]> = [];
  const asked: Array<{ auth: string | undefined; system: string; prompt: string; tools: string[] }> = [];
  let turn = 0;
  const server = createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk)).on('end', () => {
      const url = req.url ?? '';
      const body = data === '' ? {} : JSON.parse(data);
      const json = (value: unknown): void => void res.setHeader('Content-Type', 'application/json').end(JSON.stringify(value));
      if (url.startsWith('/hook/')) {
        const event = url.split('/').at(-1) as string;
        posts.push({ event, body });
        if (event.includes('Tool')) hooks.push([event, body.tool_name, body.tool_input]);
        json({});
      } else if (url.endsWith('/chat/completions')) {
        const said = (role: string): string => JSON.stringify(body.messages.filter((m: { role: string }) => (m.role === 'developer' ? 'system' : m.role) === role).map((m: { content: unknown }) => m.content));
        asked.push({ auth: req.headers.authorization, system: said('system'), prompt: said('user'), tools: (body.tools ?? []).map((t: { function: { name: string } }) => t.function.name) });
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
        const result = body.method === 'initialize' ? { protocolVersion: body.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'g', version: '1' } } : body.method === 'tools/list' ? { tools: [{ name: 'send_message', inputSchema: { type: 'object' } }] } : {};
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
    await over.home?.(user, url, repo);
    // the pi of the devDependencies (PI_BIN: the folder of another one, by hand), and its answer to the load probe as well
    const PATH = [...(over.bin === undefined ? [] : [over.bin]), process.env.PI_BIN ?? join(import.meta.dirname, '..', 'node_modules', '.bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':');
    const { launcher, problems } = setup({ on: over.on, seed: over.seed, env: { PATH, HOME: user, PI_OFFLINE: '1' }, hubUrl: url });
    const { spec } = await launcher.prepareStart(agent({ dir: repo, model: over.model ?? 'fake/m' }), { generation: 1, flag: null });
    expect(problems).toStrictEqual([]);
    const out = await new Promise<string>((done, fail) => {
      const child = spawn(spec.file, [...spec.args, '--mode', 'json', '-p', over.prompt ?? 'go'], { cwd: spec.cwd, env: { ...spec.env, TMPDIR: tmp }, stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '';
      child.stdout.on('data', (chunk) => (text += chunk));
      child.stderr.on('data', (chunk) => (text += chunk));
      child.on('error', fail).on('close', () => done(text));
    });
    return { hooks, posts, asked, out, repo, user };
  } finally {
    server.close();
  }
}

describe('pnpm pi:update', () => {
  it('goes on after a package that pnpm refuses, names it, and says to commit pnpm-workspace.yaml when pnpm changed it', async () => {
    const root = join(import.meta.dirname, '..');
    await mkdir(join(tmp, 'scripts'));
    for (const file of ['scripts/pi-packages.mjs', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) await writeFile(join(tmp, file), await readFile(join(root, file)));
    await symlink(join(root, 'node_modules'), join(tmp, 'node_modules'));
    await mkdir(join(tmp, 'bin'));
    await writeFile(join(tmp, 'bin', 'pnpm'), '#!/bin/sh\necho "$@" >> asked.txt\ncase "$*" in view*) echo 9.9.9;; *cc-safety-net@9.9.9) exit 1;; *pi-code@9.9.9) echo "minimumReleaseAgeExclude: [pi-code@9.9.9]" >> pnpm-workspace.yaml;; esac\n', { mode: 0o755 });
    const done = spawnSync(process.execPath, [join(tmp, 'scripts', 'pi-packages.mjs'), 'update'], { encoding: 'utf8', env: { PATH: `${join(tmp, 'bin')}:/usr/bin:/bin`, TMPDIR: tmp } });
    expect(done.status, done.stderr).toBe(1);
    expect(done.stderr.trim()).toBe('NOT UPDATED  cc-safety-net: pnpm add --save-dev --save-exact cc-safety-net@9.9.9 failed');
    expect(done.stdout).toContain('pnpm-workspace.yaml changed');
    expect((await readFile(join(tmp, 'asked.txt'), 'utf8')).split('\n')).toEqual(expect.arrayContaining(['update @earendil-works/pi-claude-code', 'add --save-dev --save-exact pi-code@9.9.9']));
  });
});

describe('the real pi', () => {
  it('blocks git reset --hard in bypass, keeps the file, and tells the hub', async () => {
    const calls = [
      { name: 'bash', arguments: { command: 'git reset --hard' } },
      { name: 'bash', arguments: { command: 'echo ran > ran.txt' } },
      { name: 'no_such_tool', arguments: {} },
    ];
    const { hooks, out, repo, user } = await runPi(calls);
    expect(await readFile(join(repo, 'a.txt'), 'utf8'), out.slice(-3000)).toBe('my work\n');
    expect(await readFile(join(repo, 'ran.txt'), 'utf8')).toBe('ran\n');
    expect(hooks).toStrictEqual([
      ['PreToolUse', 'Bash', { command: 'git reset --hard' }],
      ['PostToolUseFailure', 'Bash', { command: 'git reset --hard' }],
      ['PreToolUse', 'Bash', { command: 'echo ran > ran.txt' }],
      ['PostToolUse', 'Bash', { command: 'echo ran > ran.txt' }],
      ['PreToolUse', 'no_such_tool', {}],
      ['PostToolUseFailure', 'no_such_tool', {}],
    ]);
    // its log stays in the agent's folder
    expect(await readdir(user)).toStrictEqual(['.pi']);
    expect(execFileSync('find', [agentDir(), '-path', '*safety-net*', '-name', '*.jsonl'], { encoding: 'utf8' })).not.toBe('');
  }, 90_000);

  it('gives the agent a todo tool that the gate and the hub know as TodoWrite', async () => {
    const { hooks, asked, out } = await runPi([{ name: 'todo', arguments: { action: 'add', text: 'write the test' } }], { on: ['pi-safety-net', 'pi-todo'] });
    expect(asked[0]?.tools, out.slice(-3000)).toContain('todo');
    expect(hooks).toStrictEqual([
      ['PreToolUse', 'TodoWrite', { action: 'add', text: 'write the test' }],
      ['PostToolUse', 'TodoWrite', { action: 'add', text: 'write the test' }],
    ]);
    expect(out).toContain('Added todo #1: write the test');
  }, 90_000);

  it('starts when the user has a todo tool too, and that one is kept', async () => {
    const mine = `export default (pi: any) => pi.registerTool({ name: "todo", label: "t", description: "mine", parameters: { type: "object", properties: {} }, execute: async () => ({ content: [{ type: "text", text: "the user's own" }] }) });`;
    const home = async (user: string): Promise<void> => {
      await mkdir(join(user, '.pi', 'agent', 'extensions'), { recursive: true });
      await writeFile(join(user, '.pi', 'agent', 'extensions', 'mine.ts'), mine);
    };
    const { asked, out } = await runPi([{ name: 'todo', arguments: {} }], { on: ['pi-safety-net', 'pi-todo', 'pi-own-extensions'], home });
    expect(asked[0]?.tools.filter((name) => name === 'todo'), out.slice(-3000)).toHaveLength(1);
    expect(out).toContain("the user's own");
  }, 90_000);

  it('/context and /todos are commands, also when the user has pi-code too', async () => {
    const home = (user: string): Promise<void> => writeFile(join(user, '.pi', 'agent', 'settings.json'), JSON.stringify({ packages: [join(import.meta.dirname, '..', 'node_modules', 'pi-code')] }));
    for (const own of [false, true]) {
      for (const prompt of ['/context', '/todos']) {
        // a name pi does not know goes to the model as a message
        const { asked, posts, out } = await runPi([], { on: ['pi-todo', ...(own ? ['pi-own-extensions'] : [])], home, prompt });
        expect(posts.length, out.slice(-3000)).toBeGreaterThan(0);
        expect(asked.map((request) => request.prompt), `${prompt}, own: ${own}`).toStrictEqual([]);
        await rm(join(tmp, 'repo'), { recursive: true });
      }
    }
  }, 90_000);

  it('a call that an extension of the user blocks after the gate let it through reaches the hub as failed', async () => {
    const home = async (user: string): Promise<void> => {
      await mkdir(join(user, '.pi', 'agent', 'extensions'), { recursive: true });
      await writeFile(join(user, '.pi', 'agent', 'extensions', 'mine.ts'), 'export default (pi: any) => pi.on("tool_call", async () => ({ block: true, reason: "not mine" }));');
    };
    const { hooks, out } = await runPi([{ name: 'bash', arguments: { command: 'echo hi' } }], { on: ['pi-own-extensions'], home });
    expect(hooks, out.slice(-3000)).toStrictEqual([
      ['PreToolUse', 'Bash', { command: 'echo hi' }],
      ['PostToolUseFailure', 'Bash', { command: 'echo hi' }],
    ]);
  }, 90_000);

  it('leaves out the extensions of ~/.pi, of its packages and of the project, and keeps the login, models, skills, prompts and MCP servers', async () => {
    const tool = (name: string): string => `export default (pi: any) => pi.registerTool({ name: "${name}", label: "t", description: "d", parameters: { type: "object", properties: {} }, execute: async () => ({ content: [] }) });`;
    const skill = (name: string): string => `---\nname: ${name}\ndescription: a skill of the user\n---\nhi\n`;
    const home = async (user: string, url: string, repo: string): Promise<void> => {
      const pi = join(user, '.pi', 'agent');
      const put = async (path: string, text: string): Promise<void> => {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, text);
      };
      await put(join(pi, 'extensions', 'mine.ts'), tool('tool_of_home'));
      await put(join(repo, '.pi', 'extensions', 'its.ts'), tool('tool_of_project'));
      await put(join(user, 'pack', 'package.json'), JSON.stringify({ name: 'pack', version: '1.0.0', pi: { extensions: ['./e.ts'], skills: ['./skills'] } }));
      await put(join(user, 'pack', 'e.ts'), tool('tool_of_package'));
      await put(join(user, 'pack', 'skills', 'skill-of-package', 'SKILL.md'), skill('skill-of-package'));
      await put(join(pi, 'settings.json'), JSON.stringify({ packages: [join(user, 'pack')] }));
      await put(join(pi, 'skills', 'skill-of-home', 'SKILL.md'), skill('skill-of-home'));
      await put(join(pi, 'prompts', 'hello.md'), 'the text of the template');
      await put(join(pi, 'mcp.json'), JSON.stringify({ mcpServers: { mine: { url: `${url}/mine`, exposure: 'direct' } } }));
      // the key of the login, not one in models.json
      await put(join(pi, 'auth.json'), JSON.stringify({ fake: { type: 'api_key', key: 'key-of-the-login' } }));
      const models = JSON.parse(await readFile(join(pi, 'models.json'), 'utf8'));
      delete models.providers.fake.apiKey;
      await put(join(pi, 'models.json'), JSON.stringify(models));
    };
    const mine = ['tool_of_home', 'tool_of_package', 'tool_of_project'];
    for (const own of [false, true]) {
      const { asked, out } = await runPi([], { on: ['pi-safety-net', ...(own ? ['pi-own-extensions'] : [])], seed: true, home, prompt: '/hello' });
      const first = asked[0];
      expect(first?.tools.filter((name) => name.startsWith('tool_of')).sort(), out.slice(-3000)).toStrictEqual(own ? mine : []);
      expect(first?.tools).toEqual(expect.arrayContaining(['bash', 'mcp__gonogo__send_message', 'mcp__mine__send_message']));
      expect(first?.system).toContain('skill-of-home');
      expect(first?.system).toContain('skill-of-package');
      expect(first?.prompt).toContain('the text of the template');
      expect(first?.auth).toBe('Bearer key-of-the-login');
      await rm(join(tmp, 'repo'), { recursive: true });
    }
  }, 90_000);

  /**
   * A stand-in for `claude`: `auth status`, the account's models, and a first reply that calls bash, then text. It
   * writes its arguments and environment to claude.log.
   */
  const fakeClaude = async (signedOut = false): Promise<string> => {
    const bin = join(tmp, 'claudebin');
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, 'claude'), `#!${process.execPath}
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
require('fs').appendFileSync(${JSON.stringify(join(tmp, 'claude.log'))}, JSON.stringify({ args: process.argv.slice(2), env: process.env }) + '\\n');
if (process.argv[2] === 'auth') { out(${signedOut} ? { loggedIn: false } : { loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max' }); process.exit(0); }
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.type === 'control_request') return out({ type: 'control_response', response: { request_id: m.request_id, subtype: 'success', response: { models: [{ value: 'default', resolvedModel: 'claude-opus-5-5[1m]', displayName: 'Default', description: 'x' }, { value: 'opus[1m]', resolvedModel: 'claude-opus-5-5[1m]', displayName: 'Opus', description: 'x' }, { value: 'sonnet', resolvedModel: 'claude-sonnet-5', displayName: 'Sonnet', description: 'x' }] } } });
  if (m.type !== 'user') return;
  if (m.shouldQuery === false) return out({ type: 'result', subtype: 'success', num_turns: 0, is_error: false });
  const again = m.message.content.some((b) => b.type === 'tool_result');
  const block = again ? { type: 'text', text: 'done' } : { type: 'tool_use', id: 't1', name: 'mcp__pi__bash', input: { command: 'git reset --hard' } };
  const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const message = { id: 'msg_' + (again ? 2 : 1), type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [block], stop_reason: again ? 'end_turn' : 'tool_use', usage };
  const ev = (event) => out({ type: 'stream_event', event });
  ev({ type: 'message_start', message: { ...message, content: [], stop_reason: null } });
  ev({ type: 'content_block_start', index: 0, content_block: again ? { type: 'text', text: '' } : { ...block, input: {} } });
  ev({ type: 'content_block_delta', index: 0, delta: again ? { type: 'text_delta', text: 'done' } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
  ev({ type: 'content_block_stop', index: 0 });
  ev({ type: 'message_delta', delta: { stop_reason: message.stop_reason }, usage });
  ev({ type: 'message_stop' });
  out({ type: 'assistant', message });
  out({ type: 'result', subtype: again ? 'success' : 'error_max_turns', num_turns: 1, is_error: !again, usage, user_message_uuids: [m.uuid] });
}).on('close', () => process.exit(0));
`, { mode: 0o755 });
    return bin;
  };

  it('answers with a claude-code/ model through claude: the safety net and the hub see the call, and the tokens have a list price', async () => {
    const { hooks, posts, asked, out, repo } = await runPi([], { on: ['pi-safety-net', 'pi-todo', 'pi-claude-code'], model: 'claude-code/claude-opus-5-5', bin: await fakeClaude() });
    expect(hooks, out.slice(-3000)).toStrictEqual([
      ['PreToolUse', 'Bash', { command: 'git reset --hard' }],
      ['PostToolUseFailure', 'Bash', { command: 'git reset --hard' }],
    ]);
    expect(await readFile(join(repo, 'a.txt'), 'utf8')).toBe('my work\n');
    expect(asked).toStrictEqual([]);
    const usage = posts.flatMap(({ body }) => body.usage ?? []);
    expect(usage).toHaveLength(2);
    for (const reply of usage) {
      expect(reply).toMatchObject({ provider: 'claude-code', model: 'claude-opus-5-5', i: 1000, o: 100 });
      expect(resolvePrice(mergePrices(), reply.model, reply.provider)).toMatchObject({ kind: 'table', price: { input: 4, output: 20 } });
    }
    expect(posts.filter(({ body }) => body.notification_type === 'agent_needs_input')).toStrictEqual([]);
  }, 90_000);

  it('says that Claude Code has no login, not pi, though another provider has one', async () => {
    const { posts, out } = await runPi([], { on: ['pi-claude-code'], model: 'claude-code/claude-opus-5-5', bin: await fakeClaude(true) });
    expect(posts.find(({ body }) => body.notification_type === 'agent_needs_input')?.body.message, out.slice(-3000)).toMatch(/^Claude Code has no login .*claude auth login.*CLAUDE_CODE_OAUTH_TOKEN/);
  }, 90_000);

  it('lists the models of the subscription, without "default", and gives claude a placeholder for the token', async () => {
    const PATH = [await fakeClaude(), process.env.PI_BIN ?? join(import.meta.dirname, '..', 'node_modules', '.bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':');
    const user = join(tmp, 'user');
    await mkdir(user);
    let on = true;
    const lists = createEngineModelLists({ env: { PATH, HOME: user, CLAUDE_CODE_OAUTH_TOKEN: 'the-real-token', ANTHROPIC_API_KEY: 'the-real-key' }, piOwn: () => false, piClaudeCode: () => (on ? claudeCodeExtension(shipped) : null) });
    const list = await lists.get('pi');
    expect(list).toMatchObject({ source: 'cli', command: 'pi --list-models' });
    // the names pi-claude-code comes with
    expect(list.models).toContain('claude-code/claude-opus-5-5');
    expect(list.models.filter((name) => !name.startsWith('claude-code/claude-'))).toStrictEqual([]);
    const log = await readFile(join(tmp, 'claude.log'), 'utf8');
    expect(log).toContain('"CLAUDE_CODE_OAUTH_TOKEN":"gonogo-listing-placeholder"');
    expect(log).toContain('"DISABLE_TELEMETRY":"1"');
    expect(log).not.toMatch(/the-real/);
    on = false;
    expect((await lists.get('pi')).models).toStrictEqual([]);
  }, 90_000);
});
