/** Help (src/client/help.ts): the words of the page, read from the glossary of the docs, and the ways to open it. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glossaryOf } from '../src/client/help.js';

const read = (file: string): string => readFileSync(file, 'utf8');
const page = read('docs/guide/glossary.md');
const groups = glossaryOf(page);

describe('the glossary of the docs, in the app', () => {
  it('has both tables of the page, every row of them', () => {
    expect(groups.map((g) => g.title)).toEqual(['The first ten minutes', 'Feature names']);
    expect(groups.flatMap((g) => g.words)).toHaveLength(page.split('\n').filter((l) => l.startsWith('| **')).length);
    expect(groups[0]!.words.length).toBeGreaterThan(10);
  });

  it('has the words of the first screens, with the name each had before', () => {
    const first = new Map(groups[0]!.words.map((w) => [w.word, w.old]));
    expect(first).toEqual(new Map([...first, ['Room', ''], ['FLIGHT', 'The boss'], ['Brief', ''], ['Inbox', 'Downlink'], ['Settings', 'Flight Rules'], ['Jump to', 'Patch Panel'], ['Budget', 'Propellant'], ['Theme', 'Livery']]));
    expect(first.has('Budget')).toBe(true);
  });

  it('is plain text: no link, no bold, no code mark, no cell line', () => {
    for (const { word, old, meaning } of groups.flatMap((g) => g.words)) {
      expect(`${word}${old}${meaning}`, word).not.toMatch(/\]\(|\*\*|`|\||\.md\)/);
      expect(meaning.length, word).toBeGreaterThan(10);
    }
  });

  it('reads one row as it is written, and leaves out a table without words', () => {
    expect(glossaryOf('# T\n\n## A\n\n| Word | Old name | Meaning |\n|---|---|---|\n| **X** | | See [the page](a.md), `x` or **y** ([More](b.md)). |\n\n## B\n\ntext')).toEqual([{ title: 'A', words: [{ word: 'X', old: '', meaning: 'See the page, x or y.' }] }]);
  });

  it('the panel leaves out what the reader never knew: the old names, and shortcuts in a meaning (a phone has no keys)', () => {
    expect(read('src/client/HelpDialog.tsx')).not.toMatch(/Was: |\.old\b/);
    for (const { word, meaning } of groups.flatMap((g) => g.words)) expect(meaning, word).not.toMatch(/\(was |Cmd|Ctrl|Brief box|page at \//);
  });

  it('says where the result is and what it costs, and shows the keyboard shortcuts only where there is a keyboard', () => {
    const source = read('src/client/HelpDialog.tsx');
    for (const question of ['Where is what it built?', 'What does it cost?']) expect(source).toContain(question);
    expect(source).toMatch(/pointer-coarse:hidden[^\n]*\n?[^\n]*Cmd\+K/);
  });

  it('is in the Docker build, which leaves the other docs out', () => {
    expect(read('.dockerignore').split('\n')).toContain('!docs/guide/glossary.md');
    expect(read('src/client/HelpDialog.tsx')).toContain("from '../../docs/guide/glossary.md?raw'");
  });
});
