/** The list of the groups of Settings: a line for each group of the table, at the side on a desktop and as the first screen on a phone. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { FlightRules } from '../src/client/Rules.js';
import { GROUPS } from '../src/client/settingsIndex.js';
import { emptyState, store } from '../src/client/store.js';

const source = readFileSync('src/client/Rules.tsx', 'utf8');
const css = readFileSync('src/client/layout.css', 'utf8');
const page = (rulesGroup: (typeof GROUPS)[number]['id'] | ''): string => {
  store.setState({ ...emptyState(), view: 'rules', rulesGroup });
  return renderToString(createElement(FlightRules));
};
const nav = (html: string): string => /<nav class="lay-group-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';

afterEach(() => store.setState(emptyState()));

describe('the list of groups of Settings', () => {
  it('has one line for each group, in the order of the table, each with its address and what it holds', () => {
    const lines = [...nav(page('room')).matchAll(/<a[^>]*href="#\/rules\/([a-z]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(lines.map((m) => m[1])).toEqual(GROUPS.map((g) => g.id));
    for (const [i, g] of GROUPS.entries()) {
      expect(lines[i]?.[2], g.id).toContain(`>${g.name}</span>`);
      expect(lines[i]?.[2], g.id).toContain(g.holds);
    }
  });

  it('marks the open group, and that is Room when the address names none on a desktop', () => {
    expect([...nav(page('agents')).matchAll(/aria-current="true" href="#\/rules\/([a-z]+)"/g)].map((m) => m[1])).toEqual(['agents']);
    expect([...nav(page('')).matchAll(/aria-current="true" href="#\/rules\/([a-z]+)"/g)].map((m) => m[1])).toEqual(['room']);
  });

  it('opens the group, shows its title and says which one is open', () => {
    expect(source).toContain('setRulesGroup(id)');
    expect(source).toContain('scrollIntoView({ block:');
    // while a search is shown no group is the one on the page: none is marked
    expect(source).toContain("aria-current={!finding && open === g.id ? 'true' : undefined}");
  });

  it('is a list on a phone too, with a key back to it from a group: no select, and no line of keys that runs off the right edge', () => {
    expect(source).not.toContain('NativeSelect');
    expect(source).toMatch(/onClick=\{\(\) => back\(\)\}>[\s\S]{0,160}All settings/);
    expect(source).toContain("setRulesGroup('')");
    expect(css).not.toMatch(/\.lay-group-nav[^{]*\{[^}]*(?:nowrap|overflow-x|scrollbar)/);
    // a line of the list is a touch target
    expect(css).toMatch(/\.lay-group-nav a \{[^}]*min-height: 44px/);
  });
});

describe('Find a setting', () => {
  it('is a field of the title line, and while it has text the results stand in place of the groups', () => {
    const html = page('room');
    expect(html).toMatch(/<input[^>]*type="search"[^>]*aria-label="Find a setting"/);
    expect(source).toContain('searchSettings(find)');
    expect(source).toMatch(/<div className="lay-cols-rows" hidden=\{finding\}>/);
  });

  it('a result opens the row by its id and empties the field; Enter takes the first, Escape empties the field', () => {
    expect(source).toMatch(/const pick = \(id: SettingId\): void => \{\s*setFind\(''\);\s*openRules\(id\);/);
    expect(source).toMatch(/if \(e\.key === 'Enter' && found\[0\] !== undefined\) pick\(found\[0\]\.id\);/);
    expect(source).toMatch(/if \(e\.key === 'Escape'\) leave\(\);/);
    // on a result too, and the keyboard goes back to the field: the result it was on is gone
    expect(source).toContain("<div className=\"lay-found\" onKeyDown={(e) => e.key === 'Escape' && leave()}>");
    expect(source).toMatch(/const leave = \(\): void => \{\s*setFind\(''\);\s*requestAnimationFrame\(\(\) => \(document\.querySelector<HTMLElement>\('\.lay-find-setting'\)/);
    expect(source).toContain('Nothing matches "{find.trim()}". Try another word, or ask in Help.');
  });

  it('text left in the field never hides what something else opened, and never stays with no field to empty it', () => {
    // Jump to, the menu, a chip or the browser's Back change the group or ask for a row: the old search goes
    expect(source).toContain("useLayoutEffect(() => setFind(''), [open, asks]);");
    // a phone that shows a group draws no field, unless there is text in it
    expect(source).toMatch(/\{\(list \|\| finding\) && \(\s*<Input/);
    // emptied by typing there, the field goes: the keyboard goes where Escape puts it, not to the page
    expect(source).toContain("onChange={(e) => (e.target.value === '' && !list ? leave() : setFind(e.target.value))}");
  });

  it('a row a key elsewhere asked for is found by its id, not by its words', () => {
    expect(source).toContain('`.lay-row[data-row="${wanted.row}"]`');
    expect(source).not.toMatch(/textContent === wanted/);
  });
});
