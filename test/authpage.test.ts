/** The two forms a newcomer and a returning Director meet: what the setup page says of its token, and the one script of the forms. */
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { authPage, authPageHeaders, FORM_SCRIPT } from '../src/server/authpage.js';
import type { AuthPageKind } from '../src/server/authpage.js';
import { BUILTIN_LIVERIES, LIVERY_NAMES, schemeOf } from '../src/shared/livery.js';

const setup = (extra: object = {}): string => authPage({ kind: 'setup', stylesheet: null, ...extra });
const login = (extra: object = {}): string => authPage({ kind: 'login', stylesheet: null, ...extra });

describe('the setup page', () => {
  it('names the real file only when it is given one, and the old browser token only when the install has one', () => {
    const here = setup({ tokenFile: '/home/ann/.gonogo/setup-token' });
    expect(here).toContain('<code>/home/ann/.gonogo/setup-token</code>');
    expect(here).not.toContain('old browser token');
    const away = setup();
    expect(away).toContain('<code>setup-token</code>');
    expect(away).toContain('<code>~/.gonogo</code>');
    expect(away).not.toContain('/home/ann');
    expect(setup({ oldToken: true })).toContain('The old browser token of this install works here too.');
  });

  it('gives the token back in its field only when it is asked to, escaped', () => {
    expect(setup()).not.toMatch(/name="token"[^>]* value=/);
    expect(setup({ token: '"><b>' })).toContain('value="&#34;&#62;&#60;b&#62;"');
  });
});

describe('the login page', () => {
  it('says what to do about a lost password, and carries the page to go to only when there is one', () => {
    expect(login()).toContain('<code>gonogo auth reset</code>');
    expect(login()).not.toContain('name="next"');
    expect(login({ next: '/r/main/' })).toContain('<input type="hidden" name="next" value="/r/main/">');
    expect(authPage({ kind: 'second', stylesheet: null, pending: 'p', next: '/r/main/' })).toContain('<input type="hidden" name="next" value="/r/main/">');
  });
});

/** Runs the script on a page of our own: the form, its fields, and the address as the browser holds it. */
function run(kind: 'login' | 'setup', hash: string) {
  let action = kind === 'setup' ? '/api/auth/setup' : '/api/auth/login';
  const token = { value: '' };
  const hint = { textContent: 'typed' };
  const focused: string[] = [];
  const fields: Record<string, object> = { password: { focus: () => focused.push('password') }, ...(kind === 'setup' ? { token } : {}) };
  const form = { getAttribute: () => action, setAttribute: (_: string, v: string) => void (action = v), elements: { namedItem: (n: string) => fields[n] ?? null } };
  const location = { hash, pathname: `/${kind}`, search: '?a=1' };
  const replaced: string[] = [];
  const history = { replaceState: (_s: unknown, _t: string, url: string) => { replaced.push(url); location.hash = ''; } };
  const listeners: Array<() => void> = [];
  const document = { querySelector: () => form, getElementById: () => (kind === 'setup' ? hint : null) };
  new Function('document', 'location', 'history', 'addEventListener', FORM_SCRIPT)(document, location, history, (_: string, fn: () => void) => listeners.push(fn));
  return { token, hint, focused, replaced, location, action: () => action, change: (next: string) => { location.hash = next; for (const fn of listeners) fn(); } };
}

describe('the script of the forms', () => {
  const T = 'ab'.repeat(32);

  it('fills the setup token from the address, takes it off the address at once, and goes to the password', () => {
    const page = run('setup', `#token=${T}`);
    expect(page.token.value).toBe(T);
    expect(page.replaced).toEqual(['/setup?a=1']);
    expect(page.action()).toBe('/api/auth/setup');
    expect(page.hint.textContent).toBe('The link you opened filled this in. It works once, for one hour.');
    expect(page.focused).toEqual(['password']);
  });

  it('takes a link pasted over an open setup page too', () => {
    const page = run('setup', '');
    expect(page.token.value).toBe('');
    page.change(`#token=${T}`);
    expect(page.token.value).toBe(T);
  });

  it('fills in nothing that is not a token, and takes it off the address all the same; a login page never keeps one', () => {
    for (const bad of ['#token=', '#token=abc', `#token=${T}0`, '#token=<b>']) {
      const page = run('setup', bad);
      expect(page.token.value, bad).toBe('');
      expect(page.replaced, bad).toHaveLength(1);
    }
    const login = run('login', `#token=${T}`);
    expect(login.replaced).toHaveLength(1);
    expect(login.action()).toBe('/api/auth/login');
  });

  it('sends the address of a view on with the form, and nothing that is not one', () => {
    expect(run('login', '#/comms/inbox').action()).toBe('/api/auth/login#/comms/inbox');
    expect(run('login', '#/plan').action()).toBe('/api/auth/login#/plan');
    for (const other of ['', '#', '#brief', '#//evil.example', '#/comms/inbox/x', '#/x=1', '#/javascript:alert(1)']) expect(run('login', other).action(), other).toBe('/api/auth/login');
  });
});

/** What one selector of the page's own style sheet is given (no media rule in it carries a layout rule). */
function rule(html: string, selector: string): Record<string, string> {
  const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';
  const out: Record<string, string> = {};
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!(selectors as string).split(',').map((x) => x.trim()).includes(selector)) continue;
    for (const line of (body as string).split(';')) if (line.includes(':')) out[line.slice(0, line.indexOf(':')).trim()] = line.slice(line.indexOf(':') + 1).trim();
  }
  return out;
}

describe('the layout rules of the login pages', () => {
  it('a hint under a field belongs to it: as close as a label is to its own field, not as far as the next block', () => {
    const html = setup();
    const gap = Number.parseInt(rule(html, '.lg-form').gap ?? '', 10);
    const inLabel = Number.parseInt(rule(html, '.lg-form label').gap ?? '', 10);
    // a hint that a field names (aria-describedby, so it has an id) is the one that belongs to the field above it
    expect(gap + Number.parseInt(rule(html, '.lg-form label+.hint[id]')['margin-top'] ?? '', 10)).toBe(inLabel);
    expect(html).toMatch(/aria-describedby="t"><\/label><p id="t" class="hint">/);
    // the line before the password of a terminal sign-in leads to the field under it: it keeps its distance from the one above
    expect(authPage({ kind: 'device', stylesheet: null, stepUp: { code: false } })).toContain('</label><p class="hint">It is more than five minutes');
  });

  it('the logo starts where the text of the card starts: the padding of the card and its edge', () => {
    const html = login();
    expect(rule(html, '.lg-form').padding).toBe('16px');
    expect(rule(html, '.lg-main h1')['padding-left']).toBe('17px');
  });

  it('the note over the login fields is grey text on the line of the other text: only a red box has the padding of a box', () => {
    const html = authPage({ kind: 'login', stylesheet: null, note: 'Log in to go on.' });
    expect(html).toContain('<p class="hint lg-warn" role="status">Log in to go on.</p>');
    expect(rule(html, '.hint.lg-warn').padding).toBe('0');
    // it comes after the rule of the box, so it wins
    expect(html.indexOf('.hint.lg-warn{')).toBeGreaterThan(html.indexOf('.lg-warn{'));
  });
});

describe('the look of the login pages', () => {
  const inline = (html: string): string[] => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] as string);
  const sha = (text: string): string => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
  const themed: AuthPageKind[] = ['login', 'setup', 'second'];
  const bare: AuthPageKind[] = ['unset', 'damaged', 'locked', 'device', 'deviceDetails', 'deviceDone'];
  const device = { code: 'WXYZ-1234', label: 'l', address: '127.0.0.1', agent: 'a', asked: 'now', far: true, again: true };

  it('login, setup and the second factor put the look on in the head, with one inline script that the policy allows by its hash and by nothing wider', () => {
    for (const kind of themed) {
      const html = authPage({ kind, stylesheet: 'index-x.css', pending: 'p' });
      const scripts = inline(html);
      expect(scripts, kind).toHaveLength(1);
      // before the body, so the page is never drawn in the wrong look
      expect(html.indexOf('<script>'), kind).toBeLessThan(html.indexOf('</head>'));
      for (const script of ['form', 'connect'] as const) {
        const csp = authPageHeaders(script)['Content-Security-Policy'] ?? '';
        expect(csp, kind).toContain(`script-src ${sha(scripts[0] as string)} 'self';`);
        expect(csp).not.toMatch(/unsafe/);
        expect(csp).toMatch(/^default-src 'none'; /);
      }
      // a control character would be changed by the browser, and the hash would no longer fit
      expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(html), kind).toBe(false);
    }
  });

  it('the pages that answer a terminal, and the three notices, stay without any script, and their policy allows none', () => {
    for (const kind of bare) expect(authPage({ kind, stylesheet: 'index-x.css', device, stepUp: { code: true }, done: 'Approved' }), kind).not.toMatch(/<script/i);
    expect(authPageHeaders()['Content-Security-Policy']).not.toContain('script-src');
  });

  /** Runs the head script of the login page against a root element of our own. */
  function look(stored: string | null, prefersDark: boolean): { props: Record<string, string>; dataset: Record<string, string> } {
    const props: Record<string, string> = {};
    const root = { dataset: {} as Record<string, string>, style: { setProperty: (n: string, v: string) => void (props[n] = v) } };
    const context = { document: { documentElement: root }, localStorage: { getItem: (k: string) => (k === 'gonogo.livery' ? stored : null) }, matchMedia: (q: string) => ({ matches: prefersDark && /prefers-color-scheme:\s*dark/.test(q) }), JSON, Object, String, Math, parseInt, parseFloat, RegExp, Array };
    vm.createContext(context);
    vm.runInContext(inline(login())[0] as string, context);
    return { props, dataset: root.dataset };
  }
  const night = JSON.stringify({ slug: 'night', tokens: Object.fromEntries(LIVERY_NAMES.map((n) => [n, n === '--body' ? '#101418' : '#e0e0e0'])) });
  const instrument = JSON.stringify({ slug: 'instrument', tokens: Object.fromEntries(LIVERY_NAMES.map((n) => [n, '#e4e2dc'])) });

  it('the look of the last visit wins, as on the rooms list', () => {
    for (const prefersDark of [false, true]) {
      const page = look(night, prefersDark);
      expect(page.props).toMatchObject({ '--body': '#101418', 'color-scheme': 'dark' });
      expect(page.dataset).toEqual({ livery: 'night', scheme: 'dark' });
    }
  });

  it('a browser that has kept no look follows its dark preference with the dark look that ships, and stays as it is without one', () => {
    expect(look(null, true).dataset).toEqual({ livery: 'night-shift', scheme: 'dark' });
    expect(look(null, true).props).toEqual({});
    expect(look(null, false).dataset).toEqual({});
    // the look it names ships (tokens.css draws it from the attribute alone) and is a dark one
    const ships = BUILTIN_LIVERIES.find((b) => b.slug === 'night-shift');
    expect(ships && schemeOf(ships.tokens)).toBe('dark');
  });

  it('a browser whose last visit was in the default look keeps it, whatever it prefers: the page it logs in to is light', () => {
    expect(look(instrument, true)).toEqual({ props: {}, dataset: {} });
  });
});
