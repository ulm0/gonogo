/** The console's terminal: the agent's copy request (OSC 52), links over wrapped rows, and a login URL on screen (terminalText.ts). */
import { describe, expect, it } from 'vitest';
import { linksIn, lineAround, loginOnScreen, newlineFor, optionKey, OSC52_MAX_CHARS, osc52Text } from '../src/client/terminalText.js';
import type { Row } from '../src/client/terminalText.js';

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
/** Rows of `cols` columns as xterm gives them (padded with spaces); `wrapped` marks rows xterm wrapped itself. */
const rows = (cols: number, lines: Array<string | [string, boolean]>): Row[] =>
  lines.map((l) => (typeof l === 'string' ? { text: l.padEnd(cols), wrapped: false } : { text: l[0].padEnd(cols), wrapped: l[1] }));

describe('OSC 52', () => {
  it('reads a write to the clipboard, in UTF-8', () => {
    expect(osc52Text(`c;${b64('https://claude.ai/oauth/authorize?code=1 é')}`)).toBe('https://claude.ai/oauth/authorize?code=1 é');
    expect(osc52Text(`;${b64('x')}`)).toBe('x');
  });

  it('never answers a read, and refuses what is not a clean write', () => {
    expect(osc52Text('c;?')).toBeNull();
    expect(osc52Text('c;')).toBeNull();
    expect(osc52Text('no separator')).toBeNull();
    expect(osc52Text('c;not base64!')).toBeNull();
    expect(osc52Text(`c;${Buffer.from([0xff, 0xfe]).toString('base64')}`)).toBeNull();
    expect(osc52Text(`c;${b64('x'.repeat(OSC52_MAX_CHARS + 1))}`)).toBeNull();
  });

  it('refuses control characters but a new line and a tab, and reads CR LF as a new line', () => {
    expect(osc52Text(`c;${b64('https://a.example/\x1b[2J')}`)).toBeNull();
    expect(osc52Text(`c;${b64('echo hi\rrm -rf x')}`)).toBeNull();
    expect(osc52Text(`c;${b64('a\tb\r\nc')}`)).toBe('a\tb\nc');
    expect(osc52Text(`c;${b64('ls\u009b2J')}`)).toBeNull();
    expect(osc52Text(`c;${b64('https://a.example/\u202ehs.lmth')}`)).toBeNull();
    expect(osc52Text(`c;${b64('x\u2066y\u2069')}`)).toBeNull();
  });
});

describe('links in the rows', () => {
  it('finds a URL in one row, without the full stop after it', () => {
    const r = rows(40, ['see https://gonogo.ulm0.com/guide. ok']);
    expect(linksIn(r, 0, 0)).toEqual([{ url: 'https://gonogo.ulm0.com/guide', start: { row: 0, col: 4 }, end: { row: 0, col: 32 } }]);
  });

  it('joins a URL that a program wrapped by filling the width, and one xterm wrapped', () => {
    const url = 'https://claude.ai/oauth/authorize?code=true&client_id=9d1c250a';
    const parts = url.match(/.{1,20}/g) ?? [];
    const byProgram = rows(20, ['Use the url below:', ...parts, 'Paste code here']);
    const line = lineAround(byProgram, 2, 20);
    expect(line).toEqual({ first: 1, last: parts.length });
    expect(linksIn(byProgram, line.first, line.last)).toEqual([{ url, start: { row: 1, col: 0 }, end: { row: parts.length, col: (url.length - 1) % 20 } }]);
    const byXterm = rows(20, parts.map((p, i): [string, boolean] => [p, i > 0]));
    expect(lineAround(byXterm, 0, 20)).toEqual({ first: 0, last: parts.length - 1 });
  });

  it('does not join a short row to the next one', () => {
    const r = rows(20, ['https://a.example/x', 'more text']);
    expect(lineAround(r, 0, 20)).toEqual({ first: 0, last: 0 });
  });

  it('takes http and https only', () => {
    expect(linksIn(rows(40, ['javascript:alert(1) file:///etc/passwd']), 0, 0)).toEqual([]);
  });
});

describe('a login on screen', () => {
  it('is seen when an OAuth URL is shown, wrapped or not', () => {
    const url = 'https://claude.ai/oauth/authorize?code=true&client_id=9d1c250a';
    expect(loginOnScreen(rows(20, ['Browser did not open?', ...(url.match(/.{1,20}/g) ?? [])]), 20)).toBe(true);
    expect(loginOnScreen(rows(40, ['see https://gonogo.ulm0.com/guide']), 40)).toBe(false);
  });

  it('is seen from the tail of the URL when its start has gone above the screen', () => {
    expect(loginOnScreen(rows(40, ['Foauth%2Fcode%2Fcallback&scope=org%3Acrea', 'te_api_key&code_challenge=x&state=y']), 40)).toBe(true);
    expect(loginOnScreen(rows(40, ['an oauth token was mentioned here']), 40)).toBe(false);
  });
});

describe('Shift+Enter, a new line in the engine input box', () => {
  it('is ESC CR for Claude Code, LF (Ctrl+J) for pi, whose ESC CR queues a follow-up, and for opencode', () => {
    expect(newlineFor('claude')).toBe('\x1b\r');
    expect(newlineFor(undefined)).toBe('\x1b\r');
    expect(newlineFor('pi')).toBe('\n');
    expect(newlineFor('opencode')).toBe('\n');
    expect(newlineFor('gemini')).toBe('\x1b\r');
  });
});

describe('Option on a Mac', () => {
  const opt = (key: string, code: string, extra: { ctrlKey?: boolean; metaKey?: boolean } = {}): Parameters<typeof optionKey>[0] => ({ key, code, altKey: true, ctrlKey: false, metaKey: false, ...extra });

  it('stays Meta on a US layout: Option+p is π, Option+e is a dead key on a letter, Option+Space is a no-break space', () => {
    expect(optionKey(opt('π', 'KeyP'), true)).toBeNull();
    expect(optionKey(opt('Dead', 'KeyE'), true)).toBeNull();
    expect(optionKey(opt(' ', 'Space'), true)).toBeNull();
  });

  it('sends what a Spanish layout types with Option, and leaves its ~ accent to the browser to compose', () => {
    expect(optionKey(opt('@', 'Digit2'), true)).toEqual({ send: '@' });
    expect(optionKey(opt('#', 'Digit3'), true)).toEqual({ send: '#' });
    expect(optionKey(opt('[', 'Quote'), true)).toEqual({ send: '[' });
    expect(optionKey(opt('\\', 'Backquote'), true)).toEqual({ send: '\\' });
    expect(optionKey(opt('|', 'Digit1'), true)).toEqual({ send: '|' });
    expect(optionKey(opt('~', 'Digit4'), true)).toEqual({ send: '~' });
    expect(optionKey(opt('Dead', 'Semicolon'), true)).toEqual({ compose: true });
  });

  it('leaves everything else to xterm: no Option, Option with Ctrl or Cmd, a letter or a digit, not a Mac', () => {
    expect(optionKey({ key: '@', code: 'Digit2', altKey: false, ctrlKey: false, metaKey: false }, true)).toBeNull();
    expect(optionKey(opt('@', 'Digit2', { ctrlKey: true }), true)).toBeNull();
    expect(optionKey(opt('@', 'Digit2', { metaKey: true }), true)).toBeNull();
    expect(optionKey(opt('a', 'KeyA'), true)).toBeNull();
    expect(optionKey(opt('2', 'Digit2'), true)).toBeNull();
    expect(optionKey(opt('@', 'Digit2'), false)).toBeNull();
  });
});
