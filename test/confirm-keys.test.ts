/** The key that destroys something inside a red question is a danger key everywhere: no question may paint it as the main, safe step. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** They destroy nothing: a password that says the account file change was yours, and the copy of an error. */
const NOT_DESTRUCTIVE = ['AccountPassword.tsx', 'App.tsx'];

/** The source of each red question: from its opening tag to the closing tag at the same indent. */
function questions(source: string): string[] {
  return [...source.matchAll(/^( *)<(div|section)\b[^\n]*data-tone="nogo"[\s\S]*?^\1<\/\2>/gm)].map((m) => m[0]);
}

describe('the red questions', () => {
  const files = readdirSync('src/client').filter((f) => f.endsWith('.tsx') && !NOT_DESTRUCTIVE.includes(f));
  const found = files.flatMap((file) => questions(readFileSync(`src/client/${file}`, 'utf8')).map((text) => ({ file, text })));

  it('are all found', () => {
    const count = files.reduce((n, file) => n + readFileSync(`src/client/${file}`, 'utf8').split('data-tone="nogo"').length - 1, 0);
    expect(count).toBeGreaterThan(10);
    expect(found).toHaveLength(count);
  });

  it('never paint their key as primary', () => {
    expect(found.filter(({ text }) => text.includes('data-kind="primary"')).map(({ file }) => file)).toEqual([]);
  });
});
