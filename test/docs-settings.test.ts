import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUPS, SCOPE_TEXT, SETTINGS, scopeNote } from '../src/client/settingsIndex.js';

// docs/features/flight-rules.md is written by hand from the table of Settings: a row added, renamed or moved in the table fails here until the page follows.
const page = readFileSync(new URL('../docs/features/flight-rules.md', import.meta.url), 'utf8');
const section = (name: string): string => (page.split(/^## /m).find((part) => part.startsWith(`${name}\n`)) ?? '').slice(name.length);
const cells = (text: string): string[][] =>
  text
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| Row |'))
    .map((line) => line.split(' | ').map((cell) => cell.replace(/^\| /, '')));

describe('the docs page of Settings follows the table of Settings', () => {
  it('has the groups of the table, by name and in its order, before Get started', () => {
    const titles = [...page.matchAll(/^## (.+)$/gm)].map((m) => m[1] as string);
    const first = titles.indexOf(GROUPS[0].name);
    expect(titles.slice(first, first + GROUPS.length + 1)).toEqual([...GROUPS.map((g) => g.name), 'Get started {#commissioning}']);
    expect(page).toContain(`${['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][GROUPS.length]} groups`);
  });

  it.each(GROUPS.map((g) => [g.name, g] as const))('%s: what it applies to, then every row with its line and whether it asks for the password', (_name, group) => {
    const text = section(group.name);
    expect(text.trimStart().startsWith(SCOPE_TEXT[group.scope])).toBe(true);
    const rows = cells(text).map(([name, about, asks]) => [name, about, asks]);
    expect(rows).toEqual(
      SETTINGS.filter((s) => s.group === group.id).map((s) => {
        const scope = scopeNote(s);
        return [s.name, scope === null ? s.about : `${s.about} *${scope}*`, s.asksPassword ? 'yes' : 'no'];
      }),
    );
  });
});
