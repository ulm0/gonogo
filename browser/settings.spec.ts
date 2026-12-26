/*
 * Settings (docs/shell-spec.md, "Flight Rules"): the ways to a setting, in a real browser. A word in "Find a setting" opens the row, an address of a group
 * that was renamed still lands, a feature that is off is turned on in its own row, and on a desktop no row runs as wide as the window with its value far
 * from its name (geometry.ts, settingsRows). The phone's list of groups is in phone.spec.ts. Runs the built server with the stand-in agent, like smoke.spec.ts.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { settingsRows } from './geometry.js';

const PASSWORD = 'settings-test-password-1';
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
  home = await mkdtemp(join(tmpdir(), 'gn-set-'));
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

test('a setting is found by a word, an old address lands on the new group, Knowledge is turned on in its own row, and no row runs wide', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => void (message.type() === 'error' && problems.push(`console: ${message.text()}`)));
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/setup`);
  await page.locator('input[name=token]').fill(readFileSync(join(home, 'setup-token'), 'utf8').trim());
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit], form input[type=submit]').first().click();
  await page.waitForURL((url) => url.pathname === '/r/main/');
  // a new home opens in the Simple room; the top bar with its Settings key is the full one
  expect((await page.request.put(`${base}/api/page-mode`, { headers: { origin: base }, data: { mode: 'full' } })).ok()).toBe(true);
  await page.goto(`${base}/r/main/`);
  await page.locator('.topbar').getByRole('button', { name: 'Settings', exact: true }).click();
  const shown = page.locator('.lay-group:not([hidden])');
  const find = page.getByRole('searchbox', { name: 'Find a setting' });

  await test.step('a desktop with no group in the address shows the first one', async () => {
    await expect(page.locator('.lay-group-nav a[aria-current="true"]')).toHaveAttribute('href', '#/rules/room');
    await expect(shown.locator('.lay-group-title')).toHaveText('Room');
  });

  await test.step('"password" and Enter: the Password row of Account is open and has the keyboard', async () => {
    await find.fill('password');
    // while a word is typed the results stand in for the groups
    await expect(page.getByRole('list', { name: 'Settings found' }).locator('.lay-found-name').first()).toHaveText('Password');
    await expect(shown).toBeHidden();
    await find.press('Enter');
    await expect(page).toHaveURL(`${base}/r/main/#/rules/account`);
    await expect(find).toHaveValue('');
    await expect(shown.locator('.lay-group-title')).toHaveText('Account');
    const row = shown.locator('details.lay-row[data-row="password"]');
    await expect(row).toHaveAttribute('open', '');
    await expect(row.locator('> summary')).toBeFocused();
    await expect(row.getByLabel('Current password')).toBeVisible();
    // no other row of the group opened with it
    await expect(shown.locator('details.lay-row[open]')).toHaveCount(1);
  });

  await test.step('a word that matches nothing says so, and Escape brings the groups back', async () => {
    await find.fill('zzzqq');
    await expect(page.getByText('Nothing matches "zzzqq". Try another word, or ask in Help.')).toBeVisible();
    await find.press('Escape');
    await expect(find).toHaveValue('');
    await expect(shown.locator('.lay-group-title')).toHaveText('Account');
  });

  await test.step('the old address #/rules/security lands on #/rules/account', async () => {
    await page.goto(`${base}/r/main/#/rules/room`);
    await expect(shown.locator('.lay-group-title')).toHaveText('Room');
    await page.goto(`${base}/r/main/#/rules/security`);
    await expect(page).toHaveURL(`${base}/r/main/#/rules/account`);
    await expect(shown.locator('.lay-group-title')).toHaveText('Account');
    await expect(page.locator('.lay-group-nav a[aria-current="true"]')).toHaveAttribute('href', '#/rules/account');
    // and after a reload, as a bookmark opens it
    await page.goto(`${base}/r/main/#/rules/budget`);
    await page.reload();
    await expect(page).toHaveURL(`${base}/r/main/#/rules/spending`);
    await expect(shown.locator('.lay-group-title')).toHaveText('Spending and limits');
  });

  await test.step('Knowledge is off in a new room: its row turns it on', async () => {
    await page.locator('.lay-group-nav a[href="#/rules/knowledge"]').click();
    const row = shown.locator('.lay-row[data-row="knowledge"]');
    // the row stays in its place and says Off: no block, no key to open
    await expect(row).toHaveAttribute('data-off', '');
    await expect(row.locator('.lay-row-now')).toHaveText('Off');
    await expect(row.locator('.lay-row-body')).toHaveCount(0);
    await row.getByRole('switch', { name: 'Turn on Knowledge' }).click();
    // a plan that says something waits for the key; one that says nothing is applied at once
    const confirm = row.locator('.feat-plan').getByRole('button', { name: 'Turn on', exact: true });
    const fold = shown.locator('details.lay-row[data-row="knowledge"]');
    await expect(confirm.or(fold).first()).toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    // the password is asked again when the last check is old; a session this new is not asked
    const stepUp = page.locator('.stepup[role=dialog]');
    if (await stepUp.waitFor({ timeout: 1500 }).then(() => true, () => false)) {
      await stepUp.getByLabel('Password').fill(PASSWORD);
      await stepUp.locator('button[type=submit]').click();
    }
    // the same row is now a setting: it folds open on its block, and the server holds the switch
    await expect(fold).toBeVisible();
    await expect(fold).not.toHaveAttribute('data-off');
    await expect(fold.locator('.lay-row-now')).not.toHaveText(/^(Off|…)$/);
    await fold.locator('> summary').click();
    await expect(fold.locator('.lay-row-body > *').first()).toBeVisible();
    expect(await fold.getByRole('alert').allTextContents()).toEqual([]);
    const features = (await (await page.request.get(`${base}/api/features`)).json()) as { off: string[] };
    expect(features.off).not.toContain('knowledge-anchors');
    // the other row of the group was not touched
    await expect(shown.locator('.lay-row[data-row="semantic"]')).toHaveAttribute('data-off', '');
  });

  await test.step('on a desktop no row is wider than 800 px and a value starts within 480 px of its name', async () => {
    const groups = await page.locator('.lay-group-nav a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    expect(groups).toHaveLength(9);
    for (const width of [1920, 1440, 1024]) {
      await page.setViewportSize({ width, height: width === 1920 ? 1080 : 900 });
      for (const href of groups) {
        await page.locator(`.lay-group-nav a[href="${href}"]`).click();
        await expect(shown.locator('.lay-group-body .lay-row').first()).toBeVisible();
        await shown.locator('details.lay-row').evaluateAll((rows) => rows.forEach((row) => ((row as HTMLDetailsElement).open = true)));
        expect(await settingsRows(page), `${href} at ${width} px`).toEqual([]);
        // the column of rows is beside the list, not in the middle of the window
        const left = await shown.evaluate((group) => group.getBoundingClientRect().left - (document.querySelector('.lay-group-nav')?.getBoundingClientRect().right ?? 0));
        expect(left, `${href} at ${width} px: the rows start beside the list`).toBeLessThanOrEqual(48);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${href} at ${width} px scrolls sideways`).toBeLessThanOrEqual(0);
      }
    }
  });

  expect(problems).toEqual([]);
});
