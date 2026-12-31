/*
 * The real-browser smoke. Three 0.5.x bugs passed every test and broke in a real browser: Referrer-Policy no-referrer made forms
 * send `Origin: null`, a lost `}` nested the whole style sheet, and a command was unreachable. Node clients set headers by hand and
 * jsdom has no layout, so this runs the built server with the stand-in agent and drives Chromium through it.
 */
import { createHmac } from 'node:crypto';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { overlaps } from './geometry.js';

const PASSWORD = 'smoke-test-password-1';
/** The sign-in URL that the stand-in agent shows for `@fake login` (test/fake-claude.mjs). */
const LOGIN_URL = 'https://claude.ai/oauth/authorize?code=true&client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e&response_type=code&redirect_uri=https%3A%2F%2Fconsole.anthropic.com%2Foauth%2Fcode%2Fcallback&scope=org%3Acreate_api_key+user%3Aprofile+user%3Ainference&code_challenge=fake-challenge&state=fake-state';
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

/** RFC 6238, written again here on purpose: the test must not borrow the code it checks. */
function totp(secret: string, step: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of secret.replace(/=+$/, '')) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const at = (mac[mac.length - 1] as number) & 15;
  const binary = (((mac[at] as number) & 127) << 24) | (((mac[at + 1] as number) & 255) << 16) | (((mac[at + 2] as number) & 255) << 8) | ((mac[at + 3] as number) & 255);
  return String(binary % 1_000_000).padStart(6, '0');
}

async function waitFor<T>(what: string, read: () => T | undefined | false, ms = 30_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const got = read();
    if (got) return got;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}\n${output.slice(-2000)}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

test.beforeAll(async () => {
  // a short path: the server's unix socket lives under the home, and a socket path is limited to about 100 bytes
  home = await mkdtemp(join(tmpdir(), 'gn-smoke-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['bin/gonogo.js', '--port', String(port), '--no-update-check'], {
    env: { ...process.env, GONOGO_HOME: home, GONOGO_AGENT_CMD: `${process.execPath} test/fake-claude.mjs` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  server.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await waitFor('the server and its setup token', () => existsSync(join(home, 'setup-token')) && output.includes(String(port)));
});

test.afterAll(async () => {
  server?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
  if (server && server.exitCode === null) server.kill('SIGKILL');
  await rm(home, { recursive: true, force: true });
});

test('setup, login with a second factor, styles, a room with a live link and a console, the service worker', async ({ page, request, context, browserName }) => {
  // every console error and every page error fails the run: a CSP block ("Refused to ...") is a console error
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  const expectClean = (where: string): void => expect(problems, `console errors on ${where}`).toEqual([]);

  // 1. setup with the printed token: a real form POST, so the browser sends its own Origin
  await page.goto(`${base}/setup`);
  await page.locator('input[name=token]').fill(readFileSync(join(home, 'setup-token'), 'utf8').trim());
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit], form input[type=submit]').first().click();
  // with one room the setup lands in it: / first, then the rooms page replaces itself with /r/main/, so wait for the room, not just for leaving /setup
  await page.waitForURL((url) => url.pathname === '/r/main/');
  expect(await page.locator('.topbar').count()).toBeGreaterThan(0);

  // the second factor: the page's own fetch (cookie and Origin as the browser sends them), then log out
  const secret = await page.evaluate(async () => ((await (await fetch('/api/auth/mfa/begin', { method: 'POST' })).json()) as { secret: string }).secret);
  const step = Math.floor(Date.now() / 30_000);
  const enabled = await page.evaluate(async (code) => (await fetch('/api/auth/mfa/enable', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) })).status, totp(secret, step));
  expect(enabled).toBe(200);
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));

  // 2. the login form, then the code (the next step: a code works once and the enrolment used this one), then the list
  await page.goto(`${base}/login`);
  expectClean('/login');
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit], form input[type=submit]').first().click();
  await page.locator('input[name=code]').fill(totp(secret, step + 1));
  await page.locator('form button[type=submit], form input[type=submit]').first().click();
  // with one room "/" goes straight into it (main), after a second factor too; the list is asked for
  await page.waitForURL((url) => url.pathname === '/r/main/');
  await expect(page.locator('.topbar')).toBeVisible();
  expectClean('/');
  // a new home opens in the Simple room (simple.spec.ts walks it); every step below is about the full one
  expect((await page.request.put(`${base}/api/page-mode`, { headers: { origin: base }, data: { mode: 'full' } })).ok()).toBe(true);
  await page.goto(`${base}/?list`);
  await expect(page.locator('a[href^="/r/main/"]').first()).toBeVisible();
  expectClean('the list of rooms');

  // 3. the style sheet is applied and the fonts came
  await page.goto(`${base}/r/main/`);
  await expect(page.locator('.topbar')).toBeVisible();
  const topbar = await page.locator('.topbar').evaluate((el) => ({ display: getComputedStyle(el).display, height: el.getBoundingClientRect().height }));
  expect(topbar.display).toBe('flex');
  expect(topbar.height).toBeGreaterThan(40);
  expect(topbar.height).toBeLessThan(200);
  // rules far down the sheets: a lost `}` nests every later rule under the broken one, and these lose their selectors
  const lamp = await page.locator('.lamp').evaluate((el) => ({ display: getComputedStyle(el).display, size: getComputedStyle(el).fontSize }));
  expect(lamp).toEqual({ display: 'flex', size: '12px' });
  expect(await page.locator('.mark-name').evaluate((el) => getComputedStyle(el).height)).toBe('26px');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].some((face) => face.family.includes('Geist') && face.status === 'loaded'))).toBe(true);

  // 4. the room: the socket is up and an agent console draws text
  await expect(page.locator('.lamp')).toHaveAttribute('data-link', 'up', { timeout: 30_000 });
  await expectConsoleText(page);
  expectClean('/r/main/');

  // 4b. nothing drawn over anything (browser/geometry.ts, overlaps) on the room and the threads, at a phone, a tablet and a desktop
  await test.step('no overlap', async () => {
    for (const size of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await page.goto(`${base}/r/main/`);
      await expect(page.locator('.lamp')).toHaveAttribute('data-link', 'up', { timeout: 30_000 });
      expect(await overlaps(page), `the room at ${size.width} px`).toEqual([]);
      // the top bar's Messages key on a desktop, the bottom bar's on a phone
      await page.getByRole('button', { name: /^messages/i }).first().click();
      await page.getByRole('tab', { name: 'All messages' }).click();
      const threads = page.getByRole('button', { name: 'Threads', exact: true });
      // the choice is kept in the browser: the next size finds it on
      if ((await threads.getAttribute('aria-pressed')) !== 'true') await threads.click();
      await page.locator('[data-slot="threads"]').waitFor({ timeout: 10_000 });
      expect(await overlaps(page), `the threads at ${size.width} px`).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  // 5. the service worker registers and a reload still shows the page
  // WebKit under Playwright hangs the page once a service worker is installed (the project blocks them, see playwright.config.ts)
  if (test.info().project.use.serviceWorkers !== 'block') await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator('.topbar')).toBeVisible();
  expectClean('after the reload');

  // 6. the headers and the cookie the browser really got (a Node client sees them too, but only a browser enforces them)
  await test.step('cookie flags and CSP headers', async () => {
    const cookie = (await page.context().cookies()).find((c) => c.name === 'gonogo-session');
    expect(cookie, 'the session cookie of a loopback name').toBeDefined();
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/', secure: false });
    expect(await page.evaluate(() => document.cookie), 'script cannot read the session cookie').not.toContain('gonogo-session');
    // the login page, asked without the cookie
    const login = await request.get(`${base}/login`);
    expect(login.status()).toBe(200);
    expect(login.headers()['content-security-policy']).toMatch(/default-src 'none'.*frame-ancestors 'none'/);
    expect(login.headers()['referrer-policy']).toBe('same-origin');
    // the built client of a room, asked with it
    const room = await page.request.get(`${base}/r/main/`);
    expect(room.status()).toBe(200);
    expect(room.headers()['content-security-policy']).toMatch(/script-src 'self'.*frame-ancestors 'none'/);
    expect(room.headers()['referrer-policy']).toBe('same-origin');
  });

  // Enter in a box that sends: Shift+Enter is a new line and sends nothing (the Brief box and the reply boxes share the rule)
  await test.step('shift+enter is a new line', async () => {
    const box = page.locator('.brief-input');
    // the box is off while FLIGHT is stopped (a room without a boss): then there is nothing to type in
    if (!(await box.isEnabled({ timeout: 5000 }).catch(() => false))) return;
    await box.fill('');
    await box.pressSequentially('one');
    await box.press('Shift+Enter');
    await box.pressSequentially('two');
    await expect(box).toHaveValue('one\ntwo');
    await box.fill('');
  });

  // a paste over a message (20,000 characters) is not cut by the box: it is sent as a file in FLIGHT's folder, and the box says so (shared/longtext.ts)
  await test.step('a long text goes as a file', async () => {
    const box = page.locator('.brief-input');
    if (!(await box.isEnabled({ timeout: 5000 }).catch(() => false))) return;
    const text = `A log from the other session\n${'2026-11-24 18:30:01 INFO a line of the log\n'.repeat(1000)}`;
    await box.fill(text);
    await expect(box).toHaveValue(text);
    await expect(page.locator('.brief-long')).toContainText('Long text: 43,028 characters') // the box counts the text it sends: trimmed, so without the last newline;
    await box.press('Enter');
    await expect(page.locator('.brief-note[role=status]')).toContainText('saved as a file', { timeout: 15_000 });
    await expect(box).toHaveValue('');
    const saved = readdirSync(join(home, 'rooms', 'main', 'agents'), { recursive: true, encoding: 'utf8' }).filter((p) => p.endsWith('-long-text.txt'));
    expect(saved).toHaveLength(1);
    expect(readFileSync(join(home, 'rooms', 'main', 'agents', saved[0] as string), 'utf8')).toBe(text);
    // over the most, Send does nothing and the line says why
    await box.fill('x'.repeat(1_000_001));
    await expect(page.locator('.brief-long.error')).toContainText('Too long to send: 1,000,001 characters');
    // many lines, and a closed fold on the page: Chrome once took over a minute to clear it (loop.css)
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<details id="fold"><summary>fold</summary>text</details>'));
    // as a paste does it: fill() types a text line by line, which takes Chrome minutes
    await box.evaluate((el) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, 'a line of a very long log\n'.repeat(35_000));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await box.press('ControlOrMeta+a');
    await box.press('Delete', { timeout: 15_000 });
    await expect(box).toHaveValue('');
    expectClean('the long text');
  });

  // 7. Settings: the blocks the audit listed, drawn from the built client
  await test.step('settings blocks', async () => {
    // the switch of Knowledge anchors is off in a new room: turn it on, as the owner would in its row (settings.spec.ts does it there)
    const on = await page.request.put(`${base}/api/features`, { headers: { origin: base }, data: { off: [], expect: [], confirm: true } });
    expect(on.status(), await on.text()).toBe(200);
    await page.goto(`${base}/r/main/`);
    await page.locator('.topbar').getByRole('button', { name: 'Settings', exact: true }).click();
    // one group is shown at a time (the others stay in the page, hidden) and a setting is a row that folds open: show a group, open its rows, then look for the blocks it holds
    const shown = page.locator('.lay-group:not([hidden])');
    const open = async (group: string): Promise<void> => {
      const key = page.locator(`.lay-group-nav a[href="#/rules/${group}"]`);
      await key.click();
      await expect(key).toHaveAttribute('aria-current', 'true');
      await expect(shown).toHaveCount(1);
      await expect(shown.locator('.lay-group-body')).toBeVisible();
      await expect(shown.locator('details.lay-row').first()).toBeVisible();
      await shown.locator('details.lay-row').evaluateAll((rows) => rows.forEach((row) => ((row as HTMLDetailsElement).open = true)));
    };
    // a row with its name, and its block drawn in it (a feature that is off leaves a row with a switch and no block)
    const block = async (id: string, name: string): Promise<void> => {
      const row = shown.locator(`.lay-row[data-row="${id}"]`);
      await expect(row.locator('.lay-row-name'), name).toHaveText(name);
      await expect(row.locator('.lay-row-body > *').first(), name).toBeVisible();
    };
    await open('room');
    await block('room-rules', 'Instructions for agents');
    await block('ritual-template', 'Closing checklist template');
    await open('agents');
    await block('skills', 'Skills registry');
    await open('knowledge');
    await block('knowledge', 'Knowledge');
    // the switch is on: the row does not offer to turn it on, and its block shows no error
    const knowledge = shown.locator('.lay-row[data-row="knowledge"]');
    await expect(knowledge).not.toHaveAttribute('data-off');
    await expect(knowledge.getByRole('switch', { name: 'Turn on Knowledge' })).toHaveCount(0);
    expect(await knowledge.getByRole('alert').allTextContents(), 'the Knowledge block shows an error').toEqual([]);
    expectClean('the settings');
  });

  // 7a. the address (src/client/route.ts): a reload stays, Back walks through the screens, and with a dialog open it closes that and nothing else
  await test.step('reload, back and help', async () => {
    const settings = page.locator('.topbar').getByRole('button', { name: 'Settings', exact: true });
    await expect(settings).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.topbar').getByRole('button', { name: 'Work', exact: true })).not.toHaveAttribute('aria-current');
    await expect(page.locator('.topbar').getByRole('button', { name: 'More', exact: true })).not.toHaveAttribute('aria-current');
    await page.goto(`${base}/r/main/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await settings.click();
    await page.locator('.lay-group-nav a[href="#/rules/account"]').click();
    await page.waitForURL(`${base}/r/main/#/rules/account`);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Settings']);
    await page.keyboard.press('Control+k');
    await expect(page.locator('.patch-input')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(page.locator('.patch-input')).toHaveCount(0);
    await page.waitForURL(`${base}/r/main/#/rules/account`);
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
    // Help over the settings: the words, without the names they had, and the keyboard back on its key
    const help = page.locator('.topbar').getByRole('button', { name: 'Help', exact: true });
    await help.click();
    const dialog = page.getByRole('dialog', { name: 'Help' });
    await expect(dialog.getByText('Where is what it built?')).toBeVisible();
    await expect(dialog.getByText('Propellant')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(help).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(`${base}/r/main/`);
    await expect(page.locator('.your-console')).toBeVisible();
    expectClean('the addresses');
  });

  // the hire form names what is missing in an alert, and the keyboard lands on it
  await test.step('hire form: a missing name', async () => {
    await page.goto(`${base}/r/main/`);
    await page.getByRole('button', { name: 'Hire agent', exact: true }).first().click();
    await page.locator('.staff-go').click();
    await expect(page.getByRole('alert').filter({ hasText: 'A name is required.' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
    expectClean('the hire form');
  });

  // 7b. Ctrl+K right after the room has loaded opens the Jump panel: FLIGHT's terminal must not have taken the keyboard (xterm keeps Ctrl+K for itself)
  await test.step('ctrl+k opens the jump panel right after load', async () => {
    await page.goto(`${base}/r/main/`);
    await expectConsoleText(page);
    // give the terminal the time it would have taken the focus in
    await page.waitForTimeout(1500);
    await page.keyboard.press('Control+k');
    await expect(page.locator('.patch-input')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });

  // 7b2. The keyboard way out of the terminal: to the tile of the agent, and to its name in the rail when the terminal has the room
  await test.step('alt+shift+t leaves the terminal', async () => {
    await page.locator('.xterm-helper-textarea').first().focus();
    await page.keyboard.press('Alt+Shift+T');
    await expect(page.locator('.room-tile[data-selected="true"]')).toBeFocused();
    await page.getByRole('button', { name: 'Expand', exact: true }).click();
    await page.locator('.xterm-helper-textarea').first().focus();
    await page.keyboard.press('Alt+Shift+T');
    await expect(page.locator('.lay-rail-key[aria-current="true"]')).toBeFocused();
    await page.locator('.panel').getByRole('button', { name: 'Back to the room', exact: true }).click();
    // the keys that open something and the keys that change the agent read alike
    expect(await page.locator('.panel-actions [data-slot=button]').evaluateAll((keys) => keys.map((key) => getComputedStyle(key).textTransform))).not.toContain('uppercase');
  });

  // 7c. A login in the terminal (claude's sign-in): the URL wraps over rows and is one link, the page says EXPAND shows it whole, and c copies it (OSC 52) with a line that says so
  await test.step('the login URL of the terminal: a link over its rows, the hint, c copies it', async () => {
    // only Chromium lets a test grant the clipboard; elsewhere the copy is not checked
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    // the link opens claude.ai in a new tab: answered here, a test does not go out
    await context.route('https://claude.ai/**', (route) => route.fulfill({ body: 'sign in' }));
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await page.goto(`${base}/r/main/`);
      await expectConsoleText(page);
      const rows = page.locator('.xterm-rows').first();
      await page.locator('.xterm-helper-textarea').first().focus();
      await page.keyboard.type('@fake login');
      await page.keyboard.press('Enter');
      await expect(page.locator('.pane-notice')).toContainText('A login URL is on screen', { timeout: 10_000 });
      // a phone's console is too small for the whole URL: as the line says, EXPAND shows it
      const expand = page.getByRole('button', { name: 'Expand', exact: true });
      if (size.width < 700) {
        await expand.click();
        // the stand-in cuts its rows at the width it had (claude wraps again): it shows the URL once more at the new width
        await page.locator('.xterm-helper-textarea').first().focus();
        await page.keyboard.type('@fake login');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await rows.innerText()).split('Use the url below').length - 1, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
      }
      await expect(rows).toContainText('Use the url below', { timeout: 10_000 });
      // a click on the second row of the URL opens the whole URL
      const lines = await rows.locator(':scope > div').allInnerTexts();
      // the last one shown (on a phone the first was cut at the old width)
      const first = lines.findLastIndex((l) => l.startsWith('https://claude.ai/oauth'));
      expect(first, size.width + ' px: the URL is on screen').toBeGreaterThanOrEqual(0);
      const opened = context.waitForEvent('page');
      // xterm's own layer is over the rows, so the mouse goes where the row is drawn (a hover first: xterm finds the link on a move)
      const box = await rows.locator(':scope > div').nth(first + 1).boundingBox();
      if (box === null) throw new Error('the second row of the URL is not drawn');
      await page.mouse.move(box.x + 8, box.y + box.height / 2);
      await page.mouse.click(box.x + 8, box.y + box.height / 2);
      const tab = await opened;
      await tab.waitForURL(/claude\.ai/);
      expect(tab.url(), size.width + ' px').toBe(LOGIN_URL);
      await tab.close();
      // c copies it, and the page says what it copied
      await page.locator('.xterm-helper-textarea').first().focus();
      await page.keyboard.press('c');
      await expect(page.locator('.pane-notice')).toContainText(/Copied: \d+ characters, 1 line: https:\/\/claude\.ai\/oauth/, { timeout: 3000 });
      if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText()), size.width + ' px').toBe(LOGIN_URL);
      if (size.width < 700) await page.getByRole('button', { name: 'Back to the room', exact: true }).click();
    }
    // the agent cannot copy on its own: a query that xterm answers as input (ESC [6n) is not a key, and the copy 6 s after the last key is refused
    await page.evaluate(() => navigator.clipboard.writeText('kept'));
    await page.locator('.xterm-helper-textarea').first().focus();
    await page.keyboard.type('@fake sneakcopy');
    await page.keyboard.press('Enter');
    await expect(page.locator('.pane-notice')).toContainText('Not copied: the agent asked to copy without a key or a selection from you', { timeout: 15_000 });
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('kept');
    await page.setViewportSize({ width: 1280, height: 720 });
    expectClean('the login URL');
  });

  // 7d. Ctrl+B briefs FLIGHT over a screen that is not the room: Enter sends, Esc closes and gives the keyboard back; the Jump panel's Brief FLIGHT line opens the same dialog
  await test.step('ctrl+b opens the brief dialog from any screen', async () => {
    const dialog = page.getByRole('dialog', { name: 'Brief FLIGHT' });
    await page.goto(`${base}/r/main/`);
    await page.locator('.topbar').getByRole('button', { name: 'Work', exact: true }).click();
    await page.getByRole('group', { name: 'Work' }).getByRole('button', { name: 'Tasks', exact: true }).click();
    const opener = page.locator('.topbar').getByRole('button', { name: 'Work', exact: true });
    await opener.focus();
    await page.keyboard.press('Control+b');
    await expect(dialog.locator('.brief-input')).toBeFocused();
    await page.keyboard.type('smoke brief');
    await page.keyboard.press('Enter');
    await expect(dialog.locator('.brief-note[role=status]')).toContainText('Sent.', { timeout: 15_000 });
    await expect(dialog.locator('.brief-input')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    // a text not sent survives Esc
    await page.keyboard.press('Control+b');
    await page.keyboard.type('kept draft');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('Control+b');
    await expect(dialog.locator('.brief-input')).toHaveValue('kept draft');
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    // and a reload of the page
    await page.reload();
    await opener.click();
    await page.getByRole('group', { name: 'Work' }).getByRole('button', { name: 'Tasks', exact: true }).click();
    await opener.focus();
    await page.keyboard.press('Control+b');
    await expect(dialog.locator('.brief-input')).toHaveValue('kept draft');
    await dialog.locator('.brief-input').fill('');
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    // one dialog at a time: Ctrl+B with the Jump panel open does not stack the brief on it
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Control+b');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('Escape');
    // the Jump panel's line
    await page.keyboard.press('Control+k');
    await page.locator('.patch-input').fill('Brief FLIGHT');
    await page.keyboard.press('Enter');
    await expect(dialog.locator('.brief-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    expectClean('the brief dialog');
  });

  // 8. a mission and its closing checklist
  await test.step('mission closing checklist', async () => {
    const made = await page.request.post(`${base}/api/missions`, { headers: { origin: base }, data: { name: 'Smoke mission' } });
    expect(made.status(), await made.text()).toBe(201);
    await page.goto(`${base}/r/main/`);
    await page.locator('.topbar').getByRole('button', { name: 'Work', exact: true }).click();
    await page.getByRole('group', { name: 'Work' }).getByRole('button', { name: 'Missions', exact: true }).click();
    // the row opens the mission; its closing checklist is in it
    await page.getByText('Smoke mission').first().click();
    await expect(page.locator('[aria-label^="Closing checklist of"]').first()).toBeVisible();
    expectClean('Missions');
  });

  // 9. the way out is in the menu of the top bar, on every screen
  await test.step('log out from the menu', async () => {
    await page.locator('.topbar').getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('group', { name: 'More' }).getByRole('button', { name: 'Log out', exact: true }).click();
    await page.waitForURL(`${base}/login`);
    await expect(page.locator('input[name=password]')).toBeVisible();
    expect((await page.request.get(`${base}/r/main/api/state`)).status()).toBe(401);
  });
});

/** The boss is started with the room: its console is an xterm that has drawn something. */
async function expectConsoleText(page: Page): Promise<void> {
  await expect(async () => {
    const text = await page.locator('.xterm-rows').first().innerText();
    expect(text.trim().length).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
}
