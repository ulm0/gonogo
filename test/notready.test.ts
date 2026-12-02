// A public name before its account and second factor (docs/expose-spec.md, t191): gonogo starts, answers the public name with a fixed 503 on every door
// (page, API, login, webhooks, WebSocket), and answers it the moment the second factor is on, with no restart. The Director's own loopback page works throughout.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SETUP_TOKEN_FILE, totpCode } from '../src/server/auth.js';
import { setMainHome } from '../src/server/rooms.js';
import { startSupervisor } from '../src/server/supervisor.js';
import type { Supervisor } from '../src/server/supervisor.js';

const FAKE = new URL('./fake-room.mjs', import.meta.url).pathname;
const COSTS = { argon2: { memory: 16, passes: 1, parallelism: 1 }, scrypt: { N: 16, r: 1, p: 1 } };
const PASSWORD = 'correct horse battery staple';
const PUBLIC = 'gonogo.example.com';
let home: string;
let sup: Supervisor;
const warns: string[] = [];

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'gng-notready-'));
  mkdirSync(join(home, 'mission-log'));
  setMainHome(home, '.');
  warns.length = 0;
  const log = { debug() {}, info() {}, error() {}, warn: (m: string) => void warns.push(m), child() { return log; } };
  // the Director's command on a first install: a wide bind, a public name with its https URL, a trusted proxy on this machine, and no account yet
  sup = await startSupervisor({ home, host: '127.0.0.1', port: 0, allowedHosts: [PUBLIC, 'nas.local'], publicUrl: `https://${PUBLIC}`, trustedProxies: ['127.0.0.1'], command: [process.execPath, FAKE], env: { PATH: process.env.PATH ?? '' }, authCosts: COSTS, tamperEveryMs: 0, log: log as never });
  await sup.whenReady(15_000);
});
afterEach(async () => {
  await sup?.stop();
  rmSync(home, { recursive: true, force: true });
});

interface Answer { status: number; text: string; cookies: Record<string, string> }
function call(method: string, path: string, headers: Record<string, string> = {}, body?: string, socket?: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = http.request({ ...(socket === undefined ? { host: '127.0.0.1', port: sup.port } : { socketPath: socket }), method, path, headers: { host: socket === undefined ? `127.0.0.1:${sup.port}` : 'localhost', ...headers, ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const cookies: Record<string, string> = {};
        for (const line of (res.headers['set-cookie'] ?? []) as string[]) {
          const [pair] = line.split(';');
          const at = (pair ?? '').indexOf('=');
          cookies[(pair ?? '').slice(0, at)] = (pair ?? '').slice(at + 1);
        }
        resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8'), cookies });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const JSONH = { 'content-type': 'application/json' };
const own = (): Record<string, string> => ({ origin: `http://127.0.0.1:${sup.port}` });
const cookieOf = (c: Record<string, string>): Record<string, string> => ({ cookie: Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; ') });
const pub = (extra: Record<string, string> = {}): Record<string, string> => ({ host: PUBLIC, ...extra });

async function makeAccount(): Promise<Record<string, string>> {
  const token = readFileSync(join(home, SETUP_TOKEN_FILE), 'utf8').trim();
  const made = await call('POST', '/api/auth/setup', { ...FORM, ...own() }, new URLSearchParams({ token, user: 'director', password: PASSWORD }).toString());
  expect(made.status).toBe(303);
  return made.cookies;
}
async function turnTotpOn(cookies: Record<string, string>): Promise<void> {
  const begun = JSON.parse((await call('POST', '/api/auth/mfa/begin', { ...cookieOf(cookies), ...own(), ...JSONH }, '{}')).text) as { secret: string };
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of begun.secret) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const code = totpCode(Buffer.from(bytes), Math.floor(Date.now() / 30000));
  expect((await call('POST', '/api/auth/mfa/enable', { ...cookieOf(cookies), ...own(), ...JSONH }, JSON.stringify({ code }))).status).toBe(200);
}

const DOORS: Array<[string, string, string]> = [
  ['the page', 'GET', '/'],
  ['the room page', 'GET', '/r/main/'],
  ['the API', 'GET', '/api/state'],
  ['the rooms API', 'GET', '/api/rooms'],
  ['the login page', 'GET', '/login'],
  ['the setup page', 'GET', '/setup'],
  ['the auth API', 'GET', '/api/auth/status'],
  ['a hook', 'POST', '/hook/x/Stop'],
  ['a webhook', 'POST', '/uplink/slack'],
  ['a station call', 'POST', '/dock/pair'],
  ['a file of the page', 'GET', '/assets/x.js'],
];

describe('a public name before its account and second factor', () => {
  it('starts, and says once at start what is missing and where to finish', () => {
    expect(warns.filter((w) => /exposure: the login is not set up, so the public name gonogo\.example\.com are not answered \(503\)/.test(w))).toHaveLength(1);
    expect(warns[0]).toContain(`http://127.0.0.1:${sup.port}/`);
  });

  it.each(DOORS)('%s on the public name is a fixed 503: no login form, nothing of the room', async (_name, method, path) => {
    const answer = await call(method, path, pub(), method === 'POST' ? '{}' : undefined);
    expect(answer.status).toBe(503);
    expect(answer.text).toContain('not ready');
    expect(answer.text).toContain(`http://127.0.0.1:${sup.port}/`);
    expect(answer.text).not.toMatch(/<form|password|room at/i);
    expect(answer.cookies).toEqual({});
  });

  it('the WebSocket upgrade on the public name is a 503 too, and never an upgrade', async () => {
    const result = await new Promise<string>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: sup.port, path: '/ws', headers: { host: PUBLIC, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' } });
      req.on('upgrade', () => resolve('upgraded'));
      req.on('response', (res) => {
        res.resume();
        resolve(`status ${res.statusCode}`);
      });
      req.on('error', reject);
      req.end();
    });
    expect(result).toBe('status 503');
  });

  it('a request through the trusted proxy that comes from the internet is gated whatever Host it names; one from this machine is not', async () => {
    expect((await call('GET', '/api/state', { 'x-forwarded-for': '203.0.113.9' })).status).toBe(503);
    expect((await call('GET', '/api/state', { host: 'nas.local', 'x-forwarded-for': '203.0.113.9' })).status).toBe(503);
    // a forwarding header from a peer that is not trusted would be public too; here the peer is the trusted proxy and the client is on the LAN
    expect((await call('GET', '/setup', { host: 'nas.local', 'x-forwarded-for': '192.168.1.9' })).status).toBe(200);
  });

  it('loopback and the private names work as before: the Director makes the account and the second factor there', async () => {
    expect((await call('GET', '/setup')).status).toBe(200);
    expect((await call('GET', '/setup', { host: 'nas.local' })).status).toBe(200);
    const cookies = await makeAccount();
    expect((await call('GET', '/api/state', cookieOf(cookies))).status).toBe(200);
    // the local socket is this machine's own and is never gated
    expect((await call('GET', '/api/auth/status', {}, undefined, sup.socketPath)).status).toBe(200);
  });

  it('with the account but no second factor the public name is still not answered', async () => {
    await makeAccount();
    expect((await call('GET', '/login', pub())).status).toBe(503);
    expect((await call('GET', '/api/state', pub())).status).toBe(503);
  });

  it('the moment the second factor is on the public name answers, with no restart', async () => {
    const cookies = await makeAccount();
    await turnTotpOn(cookies);
    const login = await call('GET', '/login', pub());
    expect(login.status).toBe(200);
    expect(login.text).toContain('<form');
    // the API wants a login there, as on any public name (401, not 503)
    expect((await call('GET', '/api/state', pub())).status).toBe(401);
    expect((await call('GET', '/', pub())).status).not.toBe(503);
  });

  it('a request that only claims to be local is still gated: Host 127.0.0.1 from the internet through the proxy', async () => {
    expect((await call('GET', '/api/state', { host: '127.0.0.1', 'x-forwarded-for': '198.51.100.7' })).status).toBe(503);
  });
});

describe('a bind other machines can reach with no account (no public name)', () => {
  beforeEach(async () => {
    await sup.stop();
    const log = { debug() {}, info() {}, error() {}, warn: (m: string) => void warns.push(m), child() { return log; } };
    warns.length = 0;
    sup = await startSupervisor({ home, host: '0.0.0.0', port: 0, allowedHosts: [], command: [process.execPath, FAKE], env: { PATH: process.env.PATH ?? '' }, authCosts: COSTS, tamperEveryMs: 0, log: log as never });
    await sup.whenReady(15_000);
  });
  it('starts (it used to refuse), says so once, answers the local network, and not the internet (a forwarding header, or a public address)', async () => {
    expect(warns.filter((w) => /requests from the internet to 0\.0\.0\.0 are not answered \(503\)/.test(w))).toHaveLength(1);
    expect((await call('GET', '/setup')).status).toBe(200);
    expect((await call('GET', '/api/state', { 'x-forwarded-for': '203.0.113.9' })).status).toBe(503);
    expect((await call('GET', '/setup', { 'x-forwarded-for': '203.0.113.9' })).status).toBe(503);
  });
  it('with the account the internet is back to the usual 401', async () => {
    await makeAccount();
    expect((await call('GET', '/api/state', { 'x-forwarded-for': '203.0.113.9' })).status).toBe(401);
  });
});
