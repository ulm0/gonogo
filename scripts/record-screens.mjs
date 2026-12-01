#!/usr/bin/env node
// Records REAL Claude Code screens into test/fixtures/screens/claude-<version>/ (the screen corpus of docs/heuristics-review.md).
//   node scripts/record-screens.mjs [--only <scenario>] [--config <dir with .credentials.json>]
// Every scenario starts claude in a pty with a throwaway CLAUDE_CONFIG_DIR (mktemp, 0700) and a throwaway folder, sends a few keys, waits for the screen to be quiet and
// writes the viewport rows. `fresh*` and `signed-out` need no credential. The others need --config: the credential is COPIED into the throwaway directory and removed with it,
// never into the repository. `working` and `permission` send ONE tiny prompt each (haiku). Nothing else is sent.
// Every row passes through redact() before it is written. READ each file before you commit it: a screen can show more than the patterns know.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from '@lydell/node-pty';
import xtermHeadless from '@xterm/headless';

const { Terminal } = xtermHeadless;
const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = flag('--only');
const creds = flag('--config');
const COLS = 120;
const ROWS = 40;
const version = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim().split(' ')[0];
const out = join(process.cwd(), 'test', 'fixtures', 'screens', `claude-${version}`);
mkdirSync(out, { recursive: true });

// Nobody's account, session, token or path goes into the repo: emails, uuids and ids, key-looking tokens, the home directory, the throwaway folders, the
// organisation and the name in the welcome box.
const redact = (row) =>
  row
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<redacted>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<redacted-id>')
    .replace(/\b(?:sk|pk|gnk|ghp|gho|xox[a-z])[-_][\w-]{8,}/g, '<redacted-token>')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '<redacted-token>')
    .split(homedir()).join('~')
    .replace(/\/tmp\/rec-(config|cwd)-\w+/g, '/tmp/<throwaway>')
    // account usage is account data too: "You've used 77% of your weekly limit · resets Mon 9am"
    .replace(/You've used \d+% of your [^·]*?limit( · resets[^·]*)?/gi, '<redacted: usage>')
    .replace(/^(.*\b(?:Organization|Org)\b.*)$/i, '<redacted: organisation line>')
    .replace(/(Welcome back,?\s+)[^!\n│]+/i, '$1<redacted>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** steps: [text to send, ms to wait after, {settle: false} to capture at once after the wait instead of waiting for the screen to go quiet (a streaming turn never does)]; `seed`: write the config that skips the first-run dialogs; `trust`: the folder is already trusted. */
async function run(name, { steps = [], useCreds = false, seed = false, trust = true, env = {}, argv = [], waitFirst = 1500 }) {
  const config = mkdtempSync(join(tmpdir(), 'rec-config-'));
  const cwd = mkdtempSync(join(tmpdir(), 'rec-cwd-'));
  try {
    if (useCreds) copyFileSync(join(creds, '.credentials.json'), join(config, '.credentials.json'));
    if (seed) writeFileSync(join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', projects: { [cwd]: { hasTrustDialogAccepted: trust } } }));
    const term = new Terminal({ cols: COLS, rows: ROWS, allowProposedApi: true, logLevel: 'off' });
    const pty = spawn('claude', argv, { name: 'xterm-256color', cols: COLS, rows: ROWS, cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, TERM: 'xterm-256color', CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_TERMINAL_TITLE: '1', ...env } });
    pty.onData((d) => term.write(d));
    let last = Date.now();
    pty.onData(() => (last = Date.now()));
    const quiet = async (ms, max = 25000) => {
      const start = Date.now();
      while (Date.now() - last < ms && Date.now() - start < max) await sleep(100);
      await new Promise((r) => term.write('', r));
    };
    await quiet(waitFirst);
    for (const [text, wait, o] of steps) {
      pty.write(text);
      await sleep(wait);
      if (o?.settle !== false) await quiet(Math.min(wait, 1500));
      else await new Promise((r) => term.write('', r));
    }
    const rows = [];
    for (let y = 0; y < ROWS; y += 1) rows.push(redact(term.buffer.active.getLine(y)?.translateToString(true) ?? ''));
    writeFileSync(join(out, `${name}.json`), `${JSON.stringify({ engine: 'claude', version, cols: COLS, recorded: 'real', scenario: name, rows }, null, 1)}\n`);
    console.log(`${name}: ${rows.filter((r) => r.trim() !== '').length} rows. READ the file before you commit it.`);
    // wait for claude to be gone before the directories are: it keeps writing into its config dir while it exits
    await new Promise((resolve) => {
      pty.onExit(() => resolve());
      pty.kill();
      setTimeout(resolve, 5000);
    });
  } finally {
    // the credential copy goes with its directory: removed, then once more after a moment for anything written late
    for (const dir of [config, cwd]) rmSync(dir, { recursive: true, force: true });
    await sleep(500);
    for (const dir of [config, cwd]) rmSync(dir, { recursive: true, force: true });
  }
}

const haiku = ['--model', 'haiku'];
const withCreds = creds !== undefined && existsSync(join(creds, '.credentials.json'));
const scenarios = {
  fresh: () => run('fresh', {}),
  'fresh-after-enter': () => run('fresh-after-enter', { steps: [['\r', 1500]] }),
  // a seeded install with no credential at all: the footer says Not logged in (an API key claude was not told to trust is ignored, so it is not an auth error)
  'signed-out': () => run('signed-out', { seed: true, argv: haiku }),
  ...(withCreds
    ? {
        trust: () => run('trust', { useCreds: true, seed: true, trust: false, argv: haiku }),
        idle: () => run('idle', { useCreds: true, seed: true, argv: haiku }),
        working: () => run('working', { useCreds: true, seed: true, argv: haiku, steps: [['Count from 1 to 400, one number per line. Use no tools.\r', 2500, { settle: false }]] }),
        permission: () => run('permission', { useCreds: true, seed: true, argv: [...haiku, '--permission-mode', 'default'], // the text first and the Enter a moment later: the first screen's notices can swallow a key that comes in the same write
        steps: [['Create a file named hello.txt in the current folder that contains the word hi.', 1500, { settle: false }], ['\r', 20000]] }),
      }
    : {}),
};
for (const [name, go] of Object.entries(scenarios)) if (only === undefined || only === name) await go();
process.exit(0);
