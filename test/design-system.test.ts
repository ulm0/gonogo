/** The design system: no emoji in the page or the docs mocks, and every control of the page is a ui component (native elements in the Instrument's look). */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, ext) : ext.test(name) ? [path] : [];
  });

const page = walk('src/client', /\.(tsx?|css)$/);
const docs = walk('.vitepress/theme', /\.(vue|css|ts)$/);
const primitives = readFileSync('src/client/primitives.css', 'utf8');

// A symbol that is a key label of the terminal keypad (arrows, enter), not a picture.
const ALLOWED = new Set(['⏎']);
const emoji = (text: string): string[] => [...text.matchAll(/\p{Extended_Pictographic}/gu)].map((m) => m[0]).filter((c) => !ALLOWED.has(c));

describe('no emoji', () => {
  it.each([...page, ...docs])('%s', (file) => {
    expect(emoji(readFileSync(file, 'utf8'))).toEqual([]);
  });

  it('the docs pages show none either', () => {
    for (const file of [...walk('docs/features', /\.md$/), ...walk('docs/guide', /\.md$/), 'docs/design-system.md']) expect(emoji(readFileSync(file, 'utf8')), file).toEqual([]);
  });
});

describe('the primitives', () => {
  it.each(['.tabs', '.tab', ".icon[data-icon='lock']", ".icon[data-icon='chevron-right']", ".icon[data-icon='chevron-down']", ".icon[data-icon='half']"])('defines %s', (selector) => {
    expect(primitives).toContain(selector);
  });
});

describe('the controls of the page', () => {
  /** The opening tags of one element name; a `>` inside braces (an arrow function in an attribute) does not end a tag. */
  const tags = (text: string, tag: string): string[] =>
    [...text.matchAll(new RegExp(`<${tag}(?=[\\s/>])`, 'g'))].map((m) => {
      let depth = 0;
      let end = m.index;
      for (; end < text.length; end += 1) {
        const c = text[end];
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (c === '>' && depth === 0) break;
      }
      return text.slice(m.index, end + 1);
    });

  // the shadcn files (src/client/ui) wear shadcn's utilities over the Livery tokens instead (shadcn.css, test/shadcn-css.test.ts)
  // the controls are the native-element components of src/client/ui (Input, NativeSelect, Textarea, Checkbox, Radio, Switch); a raw element is left only for a surface of its own: the LCD field (lcd) and the Hangar's editor (hg-text)
  it.each(page.filter((f) => f.endsWith('.tsx') && !f.startsWith(join('src', 'client', 'ui'))))('%s: every control is a ui component', (file) => {
    const text = readFileSync(file, 'utf8');
    for (const input of tags(text, 'input')) expect(input, file).toMatch(/className="[^"]*\blcd\b/);
    expect(tags(text, 'select'), file).toEqual([]);
    for (const area of tags(text, 'textarea')) expect(area, file).toMatch(/\bhg-text\b/);
    for (const area of tags(text, 'Textarea')) expect(area, file).toMatch(/variant="field"/);
    // keys and chips are ui/button and ui/badge (or lend their look with asChild), never the old class
    for (const m of text.matchAll(/className="([^"]*)"/g)) expect(m[1].split(/\s+/), file).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(btn|chip)$/)]));
  });
});

describe('the size of the letters', () => {
  const sized = [...page, 'src/shared/controls.ts', 'src/server/authpage.ts', 'src/server/roomspage.ts'];
  it.each(sized)('%s has no text under 12 px', (file) => {
    const sizes = [...readFileSync(file, 'utf8').matchAll(/(?:font-size:\s*|text-\[|\bfont:[^;{}]*?)(\d+(?:\.\d+)?)px/g)].filter((m) => Number(m[1]) < 12);
    expect(sizes.map((m) => m[0])).toEqual([]);
  });

  const rule = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace(/[.>]/g, '\\$&')} \\{([^}]*)\\}`).exec(primitives)?.[1] ?? '';
  it.each(['.label', '.field > label,\n.field > legend', '.hint'])('%s is reading text: 13 px, as it is written', (selector) => {
    expect(rule(selector)).toMatch(/font-size: 13px;/);
    expect(rule(selector)).not.toMatch(/text-transform|letter-spacing|--font-mono/);
  });

  // the words of a label are not typed in capitals either, in the tag or in a string inside it; an acronym and a call sign are no words in capitals
  const NAMES = new Set(['API', 'MCP', 'TOTP', 'PR', 'ID', 'FLIGHT']);
  const labels = (text: string): string[] => [...text.matchAll(/<(\w+)\b[^<]*?class(?:Name)?="(?:[^"]* )?(?:label|brief-label)(?: [^"]*)?"[\s\S]*?<\/\1>/g)].map((m) => m[0]);
  it.each(sized.filter((f) => !f.endsWith('.css')))('%s has no label typed in capitals', (file) => {
    const typed = labels(readFileSync(file, 'utf8')).flatMap((label) => [...label.matchAll(/(?<![\w.])[A-Z][A-Z-]+(?![\w.(])/g)].map((m) => m[0]));
    expect(typed.filter((word) => !NAMES.has(word))).toEqual([]);
  });
  it.each(page.filter((f) => f.endsWith('.tsx')))('%s names no field in the type of a call sign', (file) => {
    expect(readFileSync(file, 'utf8')).not.toMatch(/<(?:label|legend)\b[^<]*?className="legend[ "]/);
  });
  it('that check sees a label in capitals', () => expect(labels('<h2 id="a" className="label">\n  {first ? \'NEXT STEP\' : \'\'}\n</h2>')).toHaveLength(1));
});

describe('no side stripe', () => {
  it.each(page)('%s marks a row on all its sides, not with a coloured bar on the left', (file) => {
    expect(readFileSync(file, 'utf8')).not.toMatch(/inset[ _]\d+px[ _]0[ _]0|border-left:\s*[2-9]px/);
  });
});
