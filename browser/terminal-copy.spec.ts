/*
 * Copying from an agent that has the mouse (pi, opencode): it draws the selection and asks to copy (OSC 52) when the button goes up. A drag is the
 * Director's, a click is not. Also with no navigator.clipboard, as on plain http from another machine, and the Mac's ways when the browser refuses.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'terminal-copy-password-1';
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
  home = await mkdtemp(join(tmpdir(), 'gn-copy-'));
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

/** A room, signed in, whose agent has taken the mouse. */
async function mouseRoom(page: Page): Promise<void> {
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
  await page.keyboard.type('@fake mouse');
  await page.keyboard.press('Enter');
  await expect(page.locator('.xterm.enable-mouse-events')).toBeVisible({ timeout: 15_000 });
  // the keys above must not count for the copies below
  await page.waitForTimeout(5200);
}


const PICKED = 'picked with the mouse';
async function drag(page: Page): Promise<void> {
  const at = await page.locator('.xterm-screen').first().boundingBox();
  if (at === null) throw new Error('no terminal');
  await page.mouse.move(at.x + 20, at.y + 30);
  await page.mouse.down();
  await page.mouse.move(at.x + 200, at.y + 60, { steps: 4 });
  await page.mouse.up();
}
/** What is on the clipboard, read by pasting it: there is no navigator.clipboard here. */
async function pasted(page: Page): Promise<string> {
  await page.evaluate(() => {
    const area = document.createElement('textarea');
    area.id = 'paste-here';
    area.style.cssText = 'position:fixed;top:0;left:0;z-index:9999';
    document.body.append(area);
    area.focus();
  });
  await page.keyboard.press('ControlOrMeta+v');
  const text = await page.locator('#paste-here').inputValue();
  await page.locator('#paste-here').evaluate((el) => el.remove());
  return text;
}

test('a drag copies what the agent selected, a click does not', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await mouseRoom(page);
  await page.locator('.xterm-screen').first().click({ position: { x: 40, y: 40 } });
  await expect(page.getByText('Not copied: the agent asked to copy without a key or a selection')).toBeVisible();
  await drag(page);
  await expect(page.getByText(`Copied: ${PICKED}`)).toBeVisible();
  expect(await pasted(page)).toBe(PICKED);
});

test('with no navigator.clipboard the drag copies too, and a refused copy waits for ⌘C on a Mac', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined });
    Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
  });
  await mouseRoom(page);
  await drag(page);
  await expect(page.getByText(`Copied: ${PICKED}`)).toBeVisible();
  expect(await pasted(page)).toBe(PICKED);
  // a right click keeps it, and the browser's menu copies all of it, not the word under the pointer
  await drag(page);
  await expect(page.getByText(`Copied: ${PICKED}`)).toBeVisible();
  await page.locator('.xterm-screen').first().click({ button: 'right', position: { x: 30, y: 30 } });
  expect(await page.locator('.xterm-helper-textarea').first().evaluate((el) => {
    const area = el as HTMLTextAreaElement;
    return area.value.slice(area.selectionStart, area.selectionEnd);
  })).toBe(PICKED);
  await page.evaluate(() => {
    document.execCommand = () => false;
  });
  await drag(page);
  await expect(page.getByText('Not copied yet: press ⌘C.')).toBeVisible();
  const taken = await page.locator('.xterm-helper-textarea').first().evaluate((el) => {
    const event = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.clipboardData?.getData('text/plain');
  });
  expect(taken).toBe(PICKED);
});
