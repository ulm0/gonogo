# Engine Updates From The Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Docker install, the Director sees when an engine has a newer release and updates it with one click, with no image build and no restart.

**Architecture:** A new server module checks npm once a day and installs one version into its own folder under `<GONOGO_HOME>/engines`, then repoints a symlink that sits first on `PATH`. The page reuses the update note and a Flight Rules row. Clean Room containers get the folder read-only.

**Tech Stack:** TypeScript, Node >= 24, vitest, React, POSIX sh. No new dependency.

**Spec:** `docs/engine-updates-spec.md`

## Global Constraints

- Docker install only (`GONOGO_INSTALL=docker` and `GONOGO_ENGINES_DIR`). Nothing else changes elsewhere.
- No install without a click.
- Engines: `claude` = `@anthropic-ai/claude-code`, `pi` = `@earendil-works/pi-coding-agent`, `opencode` = `@opencode/cli`.
- Only stable `x.y.z` releases at least one day old.
- `DISABLE_AUTOUPDATER` and `OPENCODE_DISABLE_AUTOUPDATE` stay set.
- Reuse: `replaceFile` (`safewrite.ts`), `installerEnv` and `UpdateError` (`updater.ts`), `isNewer` and `readCapped` (`rollout.ts`), `findOnPath` (`providers.ts`), `loadRooms` and `roomHome` (`rooms.ts`).
- No test calls the network. Plain, short English in the UI and docs; row texts are the spec's table, word for word.
- Commits end with the `Co-Authored-By:` line, carry no session link, and go to `claude/admiring-franklin-kzjidx`. `CHANGELOG.md` is not edited.
- Before editing anything under `src/client/`, read the impeccable skill's `reference/craft-floor.md` (the user asked for that skill for the page).
- In this container: `export PATH=/opt/node24/bin:$PATH`. As root, 7 tests fail on `main` too (cleanroom 2, coauthor, entrypoint 2, hangar, quota).

## Review Focus

1. A newer image carries a newer engine than the downloaded copy: the image's copy runs (Task 3).
2. Disk full or network drop in the middle of an install: the old copy still starts and the half install is gone (Task 3).
3. A second click, or a second browser, during an install: refused (Task 3).
4. Update again after going back, while a console still runs that copy: its files are not touched (Task 3).
5. One room with a broken `agents.json`: the other rooms are still counted and the page loads (Task 1).

---

### Task 1: Which release, and who uses it

**Files:**
- Create: `src/server/engineupdate.ts`, `test/engineupdate.test.ts`
- Modify: `src/shared/protocol.ts` (next to `RolloutView`), `src/server/constants.ts` (next to `ROLLOUT_*`)

**Interfaces — Produces:**

```ts
// protocol.ts
export const BUNDLED_ENGINES = ['claude', 'pi', 'opencode'] as const satisfies readonly Provider[];
export type BundledEngine = (typeof BUNDLED_ENGINES)[number];
export interface EngineUpdateRow {
  engine: BundledEngine;
  current: string | null;   // what a new console starts
  image: string | null;     // the image's own copy
  updated: boolean;         // current comes from the engines folder
  latest: string | null;    // newer than current, else null
  usedBy: number;
  state: 'idle' | 'installing' | 'done' | 'failed';
  target?: string;          // done and failed: the version tried
  previous?: string;        // done and failed: what ran before
  reason?: string;          // failed
}
export interface EngineUpdatesView { checking: boolean; checkedAt: number | null; engines: EngineUpdateRow[] }
// constants.ts
ENGINES_FILE = 'engines.json'; ENGINE_REGISTRY_URL = 'https://registry.npmjs.org/';
ENGINE_REGISTRY_MAX_BYTES = 16 * 1024 * 1024; ENGINE_CHECK_TIMEOUT_MS = 30_000;
ENGINE_MIN_AGE_MS = 24 * 3_600_000; ENGINE_INSTALL_TIMEOUT_MS = 10 * 60_000;
ENGINE_PACKAGES: Readonly<Record<BundledEngine, string>>;
// engineupdate.ts
export function pickRelease(doc: unknown, now: number): string | null;              // doc = full npm packument
export function usedEngines(homes: readonly string[]): Record<BundledEngine, number>;
```

- [ ] **Step 1: Write the failing tests** (`test/engineupdate.test.ts`)

```ts
const NOW = Date.parse('2026-12-23T12:00:00Z');
const OLD = '2026-12-01T00:00:00Z';
const doc = (latest: string, time: Record<string, string>, deprecated: string[] = []) => ({
  'dist-tags': { latest }, time,
  versions: Object.fromEntries(Object.keys(time).map((v) => [v, deprecated.includes(v) ? { deprecated: 'no' } : {}])),
});

it('takes the newest stable release that is a day old', () => {
  expect(pickRelease(doc('2.0.2', { '2.0.0': OLD, '2.0.1': '2026-12-22T00:00:00Z', '2.0.2': '2026-12-23T11:00:00Z' }), NOW)).toBe('2.0.1');
});
it('skips pre-releases, deprecated versions and versions above the latest tag', () => {
  expect(pickRelease(doc('2.0.2', { '2.0.1': OLD, '2.0.2-beta.1': OLD, '2.0.2': OLD, '3.0.0': OLD }, ['2.0.2']), NOW)).toBe('2.0.1');
});
it('answers null for anything else', () => {
  for (const bad of [null, 'x', {}, { time: {}, versions: {} }]) expect(pickRelease(bad, NOW)).toBeNull();
});
it('counts every room, claude for an agent with no provider, and skips a roster it cannot read', () => {
  const home = (agents: unknown) => {
    const d = mkdtempSync(join(tmpdir(), 'gg-room-'));
    writeFileSync(join(d, 'agents.json'), typeof agents === 'string' ? agents : JSON.stringify({ version: 1, agents }));
    return d;
  };
  const homes = [home([{ name: 'a' }, { name: 'b', provider: 'pi' }]), home('{ not json'),
    home([{ name: 'c', provider: 'codex' }, { name: 'd', provider: 'pi' }]), join(tmpdir(), 'gg-no-such-room')];
  expect(usedEngines(homes)).toEqual({ claude: 1, pi: 2, opencode: 0 });
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/engineupdate.test.ts` — FAIL, module not found.
- [ ] **Step 3:** Implement the types, constants and both functions.
- [ ] **Step 4:** Same command — PASS.
- [ ] **Step 5:** Commit: `feat(engines): pick a release and count who uses each engine`

### Task 2: The daily check and the view

**Files:** Modify `src/server/engineupdate.ts`, `test/engineupdate.test.ts`

**Interfaces — Produces:**

```ts
export type Run = (file: string, args: string[], env: Record<string, string>) => Promise<string>; // stdout; rejects with a short message
export interface EngineUpdatesOptions {
  dir: string;                 // GONOGO_ENGINES_DIR
  homeDir: string;             // engines.json lives here
  env: NodeJS.ProcessEnv;
  checking: boolean;
  homes: () => string[];       // room homes whose agents.json counts
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => number;
  run?: Run;                   // default execFile, no shell
  emit: (view: EngineUpdatesView) => void;
  log?: Logger;
}
export interface EngineUpdates {
  load(): Promise<void>;       // engines.json and the image's versions
  view(): EngineUpdatesView;   // one row per BUNDLED_ENGINES, usedBy read fresh
  check(): Promise<EngineUpdatesView>;
  start(): void;               // due every ROLLOUT_EVERY_MS, as rollout.start
  settled(): Promise<void>;    // no check or install is running
  close(): Promise<void>;
}
export function createEngineUpdates(options: EngineUpdatesOptions): EngineUpdates;
```

The image's version is `--version` of `findOnPath(bin, PATH without <dir>/bin)`, first `x.y.z`.

- [ ] **Step 1: Write the failing tests.** Add this harness, then the tests.

```ts
const PKG = { claude: '@anthropic-ai/claude-code', pi: '@earendil-works/pi-coding-agent', opencode: '@opencode/cli' };
function rig(options: { npm?: 'ok' | 'fail' | 'wrong'; checking?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'gg-eng-'));
  const dir = join(root, 'engines'), image = join(root, 'image'), homeDir = join(root, 'home');
  mkdirSync(image); mkdirSync(homeDir);
  writeFileSync(join(homeDir, 'agents.json'), JSON.stringify({ version: 1, agents: [{ name: 'a' }] }));
  const says = new Map<string, string>(); // program path -> what --version answers
  for (const [bin, v] of [['claude', '2.1.325'], ['pi', '1.6.0'], ['opencode', '2.4.1']]) {
    writeFileSync(join(image, bin!), ''); chmodSync(join(image, bin!), 0o755); says.set(join(image, bin!), v!);
  }
  const latest: Record<string, string> = { [PKG.claude]: '2.1.356' };
  const installs: string[][] = [];
  const run: Run = async (file, args) => {
    if (file !== 'npm') { const v = says.get(file); if (v === undefined) throw new Error('ENOENT'); return `${v} (stand-in)\n`; }
    installs.push(args);
    if (options.npm === 'fail') throw new Error('npm ERR! ENOSPC');
    const prefix = args[args.indexOf('--prefix') + 1]!, spec = args.at(-1)!;
    const bin = Object.entries(PKG).find(([, p]) => spec.startsWith(`${p}@`))![0];
    mkdirSync(join(prefix, 'bin'), { recursive: true }); writeFileSync(join(prefix, 'bin', bin), '');
    says.set(join(prefix, 'bin', bin), options.npm === 'wrong' ? '0.0.0' : spec.slice(spec.lastIndexOf('@') + 1));
    return '';
  };
  const fetched: string[] = [];
  const fetch = async (url: string) => {
    fetched.push(url);
    const v = latest[decodeURIComponent(url.split('/').at(-1)!)];
    return v === undefined ? new Response('no', { status: 500 }) : Response.json(doc(v, { [v]: OLD }));
  };
  const env = { PATH: `${join(dir, 'bin')}:${image}` };
  const updates = createEngineUpdates({ dir, homeDir, env, checking: options.checking ?? true,
    homes: () => [homeDir], fetch, now: () => NOW, run, emit: () => {} });
  return { updates, dir, homeDir, env, run, says, latest, installs, fetched };
}
const ready = async (r: ReturnType<typeof rig>) => { await r.updates.load(); await r.updates.check(); return r; };
const claude = (r: ReturnType<typeof rig>) => r.updates.view().engines[0]!;

it('offers a newer release and counts who uses it', async () => {
  expect(claude(await ready(rig()))).toMatchObject({ engine: 'claude', current: '2.1.325', image: '2.1.325', updated: false, latest: '2.1.356', usedBy: 1, state: 'idle' });
});
it('keeps what it knew when the registry does not answer, and saves it', async () => {
  const r = await ready(rig());
  delete r.latest[PKG.claude];
  await r.updates.check();
  expect(claude(r).latest).toBe('2.1.356');
  expect(JSON.parse(readFileSync(join(r.homeDir, 'engines.json'), 'utf8')).latest.claude).toBe('2.1.356');
});
it('does not ask when the check is off', async () => {
  const r = await ready(rig({ checking: false }));
  expect(r.fetched).toEqual([]);
  expect(claude(r).latest).toBeNull();
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/engineupdate.test.ts` — FAIL, `createEngineUpdates` is not a function.
- [ ] **Step 3:** Implement. Ask `ENGINE_REGISTRY_URL + name.replace('/', '%2F')` for all three with an `accept` header and nothing of ours, read with `readCapped`, pick with `pickRelease`, save `{version:1, checkedAt, latest}` with `replaceFile`, then `emit`. Mark the known limit: `shortcut: usedBy is read when a view is built, so a new hire shows at the next check or page load`.
- [ ] **Step 4:** Same command — PASS.
- [ ] **Step 5:** Commit: `feat(engines): daily release check`

### Task 3: Install, link, go back, prune

**Files:** Modify `src/server/engineupdate.ts`, `test/engineupdate.test.ts`

**Interfaces — Produces:**

```ts
// added to EngineUpdates; both throw UpdateError('bad_request' | 'conflict') and return at once
update(engine: unknown, version: unknown): EngineUpdatesView;  // version must be the row's `latest`
useImage(engine: unknown): EngineUpdatesView;
// standalone: every room process calls it before it starts agents
export function pruneLinks(dir: string, env: NodeJS.ProcessEnv, run?: Run): Promise<void>;
```

Layout: `<dir>/<engine>/<version>/` is the npm prefix; `<dir>/bin/<bin>` is a relative link `../<engine>/<version>/bin/<bin>`, replaced by renaming a new link over it.

- [ ] **Step 1: Write the failing tests**

```ts
const link = (r: ReturnType<typeof rig>) => join(r.dir, 'bin', 'claude');
const install = async (r: ReturnType<typeof rig>, v = '2.1.356') => { r.updates.update('claude', v); await r.updates.settled(); };

it('installs the offered release and links it for the next console', async () => {
  const r = await ready(rig());
  await install(r);
  expect(readlinkSync(link(r))).toBe('../claude/2.1.356/bin/claude');
  expect(claude(r)).toMatchObject({ current: '2.1.356', updated: true, latest: null, state: 'done', previous: '2.1.325' });
  expect(r.installs[0]).toEqual(['install', '--global', '--prefix', join(r.dir, 'claude', '2.1.356'), '--no-audit', '--no-fund', `${PKG.claude}@2.1.356`]);
});
it.each(['fail', 'wrong'] as const)('leaves the old copy when the install is %s', async (npm) => {
  const r = await ready(rig({ npm }));
  await install(r);
  expect(existsSync(link(r))).toBe(false);
  expect(existsSync(join(r.dir, 'claude', '2.1.356'))).toBe(false);
  expect(claude(r)).toMatchObject({ current: '2.1.325', state: 'failed', target: '2.1.356', previous: '2.1.325', reason: expect.any(String) });
});
it('refuses what it did not offer, and a second install', async () => {
  const r = await ready(rig());
  expect(() => r.updates.update('claude', '9.9.9')).toThrow(UpdateError);
  expect(() => r.updates.update('codex', '2.1.356')).toThrow(UpdateError);
  r.updates.update('claude', '2.1.356');
  expect(() => r.updates.update('claude', '2.1.356')).toThrow(/already/);
  await r.updates.settled();
});
it('goes back to the image copy, and links a copy that is there without npm', async () => {
  const r = await ready(rig());
  await install(r);
  r.updates.useImage('claude');
  expect(existsSync(link(r))).toBe(false);
  expect(claude(r)).toMatchObject({ current: '2.1.325', updated: false, latest: '2.1.356', state: 'idle' });
  await install(r);
  expect(r.installs).toHaveLength(1);
});
it('keeps the copy in use and the one before', async () => {
  const r = await ready(rig());
  for (const v of ['2.1.356', '2.1.357', '2.1.358']) { r.latest[PKG.claude] = v; await r.updates.check(); await install(r, v); }
  expect(readdirSync(join(r.dir, 'claude')).sort()).toEqual(['2.1.357', '2.1.358']);
});
it.each([['2.1.300', false], ['2.1.325', false], ['2.1.400', true]] as const)('keeps a link to %s only when it is newer than the image', async (v, kept) => {
  const r = rig();
  const program = join(r.dir, 'claude', v, 'bin', 'claude');
  mkdirSync(dirname(program), { recursive: true }); writeFileSync(program, ''); r.says.set(program, v);
  mkdirSync(join(r.dir, 'bin'), { recursive: true }); symlinkSync(`../claude/${v}/bin/claude`, link(r));
  await pruneLinks(r.dir, r.env, r.run);
  expect(existsSync(link(r))).toBe(kept);
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/engineupdate.test.ts` — FAIL, `update` is not a function.
- [ ] **Step 3:** Implement. One install at a time across engines. If `<prefix>/bin/<bin> --version` already answers the version, skip npm; else remove the prefix, run `npm` with the arguments above and `installerEnv(env)`, and check `--version` before linking. On failure remove the prefix; `reason` is the first line of the error, at most 200 characters. Give npm `npm_config_cache=<dir>/.cache` and remove that folder after every install, or each release stays on the volume. `pruneLinks` also removes a link that leads nowhere.
- [ ] **Step 4:** Same command — PASS.
- [ ] **Step 5:** Commit: `feat(engines): install a release, go back, prune`

### Task 4: Routes, password, wiring, PATH

**Files:**
- Modify: `src/server/web.ts` (option, routes next to `/api/engines/<provider>/models`, snapshot next to `rollout:`), `src/server/stepup.ts`, `src/server/cli.ts` (next to `createRollout`, `rollout.start()` and `rollout close`), `src/shared/protocol.ts`, `packaging/docker/entrypoint.sh`
- Test: `test/edge.test.ts` (next to `Pad Check: GET /api/engines`), `test/stepup.test.ts`, `test/entrypoint.test.ts`

**Interfaces — Consumes:** `createEngineUpdates`, `pruneLinks`. **Produces:**

```ts
export interface EngineUpdatesFrame { t: 'engine-updates'; engineUpdates: EngineUpdatesView } // in the frame unions
// StateSnapshot: engineUpdates?: EngineUpdatesView
// web options: engineUpdates?: Pick<EngineUpdates, 'view' | 'update' | 'useImage'>
// POST /api/engines/<engine>/update {version} -> 202 view;  POST /api/engines/<engine>/image -> 200 view
// no option -> 409 conflict "engine updates are not available here"; UpdateError -> 400 (bad_request) or 409
```

- [ ] **Step 1: Write the failing tests**

```ts
// edge.test.ts
it('engine updates: install (202), go back (200), 405 on GET, 409 where there are none', async () => {
  const view = { checking: true, checkedAt: 1, engines: [] };
  const calls: unknown[] = [];
  const { port } = await startWeb({ engineUpdates: { view: () => view, update: (e, v) => (calls.push([e, v]), view), useImage: (e) => (calls.push([e]), view) } });
  expect((await api(port, 'POST', '/api/engines/claude/update', { version: '2.1.356' })).status).toBe(202);
  expect((await api(port, 'POST', '/api/engines/claude/image', {})).status).toBe(200);
  expect(calls).toEqual([['claude', '2.1.356'], ['claude']]);
  expect((await api(port, 'GET', '/api/engines/claude/update')).status).toBe(405);
  const none = await startWeb({});
  expect((await api(none.port, 'POST', '/api/engines/claude/update', { version: '2.1.356' })).status).toBe(409);
});
// stepup.test.ts
it('asks the password to update an engine, not to go back', () => {
  expect(stepUpReason('POST', '/api/engines/claude/update', null)).toBe('updating an engine');
  expect(stepUpReason('POST', '/api/engines/claude/image', null)).toBeNull();
});
// entrypoint.test.ts: give say() a third parameter, the stand-in gonogo's body (default 'exit 0')
it('puts the updated engines first on PATH', () => {
  expect(say({}, undefined, 'echo "engines=$GONOGO_ENGINES_DIR first=${PATH%%:*}" >&2'))
    .toContain('engines=<data>/state/engines first=<data>/state/engines/bin');
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/edge.test.ts test/stepup.test.ts test/entrypoint.test.ts` — the three new tests FAIL.
- [ ] **Step 3:** Implement. Entrypoint, before `exec gonogo "$@"`:

```sh
if [ -n "${GONOGO_HOME:-}" ]; then
  export GONOGO_ENGINES_DIR="$GONOGO_HOME/engines" PATH="$GONOGO_HOME/engines/bin:$PATH"
fi
```

In `cli.ts`: `dir = env.GONOGO_INSTALL === 'docker' ? env.GONOGO_ENGINES_DIR : undefined`. With `dir`, every room awaits `pruneLinks(dir, env)`; only `isMain` creates the updates (`checking: options.updateCheck === true`, `homeDir: home.dir`, `emit` broadcasts the frame). `homes`: supervised → `loadRooms(dirname(dir)).map((r) => roomHome(dirname(dir), r.id))`, else `[home.dir]`.

- [ ] **Step 4:** Same command — new tests PASS (the two entrypoint tests that fail as root still do). `pnpm typecheck` — PASS.
- [ ] **Step 5:** Commit: `feat(engines): routes, password and Docker PATH`

### Task 5: Clean Room

**Files:** Modify `src/server/cleanroom.ts`, `src/server/launcher.ts` (both `buildDockerArgs` calls); Test `test/cleanroom.test.ts`

**Interfaces — Produces:**

```ts
export function engineCopy(dir: string | undefined, image: string, program: string): { mount: string; program: string } | undefined;
// buildDockerArgs input gains: engines?: { mount: string; program: string }  -> '-v mount:mount:ro', '--entrypoint' program
```

- [ ] **Step 1: Write the failing test** (`base` = the input the file's other `buildDockerArgs` tests use)

```ts
it('runs an updated engine in the default image from a read-only mount', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gg-eng-'));
  mkdirSync(join(dir, 'bin')); writeFileSync(join(dir, 'bin', 'claude'), '');
  const copy = { mount: dir, program: join(dir, 'bin', 'claude') };
  expect(engineCopy(dir, CLEAN_ROOM_DEFAULT_IMAGE, 'claude')).toEqual(copy);
  for (const [d, image, program] of [[dir, 'mine', 'claude'], [dir, CLEAN_ROOM_DEFAULT_IMAGE, 'pi'],
    [dir, CLEAN_ROOM_DEFAULT_IMAGE, '/usr/bin/claude'], [undefined, CLEAN_ROOM_DEFAULT_IMAGE, 'claude']] as const) {
    expect(engineCopy(d, image, program)).toBeUndefined();
  }
  const args = buildDockerArgs({ ...base, command: ['claude', '-p'], engines: copy });
  expect(args).toContain(`${dir}:${dir}:ro`);
  expect(args[args.indexOf('--entrypoint') + 1]).toBe(copy.program);
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/cleanroom.test.ts -t "updated engine"` — FAIL.
- [ ] **Step 3:** Implement; the colon check of `buildDockerArgs` covers the mount too. Launcher: `engines: engineCopy(env.GONOGO_ENGINES_DIR, image, command[0])`.
- [ ] **Step 4:** Same command — PASS.
- [ ] **Step 5:** Commit: `feat(engines): Clean Room runs the updated copy`

### Task 6: The notice and the Flight Rules row

**Files:**
- Create: `src/client/EngineUpdates.tsx`, `test/client-engine-updates.test.ts`
- Modify: `src/client/api.ts`, `src/client/store.ts` (snapshot and `case 'engine-updates'`), `src/client/App.tsx` (after `RolloutStrip`), `src/client/Rules.tsx` (`<Row name="Engines">` after "Update by itself"), `src/client/shell.css` only if the rows need it

**Interfaces — Consumes:** `EngineUpdatesView`, the two routes. **Produces:**

```ts
export function noticeRows(view: EngineUpdatesView | null): EngineUpdateRow[]; // usedBy > 0 and (latest or state !== 'idle')
export function rowText(row: EngineUpdateRow): string;
export function EngineStrip(): ReactElement | null;   // <aside className="rollout-strip" aria-label="Engine updates">
export function EnginesBlock(): ReactElement | null;  // all three engines; null without a view
// api.ts
updateEngine(engine: BundledEngine, version: string): Promise<void>;
useImageEngine(engine: BundledEngine): Promise<void>;
```

- [ ] **Step 1: Write the failing test**

```ts
const row = (over: Partial<EngineUpdateRow> = {}): EngineUpdateRow =>
  ({ engine: 'claude', current: '2.1.325', image: '2.1.325', updated: false, latest: '2.1.356', usedBy: 3, state: 'idle', ...over });
it('says each state in the words of the spec', () => {
  expect(rowText(row())).toBe('Claude Code 2.1.356 is out (this is 2.1.325). 3 agents use it.');
  expect(rowText(row({ usedBy: 1 }))).toContain('1 agent uses it.');
  expect(rowText(row({ state: 'installing', target: '2.1.356' }))).toBe('Installing Claude Code 2.1.356...');
  expect(rowText(row({ state: 'done', target: '2.1.356', previous: '2.1.325' }))).toBe('Claude Code 2.1.356 installed. Running consoles keep 2.1.325 until relaunched.');
  expect(rowText(row({ state: 'failed', target: '2.1.356', previous: '2.1.325', reason: 'no space left' }))).toBe('Claude Code 2.1.356 did not install: no space left. 2.1.325 stays.');
});
it('shows only used engines with something to say', () => {
  const engines = [row(), row({ engine: 'pi', usedBy: 0 }), row({ engine: 'opencode', latest: null })];
  expect(noticeRows({ checking: true, checkedAt: 1, engines }).map((r) => r.engine)).toEqual(['claude']);
  expect(noticeRows(null)).toEqual([]);
});
```

- [ ] **Step 2:** `pnpm exec vitest run test/client-engine-updates.test.ts` — FAIL.
- [ ] **Step 3:** Implement. Buttons: `Update <label>` and `Try again` (busy: `aria-disabled`), `Dismiss` (remember `engine@version` in this browser). Draw the Flight Rules row only when the store has a view. Each engine line there: label, current version, "updated here" or "from the image", `Update to <latest>`, `Use the image's <image>`; under them "Checked … ago" (`checkedAgo`), "Not checked yet." or "The update check is off here.". Labels come from `PROVIDER_INFO`. Results are announced (`role="status"`).
- [ ] **Step 4:** Same command, then `pnpm exec vitest run test/rules-rows.test.ts test/rules-nav.test.ts`, `pnpm typecheck` and `pnpm build` — PASS.
- [ ] **Step 5:** Look at it: start the built server with `GONOGO_INSTALL=docker`, a temp `GONOGO_ENGINES_DIR` and a canned registry answer; screenshot the notice and the row at desktop and phone width. Run the impeccable `detect --json --changed`.
- [ ] **Step 6:** Commit: `feat(engines): notice and Flight Rules row`

### Task 7: Pins, docs, checks, pull request

**Files:** Modify `renovate.json`, `docs/features/engine-bay.md`, `docs/guide/docker.md`, `docs/reference/security.md`, `docs/reference/configuration.md`, `docs/reference/not-verified.md`, `docs/contract.md`, `.vitepress/config.mts`, `changes/claude-admiring-franklin-kzjidx.md`; Create `docs/features/engine-updates.md`

- [ ] **Step 1:** Add three regex managers to `customManagers`, shaped like the `PNPM_VERSION` one, datasource `npm`: `CLAUDE_CODE_VERSION`, `PI_VERSION`, `OPENCODE_VERSION` with their package names. Check: `node -e "JSON.parse(require('fs').readFileSync('renovate.json'))"`.
- [ ] **Step 2:** Docs: the new page and its sidebar line; "gonogo never installs an agent CLI" in `engine-bay.md` now excepts this click in Docker; the Docker guide says the image versions are the starting ones; `security.md` states that agents outside Clean Room can write the engines folder; `configuration.md` names `GONOGO_ENGINES_DIR`; `not-verified.md` lists the real-image install and newer engines against the screen reading; a revision line in `contract.md`; one bullet in the `changes/` file.
- [ ] **Step 3:** `pnpm typecheck && pnpm exec vitest run && pnpm build && pnpm check:pack && pnpm docs:build`, then `pnpm exec playwright test --trace off`. Expected: only the known failures (the 7 as root; the smoke's "A login URL is on screen").
- [ ] **Step 4:** Try one real install into a temp folder (`npm install --global --prefix <tmp> @earendil-works/pi-coding-agent@<v>`, then `<tmp>/bin/pi --version` and `readlink <tmp>/bin/pi`, which must be relative).
- [ ] **Step 5:** A security review and a correctness review of the branch (repository rule). Fix what they find.
- [ ] **Step 6:** Commit, push, open the pull request from the repository's template; state what was not verified.
