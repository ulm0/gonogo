/**
 * Engine Bay (docs/engine-bay-spec.md): the start of each other agent CLI, the Gemini hook shim against a local server,
 * and the PATH check of the hire form. No agent CLI runs here.
 */
import { spawn } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modeFor, PERMISSION_MODES, PROVIDER_INFO, PROVIDERS } from '../src/shared/protocol.js';
import type { AgentRecord, Launcher, PermissionMode, Provider } from '../src/shared/protocol.js';
import { buildRoleText, createLauncher } from '../src/server/launcher.js';
import { AGY_HOOK_SHIM, buildAgyHooks, buildGeminiSettings, GEMINI_HOOKS, GEMINI_SETTINGS_FILE, HOOK_SHIM, installedProviders, shellQuote } from '../src/server/providers.js';

const SID = '0b2f5c1e-6d3a-4f7e-9a1b-2c3d4e5f6a7b';
const HUB = 'http://127.0.0.1:7777';
const START = { generation: 1, flag: null } as const;

let tmp: string;
let home: string;
let work: string;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'gonogo-providers-'));
  home = join(tmp, 'home');
  work = join(tmp, 'work');
  await mkdir(work, { recursive: true });
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const launcher = (seed = false): Launcher =>
  createLauncher({ homeDir: home, hubUrl: () => HUB, seed, env: { PATH: '/usr/bin:/bin', HOME: join(tmp, 'user') }, coauthor: () => ({ enabled: false, prFooter: false }) });
const agent = (provider: Provider, over: Partial<AgentRecord> = {}): AgentRecord => ({
  name: 'ana',
  role: 'Reviews pull requests.',
  dir: work,
  mode: 'default',
  sessionId: SID,
  desk: 1,
  boss: false,
  createdAt: 1,
  provider,
  ...over,
});
const agentDir = (): string => join(home, 'agents', 'ana');
const roleText = (): string => buildRoleText('ana', 'Reviews pull requests.', join(agentDir(), 'memory.md'));

describe('prepareStart for another agent CLI', () => {
  it('the PR footer is Claude Code\'s setting: with it on in the room, another engine\'s files carry no attribution', async () => {
    const on = createLauncher({ homeDir: home, hubUrl: () => HUB, seed: false, env: { PATH: '/usr/bin:/bin', HOME: join(tmp, 'user') }, coauthor: () => ({ enabled: false, prFooter: true }) });
    await on.prepareStart(agent('gemini'), START);
    for (const file of await readdir(agentDir())) {
      const text = await readFile(join(agentDir(), file), 'utf8').catch(() => '');
      expect(text, file).not.toContain('attribution');
      expect(text, file).not.toContain('gonogo.ulm0.com');
    }
  });

  it('gemini: its own settings file through GEMINI_CLI_SYSTEM_SETTINGS_PATH, hooks to the hub, the role as the first prompt', async () => {
    const l = launcher();
    const prepared = await l.prepareStart(agent('gemini'), START);
    const { spec } = prepared;
    expect(spec.file).toBe('gemini');
    expect(spec.args).toStrictEqual(['--approval-mode', 'default', '--prompt-interactive', roleText()]);
    expect(spec.cwd).toBe(work);
    const settingsPath = join(agentDir(), GEMINI_SETTINGS_FILE);
    expect(spec.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH).toBe(settingsPath);
    expect(spec.env.GONOGO_TOKEN).toBe(prepared.token);
    expect(spec.env.IS_DEMO).toBeUndefined();
    expect(l.resolveToken(prepared.token)).toEqual({ agent: 'ana', generation: 1 });
    expect((await stat(settingsPath)).mode & 0o777).toBe(0o600);
    const settings = JSON.parse(await readFile(settingsPath, 'utf8')) as {
      mcpServers: Record<string, { httpUrl: string; headers: Record<string, string>; trust: boolean }>;
      hooks: Record<string, Array<{ hooks: Array<{ type: string; command: string; timeout: number }> }>>;
    };
    expect(settings.mcpServers.gonogo).toStrictEqual({ httpUrl: `${HUB}/mcp`, headers: { Authorization: 'Bearer ${GONOGO_TOKEN}' }, trust: true });
    expect(Object.keys(settings.hooks)).toStrictEqual(Object.keys(GEMINI_HOOKS));
    const stop = settings.hooks.AfterAgent[0].hooks[0];
    expect(stop.type).toBe('command');
    expect(stop.command).toContain(shellQuote(`${HUB}/hook/ana/Stop`));
    expect(stop.command).toContain(shellQuote(join(agentDir(), 'token')));
    // Nothing goes into the owner's project or their home.
    expect(await readdir(work)).toStrictEqual([]);
    expect((await readdir(agentDir())).sort()).toStrictEqual([GEMINI_SETTINGS_FILE, 'memory.md', 'token']);
  });

  it('gemini: the permission modes map onto its approval modes, and seed mode trusts the folder for the run only', async () => {
    const l = launcher(true);
    expect((await l.prepareStart(agent('gemini', { mode: 'acceptEdits' }), START)).spec.args.slice(0, 2)).toStrictEqual(['--approval-mode', 'auto_edit']);
    const bypass = await l.prepareStart(agent('gemini', { mode: 'bypassPermissions' }), START);
    expect(bypass.spec.args.slice(0, 3)).toStrictEqual(['--approval-mode', 'yolo', '--skip-trust']);
    expect(bypass.spec.env.IS_DEMO).toBeUndefined();
  });

  it('codex: the gonogo server through -c overrides for this run, the mode as its flags, the role as the prompt', async () => {
    const { spec } = await launcher().prepareStart(agent('codex', { mode: 'bypassPermissions' }), START);
    expect(spec.file).toBe('codex');
    expect(spec.args).toStrictEqual([
      '-c',
      `mcp_servers.gonogo.url="${HUB}/mcp"`,
      '-c',
      'mcp_servers.gonogo.bearer_token_env_var="GONOGO_TOKEN"',
      '--dangerously-bypass-approvals-and-sandbox',
      roleText(),
    ]);
    expect(spec.env.CODEX_HOME).toBeUndefined();
  });

  it('opencode gets a data folder of its own in the agent folder (its database and sessions), with the owner\'s logins linked in; a session id recorded before that folder had a database is not resumed', async () => {
    const owner = join(home, 'owner-data');
    await mkdir(join(owner, 'opencode'), { recursive: true });
    await writeFile(join(owner, 'opencode', 'auth.json'), '{"x":1}');
    await writeFile(join(owner, 'opencode', 'opencode.db'), 'the owner database, never shared');
    const l = createLauncher({ homeDir: home, hubUrl: () => HUB, seed: false, env: { PATH: '/usr/bin:/bin', HOME: join(tmp, 'user'), XDG_DATA_HOME: owner }, coauthor: () => ({ enabled: false, prFooter: false }) });
    const recorded = agent('opencode', { engineSession: { for: SID, id: 'ses_old' } });
    const first = await l.prepareStart(recorded, START);
    expect(first.spec.env.XDG_DATA_HOME).toBe(join(agentDir(), 'opencode-data'));
    expect(first.spec.args).toStrictEqual(['--standalone']); // ses_old lived in the shared database
    expect(await readFile(join(agentDir(), 'opencode-data', 'opencode', 'auth.json'), 'utf8')).toBe('{"x":1}');
    expect((await lstat(join(agentDir(), 'opencode-data', 'opencode', 'auth.json'))).isSymbolicLink()).toBe(true);
    expect(await readdir(join(agentDir(), 'opencode-data', 'opencode'))).toStrictEqual(['auth.json']);
    // once the agent has a database of its own, the recorded session resumes
    await writeFile(join(agentDir(), 'opencode-data', 'opencode', 'opencode.db'), 'its own');
    expect((await l.prepareStart(recorded, START)).spec.args).toStrictEqual(['--standalone', '--session', 'ses_old']);
  });

  it('opencode, kimi and copilot: a config file in the agent folder; kimi and copilot carry the token, mode 0600', async () => {
    const l = launcher();
    const open = await l.prepareStart(agent('opencode'), START);
    expect(open.spec.env.OPENCODE_CONFIG).toBe(join(agentDir(), 'opencode.json'));
    expect(open.spec.env.GONOGO_OPENCODE_CONFIG).toBe(join(agentDir(), 'gonogo-opencode.json'));
    // the role is an instructions file, so a resumed session does not get it again as a prompt
    expect(open.spec.args).toStrictEqual(['--standalone']);
    expect(await readFile(join(agentDir(), 'opencode-role.md'), 'utf8')).toContain(roleText());
    const config = JSON.parse(await readFile(join(agentDir(), 'opencode.json'), 'utf8'));
    expect(config).toMatchObject({
      plugin: [join(agentDir(), 'gonogo-opencode')],
      instructions: [join(agentDir(), 'opencode-role.md')],
      mcp: { gonogo: { type: 'remote', url: `${HUB}/mcp`, headers: { Authorization: 'Bearer {env:GONOGO_TOKEN}' }, enabled: true } },
    });
    // every tool asks, so that the plugin's gate answers each call
    expect(config.permission['*']).toBe('ask');
    expect(config.permission.bash).toBe('ask');
    const settings = JSON.parse(await readFile(join(agentDir(), 'gonogo-opencode.json'), 'utf8'));
    expect(settings).toMatchObject({ hookUrl: `${HUB}/hook/ana/`, servers: ['gonogo'], policy: { mode: 'default', cwd: work } });
    // resumed: the session opencode reported for this sessionId
    await mkdir(join(agentDir(), 'opencode-data', 'opencode'), { recursive: true });
    await writeFile(join(agentDir(), 'opencode-data', 'opencode', 'opencode.db'), 'its own');
    const again = await l.prepareStart(agent('opencode', { engineSession: { for: SID, id: 'ses_abc' } }), START);
    expect(again.spec.args).toStrictEqual(['--standalone', '--session', 'ses_abc']);
    const stale = await l.prepareStart(agent('opencode', { engineSession: { for: 'another', id: 'ses_abc' } }), START);
    expect(stale.spec.args).toStrictEqual(['--standalone']);
    const kimi = await l.prepareStart(agent('kimi'), START);
    expect(kimi.spec.args).toStrictEqual(['--mcp-config-file', join(agentDir(), 'kimi-mcp.json')]);
    const kimiFile = join(agentDir(), 'kimi-mcp.json');
    expect(JSON.parse(await readFile(kimiFile, 'utf8'))).toStrictEqual({
      mcpServers: { gonogo: { type: 'http', url: `${HUB}/mcp`, headers: { Authorization: `Bearer ${kimi.token}` } } },
    });
    expect((await stat(kimiFile)).mode & 0o777).toBe(0o600);
    const copilot = await l.prepareStart(agent('copilot'), START);
    expect(copilot.spec.args).toStrictEqual(['--additional-mcp-config', `@${join(agentDir(), 'copilot-mcp.json')}`]);
    expect(JSON.parse(await readFile(join(agentDir(), 'copilot-mcp.json'), 'utf8')).mcpServers.gonogo.tools).toStrictEqual(['*']);
  });

  it('Payload: gemini and kimi get the servers beside gonogo in their own file; gemini trusts only the gonogo tools; no skills are written', async () => {
    const l = launcher();
    const servers = { files: { command: 'npx', args: ['-y', 'x'], env: { ROOT: '/work' } }, remote: { type: 'http' as const, url: 'https://example.test/mcp', headers: { Authorization: 'Bearer abc' } } };
    await l.prepareStart(agent('gemini', { payload: { mcpServers: servers } }), START);
    const gemini = JSON.parse(await readFile(join(agentDir(), GEMINI_SETTINGS_FILE), 'utf8')) as { mcpServers: Record<string, { trust?: boolean }> };
    expect(Object.keys(gemini.mcpServers)).toEqual(['files', 'remote', 'gonogo']);
    expect(gemini.mcpServers.files).toEqual(servers.files);
    expect(gemini.mcpServers.remote).toEqual(servers.remote);
    expect(gemini.mcpServers.gonogo.trust).toBe(true);
    expect(gemini.mcpServers.files).not.toHaveProperty('trust');
    const kimi = await l.prepareStart(agent('kimi', { payload: { mcpServers: servers } }), START);
    const file = JSON.parse(await readFile(join(agentDir(), 'kimi-mcp.json'), 'utf8')) as { mcpServers: Record<string, unknown> };
    expect(Object.keys(file.mcpServers)).toEqual(['files', 'remote', 'gonogo']);
    expect(file.mcpServers.files).toEqual(servers.files);
    expect(kimi.spec.args).toStrictEqual(['--mcp-config-file', join(agentDir(), 'kimi-mcp.json')]);
    expect((await readdir(agentDir())).filter((name) => name.includes('plugin'))).toEqual([]);
  });

  it('pi gets gonogo\'s extension, its own session and the role with the preamble; the screen-only CLIs are started by name alone', async () => {
    const l = launcher();
    const pi = (await l.prepareStart(agent('pi'), START)).spec;
    expect(pi.file).toBe('pi');
    expect(pi.args.slice(0, 6)).toStrictEqual(['--extension', join(agentDir(), 'gonogo-pi.ts'), '--session-dir', join(agentDir(), 'pi-sessions'), '--session-id', agent('pi').sessionId]);
    expect(pi.args[6]).toBe('--append-system-prompt');
    expect(pi.args[7]).toContain('Reviews pull requests.');
    expect(pi.args[7]).toContain('send_message');
    expect(pi.env.GONOGO_PI_CONFIG).toBe(join(agentDir(), 'gonogo-pi.json'));
    for (const provider of ['qwen', 'grok', 'crush'] as const) {
      expect((await l.prepareStart(agent(provider), START)).spec).toMatchObject({ file: provider, args: [] });
    }
    expect((await l.prepareStart(agent('cursor'), START)).spec).toMatchObject({ file: 'cursor-agent', args: [] });
  });
});

describe('the Gemini hook shim', () => {
  const runShim = (url: string, tokenFile: string, input: string): Promise<string> =>
    new Promise((done, fail) => {
      const child = spawn(process.execPath, ['-e', HOOK_SHIM, url, tokenFile], { stdio: ['pipe', 'pipe', 'inherit'] });
      let out = '';
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
      child.on('error', fail);
      child.on('close', () => done(out));
      child.stdin.end(input);
    });

  it('forwards the fields the hub reads with the token from the file and prints the answer', async () => {
    const seen: Array<{ url: string | undefined; auth: string | undefined; body: unknown }> = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"decision":"block","reason":"gonogo: 1 new message from user. Call read_messages."}');
      });
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    try {
      const { port } = server.address() as AddressInfo;
      const tokenFile = join(tmp, 'token');
      await writeFile(tokenFile, 'abc123\n');
      const input = JSON.stringify({ hook_event_name: 'AfterAgent', prompt: 'p', prompt_response: 'long', transcript_path: '/t.json', session_id: SID });
      const out = await runShim(`http://127.0.0.1:${port}/hook/ana/Stop`, tokenFile, input);
      expect(JSON.parse(out)).toStrictEqual({ decision: 'block', reason: 'gonogo: 1 new message from user. Call read_messages.' });
      expect(seen).toStrictEqual([{ url: '/hook/ana/Stop', auth: 'Bearer abc123', body: { prompt: 'p', last_assistant_message: 'long' } }]);
    } finally {
      server.close();
    }
  });

  it('the command in the settings file runs through a shell as one word per argument, even with a space in the path', async () => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ url: req.url, auth: req.headers.authorization }));
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    try {
      const { port } = server.address() as AddressInfo;
      const tokenFile = join(tmp, 'my dir', 'token');
      await mkdir(join(tmp, 'my dir'));
      await writeFile(tokenFile, 'abc123\n');
      const settings = buildGeminiSettings({ hubUrl: `http://127.0.0.1:${port}`, name: 'ana', tokenFile }) as {
        hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>>;
      };
      const command = settings.hooks.BeforeTool[0].hooks[0].command;
      const out = await new Promise<string>((done, fail) => {
        const child = spawn('/bin/sh', ['-c', command], { stdio: ['pipe', 'pipe', 'inherit'] });
        let text = '';
        child.stdout.on('data', (chunk: Buffer) => (text += chunk.toString()));
        child.on('error', fail);
        child.on('close', () => done(text));
        child.stdin.end('{"tool_name":"ls"}');
      });
      expect(JSON.parse(out)).toStrictEqual({ url: '/hook/ana/PreToolUse', auth: 'Bearer abc123' });
    } finally {
      server.close();
    }
  });

  it('prints {} when the hub cannot be reached, so Gemini goes on', async () => {
    const tokenFile = join(tmp, 'token');
    await writeFile(tokenFile, 'abc123\n');
    expect(await runShim('http://127.0.0.1:9/hook/ana/Stop', tokenFile, '{}')).toBe('{}');
  });

  it('shellQuote keeps a path with spaces and quotes as one word', () => {
    expect(shellQuote("/Volumes/My Disk/it's")).toBe(`'/Volumes/My Disk/it'\\''s'`);
  });
});

describe('installedProviders', () => {
  it('lists the CLIs found on PATH as executable files, claude when GONOGO_AGENT_CMD stands in, and custom always', async () => {
    const bin = join(tmp, 'bin');
    await mkdir(join(bin, 'codex'), { recursive: true }); // a directory is not a program
    await writeFile(join(bin, 'gemini'), '#!/bin/sh\n');
    await chmod(join(bin, 'gemini'), 0o755);
    await writeFile(join(bin, 'pi'), ''); // not executable
    expect(installedProviders(bin, false)).toStrictEqual(['gemini', 'custom']);
    expect(installedProviders(`/nowhere:${bin}`, true)).toStrictEqual(['claude', 'gemini', 'custom']);
    expect(installedProviders(undefined, false)).toStrictEqual(['custom']);
  });
});

describe('the Antigravity (agy) hook shim and hooks.json', () => {
  const runShim = (url: string, tokenFile: string, input: string): Promise<string> =>
    new Promise((done, fail) => {
      const child = spawn(process.execPath, ['-e', AGY_HOOK_SHIM, url, tokenFile], { stdio: ['pipe', 'pipe', 'inherit'] });
      let out = '';
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
      child.on('error', fail);
      child.on('close', () => done(out));
      child.stdin.end(input);
    });
  const hub = async (answer: string): Promise<{ port: number; seen: Array<{ url?: string; auth?: string; body: unknown }>; close(): void }> => {
    const seen: Array<{ url?: string; auth?: string; body: unknown }> = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(answer);
      });
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    return { port: (server.address() as AddressInfo).port, seen, close: () => server.close() };
  };

  it('maps camelCase input to the hub fields, and the hub block to agy continue', async () => {
    const h = await hub('{"decision":"block","reason":"gonogo: 1 new message from user. Call read_messages."}');
    try {
      const tokenFile = join(tmp, 'token');
      await writeFile(tokenFile, 'abc123\n');
      const input = JSON.stringify({ conversationId: 'c1', lastUserInput: 'hello', toolCall: { name: 'run_command', args: { cmd: 'ls' } }, fullyIdle: true });
      const out = await runShim(`http://127.0.0.1:${h.port}/hook/ana/Stop`, tokenFile, input);
      expect(JSON.parse(out)).toStrictEqual({ decision: 'continue', reason: 'gonogo: 1 new message from user. Call read_messages.' });
      expect(h.seen).toStrictEqual([{ url: '/hook/ana/Stop', auth: 'Bearer abc123', body: { prompt: 'hello', tool_name: 'run_command', tool_input: { cmd: 'ls' } } }]);
    } finally {
      h.close();
    }
  });

  it('sends a PostToolUse with an error to PostToolUseFailure, and answers a PreToolUse with a decision', async () => {
    const h = await hub('{}');
    try {
      const tokenFile = join(tmp, 'token');
      await writeFile(tokenFile, 'abc123\n');
      expect(await runShim(`http://127.0.0.1:${h.port}/hook/ana/PostToolUse`, tokenFile, '{"toolCall":{"name":"x"},"error":"boom"}')).toBe('{}');
      expect(await runShim(`http://127.0.0.1:${h.port}/hook/ana/PostToolUse`, tokenFile, '{"toolCall":{"name":"x"}}')).toBe('{}');
      expect(JSON.parse(await runShim(`http://127.0.0.1:${h.port}/hook/ana/PreToolUse`, tokenFile, '{"toolCall":{"name":"x"}}'))).toStrictEqual({ decision: 'allow' });
      expect(h.seen.map((s) => s.url)).toStrictEqual(['/hook/ana/PostToolUseFailure', '/hook/ana/PostToolUse', '/hook/ana/PreToolUse']);
    } finally {
      h.close();
    }
  });

  it('fails open: {} for a Stop, allow for a PreToolUse, when the hub cannot be reached or says nothing', async () => {
    const tokenFile = join(tmp, 'token');
    await writeFile(tokenFile, 'abc123\n');
    expect(await runShim('http://127.0.0.1:9/hook/ana/Stop', tokenFile, '{}')).toBe('{}');
    expect(JSON.parse(await runShim('http://127.0.0.1:9/hook/ana/PreToolUse', tokenFile, '{}'))).toStrictEqual({ decision: 'allow' });
    expect(await runShim('http://127.0.0.1:9/hook/ana/Stop', tokenFile, 'not json')).toBe('{}');
  });

  it('writes hooks.json in agy shape: a matcher wrapper for the tool events, a plain list for the others, timeouts in seconds', () => {
    const hooks = buildAgyHooks({ hubUrl: 'http://127.0.0.1:7777', name: 'ana', tokenFile: '/h/agents/ana/token' }) as Record<string, unknown[]>;
    expect(Object.keys(hooks)).toStrictEqual(['PreInvocation', 'PreToolUse', 'PostToolUse', 'Stop']);
    const wrapped = hooks.PreToolUse[0] as { matcher: string; hooks: Array<{ type: string; command: string; timeout: number }> };
    expect(wrapped.matcher).toBe('*');
    expect(wrapped.hooks[0]).toMatchObject({ type: 'command', timeout: 11 });
    expect(wrapped.hooks[0].command).toContain("'http://127.0.0.1:7777/hook/ana/PreToolUse'");
    const plain = hooks.PreInvocation[0] as { type: string; command: string };
    expect(plain.type).toBe('command');
    expect(plain.command).toContain('/hook/ana/UserPromptSubmit');
  });
});

describe('the permission modes of each engine', () => {
  const looseness = (mode: PermissionMode): number => PERMISSION_MODES.indexOf(mode);
  const rows = PROVIDERS.flatMap((provider) => PERMISSION_MODES.map((mode) => [provider, mode] as const));

  it.each(rows)('%s in %s runs in a mode it has, never a looser one', (provider, mode) => {
    const { modes } = PROVIDER_INFO[provider];
    const runs = modeFor(provider, mode);
    expect(looseness(runs)).toBeLessThanOrEqual(looseness(mode));
    if (modes === null) expect(runs).toBe('default');
    else expect(modes[runs]).toBeDefined();
    if (modes?.[mode] !== undefined) expect(runs).toBe(mode);
  });

  it('only Claude Code and Antigravity have auto; elsewhere it is accept edits', () => {
    expect(PROVIDERS.filter((p) => PROVIDER_INFO[p].modes?.auto !== undefined)).toEqual(['claude', 'antigravity']);
    expect((['pi', 'opencode', 'gemini', 'codex'] as const).map((p) => modeFor(p, 'auto'))).toEqual(['acceptEdits', 'acceptEdits', 'acceptEdits', 'acceptEdits']);
    expect(modeFor(undefined, 'auto')).toBe('auto');
  });

  it.each(rows.filter(([provider, mode]) => provider !== 'custom' && PROVIDER_INFO[provider].modes?.[mode]?.flags !== undefined))('%s in %s is started with the flags the form shows', async (provider, mode) => {
    const flags = PROVIDER_INFO[provider].modes?.[mode]?.flags ?? [];
    const args = (await launcher().prepareStart(agent(provider, { mode }), START)).spec.args;
    expect(args.join('\n')).toContain(flags.join('\n'));
    // codex 0.180.0 does not start with it
    expect(args).not.toContain('--full-auto');
    // with no flag shown, none that sets a mode is passed
    if (flags.length === 0) expect(args.filter((a) => /^--(mode|sandbox|ask-for-approval|dangerously)/.test(a) || a.startsWith('approvals_reviewer'))).toEqual([]);
  });

  it('codex accept edits asks the person, not a reviewer model', async () => {
    const args = (await launcher().prepareStart(agent('codex', { mode: 'acceptEdits' }), START)).spec.args;
    expect(args.slice(4, -1)).toStrictEqual(['--sandbox', 'workspace-write', '--ask-for-approval', 'on-request', '-c', 'approvals_reviewer="user"']);
  });
});

describe('antigravity (agy) start', () => {
  it('passes the mode, the model and the bare role as -i; no hooks, no MCP, no files in the agent folder', async () => {
    const l = launcher();
    const accept = (await l.prepareStart(agent('antigravity', { mode: 'acceptEdits', model: 'some-model' }), START)).spec;
    expect(accept.file).toBe('agy');
    expect(accept.args.slice(0, 4)).toStrictEqual(['--mode', 'accept-edits', '--model', 'some-model']);
    expect(accept.args.slice(-2, -1)).toStrictEqual(['-i']);
    expect(accept.args.at(-1)).not.toContain('read_messages');
    const bypass = (await l.prepareStart(agent('antigravity', { mode: 'bypassPermissions' }), START)).spec;
    expect(bypass.args[0]).toBe('--dangerously-skip-permissions');
    expect(bypass.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH).toBeUndefined();
  });
});
