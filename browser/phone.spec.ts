/*
 * The phone (t80): at 390 and 360 px wide a room on the list can be tapped and opens, the top bar of a room has no key over another, and the page does not
 * scroll sideways. A key pushed over its neighbour by a bar that was too wide for the phone passed every test: jsdom has no layout. Runs the built server
 * with the stand-in agent, like smoke.spec.ts.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'phone-test-password-1';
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
  home = await mkdtemp(join(tmpdir(), 'gn-phone-'));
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

/** A phone: a touch screen of this size, signed in with the account the first test makes. */
async function phone(browser: Browser, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`${base}/setup`);
  if (page.url().includes('/setup')) {
    await page.locator('input[name=token]').fill(readFileSync(join(home, 'setup-token'), 'utf8').trim());
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.locator('form button[type=submit], form input[type=submit]').first().click();
    // with one room the setup lands in it (/ then /r/main/): wait for the room, not just for leaving /setup
    await page.waitForURL((url) => url.pathname === '/r/main/');
  } else {
    await page.goto(`${base}/login`);
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.locator('form button[type=submit], form input[type=submit]').first().click();
    // with one room the list is not shown: "/" goes straight into main. Wait for the room, or a goto now is cut off by that move
    await page.waitForURL((url) => url.pathname === '/r/main/');
  }
  // a new home opens in the Simple room (simple.spec.ts walks it on a phone too); these tests are about the full one
  expect((await page.request.put(`${base}/api/page-mode`, { headers: { origin: base }, data: { mode: 'full' } })).ok()).toBe(true);
  return page;
}

test('the settings on a phone: the list of groups is the first screen, a group is a screen of its own, and no failed request while a feature is off', async ({ browser }) => {
  const page = await phone(browser, 390, 844);
  await expect(page.locator('.lamp')).toHaveAttribute('data-link', 'up', { timeout: 30_000 });
  // Knowledge anchors and Search by meaning are off in a new room: their routes answer 404, so the page must not ask
  const failed: string[] = [];
  page.on('response', (r) => void (r.status() >= 400 && failed.push(`${r.status()} ${new URL(r.url()).pathname}`)));
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Settings', exact: true }).tap();
  // the first screen: the list of the nine groups with the search field, and no group open
  await expect(page).toHaveURL(`${base}/r/main/#/rules`);
  const list = page.getByRole('navigation', { name: 'Groups of settings' });
  await expect(list).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find a setting' })).toBeVisible();
  const shown = page.locator('.lay-group:not([hidden])');
  await expect(shown).toHaveCount(0);
  expect(await list.evaluate((nav) => nav.scrollWidth <= nav.clientWidth), 'the groups run off the edge').toBe(true);
  const lines = await list.locator('a').evaluateAll((links) => links.map((link) => ({ name: link.querySelector('.lay-group-name')?.textContent ?? '', holds: link.querySelector('.lay-group-holds')?.textContent ?? '', height: link.getBoundingClientRect().height })));
  expect(lines.map((line) => line.name)).toEqual(['Room', 'Agents', 'Sandbox', 'Spending and limits', 'Notifications', 'Connections', 'Knowledge', 'Account', 'System']);
  for (const line of lines) {
    expect(line.holds, `${line.name} says what is in it`).not.toBe('');
    expect(line.height, `the line of ${line.name}`).toBeGreaterThanOrEqual(44);
  }
  // a group is a screen of its own: the list is gone, and the key All settings or the Back of the browser returns to it
  const back = [() => page.getByRole('button', { name: 'All settings', exact: true }).tap(), () => page.goBack()];
  for (const [i, [id, group]] of ([['knowledge', 'Knowledge'], ['system', 'System']] as const).entries()) {
    await list.locator(`a[href="#/rules/${id}"]`).tap();
    await expect(page).toHaveURL(`${base}/r/main/#/rules/${id}`);
    await expect(page.getByRole('heading', { name: group, exact: true })).toBeVisible();
    await expect(shown).toHaveCount(1);
    await expect(list).toHaveCount(0);
    expect((await page.getByRole('button', { name: 'All settings', exact: true }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await shown.locator('details.lay-row').evaluateAll((rows) => rows.forEach((row) => ((row as HTMLDetailsElement).open = true)));
    // every row has its value: nothing is still asked for
    await expect(shown.locator('.lay-row-now', { hasText: /^…$/ })).toHaveCount(0);
    await back[i]!();
    await expect(page).toHaveURL(`${base}/r/main/#/rules`);
    await expect(list).toBeVisible();
    await expect(shown).toHaveCount(0);
  }
  // the row of the feature switches is in Room
  await list.locator('a[href="#/rules/room"]').tap();
  await expect(shown.locator('.lay-row[data-row="features"] .lay-row-name')).toBeVisible();
  expect(failed).toEqual([]);
  await page.context().close();
});

/** The boxes of what the top bar shows, and the pairs of them that cross. */
async function crossings(page: Page): Promise<{ boxes: number; crossing: string[]; sideways: boolean }> {
  return page.locator('.topbar').evaluate((bar) => {
    const items = [...bar.children].filter((el) => getComputedStyle(el).display !== 'none').map((el) => ({ name: (el.getAttribute('aria-label') ?? el.textContent ?? el.className).trim().slice(0, 24), box: el.getBoundingClientRect() }));
    const crossing: string[] = [];
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i]!.box;
        const b = items[j]!.box;
        // a pixel of slack for the rounding of the layout
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) crossing.push(`${items[i]!.name} / ${items[j]!.name}`);
      }
    }
    return { boxes: items.length, crossing, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
}

for (const [width, height] of [
  [390, 844],
  [360, 780],
] as const) {
  test(`${width} px: the list opens a room by a tap on its key or its card, and no key of the top bar is over another`, async ({ browser }) => {
    const page = await phone(browser, width, height);
    // the list of rooms (asked for: with one room "/" opens main)
    await page.goto(`${base}/?list`);
    await expect(page.locator('a[href="/r/main/"]').first()).toBeVisible();
    expect(await crossings(page)).toMatchObject({ crossing: [], sideways: false });
    // every key is inside its card (a card cut short let its keys spill over the next block), and the empty-state text stays in its box
    const spill = await page.locator('.rl-card').evaluateAll((cards) =>
      cards.flatMap((card) => {
        const box = card.getBoundingClientRect();
        return [...card.querySelectorAll('a, button, p, .tile-sub')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.bottom > box.bottom + 1 || r.right > box.right + 1);
        }).map((el) => `${el.textContent?.slice(0, 20)} leaves its card`);
      }),
    );
    expect(spill).toEqual([]);
    // a tap on the OPEN key
    await page.locator('a[href="/r/main/"]').first().tap();
    await page.waitForURL(`${base}/r/main/`);
    // a room: the bar, the keys, the Rooms key at 44 px
    await expect(page.locator('.topbar')).toBeVisible();
    await expect(page.locator('.lamp')).toHaveAttribute('data-link', 'up', { timeout: 30_000 });
    const room = await crossings(page);
    expect(room.crossing, 'keys over each other in the bar of a room').toEqual([]);
    expect(room.sideways, 'the page scrolls sideways').toBe(false);
    const strip = page.locator('section[aria-label="Status of the room"] > div').first();
    expect(await strip.evaluate((row) => row.scrollWidth <= row.clientWidth), 'a chip of the status strip is cut at the edge').toBe(true);
    const rooms = page.locator('.topbar a[aria-label="Rooms"]');
    expect((await rooms.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    // in words, not a drawing: the key and the light
    expect((await rooms.innerText()).trim().toLowerCase()).toBe('rooms');
    expect((await page.locator('.lamp').innerText()).trim().toLowerCase()).toBe('online');
    // the keys over the agents say what they do in words
    for (const [name, words] of [['Hire agent', '+ Hire'], ['Layout of the room', 'Layout']] as const) {
      expect((await page.getByRole('button', { name, exact: true }).first().innerText()).trim().toLowerCase()).toBe(words.toLowerCase());
    }
    // the Rooms key goes back to the list, and a tap on the card (its name) opens the room again
    await rooms.tap();
    await page.waitForURL(`${base}/`);
    await page.locator('.rl-card .rl-name').first().tap();
    await page.waitForURL(`${base}/r/main/`);
    await page.context().close();
  });
}

test('390 px: Back leaves an open console for the room, and closes Help and nothing else', async ({ browser }) => {
  const page = await phone(browser, 390, 844);
  await page.getByRole('button', { name: 'Open console', exact: true }).tap();
  await expect(page).toHaveURL(`${base}/r/main/#/console/flight`);
  await expect(page.locator('.topbar')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(`${base}/r/main/`);
  await expect(page.locator('.topbar')).toBeVisible();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: /^messages/i }).tap();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'More', exact: true }).tap();
  await page.getByRole('group', { name: 'More' }).getByRole('button', { name: 'Help', exact: true }).tap();
  const help = page.getByRole('dialog', { name: 'Help' });
  await expect(help.getByText('What you ask for, in the box at the top of the room. It goes to FLIGHT.')).toBeVisible();
  expect(await help.evaluate((el) => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth), 'Help fits the phone').toBe(true);
  await page.evaluate(() => history.back());
  await expect(help).toHaveCount(0);
  await expect(page).toHaveURL(`${base}/r/main/#/comms/inbox`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Messages']);
  await page.context().close();
});

test('390 px: a finger beside a check box of the hire form still ticks it (44 px), and No position is the first tile', async ({ browser }) => {
  const page = await phone(browser, 390, 844);
  await page.getByRole('button', { name: 'Hire agent', exact: true }).first().tap();
  await expect(page.locator('.staff-pick .tile').first()).toContainText('NO POSITION');
  await page.locator('summary', { hasText: 'More settings' }).tap();
  const boxes = page.locator('.staff-check input:visible');
  expect(await boxes.count()).toBeGreaterThan(0);
  const missed = await boxes.evaluateAll((inputs) =>
    inputs.flatMap((input) => {
      input.scrollIntoView({ block: 'center' });
      const r = input.getBoundingClientRect();
      const at = [[0, 0], [0, -20], [0, 20], [20, 0]] as const;
      return at
        .filter(([x, y]) => {
          const hit = document.elementFromPoint(r.x + r.width / 2 + x, r.y + r.height / 2 + y);
          return hit !== input && ![...((input as HTMLInputElement).labels ?? [])].some((label) => label.contains(hit));
        })
        .map(([x, y]) => `${input.id} at ${x},${y}`);
    }),
  );
  expect(missed).toEqual([]);
  await page.context().close();
});
