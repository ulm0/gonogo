/*
 * The first screen of a new home: the Simple room. A person who has only just started gonogo sees one question, what it builds and what it may
 * spend, FLIGHT's answer as text, and the way to the full room. Runs the built server with the stand-in agent, like smoke.spec.ts.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { overlaps } from './geometry.js';

const PASSWORD = 'simple-test-password-1';
const ROOT = resolve(import.meta.dirname, '..');

interface Gonogo {
  base: string;
  home: string;
  project: string;
  /** The address gonogo prints, with the key of a home that has no login yet. */
  link: string;
  stop(): Promise<void>;
}

const freePort = (): Promise<number> =>
  new Promise((done, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });

/** A gonogo on a home of its own, started in a project folder of its own. */
async function gonogo(env: Record<string, string> = {}, prepare: (home: string) => Promise<void> = async () => undefined): Promise<Gonogo> {
  // a short path: the server's unix socket lives under the home, and a socket path is limited to about 100 bytes
  const home = await mkdtemp(join(tmpdir(), 'gn-simple-'));
  const project = await realpath(await mkdtemp(join(tmpdir(), 'gn-shop-')));
  await prepare(home);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let output = '';
  const server: ChildProcess = spawn(process.execPath, [join(ROOT, 'bin/gonogo.js'), '--port', String(port), '--no-update-check'], {
    cwd: project,
    env: { ...process.env, GONOGO_HOME: home, GONOGO_AGENT_CMD: `${process.execPath} ${join(ROOT, 'test/fake-claude.mjs')}`, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  server.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const stop = async (): Promise<void> => {
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    if (server.exitCode === null) server.kill('SIGKILL');
    await rm(home, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  };
  const end = Date.now() + 60_000;
  for (;;) {
    // no login yet: the address with the browser token opens the room
    if (/gonogo ready: /.test(output) && existsSync(join(home, 'setup-token'))) return { base, home, project, link: `${base}/#token=${readFileSync(join(home, 'token'), 'utf8').trim()}`, stop };
    if (Date.now() > end) {
      await stop();
      throw new Error(`the server did not come up:\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function setUpLogin(page: Page, at: Gonogo): Promise<void> {
  await page.goto(`${at.base}/setup`);
  await page.locator('input[name=token]').fill(readFileSync(join(at.home, 'setup-token'), 'utf8').trim());
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit], form input[type=submit]').first().click();
  await page.waitForURL((url) => url.pathname === '/r/main/');
}

const question = (page: Page) => page.getByRole('textbox', { name: 'What do you want built?' });
const answer = (page: Page) => page.getByRole('region', { name: 'What FLIGHT answered' });
const terminal = (page: Page) => page.locator('.xterm');
const fullRoom = (page: Page) => page.locator('.room-tile').first();

async function brief(page: Page, text: string): Promise<void> {
  await question(page).fill(text);
  await question(page).press('Enter');
  await expect(question(page)).toHaveValue('');
}

/** No key over another and nothing wider than the page, at a phone, a desktop and a wide screen. */
async function fits(page: Page, what: string): Promise<void> {
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    expect(await overlaps(page), `${what} at ${size.width} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what} at ${size.width} px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test('a new home: the login strip, a brief, the answer, the terminal, a limit, the folder, the full room and back', async ({ page }) => {
  test.setTimeout(180_000);
  const at = await gonogo();
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  try {
    await test.step('before the login: the strip is the only thing to do beside the question', async () => {
      await page.goto(at.link);
      await expect(page.getByRole('complementary', { name: 'Set up your login' })).toBeVisible();
      await expect(question(page)).toBeVisible();
      await expect(page.locator('.simple-later, .commission')).toHaveCount(0);
      await fits(page, 'the room with the login strip');
    });

    await test.step('after it: the question has the keyboard, and the page says what comes where', async () => {
      await setUpLogin(page, at);
      await expect(page.getByRole('complementary', { name: 'Set up your login' })).toHaveCount(0);
      await expect(question(page)).toBeFocused();
      await expect(page.getByText(`Builds in ${at.project}`)).toBeVisible();
      await expect(page.getByText('Spending: no limit')).toBeVisible();
      await expect(answer(page).getByText('Nothing said yet. What FLIGHT answers shows here.')).toBeVisible({ timeout: 30_000 });
      await expect(terminal(page)).toHaveCount(0);
      await expect(page.locator('.simple-later, .commission')).toHaveCount(0);
      await expect(fullRoom(page)).toHaveCount(0);
      await fits(page, 'the new room');
    });

    await test.step('a brief: the answer is text on the page', async () => {
      await brief(page, 'A booking page for my shop.\n@fake say The booking page is ready. Open index.html to see it.');
      await expect(answer(page).getByText('The booking page is ready. Open index.html to see it.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(answer(page).getByText('finished', { exact: true })).toBeVisible();
      await expect(terminal(page)).toHaveCount(0);
      await expect(page.locator('.simple-later')).toHaveCount(1);
      await fits(page, 'the answer');
    });

    await test.step('the terminal opens and closes', async () => {
      await page.getByRole('button', { name: 'Open terminal', exact: true }).click();
      await expect(async () => expect((await page.locator('.xterm-rows').first().innerText()).trim().length).toBeGreaterThan(0)).toPass({ timeout: 30_000 });
      // xterm swallows Tab: this is the keyboard way out, with FLIGHT alone there is no list to go to
      await page.locator('.xterm-helper-textarea').first().focus();
      await page.keyboard.press('Alt+Shift+T');
      await expect(page.getByRole('button', { name: 'Hide terminal', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(terminal(page)).toHaveCount(0);
    });

    await test.step('a limit on spending: a wrong amount is named, a right one is on the line', async () => {
      await page.getByRole('button', { name: 'Set a limit on spending' }).click();
      const amount = page.getByLabel('Dollars a day');
      await amount.fill('0');
      await amount.press('Enter');
      await expect(page.getByRole('dialog', { name: 'Limit on spending' }).getByRole('alert')).toBeVisible();
      await amount.fill('10,50');
      await amount.press('Enter');
      await expect(page.getByText('Spending: at most $10.50 a day')).toBeVisible();
      await expect(amount).toHaveCount(0);
    });

    await test.step('the folder: its panel opens on the project folder, and Escape gives the keyboard back', async () => {
      const change = page.getByRole('button', { name: 'Change the folder FLIGHT works in' });
      await change.click();
      const panel = page.getByRole('dialog', { name: 'Project folder' });
      await expect(panel.getByRole('textbox', { name: 'Folder' })).toHaveValue(at.project);
      expect(await overlaps(page), 'the folder panel').toEqual([]);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(change).toBeFocused();
    });

    await test.step('another folder: a wrong one is named once, a right one restarts FLIGHT there with one key, and its answer stays', async () => {
      await page.getByRole('button', { name: 'Change the folder FLIGHT works in' }).click();
      const panel = page.getByRole('dialog', { name: 'Project folder' });
      const folder = panel.getByRole('textbox', { name: 'Folder' });
      await folder.fill(join(at.project, 'nope'));
      await folder.press('Enter');
      await expect(panel.getByText('does not exist on this computer')).toHaveCount(1);
      await page.waitForTimeout(700);
      await expect(panel.getByText('does not exist on this computer')).toHaveCount(1);
      await mkdir(join(at.project, 'bakery'));
      await folder.fill(join(at.project, 'bakery'));
      await panel.getByRole('button', { name: 'Use this folder and restart FLIGHT' }).click();
      await expect(page.getByText(`Builds in ${join(at.project, 'bakery')}`)).toBeVisible({ timeout: 30_000 });
      await expect(panel).toHaveCount(0);
      await expect(page.getByText('Waits for a restart of FLIGHT')).toHaveCount(0);
      await expect(answer(page).getByText('finished', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(answer(page).getByText('The booking page is ready. Open index.html to see it.', { exact: true })).toBeVisible();
    });

    await test.step('a reload keeps the room simple, and does not take the keyboard after the first brief', async () => {
      await page.reload();
      await expect(answer(page).getByText('The booking page is ready. Open index.html to see it.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(question(page)).not.toBeFocused();
    });

    await test.step('a go or no-go is answered here', async () => {
      // long enough for a "Show all" key of its own, which is not the key of the terminal
      await brief(page, `Put it online. ${'It is for my shop. '.repeat(25)}\n@fake permission Bash 1000\n@fake say It is online.`);
      await page.getByRole('button', { name: /^GO\b/ }).click({ timeout: 30_000 });
      // the terminal goes with the question: the keyboard is on the key that opens it, not lost
      await expect(page.getByRole('button', { name: 'Open terminal', exact: true })).toBeFocused();
      await expect(answer(page).getByText('It is online.', { exact: true })).toBeVisible({ timeout: 30_000 });
    });

    await test.step('the answer before that is behind a key', async () => {
      const before = answer(page).getByText('The booking page is ready. Open index.html to see it.', { exact: true });
      await expect(before).toHaveCount(0);
      await answer(page).getByRole('button', { name: 'Show earlier' }).click();
      await expect(before).toBeVisible();
      await answer(page).getByRole('button', { name: 'Hide earlier' }).click();
      await expect(before).toHaveCount(0);
      // the room is drawn anew when the page becomes as narrow as a phone, so the answers are opened again there
      await page.setViewportSize({ width: 390, height: 844 });
      await answer(page).getByRole('button', { name: 'Show earlier' }).click();
      await expect(before).toBeVisible();
      expect(await overlaps(page), 'the earlier answers at 390 px').toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the earlier answers at 390 px').toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 1280, height: 800 });
    });

    await test.step('the full room, for every browser: a second page follows, and a reload keeps it', async () => {
      const second = await page.context().newPage();
      await second.goto(`${at.base}/r/main/`);
      await expect(question(second)).toBeVisible({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Show the full room' }).click();
      await expect(fullRoom(page)).toBeVisible();
      await expect(fullRoom(second)).toBeVisible();
      await second.close();
      await page.reload();
      await expect(fullRoom(page)).toBeVisible();
      await expect(question(page)).toHaveCount(0);
    });

    await test.step('Layout brings Simple back, and Settings has the same choice', async () => {
      await page.getByRole('button', { name: 'Layout of the room' }).first().click();
      await page.getByRole('group', { name: 'Room view' }).getByRole('button', { name: 'Simple', exact: true }).click();
      await expect(question(page)).toBeVisible();
      await page.reload();
      await expect(question(page)).toBeVisible();
      await page.locator('.topbar').getByRole('button', { name: 'Settings', exact: true }).click();
      // the two keys sit in the row: nothing to open first
      const row = page.locator('.lay-row[data-row="room-view"]');
      await row.getByRole('button', { name: 'Full', exact: true }).click();
      await expect(row.getByRole('button', { name: 'Full', exact: true })).toHaveAttribute('aria-pressed', 'true');
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await at.stop();
  }
});

test('FLIGHT asks to trust the folder: the page says so and its terminal is open to answer', async ({ page }) => {
  const at = await gonogo({ FAKE_CLAUDE_DIALOG: 'trust' });
  try {
    await setUpLogin(page, at);
    await expect(page.getByText('Answer it in the terminal below.')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.xterm-rows').first()).toContainText('Yes, I trust this folder', { timeout: 30_000 });
    await expect(page.getByRole('button', { name: /^(Open|Hide) terminal$/ })).toHaveCount(0);
    await fits(page, 'the trust question');
    await page.locator('.xterm-helper-textarea').first().focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(answer(page).getByText('Nothing said yet. What FLIGHT answers shows here.')).toBeVisible({ timeout: 30_000 });
    await expect(terminal(page)).toHaveCount(0);
  } finally {
    await at.stop();
  }
});

test('more agents: a list, one press shows one; FLIGHT stopped: Start is on the page', async ({ page }) => {
  const at = await gonogo();
  try {
    await setUpLogin(page, at);
    const made = await page.request.post(`${at.base}/api/agents`, { headers: { origin: at.base }, data: { name: 'ana', role: 'Builds the pages', dir: at.project, mode: 'default' } });
    expect(made.ok(), await made.text()).toBe(true);
    const agents = page.getByRole('region', { name: 'Agents', exact: true });
    const ana = agents.getByRole('button', { name: /^ana,/ });
    await page.getByRole('button', { name: 'Open terminal', exact: true }).click();
    await expect(terminal(page)).toHaveCount(1);
    await ana.click();
    await expect(page.getByRole('region', { name: 'What ANA answered' })).toBeVisible();
    await expect(ana).toBeFocused();
    await fits(page, 'the room with two agents');
    // one current agent: the box writes to the one on the card, and stays with it after a send
    await expect(page.getByLabel('Send to')).toHaveValue('ana');
    await brief(page, 'Start with the menu.\n@fake say The **menu** is there.');
    await expect(page.getByRole('region', { name: 'What ANA answered' }).getByText('The menu is there.', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Send to')).toHaveValue('ana');
    // the key that briefs FLIGHT does so while the box is for ana: in a dialog
    const flightBox = page.getByRole('dialog', { name: 'Brief FLIGHT' });
    await page.keyboard.press('Control+b');
    await expect(flightBox.getByLabel('Send to')).toHaveValue('boss');
    await page.keyboard.press('Escape');
    // git for ana's folder is asked of FLIGHT too, not of ana
    await page.getByRole('button', { name: 'Open files', exact: true }).click();
    await page.getByRole('navigation', { name: 'Files and git' }).getByRole('button', { name: 'Git' }).click();
    await page.getByRole('button', { name: 'Ask FLIGHT to set up git' }).click();
    await expect(flightBox.getByLabel('Send to')).toHaveValue('boss');
    await expect(flightBox.getByRole('textbox')).toHaveValue(`Set up git in ${at.project}: start a repository, leave out what does not belong in it, and save what is there now as the first commit.`);
    await page.keyboard.press('Enter');
    await expect(flightBox.getByRole('status')).toContainText('FLIGHT', { timeout: 30_000 });
    await page.keyboard.press('Escape');
    await page.goBack();
    await page.goBack();
    await expect(page.getByLabel('Send to')).toHaveValue('ana');
    await agents.getByRole('button', { name: /^flight,/ }).click();
    await expect(answer(page).getByText(/^Set up git in /)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Send to')).toHaveValue('boss');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Jump to…', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'More', exact: true })).toBeFocused();
    await agents.getByRole('button', { name: /^flight,/ }).click();
    expect((await page.request.post(`${at.base}/api/agents/flight/stop`, { headers: { origin: at.base } })).ok()).toBe(true);
    await expect(answer(page).getByText('FLIGHT is not running.')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(answer(page).getByText('Nothing said yet. What FLIGHT answers shows here.')).toBeVisible({ timeout: 30_000 });
  } finally {
    await at.stop();
  }
});

test('a home that was there before opens in the full room', async ({ page }) => {
  // what an upgrade finds: a room with agents and no page-mode.json
  const at = await gonogo({}, async (home) => {
    await mkdir(home, { recursive: true });
    await writeFile(join(home, 'agents.json'), JSON.stringify({ version: 1, agents: [] }));
  });
  try {
    await setUpLogin(page, at);
    await expect(fullRoom(page)).toBeVisible({ timeout: 30_000 });
    await expect(question(page)).toHaveCount(0);
  } finally {
    await at.stop();
  }
});
