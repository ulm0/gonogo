/** The top bar and its two menus: what they hold, and the mark of the view on show. The menus are closed in a render to a string, so their lines are read from the source. */
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyState, store } from '../src/client/store.js';
import type { ClientState } from '../src/client/store.js';
import { PhoneBar, TopBar } from '../src/client/TopBar.js';
import { GLOSS } from '../src/client/wording.js';

// it has no answer for a render without a DOM
vi.mock('../src/client/newer.js', async (original) => ({ ...(await original<object>()), useRolloutDismissed: () => null }));

const source = readFileSync('src/client/TopBar.tsx', 'utf8');
const part = (from: string, to: string): string => source.slice(source.indexOf(from), source.indexOf(to));
const work = part('function WorkMenu', '/** The way out');
const more = part('function MoreMenu', 'export function TopBar');

afterEach(() => store.setState(emptyState()));

/** The names of the keys of the bar that are marked as the place the page is at. */
const marked = (patch: Partial<ClientState>, phone = false): string[] => {
  store.setState({ ...emptyState(), ...patch });
  const html = renderToString(phone ? createElement(PhoneBar, { onPanel: () => undefined }) : createElement(TopBar, { phone, onPanel: () => undefined }));
  return [...html.matchAll(/<button[^>]*aria-current="[^"]*"[^>]*>/g)].map((m) => {
    expect(m[0], 'a marked key is filled').toContain('data-kind="primary"');
    return /aria-label="([^"]*)"/.exec(m[0])?.[1] ?? />([^<]+)</.exec(html.slice(m.index))?.[1] ?? '';
  });
};

describe('the key of the view on show', () => {
  it.each<[Partial<ClientState>, string[]]>([
    [{ view: 'comms' }, ['Messages']],
    [{ view: 'rules' }, ['Settings']],
    [{ view: 'livery' }, ['More']],
    [{ view: 'blackbox' }, ['More']],
    [{ view: 'missions' }, ['Work']],
    [{ view: 'plan' }, ['Work']],
    [{ view: 'board' }, ['Work']],
    [{ view: 'window' }, ['Work']],
    [{ view: 'hangar' }, []],
    [{ view: 'rules', form: { mode: 'hire' } }, []],
  ])('%o is marked on the desk and on a phone', (patch, keys) => {
    expect(marked(patch)).toEqual(keys);
    if (patch.form === undefined) expect(marked(patch, true)).toEqual(keys);
  });

  it('the room is marked on a phone, where it has a key', () => {
    expect(marked({})).toEqual([]);
    expect(marked({}, true)).toEqual(['Room']);
  });

  it('every line of the menus says when its view is on show', () => {
    for (const [menu, views] of [[work, ['missions', 'plan', 'log', 'window']], [more, ['livery', 'blackbox']]] as const) {
      for (const view of views) expect(menu, view).toContain(`label={VIEW_NAMES.${view}}`);
      for (const view of views) expect(menu, view).toContain(`current={here === '${view}'}`);
    }
  });
});

describe('the keys of the bar', () => {
  const words = (html: string): string[] => [...html.matchAll(/<(?:button|a)\b[^>]*>([^<]*)/g)].map((m) => m[1] as string).filter((w) => w !== '');
  it('Settings is a key in both views, in the same place: before Help on the desk, before More on a phone', () => {
    for (const pageMode of ['simple', 'full'] as const) {
      store.setState({ ...emptyState(), pageMode });
      const bar = renderToString(createElement(TopBar, { phone: false, onPanel: () => undefined }));
      expect(bar.slice(bar.indexOf('>Settings<')).match(/<button/g), pageMode).toHaveLength(2);
      expect(bar.indexOf('>Settings<'), pageMode).toBeLessThan(bar.indexOf('aria-label="Help"'));
      expect(words(renderToString(createElement(PhoneBar, { onPanel: () => undefined }))).slice(-2), pageMode).toEqual(['Settings', 'More']);
    }
    expect(more).not.toContain('label={VIEW_NAMES.rules}');
  });

  it.each([['open', 'Online'], ['connecting', 'Connecting'], ['reconnecting', 'Offline']] as const)('the light says %s as %s, whole, on a phone too', (connection, word) => {
    store.setState({ ...emptyState(), connection });
    for (const phone of [false, true]) expect(renderToString(createElement(TopBar, { phone, onPanel: () => undefined }))).toMatch(new RegExp(`role="status"[^>]*>.{0,120}<span>${word}</span>`));
  });
});

describe('what the menus hold', () => {
  it('the audit log is in the ⋯ menu with no switch in front of it: it is core', () => {
    expect(more).toMatch(/\n\s*<Item label=\{VIEW_NAMES\.blackbox\} run=\{showBlackBox\}/);
  });

  it('Help is a key of the desk and a line of the ⋯ menu; the way out is at the foot of the menu, only where there is a login', () => {
    expect(source).toMatch(/aria-label="Help" title="Help" onClick=\{showHelp\}/);
    expect(more).toContain('<Item label="Help" run={showHelp} close={close} />');
    expect(more.indexOf('<AccountItems')).toBeGreaterThan(more.indexOf('DOCS_URL'));
    expect(source).toContain("setAccount(s.state === 'account')");
  });
});

describe('the title of the page', () => {
  it('the logo is not a heading, and has its name', () => {
    expect(source).not.toContain('<h1');
    expect(source).toContain('alt="gonogo"');
  });

  it('the room has one of its own for a screen reader', () => {
    expect(readFileSync('src/client/App.tsx', 'utf8')).toContain('<h1 className="sr-only">{VIEW_NAMES.room}</h1>');
  });
});

describe('the short meanings of the words', () => {
  const files = readdirSync('src/client').filter((f) => /\.tsx?$/.test(f) && f !== 'wording.ts').map((f) => readFileSync(`src/client/${f}`, 'utf8'));
  it('each is used on the page', () => {
    for (const key of Object.keys(GLOSS)) expect(files.some((f) => f.includes(`GLOSS.${key}`)), key).toBe(true);
  });

  it('memory and the stress test say theirs as text, where a finger can read it', () => {
    expect(readFileSync('src/client/MassBudget.tsx', 'utf8')).toMatch(/<p className="hint">\{GLOSS\.massBudget\}/);
    expect(readFileSync('src/client/WallView.tsx', 'utf8')).toContain('<p className="hint">{GLOSS.staticFire}</p>');
  });
});
