/**
 * The direct line between the hub and gonogo's extension inside pi (src/server/pilink.ts, piextension.ts), over a real local server and the
 * real hook endpoint: mail as a user message, the answer to one dialog, the panel, the commands and the context of a turn.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HookInput, LogHit, Logger, MessageRecord, Task } from '../src/shared/protocol.js';
import { createHookHandler } from '../src/server/hooks.js';
import { buildPiConfig, PI_EXTENSION_SOURCE } from '../src/server/piextension.js';
import { createPiLinks, piPanel, piRoom } from '../src/server/pilink.js';
import type { PiLinks, PiRoomDeps } from '../src/server/pilink.js';

const quiet = { debug() {}, info() {}, warn() {}, error() {}, child: () => quiet } as unknown as Logger;
const task = (id: string, over: Partial<Task> = {}): Task => ({ id, title: `Title of ${id}`, detail: '', status: 'todo', assignee: 'ana', createdBy: 'user', createdAt: 1, updatedAt: 1, notes: [], ...over });
const message = (id: string, subject: string): MessageRecord => ({ id, from: 'bob', to: 'ana', subject, body: 'the body', status: 'queued' }) as unknown as MessageRecord;

function roomOf(over: Partial<PiRoomDeps> = {}): PiRoomDeps & { finished: unknown[] } {
  const finished: unknown[] = [];
  return {
    finished,
    tasks: () => [],
    board: () => ({ text: '', revision: 0, author: null, updatedAt: null }),
    waiting: () => [],
    finish: async (...args) => {
      finished.push(args);
      return task(args[2], { status: 'done' });
    },
    search: async () => [],
    ...over,
  };
}
const ANA = { agent: 'ana', generation: 1 };

describe('what the panel and the commands say', () => {
  it('the panel has the task in hand and the waiting mail, and nothing when there is neither', () => {
    expect(piPanel(roomOf(), 'ana')).toStrictEqual([]);
    const deps = roomOf({ tasks: () => [task('t1'), task('t2', { status: 'doing' }), task('t3', { status: 'done' }), task('t4', { assignee: 'bob', status: 'doing' })], waiting: () => [message('m1', 'hi')] });
    expect(piPanel(deps, 'ana')).toStrictEqual(['gonogo: t2 [doing] Title of t2 (+1) · 1 message waiting']);
    expect(piPanel(roomOf({ tasks: () => null }), 'ana')).toStrictEqual([]);
  });

  it('no control character of another agent reaches the terminal', async () => {
    const deps = roomOf({ tasks: () => [task('t1', { title: 'a\u001b[2Jb\u202ec' })], waiting: () => [message('m1', 'x\u001b]0;y\u0007')] });
    const all = [...piPanel(deps, 'ana'), (await piRoom(deps, ANA, { command: 'tasks' })).text, (await piRoom(deps, ANA, { command: 'inbox' })).text].join('');
    // eslint-disable-next-line no-control-regex
    expect(all).not.toMatch(/[\u001b\u0007\u202e]/);
  });

  it('/done takes the one task in hand, or the named one of this agent only', async () => {
    const deps = roomOf({ tasks: () => [task('t1', { status: 'doing' }), task('t2'), task('t4', { assignee: 'bob' })] });
    expect((await piRoom(deps, ANA, { command: 'done', args: 'all tests pass' })).text).toBe('Done: t1 Title of t1');
    expect((await piRoom(deps, ANA, { command: 'done', args: 't2 merged' })).text).toBe('Done: t2 Title of t2');
    expect((await piRoom(deps, ANA, { command: 'done', args: 't4' })).text).toBe('t4 is not an open task of this agent.');
    expect(deps.finished).toStrictEqual([['ana', 1, 't1', 'all tests pass'], ['ana', 1, 't2', 'merged']]);
    const none = roomOf({ tasks: () => [task('t1'), task('t2')] });
    expect((await piRoom(none, ANA, { command: 'done' })).text).toBe('Say which task: /done t12. Open: t1, t2');
    const refused = roomOf({ tasks: () => [task('t1')], finish: async () => Promise.reject(new Error('this session has ended')) });
    expect((await piRoom(refused, ANA, { command: 'done', args: 't1' })).text).toBe('t1 was not changed: this session has ended');
  });

  it('/tasks, /inbox and /log answer, also with nothing to show or a feature off', async () => {
    const text = async (deps: PiRoomDeps, command: string, args = ''): Promise<string> => (await piRoom(deps, ANA, { command, args })).text;
    expect(await text(roomOf({ tasks: () => [task('t1'), task('t4', { assignee: null, status: 'doing' })] }), 'tasks')).toBe('t4 [doing] Title of t4  nobody\nt1 [todo] Title of t1  this agent');
    expect(await text(roomOf(), 'tasks')).toBe('No open tasks.');
    expect(await text(roomOf({ tasks: () => null }), 'tasks')).toContain('switched off');
    expect(await text(roomOf({ waiting: () => [message('m1', 'hi'), message('m2', '')] }), 'inbox')).toBe('m1  bob: hi\nm2  bob: the body');
    expect(await text(roomOf({ search: async () => [{ id: 'l1', title: 'A note' } as LogHit] }), 'log', 'note')).toBe('l1  A note');
    expect(await text(roomOf({ search: async () => null }), 'log', 'note')).toContain('switched off');
    expect(await text(roomOf(), 'log')).toContain('/log <words>');
    expect(await text(roomOf(), 'rm')).toBe('gonogo does not know this command.');
  });

  it('the context is empty with no task and no plan, and cuts a long plan', async () => {
    expect((await piRoom(roomOf(), ANA, { command: 'context' })).text).toBe('');
    const { text } = await piRoom(roomOf({ tasks: () => [task('t1')], board: () => ({ text: 'p'.repeat(2000), revision: 7, author: 'flight', updatedAt: 1 }) }), ANA, { command: 'context' });
    expect(text).toContain('- t1 [todo] Title of t1');
    expect(text).toContain('Plan (revision 7):');
    expect(text).toContain('board_read has all of it');
    expect(text.length).toBeLessThan(2000);
  });
});

describe('the extension on the direct line', () => {
  let tmp: string;
  let server: Server;
  let links: PiLinks;
  let deps: PiRoomDeps;
  let hooks: HookInput[];
  let rows: string[];
  const changed: string[] = [];
  const saved = { config: process.env.GONOGO_PI_CONFIG, token: process.env.GONOGO_TOKEN };

  beforeEach(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'gonogo-pi-link-'));
    hooks = [];
    rows = [];
    deps = roomOf();
    links = createPiLinks({ panel: () => rows, changed: (name) => void changed.push(name), log: quiet });
    const handler = createHookHandler({
      hub: { onHook: (input) => (hooks.push(input), {}) },
      resolveToken: (token) => (token === 'tok' ? ANA : token === 'other' ? { agent: 'bob', generation: 1 } : null),
      link: (identity, res) => links.open(identity, res),
      room: (identity, asked) => piRoom(deps, identity, asked),
      log: quiet,
    });
    server = createServer((req, res) => {
      const [, , name, event] = (req.url ?? '').split('/');
      void handler(req, res, name ?? '', event ?? '');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  });
  afterEach(async () => {
    links.close();
    server.closeAllConnections();
    server.close();
    for (const [key, value] of [['GONOGO_PI_CONFIG', saved.config], ['GONOGO_TOKEN', saved.token]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(tmp, { recursive: true, force: true });
  });
  const url = (): string => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** The extension in a fake pi whose dialog waits for its signal or for `press`. */
  async function start(room = true) {
    const { config } = buildPiConfig({ hubUrl: url(), name: 'ana', policy: { mode: 'default', rules: {}, allowed: [], cwd: '/work', home: '/home/me' }, room });
    await writeFile(join(tmp, 'c.json'), JSON.stringify(config));
    await writeFile(join(tmp, 'gonogo-pi.ts'), PI_EXTENSION_SOURCE);
    process.env.GONOGO_PI_CONFIG = join(tmp, 'c.json');
    process.env.GONOGO_TOKEN = 'tok';
    const handlers = new Map<string, (event: unknown, ctx: unknown) => Promise<any>>();
    const commands = new Map<string, { handler(args: string, ctx: unknown): Promise<void> }>();
    const state = { idle: true, sent: [] as string[], widget: undefined as unknown, shown: [] as string[], press: null as ((yes: boolean) => void) | null };
    const ctx = {
      hasUI: true,
      isIdle: () => state.idle,
      ui: {
        setWidget: (_id: string, value: unknown) => (state.widget = value),
        notify: (text: string) => void state.shown.push(text),
        confirm: (_title: string, _text: string, { signal }: { signal: AbortSignal }) =>
          new Promise<boolean>((done) => {
            state.press = done;
            signal.addEventListener('abort', () => done(false));
          }),
      },
    };
    const mod = (await import(join(tmp, 'gonogo-pi.ts'))) as { default(api: unknown): void };
    mod.default({
      on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<any>) => handlers.set(event, handler),
      registerMcpServer: () => undefined,
      registerCommand: (name: string, command: { handler(args: string, ctx: unknown): Promise<void> }) => commands.set(name, command),
      sendUserMessage: (text: string) => void state.sent.push(text),
    });
    const fire = (event: string, payload: unknown = {}) => (handlers.get(event) as (event: unknown, ctx: unknown) => Promise<any>)(payload, ctx);
    await fire('session_start');
    await vi.waitFor(() => expect(links.up('ana', 1)).toBe(true));
    return { state, fire, commands, ctx, bash: (toolCallId: string) => fire('tool_call', { toolCallId, toolName: 'bash', input: { command: 'ls' } }) };
  }
  const asking = (count: number) => vi.waitFor(() => expect(hooks.filter((hook) => hook.event === 'PermissionRequest')).toHaveLength(count));

  it('mail goes in as a user message; while pi works it waits for the end of the run', async () => {
    const pi = await start();
    expect(links.mail('ana', 1, 'gonogo: 1 new message [p1]')).toBe(true);
    await vi.waitFor(() => expect(pi.state.sent).toStrictEqual(['gonogo: 1 new message [p1]']));
    pi.state.idle = false;
    links.mail('ana', 1, 'second');
    links.answer('ana', 1, { call: 'none', go: true });
    await new Promise((done) => setTimeout(done, 50));
    expect(pi.state.sent).toHaveLength(1);
    pi.state.idle = true;
    await pi.fire('agent_settled');
    expect(pi.state.sent).toStrictEqual(['gonogo: 1 new message [p1]', 'second']);
    // another process of the agent, or another agent, has no line
    expect(links.mail('ana', 2, 'x')).toBe(false);
    expect(links.mail('bob', 1, 'x')).toBe(false);
    await pi.fire('session_shutdown');
    await vi.waitFor(() => expect(links.up('ana', 1)).toBe(false));
  });

  it('mail held through a compaction goes in after it, and is dropped with the line', async () => {
    const pi = await start();
    pi.state.idle = false;
    links.mail('ana', 1, 'one');
    await new Promise((done) => setTimeout(done, 50));
    pi.state.idle = true;
    await vi.waitFor(() => expect(pi.state.sent).toStrictEqual(['one']), { timeout: 2000 });
    pi.state.idle = false;
    links.mail('ana', 1, 'two');
    await new Promise((done) => setTimeout(done, 50));
    links.drop('ana', 1);
    await vi.waitFor(() => expect(links.up('ana', 1)).toBe(true), { timeout: 4000 });
    pi.state.idle = true;
    await pi.fire('agent_settled');
    expect(pi.state.sent).toStrictEqual(['one']);
  });

  it('a GO answers its own dialog and the agent reads that it waited; an answer to another call does nothing', async () => {
    const pi = await start();
    const call = pi.bash('c1');
    await asking(1);
    expect(hooks.find((hook) => hook.event === 'PermissionRequest')?.payload.tool_use_id).toBe('c1');
    links.answer('ana', 1, { call: 'c0', go: true });
    let done = false;
    void call.then(() => (done = true));
    await new Promise((tick) => setTimeout(tick, 50));
    expect(done).toBe(false);
    links.answer('ana', 1, { call: 'c1', go: true });
    expect(await call).toBeUndefined();
    const result = await pi.fire('tool_result', { toolCallId: 'c1', toolName: 'bash', input: {}, content: [{ type: 'text', text: 'out' }], isError: false });
    expect(result.content.map((part: { text: string }) => part.text)).toStrictEqual(['out', '[gonogo: this call waited for the Director, who allowed it]']);
    // a call nobody was asked about is left as it is
    expect(await pi.fire('tool_result', { toolCallId: 'c9', toolName: 'read', input: {}, content: [], isError: false })).toBeUndefined();
  });

  it('a NO-GO carries its reason; the console still answers by itself; a line that goes away answers nothing', async () => {
    const pi = await start();
    const first = pi.bash('c1');
    await asking(1);
    links.answer('ana', 1, { call: 'c1', go: false, reason: 'use the staging host' });
    expect(await first).toStrictEqual({ block: true, reason: 'The Director did not allow this call (default mode asks). The reason given: use the staging host' });
    const second = pi.bash('c2');
    await asking(2);
    let done = false;
    void second.then(() => (done = true));
    links.drop('ana', 1);
    await new Promise((tick) => setTimeout(tick, 50));
    expect(done).toBe(false);
    pi.state.press?.(false);
    expect(await second).toStrictEqual({ block: true, reason: 'The Director did not allow this call (default mode asks).' });
    // and it comes back by itself
    await vi.waitFor(() => expect(links.up('ana', 1)).toBe(true), { timeout: 4000 });
  });

  it('the panel follows the room, and the commands answer in the console', async () => {
    rows = ['gonogo: t1'];
    const pi = await start();
    await vi.waitFor(() => expect(pi.state.widget).toStrictEqual(['gonogo: t1']));
    rows = [];
    links.refresh();
    await vi.waitFor(() => expect(pi.state.widget).toBeUndefined());
    expect([...pi.commands.keys()]).toStrictEqual(['tasks', 'inbox', 'done', 'log']);
    await pi.commands.get('tasks')?.handler('', pi.ctx);
    expect(pi.state.shown).toStrictEqual(['No open tasks.']);
  });

  it('the tasks and the plan go with a turn only when they changed, and again after a compaction', async () => {
    const pi = await start();
    const turn = async () => (await pi.fire('before_agent_start', { messageType: 'user', prompt: 'x' }))?.message.content as string | undefined;
    expect(await turn()).toBeUndefined();
    deps.tasks = () => [task('t1')];
    expect(await turn()).toContain('t1 [todo]');
    expect(await turn()).toBeUndefined();
    await pi.fire('session_compact');
    expect(await turn()).toContain('t1 [todo]');
    deps.tasks = () => [];
    expect(await turn()).toContain('no open task now');
    expect(await turn()).toBeUndefined();
  });

  it('with the feature off there are no commands and no context, and the line works', async () => {
    deps.tasks = () => [task('t1')];
    const pi = await start(false);
    expect(pi.commands.size).toBe(0);
    expect(await pi.fire('before_agent_start', { messageType: 'user', prompt: 'x' })).toBeUndefined();
    links.mail('ana', 1, 'hi');
    await vi.waitFor(() => expect(pi.state.sent).toStrictEqual(['hi']));
  });

  it('the endpoint wants this agent\'s token and the right method', async () => {
    const ask = async (token: string, path: string, method: string) => (await fetch(`${url()}/hook/ana/${path}`, { method, headers: { Authorization: `Bearer ${token}` }, ...(method === 'POST' ? { body: '{}' } : {}) })).status;
    expect(await ask('bad', 'Link', 'GET')).toBe(401);
    expect(await ask('other', 'Link', 'GET')).toBe(403);
    expect(await ask('other', 'Room', 'POST')).toBe(403);
    expect(await ask('tok', 'Link', 'POST')).toBe(405);
    expect(await ask('tok', 'Room', 'GET')).toBe(405);
    expect(await ask('tok', 'Room', 'POST')).toBe(200);
  });
});
