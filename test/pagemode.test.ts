/** Room view, Simple or Full: the store and which room starts with which, the routes, the Black Box line, and the page's state. */
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultView } from '../src/shared/livery.js';
import type { Hub, Logger, PageModeView, ServerInfo, StateSnapshot, TerminalHost } from '../src/shared/protocol.js';
import { audited, PAGE_MODE_AUDIT } from '../src/server/audited.js';
import { nullLogger } from '../src/server/constants.js';
import { HubError } from '../src/server/hub.js';
import { createPageMode } from '../src/server/pagemode.js';
import type { PageModeStore } from '../src/server/pagemode.js';
import { createWebServer } from '../src/server/web.js';
import type { WebServer } from '../src/server/web.js';
import { lastSaid, message, parseFrame, setPageMode } from '../src/client/api.js';
import { applyServerFrame, emptyState } from '../src/client/store.js';

const TOKEN = 'ab'.repeat(32);
let dir: string;
let emitted: PageModeView[];
let logs: string[];
let web: WebServer | null = null;

const logger: Logger = { debug: () => undefined, info: () => undefined, warn: (m) => void logs.push(m), error: (m, ...e) => void logs.push([m, ...e.map(String)].join(' ')), child: () => logger };
const make = (): PageModeStore => createPageMode({ dir, emit: (v) => void emitted.push(v), log: logger });
const file = (): string => join(dir, 'page-mode.json');

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gonogo-pagemode-'));
  emitted = [];
  logs = [];
});
afterEach(async () => {
  await web?.close();
  web = null;
  await rm(dir, { recursive: true, force: true });
});

describe('the store', () => {
  it('a fresh home starts in Simple and says so in a private file, which wins at the next start', async () => {
    const s = make();
    await s.load({ fresh: true });
    expect(s.view()).toEqual({ mode: 'simple' });
    expect(JSON.parse(await readFile(file(), 'utf8'))).toEqual({ version: 1, mode: 'simple' });
    expect((await stat(file())).mode & 0o777).toBe(0o600);
    const again = make();
    await again.load({ fresh: false });
    expect(again.view()).toEqual({ mode: 'simple' });
  });

  it('a home that was there before is Full and nothing is written', async () => {
    const s = make();
    await s.load({ fresh: false });
    expect(s.view()).toEqual({ mode: 'full' });
    expect(await readdir(dir)).toEqual([]);
  });

  it('keeps a choice over a restart, tells the pages once, and says nothing for a change that changes nothing', async () => {
    const s = make();
    await s.load({ fresh: true });
    expect(await s.set('full')).toEqual({ mode: 'full' });
    expect(await s.set('full')).toEqual({ mode: 'full' });
    expect(emitted).toEqual([{ mode: 'full' }]);
    const again = make();
    await again.load({ fresh: true });
    expect(again.view()).toEqual({ mode: 'full' });
    expect(await readdir(dir)).toEqual(['page-mode.json']);
  });

  it('refuses anything else and stays as it is', async () => {
    const s = make();
    await s.load({ fresh: false });
    for (const bad of ['SIMPLE', '', null, undefined, 1, {}]) {
      const error = await s.set(bad).then(() => null, (e: unknown) => e);
      expect(error).toBeInstanceOf(HubError);
      expect(error).toMatchObject({ code: 'bad_request', field: 'mode' });
    }
    expect(s.view()).toEqual({ mode: 'full' });
  });

  it('a damaged file is kept aside and gives Full, also in a fresh home; one it cannot open stays where it is', async () => {
    for (const bad of ['{ nope', '{"version":2,"mode":"simple"}', '{"version":1,"mode":"tiny"}']) {
      await writeFile(file(), bad);
      const s = make();
      await s.load({ fresh: true });
      expect(s.view()).toEqual({ mode: 'full' });
      expect(await readFile(`${file()}.bad`, 'utf8')).toBe(bad);
      expect(await readdir(dir)).toEqual(['page-mode.json.bad']);
    }
    await rm(`${file()}.bad`);
    await mkdir(file());
    const s = make();
    await s.load({ fresh: true });
    expect(s.view()).toEqual({ mode: 'full' });
    expect(await readdir(dir)).toEqual(['page-mode.json']);
    expect(logs.some((l) => l.includes('EISDIR'))).toBe(true);
  });

  it('a first file that cannot be written does not stop the start', async () => {
    const gone = createPageMode({ dir: join(dir, 'not-there'), emit: () => undefined, log: logger });
    await gone.load({ fresh: true });
    expect(gone.view()).toEqual({ mode: 'simple' });
    expect(logs.some((l) => l.includes('page-mode.json'))).toBe(true);
    await expect(gone.set('full')).rejects.toMatchObject({ code: 'internal' });
    expect(gone.view()).toEqual({ mode: 'simple' });
  });
});

describe('the Black Box', () => {
  it('says which view the Director chose', async () => {
    const told: Array<[string, string]> = [];
    const s = audited(make(), (k, t) => void told.push([k, t]), PAGE_MODE_AUDIT);
    await s.load({ fresh: false });
    await s.set('simple');
    await s.set('full');
    expect(told).toEqual([['config', 'Director set the Room view to simple'], ['config', 'Director set the Room view to full']]);
  });
});

describe('the routes', () => {
  async function start(withStore: boolean): Promise<number> {
    const s = make();
    await s.load({ fresh: false });
    web = createWebServer({ host: '127.0.0.1', port: 0, browserToken: TOKEN, allowedHosts: [], staticDir: null, hub: {} as Hub, terminals: {} as TerminalHost, resolveToken: () => null, info: () => ({}) as ServerInfo, isReady: () => true, ...(withStore ? { pageMode: s } : {}), log: nullLogger });
    return (await web.listen()).port;
  }
  const call = async (port: number, method: string, body?: unknown, token = TOKEN): Promise<{ status: number; json: Record<string, unknown> }> => {
    const res = await fetch(`http://127.0.0.1:${port}/api/page-mode`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  };

  it('answers the view and sets it, and is 400 for another value', async () => {
    const port = await start(true);
    expect(await call(port, 'GET')).toEqual({ status: 200, json: { mode: 'full' } });
    expect(await call(port, 'PUT', { mode: 'simple' })).toEqual({ status: 200, json: { mode: 'simple' } });
    const bad = await call(port, 'PUT', { mode: 'off' });
    expect([bad.status, bad.json.field]).toEqual([400, 'mode']);
    expect(await call(port, 'GET')).toEqual({ status: 200, json: { mode: 'simple' } });
  });

  it('wants the browser token, allows GET and PUT, and is 404 without a store', async () => {
    const port = await start(true);
    expect((await call(port, 'GET', undefined, 'c3'.repeat(32))).status).toBe(401);
    expect((await call(port, 'DELETE')).status).toBe(405);
    await web?.close();
    expect((await call(await start(false), 'GET')).status).toBe(404);
  });
});

describe('the page', () => {
  const snapshot = (pageMode?: PageModeView): StateSnapshot => ({ info: { cwd: '/' }, agents: [], activity: [], poll: null, governor: { limit: null, working: 0, holding: 0 }, tasks: [], ...(pageMode === undefined ? {} : { pageMode }), downlink: { unread: 0, items: [] }, livery: defaultView() }) as unknown as StateSnapshot;

  it('takes the view from the state and from every page-mode frame, and is Full with an older server', () => {
    expect(emptyState().pageMode).toBe('full');
    const loaded = applyServerFrame(emptyState(), { t: 'state', state: snapshot({ mode: 'simple' }) }, 1);
    expect(loaded.pageMode).toBe('simple');
    expect(applyServerFrame(loaded, { t: 'page-mode', pageMode: { mode: 'full' } }, 2).pageMode).toBe('full');
    expect(applyServerFrame(loaded, { t: 'state', state: snapshot() }, 3).pageMode).toBe('full');
  });

  it('drops a frame with a view it does not know', () => {
    expect(parseFrame('{"t":"page-mode","pageMode":{"mode":"simple"}}')).toEqual({ t: 'page-mode', pageMode: { mode: 'simple' } });
    expect(parseFrame('{"t":"page-mode","pageMode":{"mode":"tiny"}}')).toBeNull();
    expect(parseFrame('{"t":"page-mode"}')).toBeNull();
  });
});

describe('the calls of the page', () => {
  const answer = (body: unknown): void => void vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })));
  const asked = (): [string, RequestInit] => (fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0] as [string, RequestInit];
  afterEach(() => vi.unstubAllGlobals());

  it('sets the view, and reads an answer and a whole message', async () => {
    answer({ mode: 'full' });
    expect(await setPageMode('full')).toEqual({ mode: 'full' });
    expect([asked()[0], asked()[1].method, asked()[1].body]).toEqual([expect.stringMatching(/\/api\/page-mode$/), 'PUT', '{"mode":"full"}']);
    const [last, before] = [{ at: 5, text: 'Done.', truncated: false }, { at: 3, text: 'Half.', truncated: false }];
    answer({ said: last, earlier: [before] });
    expect(await lastSaid('ana')).toEqual({ said: last, earlier: [before] });
    expect(asked()[0]).toMatch(/\/api\/agents\/ana\/said$/);
    // a server without the kept answers
    answer({ said: null });
    expect(await lastSaid('ana')).toEqual({ said: null, earlier: [] });
    answer({ id: 'm7', body: 'long' });
    expect(await message('m7')).toMatchObject({ id: 'm7', body: 'long' });
    expect(asked()[0]).toMatch(/\/api\/messages\/m7$/);
  });

  it('refuses an answer it does not understand', async () => {
    answer({});
    await expect(setPageMode('full')).rejects.toThrow();
    await expect(lastSaid('ana')).rejects.toThrow();
    await expect(message('m7')).rejects.toThrow();
    for (const body of [{ said: null, earlier: [{ at: 'x', text: 'a' }] }, { said: { at: 5 }, earlier: [] }, { said: null, earlier: 'no' }]) {
      answer(body);
      await expect(lastSaid('ana')).rejects.toThrow();
    }
  });
});
