/*
 * Option on a Mac with a Spanish ISO or Latin American layout (t192): the characters the layout types with Option reach the agent as typed, the ~ dead key
 * composes. That a US Option+letter stays Meta is the unit test of optionKey (test/term-text.test.ts): synthetic events do not carry what xterm's own A-Z keypress path reads. Chromium on Linux is told it is a Mac (navigator.platform, which xterm and TerminalPane read); the keys are
 * the events a Mac browser fires for those layouts (key, code, altKey; a dead key and its composition), dispatched on xterm's textarea. A real IME is not
 * driven: only its events are.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'mac-option-password-1';
let server: ChildProcess;
let home = '';
let base = '';
let output = '';

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

test.beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'gn-macopt-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['bin/gonogo.js', '--port', String(port), '--no-update-check'], {
    env: { ...process.env, GONOGO_HOME: home, GONOGO_AGENT_CMD: `${process.execPath} test/fake-claude.mjs` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  server.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const end = Date.now() + 60_000;
  while (!(existsSync(join(home, 'setup-token')) && output.includes(String(port)))) {
    if (Date.now() > end) throw new Error(`the server did not come up:\n${output}`);
    await new Promise((r) => setTimeout(r, 100));
  }
});

test.afterAll(async () => {
  server?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
  if (server && server.exitCode === null) server.kill('SIGKILL');
  await rm(home, { recursive: true, force: true });
});

/** A room on a "Mac", signed in, with the boss's console drawn and its input box focused. */
async function macRoom(page: Page): Promise<void> {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }));
  await page.goto(`${base}/setup`);
  if (page.url().includes('/setup')) {
    await page.locator('input[name=token]').fill(readFileSync(join(home, 'setup-token'), 'utf8').trim());
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.locator('form button[type=submit], form input[type=submit]').first().click();
  } else {
    await page.goto(`${base}/login`);
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.locator('form button[type=submit], form input[type=submit]').first().click();
  }
  await page.waitForURL((url) => url.pathname === '/r/main/');
  // a new home opens in the Simple room, where the terminal is behind a key
  expect((await page.request.put(`${base}/api/page-mode`, { headers: { origin: base }, data: { mode: 'full' } })).ok()).toBe(true);
  await expect(async () => expect((await page.locator('.xterm-rows').first().innerText()).trim().length).toBeGreaterThan(0)).toPass({ timeout: 30_000 });
  await page.locator('.xterm-helper-textarea').first().focus();
}

/** Option+key as the layout reports it: keydown, keypress and keyup on xterm's textarea. */
async function option(page: Page, [key, code, keyCode]: readonly [string, string, number]): Promise<void> {
  await page.locator('.xterm-helper-textarea').first().evaluate((el, [key, code, keyCode]) => {
    for (const type of ['keydown', 'keypress', 'keyup']) el.dispatchEvent(new KeyboardEvent(type, { key: key as string, code: code as string, keyCode: keyCode as number, altKey: true, bubbles: true, cancelable: true }));
  }, [key, code, keyCode] as const);
}

/** The dead key Option+ñ, then Space, as a Mac browser fires them: a Dead keydown (keyCode 186, the ñ key, as Chrome reports it; 229 as Safari does), the composition of ˜, then ~ when Space ends it. */
async function tildeDeadKey(page: Page, deadKeyCode: number): Promise<void> {
  await page.locator('.xterm-helper-textarea').first().evaluate(async (el, deadKeyCode) => {
    const area = el as HTMLTextAreaElement;
    const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Dead', code: 'Semicolon', keyCode: deadKeyCode, altKey: true, bubbles: true, cancelable: true }));
    area.dispatchEvent(new CompositionEvent('compositionstart', { data: '', bubbles: true }));
    area.value += '˜';
    area.dispatchEvent(new CompositionEvent('compositionupdate', { data: '˜', bubbles: true }));
    area.dispatchEvent(new KeyboardEvent('keyup', { key: 'Dead', code: 'Semicolon', keyCode: deadKeyCode, altKey: true, bubbles: true }));
    await tick();
    area.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
    area.value = area.value.slice(0, -1) + '~';
    area.dispatchEvent(new CompositionEvent('compositionupdate', { data: '~', bubbles: true }));
    area.dispatchEvent(new CompositionEvent('compositionend', { data: '~', bubbles: true }));
    area.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', keyCode: 32, bubbles: true }));
    await tick();
  }, deadKeyCode);
}

/** The text in the stand-in agent's input box. */
const box = async (page: Page): Promise<string> => {
  const rows = (await page.locator('.xterm-rows').first().innerText()).split('\n');
  return (rows.filter((l) => l.startsWith('❯')).pop() ?? '').slice(1).trim();
};

for (const layout of [
  { name: 'Spanish ISO', at: ['@', 'Digit2', 50], hash: ['#', 'Digit3', 51], bracket: ['[', 'Quote', 222] },
  { name: 'Latin American', at: ['@', 'KeyQ', 81], hash: ['#', 'Digit3', 51], bracket: ['[', 'Quote', 222] },
] as const) {
  test(`${layout.name}: Option types @ # [ and the ~ dead key composes (Chrome and Safari keyCodes)`, async ({ page }) => {
    // what the page sends the agent: the input frames of the terminal's socket
    const sent: string[] = [];
    page.on('websocket', (ws) => ws.on('framesent', (frame) => {
      try {
        const f = JSON.parse(String(frame.payload)) as { t?: string; data?: string };
        // the focus reports the agent asked for (ESC [I, ESC [O) are not keys
        if (f.t === 'input' && typeof f.data === 'string' && !/^\x1b\[[IO]$/.test(f.data)) sent.push(f.data);
      } catch {
        // not a JSON frame
      }
    }));
    await macRoom(page);
    await option(page, layout.at);
    await option(page, layout.hash);
    await option(page, layout.bracket);
    await tildeDeadKey(page, 186);
    await tildeDeadKey(page, 229);
    await page.keyboard.type('x');
    // the keys of the layout and the dead key go out as text, with no ESC: main sent ESC 2, ESC 3, ESC ' and an ESC ; before each ~
    await expect.poll(() => sent.join(''), { timeout: 5000 }).toBe('@#[~~x');
    await expect.poll(() => box(page), { timeout: 5000 }).toBe('@#[~~x');
    // the next line of the box is cleared for the next layout's test
    await page.keyboard.press('Control+u');
  });
}
