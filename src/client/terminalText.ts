/** Text out of a terminal's lines: for the toolbar of the console (Copy, Find), and what the terminal reads in the output besides the screen (a copy request, links, a login URL). Pure, so it is tested without a terminal. */
import type { Provider } from '../shared/protocol.js';

/**
 * What Shift+Enter sends to an engine for a new line in its input box (xterm alone would send a bare CR, which submits). Claude Code
 * takes ESC CR. pi takes Ctrl+J (LF): ESC CR is its alt+enter, which queues the message as a follow-up (pi 1.6 docs/keybindings.md,
 * tui.input.newLine). opencode 2.4 takes both (input_newline: shift/ctrl/alt+return, ctrl+j) and gets LF.
 * shortcut: the other engines keep ESC CR, unchecked; give one LF when its newline key is known.
 */
export const newlineFor = (provider: Provider | undefined): string => (provider === 'pi' || provider === 'opencode' ? '\n' : '\x1b\r');

/** What follows the last line that starts with the prompt mark, as Claude Code draws it (`>` or `❯` and a space), trimmed. Without such a line, everything. */
// shortcut: another engine's prompt is not known; when more engines are supported, give each its own mark.
export function lastAnswer(lines: readonly string[]): string {
  let start = 0;
  for (let y = lines.length - 1; y >= 0; y -= 1) {
    if (/^\s*[>❯]\s/.test(lines[y])) {
      start = y + 1;
      break;
    }
  }
  return lines.slice(start).join('\n').trim();
}

/** The next (or previous) line, going round the buffer from `from`, that holds `query` without regard to case: its line and the column of the match; null when none does. */
export function findLine(lines: readonly string[], query: string, from: number, backwards: boolean): { line: number; column: number } | null {
  if (query === '') return null;
  const needle = query.toLowerCase();
  const n = lines.length;
  for (let i = 1; i <= n; i += 1) {
    const line = (((backwards ? from - i : from + i) % n) + n) % n;
    const column = lines[line].toLowerCase().indexOf(needle);
    if (column >= 0) return { line, column };
  }
  return null;
}

// ---- what the terminal reads in the output besides the screen: a copy request (OSC 52), links over wrapped rows, a login URL on screen ----

/** The most an agent may put on the clipboard at once (a login URL is a few hundred characters). */
export const OSC52_MAX_CHARS = 100_000;

/**
 * The text of an OSC 52 write, `ESC ] 52 ; <selection> ; <base64> BEL`, of which xterm hands over `<selection>;<base64>`.
 * null for a read (`?`: the clipboard is never told to the agent), an empty write, bad base64, a text over OSC52_MAX_CHARS, or a text with
 * control characters other than a new line and a tab (an escape sequence or a carriage return pasted into a shell does what it likes; C1 too,
 * U+009B is a one-character CSI in some terminals), or a bidirectional override (it would show the preview reversed).
 */
export function osc52Text(data: string): string | null {
  const at = data.indexOf(';');
  if (at < 0) return null;
  const payload = data.slice(at + 1);
  if (payload === '' || payload === '?' || payload.length > (OSC52_MAX_CHARS * 4) / 3 + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return null;
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n/g, '\n');
    return text === '' || text.length > OSC52_MAX_CHARS || /[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(text) ? null : text;
  } catch {
    return null;
  }
}

/** One row of the terminal: its text and whether xterm wrapped it from the row above. */
export interface Row {
  text: string;
  wrapped: boolean;
}

/** A link in rows: the URL and where it starts and ends (row index, column; the end column inclusive). */
export interface RowLink {
  url: string;
  start: { row: number; col: number };
  end: { row: number; col: number };
}

const URL_RE = /https?:\/\/[^\s"'<>`\\|│]+/g;

/**
 * The rows that make one line of text with row `at`: rows xterm wrapped, and rows a program wrapped itself by filling the width
 * (a TUI writes a long URL to the last column and goes on on the next row), joined while the row above is full to `cols`.
 */
export function lineAround(rows: readonly Row[], at: number, cols: number): { first: number; last: number } {
  const full = (i: number): boolean => {
    const text = rows[i]?.text ?? '';
    return text.length >= cols && !/\s$/.test(text);
  };
  const joins = (i: number): boolean => i > 0 && i < rows.length && (rows[i]!.wrapped || (full(i - 1) && /^\S/.test(rows[i]!.text)));
  let first = at;
  while (joins(first)) first -= 1;
  let last = at;
  while (joins(last + 1)) last += 1;
  return { first, last };
}

/** The http(s) links in rows `first`..`last` read as one line, with their places on the rows. */
export function linksIn(rows: readonly Row[], first: number, last: number): RowLink[] {
  const starts: number[] = [];
  let line = '';
  for (let i = first; i <= last; i += 1) {
    starts.push(line.length);
    line += rows[i]!.text;
  }
  const place = (offset: number): { row: number; col: number } => {
    let i = starts.length - 1;
    while (i > 0 && starts[i]! > offset) i -= 1;
    return { row: first + i, col: offset - starts[i]! };
  };
  const links: RowLink[] = [];
  for (const m of line.matchAll(URL_RE)) {
    // a sentence ends after the URL: its full stop or closing bracket is not part of it
    const url = m[0].replace(/[.,;:!?)\]}>]+$/, '');
    if (url.length <= 'https://'.length) continue;
    links.push({ url, start: place(m.index), end: place(m.index + url.length - 1) });
  }
  return links;
}

/**
 * A login URL is on screen (Claude Code's sign-in prints an OAuth URL; other engines' logins say oauth in theirs too): a whole one, or the
 * rest of one whose start has gone above the screen (a small console shows only the tail of a long URL, which is when EXPAND helps most).
 */
export const loginOnScreen = (rows: readonly Row[], cols: number): boolean => {
  for (let i = 0; i < rows.length; i += 1) {
    const { first, last } = lineAround(rows, i, cols);
    if (linksIn(rows, first, last).some((l) => /oauth|\/login\b|\/authorize\b/i.test(l.url))) return true;
    const text = rows.slice(first, last + 1).map((r) => r.text).join('');
    if (/oauth\S*(authorize|callback|code_challenge)|(authorize|callback|code_challenge)\S*oauth/i.test(text)) return true;
    i = last;
  }
  return false;
};

/**
 * Option on a Mac (xterm runs with macOptionIsMeta, so Option+key reaches the agent as ESC+key, Claude Code's Alt shortcuts).
 * On a layout that types characters with Option (Spanish and Latin American: @ # ~ [ ] { } \ |), Meta ate them. What a keydown is:
 * - `{ send }`: the layout made a printable ASCII character that is not a letter or digit (Option+2 is @ on Spanish): send it as typed;
 * - `{ compose: true }`: a dead key not on a letter key (Option+ñ is the ~ accent on Spanish): leave it to the browser's composition;
 * - null: Meta, as before (on US, Option+p is π and Option+e a dead key on a letter: both stay ESC+letter).
 */
export function optionKey(e: { key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }, mac: boolean): { send: string } | { compose: true } | null {
  if (!mac || !e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === 'Dead') return e.code.startsWith('Key') ? null : { compose: true };
  return /^[!-/:-@[-`{-~]$/.test(e.key) ? { send: e.key } : null;
}
