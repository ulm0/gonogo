/** The two forms a newcomer and a returning Director meet: what the setup page says of its token, and the one script of the forms. */
import { describe, expect, it } from 'vitest';
import { authPage, FORM_SCRIPT } from '../src/server/authpage.js';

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
