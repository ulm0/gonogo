/** The five Account rows of Settings, drawn: a session in plain words, a name on every key and a visible label on every field. */
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountState } from '../src/client/accountModel.js';
import type { AccountView } from '../src/client/api.js';

const held = vi.hoisted(() => ({ state: null as unknown }));
// the page asks the server; here the answer is given
vi.mock('../src/client/accountModel.js', async (original) => ({
  ...(await original<typeof import('../src/client/accountModel.js')>()),
  accountStore: () => ({ get: () => held.state, load: () => Promise.resolve(), subscribe: () => () => undefined }),
}));

const { AccountApiKeys } = await import('../src/client/AccountApiKeys.js');
const { AccountPasskeys } = await import('../src/client/AccountPasskeys.js');
const { AccountPassword } = await import('../src/client/AccountPassword.js');
const { AccountSecondFactor } = await import('../src/client/AccountSecondFactor.js');
const { AccountSessions } = await import('../src/client/AccountSessions.js');

const BLOCKS = { AccountPassword, AccountSecondFactor, AccountPasskeys, AccountSessions, AccountApiKeys };
const at = (day: number, hour: number): number => Date.UTC(2026, 11, day, hour, 5);
const account: AccountView = {
  user: 'admin',
  state: 'account',
  locked: false,
  current: 'aaaaaaaaaaaa',
  host: 'loopback',
  sessions: [
    { id: 'aaaaaaaaaaaa', created: at(20, 8), last: at(26, 9), address: '192.168.1.4', agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', kind: 'local', type: 'browser', label: '' },
    { id: 'bbbbbbbbbbbb', created: at(21, 8), last: at(25, 8), address: '10.0.0.7', agent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', kind: 'local', type: 'browser', label: '' },
  ],
  keys: [{ id: 'cccccccccccc', name: 'ci', scope: 'read', remote: false, created: at(1, 8), expires: at(30, 8), last: null, lastAddress: null }],
  mfa: { enabled: true, pending: false, recoveryLeft: 8 },
  passkeys: [{ id: 'dddddddddddd', name: 'laptop', rpId: 'go.example', created: at(2, 8), last: null, backedUp: true }],
  passkeyHere: null,
};
const draw = (Block: () => ReactElement): string => renderToString(createElement(Block)).replaceAll('<!-- -->', '');
const signedIn = (over: Partial<AccountView> = {}): AccountState => ({ mode: 'session', account: { ...account, ...over }, problem: null });

describe('the Account rows', () => {
  beforeEach(() => {
    held.state = signedIn();
  });

  it('a session reads as a browser on a system, when it was last used, and "this one" for the session of this page', () => {
    const html = draw(AccountSessions);
    expect(html).toContain('Chrome on Mac · last used 2026-12-26 09:05 · from 192.168.1.4 · this one');
    expect(html).toContain('Firefox on Linux · last used 2026-12-25 08:05 · from 10.0.0.7<');
    expect(html).not.toContain('Mozilla');
  });

  it('the key that ends a session names it, and the session of this page ends with Log out only', () => {
    const html = draw(AccountSessions);
    // its place in the list is in the name: two sessions of one browser, from one address in one minute, are still two keys
    expect(html).toMatch(/<button[^>]*aria-label="End session 2: Firefox on Linux from 10\.0\.0\.7, last used 2026-12-25 08:05"[^>]*>End<\/button>/);
    expect(/<button[^>]*aria-label="End session 1: Chrome on Mac[^>]*>/.exec(html)?.[0]).toContain(' disabled=""');
    expect(/<button[^>]*aria-label="End session 2: Firefox[^>]*>/.exec(html)?.[0]).not.toContain(' disabled=""');
    for (const key of ['>End all others</button>', '>Log out</button>']) expect(html).toContain(key);
  });

  it('the keys that take a key or a passkey away name it', () => {
    expect(draw(AccountApiKeys)).toMatch(/<button[^>]*aria-label="Revoke the key ci"[^>]*>Revoke<\/button>/);
    expect(draw(AccountPasskeys)).toMatch(/<button[^>]*aria-label="Remove the passkey laptop"[^>]*>Remove<\/button>/);
  });

  it('every field has a label that is seen, and none is named by a placeholder or for a screen reader only', () => {
    held.state = signedIn({ locked: true });
    const fields = { AccountPassword: 3, AccountSecondFactor: 2, AccountPasskeys: 0, AccountSessions: 0, AccountApiKeys: 3 };
    for (const [name, Block] of Object.entries(BLOCKS)) {
      const html = draw(Block);
      const controls = [...html.matchAll(/<(?:input|select)\b[^>]*>/g)].map((m) => m[0]).filter((tag) => !tag.includes('type="checkbox"'));
      expect(controls, name).toHaveLength(fields[name as keyof typeof fields]);
      for (const tag of controls) expect(tag, name).not.toMatch(/aria-label=|placeholder=/);
      // a label around its field, or a label that points at it
      const named = [...html.matchAll(/<label class="set-field"><span class="label">[^<]+<\/span><(?:input|select)\b/g)].length + [...html.matchAll(/<label class="label" for="([^"]+)">[^<]+<\/label><input\b[^>]*id="\1"/g)].length;
      expect(named, name).toBe(controls.length);
    }
    expect(draw(AccountApiKeys)).toMatch(/<label class="acct-check"><input type="checkbox"[^>]*>Usable from a public name<\/label>/);
  });

  it('the new password says its 12 characters in a hint under the field', () => {
    const html = draw(AccountPassword);
    expect(html).toMatch(/<input[^>]*autoComplete="new-password"[^>]*minLength="12"[^>]*aria-describedby="([^"]+)"[^>]*><p class="hint" id="\1">At least 12 characters\. Changing it ends every other session\.<\/p>/);
    expect(html).toContain('>Change password</button>');
    // said only after the change
    expect(html).not.toContain('Password changed.');
  });

  it('the pause after the tamper alarm is ended in the Password row, and only shown while it is on', () => {
    expect(draw(AccountPassword)).not.toContain('Remote logins are paused');
    held.state = signedIn({ locked: true });
    expect(draw(AccountPassword)).toContain('<p role="alert">gonogo saw its account file change outside gonogo. Remote logins are paused until you confirm with your password.</p>');
  });

  it('the second factor that is on asks for the password and a code for new recovery codes and for turning it off', () => {
    const html = draw(AccountSecondFactor);
    expect(html).toContain('On. 8 recovery codes left.');
    for (const key of ['>New recovery codes</button>', '>Turn off</button>']) expect(html).toContain(key);
    expect([...html.matchAll(/<input\b[^>]*required=""[^>]*>/g)]).toHaveLength(2);
    held.state = signedIn({ mfa: { enabled: false, pending: false, recoveryLeft: 0 } });
    expect(draw(AccountSecondFactor)).toContain('>Turn on</button>');
  });

  it('draws no title of its own: the row has the name', () => {
    for (const [name, Block] of Object.entries(BLOCKS)) expect(draw(Block), name).not.toMatch(/<h[1-6]\b/);
  });

  it('with no account every row offers the setup, and a tab with no session says so', () => {
    held.state = { mode: 'fresh', account: null, problem: null };
    for (const Block of Object.values(BLOCKS)) expect(draw(Block)).toMatch(/<a [^>]*href="\/setup"[^>]*>Set up the login<\/a>/);
    held.state = { mode: 'plain', account: null, problem: null };
    for (const Block of Object.values(BLOCKS)) expect(draw(Block)).toContain('This tab is not signed in with an account');
  });
});
