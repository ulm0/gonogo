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
