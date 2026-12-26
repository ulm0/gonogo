/** The Account rows of Settings: what each closed row says, how a session is named, and the one load of the account that the five rows share. */
import { describe, expect, it } from 'vitest';
import type { AccountView } from '../src/client/api.js';
import { accountStore, accountValues, apiKeysText, passkeysText, passwordText, secondFactorText, sessionName, sessionsText, when } from '../src/client/accountModel.js';

const account = (over: { sessions?: number; keys?: number; passkeys?: number; mfa?: boolean; locked?: boolean } = {}): AccountView =>
  ({
    user: 'admin',
    locked: over.locked ?? false,
    sessions: Array.from({ length: over.sessions ?? 1 }, () => ({})),
    keys: Array.from({ length: over.keys ?? 0 }, () => ({})),
    passkeys: Array.from({ length: over.passkeys ?? 0 }, () => ({})),
    mfa: { enabled: over.mfa ?? false, pending: false, recoveryLeft: 0 },
  }) as unknown as AccountView;
const failed = (status?: number): Promise<never> => Promise.reject(Object.assign(new Error('no'), { status }));

describe('the value of an Account row', () => {
  it('says the state, never what is inside', () => {
    expect(passwordText(account())).toBe('set');
    expect(passwordText(account({ locked: true }))).toBe('remote logins paused');
    expect([false, true].map((mfa) => secondFactorText(account({ mfa })))).toEqual(['off', 'on']);
    expect([0, 1, 2].map((passkeys) => passkeysText(account({ passkeys })))).toEqual(['none', '1 passkey', '2 passkeys']);
    expect([1, 3].map((sessions) => sessionsText(account({ sessions })))).toEqual(['1 open', '3 open']);
    expect([0, 1, 2].map((keys) => apiKeysText(account({ keys })))).toEqual(['none', '1 key', '2 keys']);
  });

  it('gives the five rows from one answer, and says why when there is no account to show', () => {
    expect(accountValues({ mode: 'unknown', account: null, problem: null })).toBeNull();
    expect(accountValues({ mode: 'session', account: account({ sessions: 3, keys: 1, passkeys: 2, mfa: true }), problem: null })).toEqual({ password: 'set', 'second-factor': 'on', passkeys: '2 passkeys', sessions: '3 open', 'api-keys': '1 key' });
    const all = (text: string): Record<string, string> => ({ password: text, 'second-factor': text, passkeys: text, sessions: text, 'api-keys': text });
    expect(accountValues({ mode: 'fresh', account: null, problem: null })).toEqual(all('no login yet'));
    expect(accountValues({ mode: 'plain', account: null, problem: null })).toEqual(all('not signed in here'));
    // a failure is not "not signed in"
    expect(accountValues({ mode: 'plain', account: null, problem: 'no' })).toEqual(all('unknown'));
  });
});

describe('a session line', () => {
  const chromeMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  it('names the browser and the system, not the user agent', () => {
    expect(sessionName({ type: 'browser', label: '', agent: chromeMac })).toBe('Chrome on Mac');
    expect(sessionName({ type: 'browser', label: '', agent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0' })).toBe('Firefox on Linux');
    expect(sessionName({ type: 'browser', label: '', agent: 'curl/8.5.0 (Windows NT)' })).toBe('Windows');
    expect(sessionName({ type: 'browser', label: '', agent: 'curl/8.5.0' })).toBe('Unknown browser');
    expect(sessionName({ type: 'browser', label: '', agent: '' })).toBe('Unknown browser');
  });

  it('names a terminal by the name it gave', () => {
    expect(sessionName({ type: 'tui', label: 'laptop', agent: chromeMac })).toBe('Terminal laptop');
    expect(sessionName({ type: 'tui', label: '', agent: '' })).toBe('Terminal (no name)');
  });

  it('says when, to the minute', () => {
    expect(when(null)).toBe('never');
    expect(when(Date.UTC(2026, 11, 26, 9, 5))).toBe('2026-12-26 09:05');
  });
});

describe('the one load of the account', () => {
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('asks once for five rows, and tells every row the answer', async () => {
    let asked = 0;
    const store = accountStore(() => ((asked += 1), Promise.resolve(account())), () => Promise.resolve({ state: 'account' }));
    let told = 0;
    const off = [1, 2, 3, 4, 5].map(() => store.subscribe(() => (told += 1)));
    expect(store.get().mode).toBe('unknown');
    await tick();
    expect(asked).toBe(1);
    expect(told).toBe(5);
    expect(store.get()).toMatchObject({ mode: 'session', problem: null });
    expect(store.get().account?.user).toBe('admin');
    // nothing is kept once no row is on the page
    off.forEach((stop) => stop());
    expect(store.get()).toEqual({ mode: 'unknown', account: null, problem: null });
  });

  it('asks again after a change, also when the change ends while an older answer is on its way', async () => {
    const answers: Array<(a: AccountView) => void> = [];
    const store = accountStore(() => new Promise<AccountView>((resolve) => answers.push(resolve)), () => Promise.resolve({ state: 'account' }));
    store.subscribe(() => undefined);
    const again = store.load();
    expect(answers).toHaveLength(1);
    answers[0]?.(account({ sessions: 1 }));
    await tick();
    // the answer that was asked before the change is not the last word
    expect(answers).toHaveLength(2);
    answers[1]?.(account({ sessions: 2 }));
    await again;
    expect(store.get().account?.sessions).toHaveLength(2);
  });

  it('tells no account, not signed in and a failure apart', async () => {
    const mode = async (ask: () => Promise<AccountView>, status: () => Promise<{ state: string }>): Promise<unknown> => {
      const store = accountStore(ask, status);
      store.subscribe(() => undefined);
      await tick();
      return store.get();
    };
    expect(await mode(() => failed(401), () => Promise.resolve({ state: 'fresh' }))).toEqual({ mode: 'fresh', account: null, problem: null });
    expect(await mode(() => failed(401), () => Promise.resolve({ state: 'account' }))).toEqual({ mode: 'plain', account: null, problem: null });
    expect(await mode(() => failed(500), () => failed())).toEqual({ mode: 'plain', account: null, problem: 'no' });
  });

  it('keeps what is on the page when asking again fails, so that a key shown once is not lost to a network fault, and hides it when the session is gone', async () => {
    const answers: Array<() => Promise<AccountView>> = [() => Promise.resolve(account()), () => failed(500), () => failed(401)];
    const store = accountStore(() => (answers.shift() ?? (() => failed()))(), () => Promise.resolve({ state: 'account' }));
    store.subscribe(() => undefined);
    await tick();
    await store.load();
    expect(store.get()).toMatchObject({ mode: 'session', problem: 'no' });
    expect(store.get().account?.user).toBe('admin');
    await store.load();
    expect(store.get()).toEqual({ mode: 'plain', account: null, problem: null });
  });
});
