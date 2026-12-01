// The screen corpus (docs/heuristics-review.md, rule 4): real screens of an engine version, recorded by scripts/record-screens.mjs, and what the detectors must say about each.
// When the engine updates, record again (the script writes a folder per version) and the new folder needs its expectations here, or this test fails.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ScreenProbe } from '../src/shared/protocol.js';
import { analyzeScreen } from '../src/server/terminal.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures', 'screens');

/** What analyzeScreen must say about each recorded screen. A scenario only recorded by hand would say `synthetic` in its file and in the test title. */
const EXPECTED: Record<string, Record<string, Partial<ScreenProbe>>> = {
  'claude-2.1.325': {
    // first screens of a new install, recorded from the real claude 2.1.325 in a pty with an empty config dir (no model call, no credential)
    fresh: { promptBox: false, dialog: 'theme', signedOut: false },
    'fresh-after-enter': { promptBox: false, dialog: 'login', signedOut: false },
    // signed in (a credential copied into a throwaway config dir, removed after). The folder trust dialog; and the idle prompt, whose box holds claude's own placeholder text
    trust: { promptBox: false, dialog: 'trust', modal: true, signedOut: false },
    idle: { promptBox: true, dialog: null, signedOut: false, promptText: 'Try "how does <filepath> work?"' },
    // mid-turn: the footer says "esc to interrupt" while the answer streams (the box is empty)
    working: { promptBox: true, dialog: null, signedOut: false },
    // the permission dialog replaces the box (no box, "Do you want to create hello.txt?" and its numbered menu), recorded with --permission-mode default
    permission: { promptBox: false, dialog: 'permission', modal: true },
    // a seeded install with no credential: the live box and the footer's "Not logged in" (real, recorded the same way)
    'signed-out': { promptBox: true, dialog: null, signedOut: true, authRejected: false },
  },
};

interface Fixture {
  engine: string;
  version: string;
  cols: number;
  recorded: 'real' | 'synthetic';
  scenario: string;
  rows: string[];
}

describe('the screen corpus', () => {
  const folders = readdirSync(root);
  it('every recorded folder and file has expectations, and every expectation has its file', () => {
    expect(folders.sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const folder of folders) {
      const files = readdirSync(join(root, folder)).map((f) => f.replace(/\.json$/, ''));
      expect(files.sort(), folder).toEqual(Object.keys(EXPECTED[folder] ?? {}).sort());
    }
  });
  for (const [folder, scenarios] of Object.entries(EXPECTED)) {
    for (const [name, want] of Object.entries(scenarios)) {
      const fixture = JSON.parse(readFileSync(join(root, folder, `${name}.json`), 'utf8')) as Fixture;
      it(`${folder}/${name} (${fixture.recorded}): the detectors say ${JSON.stringify(want)}`, () => {
        expect(`${fixture.engine}-${fixture.version}`).toBe(folder);
        expect(fixture.rows.length).toBeGreaterThan(0);
        expect(analyzeScreen(fixture.rows, fixture.cols, 'claude')).toMatchObject(want);
      });
    }
  }
});


describe('row 8: the words of a dialog in the transcript above the live box are not a dialog', () => {
  const load = (name: string): Fixture => JSON.parse(readFileSync(join(root, 'claude-2.1.325', `${name}.json`), 'utf8')) as Fixture;
  const quoted = ['  ● The dialog said:', '    Do you want to create hello.txt?', '    ❯ 1. Yes', '      2. No'];
  const withQuoted = (): { rows: string[]; cols: number } => {
    const idle = load('idle');
    const at = idle.rows.findIndex((row) => row.includes('Auto mode lets Claude'));
    expect(at).toBeGreaterThan(0);
    return { rows: [...idle.rows.slice(0, at), ...quoted, ...idle.rows.slice(at + quoted.length)], cols: idle.cols };
  };
  it('the permission words and the numbered menu quoted above the live box of the idle screen are no dialog', () => {
    const screen = withQuoted();
    expect(analyzeScreen(screen.rows, screen.cols, 'claude')).toMatchObject({ promptBox: true, dialog: null });
  });
  it('another engine, or none, keeps the whole-screen scan: the same quoted permission words are still a dialog (no hook holds them there)', () => {
    const screen = withQuoted();
    for (const engine of ['codex', 'gemini', undefined] as const) {
      expect(analyzeScreen(screen.rows, screen.cols, engine), String(engine)).toMatchObject({ promptBox: true, dialog: 'permission' });
    }
  });
  it('a startup dialog quoted or drawn above a live box is still found (a box was seen under one)', () => {
    const screen = withQuoted();
    screen.rows[2] = '  Quick safety check: Is this a project you created or one you trust?';
    expect(analyzeScreen(screen.rows, screen.cols, 'claude')).toMatchObject({ promptBox: true, dialog: 'trust' });
  });
  it('the real permission screen (no box) and the real trust screen are still dialogs', () => {
    for (const [name, dialog] of [['permission', 'permission'], ['trust', 'trust']] as const) {
      const screen = load(name);
      expect(analyzeScreen(screen.rows, screen.cols, 'claude'), name).toMatchObject({ promptBox: false, dialog });
    }
  });
});
