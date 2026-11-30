#!/usr/bin/env node
// Records REAL Claude Code screens into test/fixtures/screens/claude-<version>/ (the screen corpus of docs/heuristics-review.md).
//   node scripts/record-screens.mjs [--only <scenario>] [--config <dir with .credentials.json>]
// Every scenario starts claude in a pty with a throwaway CLAUDE_CONFIG_DIR and a throwaway folder, sends a few keys, waits for the screen to be quiet and
// writes the viewport rows. Scenarios that need no model call: `fresh` (the first screens of a new install) and, with --config, `idle`.
// A credential is only ever COPIED into the throwaway directory (and removed with it); nothing here sends a prompt.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

// The welcome box of a signed-in claude shows the account's email and organisation: nobody's account details go into the repo.
const redact = (row) => row.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<redacted>').replace(/^(.*\b(?:Organization|Org|organization)\b.*)$/i, '<redacted: organisation line>').replace(/(Welcome back,?\s+)[^!\n│]+/i, '$1<redacted>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(name, { keys = [], useCreds = false, seed = false }) {
  const config = mkdtempSync(join(tmpdir(), 'rec-config-'));
  const cwd = mkdtempSync(join(tmpdir(), 'rec-cwd-'));
  try {
    if (useCreds) copyFileSync(join(creds, '.credentials.json'), join(config, '.credentials.json'));
    if (seed) writeFileSync(join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', projects: { [cwd]: { hasTrustDialogAccepted: false } } }));
    const term = new Terminal({ cols: COLS, rows: ROWS, allowProposedApi: true, logLevel: 'off' });
    const pty = spawn('claude', [], { name: 'xterm-256color', cols: COLS, rows: ROWS, cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, TERM: 'xterm-256color', CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_TERMINAL_TITLE: '1' } });
    pty.onData((d) => term.write(d));
    let last = Date.now();
    pty.onData(() => (last = Date.now()));
    const quiet = async (ms = 1500, max = 20000) => {
      const start = Date.now();
      while (Date.now() - last < ms && Date.now() - start < max) await sleep(100);
      await new Promise((r) => term.write('', r));
    };
    await quiet();
    for (const key of keys) {
      pty.write(key);
      await sleep(300);
      await quiet();
    }
    const rows = [];
    for (let y = 0; y < ROWS; y += 1) rows.push(redact(term.buffer.active.getLine(y)?.translateToString(true) ?? ''));
    writeFileSync(join(out, `${name}.json`), `${JSON.stringify({ engine: 'claude', version, cols: COLS, recorded: 'real', scenario: name, rows }, null, 1)}\n`);
    console.log(`${name}: ${rows.filter((r) => r.trim() !== '').length} rows. READ the file before you commit it: the script redacts emails, an organisation line and the welcome name, and nothing else.`);
    pty.kill();
  } finally {
    rmSync(config, { recursive: true, force: true });
    rmSync(cwd, { recursive: true, force: true });
  }
}

const scenarios = {
  fresh: () => run('fresh', {}),
  'fresh-after-enter': () => run('fresh-after-enter', { keys: ['\r'] }),
  ...(creds === undefined || !existsSync(join(creds, '.credentials.json'))
    ? {}
    : { idle: () => run('idle', { useCreds: true, seed: true, keys: ['\r'] }), trust: () => run('trust', { useCreds: true, seed: true }) }),
};
for (const [name, go] of Object.entries(scenarios)) if (only === undefined || only === name) await go();
process.exit(0);
