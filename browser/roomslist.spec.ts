/*
 * The list of rooms, measured (0.29.0): START ALL and STOP ALL touched the count and each other, the Name field of the new-room form sat lower than ID,
 * and ADD ROOM was wider than CANCEL. Every test passed: none of them holds a ruler. This one does, at a wide desktop, a small one and a phone, on a list
 * with a stopped room and a long name. Runs the built server with the stand-in agent, like smoke.spec.ts.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'rooms-list-password-1';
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

test.beforeAll(async ({ browser }) => {
  // a short path: the server's unix socket lives under the home, and a socket path is limited to about 100 bytes
  home = await mkdtemp(join(tmpdir(), 'gn-list-'));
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
  // the account, then three more rooms: a short name, a name of the full 40 characters, and one that is stopped (so START ALL is there too)
  const page = await signedIn(browser, 1280, 800);
  const api = (path: string, data: object) => page.request.post(`${base}${path}`, { headers: { origin: base }, data });
  expect((await api('/api/rooms', { id: 'a', name: 'A' })).status()).toBe(201);
  expect((await api('/api/rooms', { id: 'long-room-id-abcdefghijk', name: 'Quarterly planning and release notes 26Q4' })).status()).toBe(201);
  expect((await api('/api/rooms', { id: 'team-alpha', name: 'Team Alpha' })).status()).toBe(201);
  await expect.poll(async () => ((await (await page.request.get(`${base}/api/rooms`)).json()) as { rooms: Array<{ id: string; state: string }> }).rooms.find((r) => r.id === 'team-alpha')?.state, { timeout: 60_000 }).toBe('running');
  expect((await api('/api/rooms/team-alpha/stop', {})).status()).toBe(200);
  await page.context().close();
});

test.afterAll(async () => {
  server?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
  if (server && server.exitCode === null) server.kill('SIGKILL');
  await rm(home, { recursive: true, force: true });
});

/** A browser of this size with the session of the account (made at the first call). */
async function signedIn(browser: Browser, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, ...(width < 700 ? { hasTouch: true, isMobile: true } : {}) });
  const page = await context.newPage();
  await page.goto(`${base}/setup`);
  if (page.url().includes('/setup')) {
    await page.locator('input[name=token]').fill(readFileSync(join(home, 'setup-token'), 'utf8').trim());
    await page.locator('input[name=password]').fill(PASSWORD);
  } else {
    await page.goto(`${base}/login`);
    await page.locator('input[name=password]').fill(PASSWORD);
  }
  await page.locator('form button[type=submit]').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login') && !url.pathname.startsWith('/setup') && !url.pathname.startsWith('/api/'));
  return page;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
}
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((all) =>
    all.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width };
    }),
  );

for (const [width, height] of [
  [1920, 1080],
  [1024, 768],
  [390, 844],
] as const) {
  test(`${width} px: the head keys stand apart, the form's fields and keys line up, no key or state word is cut, and the bar is the column of the page`, async ({ browser }) => {
    const page = await signedIn(browser, width, height);
    const hit = (selector: string): Promise<void> => (width < 700 ? page.locator(selector).tap() : page.locator(selector).click());
    await page.goto(`${base}/?list`);
    await expect(page.locator('#rooms > li')).toHaveCount(4);
    await expect(page.locator('[data-f="start-all"]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    // every measure below is a soft one: a run that fails names all the faults of the page, not the first
    // the count, START ALL and STOP ALL: the same space between them, and some
    const [count, startAll, stopAll] = (await boxes(page, '#sum [data-slot=badge], #sum [data-slot=button]')) as [Box, Box, Box];
    const first = startAll.left - count.right;
    const second = stopAll.left - startAll.right;
    expect.soft(first, 'the count touches START ALL').toBeGreaterThan(0);
    expect.soft(Math.abs(first - second), `the gaps of the head line differ: ${first} and ${second}`).toBeLessThan(0.6);
    expect.soft(Math.abs(startAll.top - stopAll.top), 'START ALL and STOP ALL are not on one line').toBeLessThan(0.6);

    // the bar and the page are one column: the logo starts where the heading does, NEW ROOM ends where the cards do
    const [logo] = (await boxes(page, 'header.topbar img')) as [Box];
    const [title] = (await boxes(page, '#title')) as [Box];
    const [list] = (await boxes(page, '#rooms')) as [Box];
    const [add] = (await boxes(page, '#new')) as [Box];
    expect.soft(Math.abs(logo.left - title.left), `the logo starts at ${logo.left}, the heading at ${title.left}`).toBeLessThan(0.6);
    expect.soft(Math.abs(add.right - list.right), `NEW ROOM ends at ${add.right}, the cards at ${list.right}`).toBeLessThan(0.6);

    // the cards: no key and no state word is cut, every key is inside its card, and the cards of one row share their top, their bottom and the line of their keys
    const cards = await page.locator('#rooms > li').evaluateAll((all) =>
      all.map((li) => {
        const box = li.getBoundingClientRect();
        const cut = [...li.querySelectorAll<HTMLElement>('[data-slot=button], .tile-state')].filter((el) => {
          const r = el.getBoundingClientRect();
          return el.scrollWidth > el.clientWidth + 1 || r.right > box.right + 0.5 || r.left < box.left - 0.5 || r.bottom > box.bottom + 0.5;
        });
        return { top: box.top, bottom: box.bottom, keys: li.querySelector('.rl-keys')?.getBoundingClientRect().top ?? 0, cut: cut.map((el) => (el.textContent ?? '').trim()) };
      }),
    );
    expect.soft(cards.flatMap((card) => card.cut), 'a key or a state word is cut or leaves its card').toEqual([]);
    for (const card of cards) {
      for (const other of cards.filter((c) => Math.abs(c.top - card.top) < 0.6)) {
        expect.soft(Math.abs(other.bottom - card.bottom), 'two cards of one row end at different heights').toBeLessThan(0.6);
        expect.soft(Math.abs(other.keys - card.keys), 'the keys of two cards of one row are on different lines').toBeLessThan(0.6);
      }
    }
    // under OPEN the keys of a card are of one width (the last room has all four)
    const under = (await boxes(page, '#rooms > li:last-child .rl-keys > *')).slice(1);
    expect(under.length).toBe(4);
    for (const key of under) expect.soft(Math.abs(key.width - (under[0] as Box).width), 'the keys under OPEN differ in width').toBeLessThan(0.6);

    // the form: ID and Name on one line with their fields at one height (a phone stacks them, one width), and ADD ROOM as wide as CANCEL
    await hit('#new');
    await expect(page.locator('#add')).toBeVisible();
    const [id, name] = (await boxes(page, '#add input[name=id], #add input[name=name]')) as [Box, Box];
    if (width >= 700) {
      expect.soft(name.left, 'ID and Name are not side by side').toBeGreaterThan(id.right);
      expect.soft(Math.abs(name.top - id.top), `the Name field starts at ${name.top}, ID at ${id.top}`).toBeLessThan(0.6);
      expect.soft(Math.abs(name.bottom - id.bottom)).toBeLessThan(0.6);
    } else {
      expect.soft(name.top, 'on a phone Name is under ID').toBeGreaterThan(id.bottom);
      expect.soft(Math.abs(name.left - id.left) + Math.abs(name.width - id.width)).toBeLessThan(0.6);
    }
    // Copy settings from: a line of its own under the fields, from the left of ID to the right of the last field; the keys tick only once a room is picked
    const [from] = (await boxes(page, '#add select[name=from]')) as [Box];
    expect.soft(Math.abs(from.left - id.left), `Copy settings from starts at ${from.left}, ID at ${id.left}`).toBeLessThan(0.6);
    expect.soft(Math.abs(from.right - name.right), `Copy settings from ends at ${from.right}, Name at ${name.right}`).toBeLessThan(0.6);
    await expect(page.locator('#keysrow')).toBeHidden();
    await page.locator('#add select[name=from]').selectOption('a');
    await expect(page.locator('#keysrow')).toBeVisible();
    const [tick] = (await boxes(page, '#add input[name=withKeys]')) as [Box];
    expect.soft(Math.abs(tick.left - id.left), `the keys tick starts at ${tick.left}, ID at ${id.left}`).toBeLessThan(0.6);
    const [addRoom, cancel] = (await boxes(page, '#add .rl-keys > *')) as [Box, Box];
    expect.soft(Math.abs(addRoom.width - cancel.width), `ADD ROOM is ${addRoom.width} wide, CANCEL ${cancel.width}`).toBeLessThan(0.6);
    if (width >= 700) expect.soft(Math.abs(addRoom.top - cancel.top), 'ADD ROOM and CANCEL are not on one line').toBeLessThan(0.6);

    // nothing makes the page scroll sideways, closed or open
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page scrolls sideways').toBe(true);
    await page.context().close();
  });
}

test('a room made from the form with Copy settings from gets that room\'s settings and, ticked, its keys', async ({ browser }) => {
  writeFileSync(join(home, 'rooms', 'a', 'rules.md'), 'the rules of room a\n');
  writeFileSync(join(home, 'rooms', 'a', 'room-keys.json'), '{"version":1,"keys":{}}', { mode: 0o600 });
  const page = await signedIn(browser, 1280, 800);
  await page.goto(`${base}/?list`);
  await expect(page.locator('#rooms > li')).toHaveCount(4);
  await page.locator('#new').click();
  await page.locator('#add input[name=id]').fill('copied');
  await page.locator('#add select[name=from]').selectOption('a');
  await page.locator('#add input[name=withKeys]').check();
  await page.locator('#add button[type=submit]').click();
  await expect(page.locator('#rooms > li')).toHaveCount(5);
  expect(readFileSync(join(home, 'rooms', 'copied', 'rules.md'), 'utf8')).toBe('the rules of room a\n');
  expect(existsSync(join(home, 'rooms', 'copied', 'room-keys.json'))).toBe(true);
  expect(existsSync(join(home, 'rooms', 'copied', 'agents.json'))).toBe(false);
  await page.context().close();
});
