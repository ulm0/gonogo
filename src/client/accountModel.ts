/**
 * The Account rows of Settings (docs/login-spec.md): what each closed row says, how a session is named, and the one load of the
 * account that the five rows share. No React here, so that vitest can run it.
 */
import { userAgentNames } from '../shared/useragent.js';
import type { AccountSession, AccountView } from './api.js';

export type AccountRow = 'password' | 'second-factor' | 'passkeys' | 'sessions' | 'api-keys';

/** 'unknown' while asking; 'fresh' is no account yet; 'plain' is a page that has the old token or a key and no session. */
export interface AccountState {
  mode: 'unknown' | 'fresh' | 'session' | 'plain';
  account: AccountView | null;
  /** Why the account could not be read, when the reason is not "not signed in". */
  problem: string | null;
}

const count = (n: number, one: string): string => (n === 0 ? 'none' : `${n} ${n === 1 ? one : `${one}s`}`);

/** While the tamper alarm is on, the row says so: the way out is inside it. */
export const passwordText = (a: AccountView): string => (a.locked ? 'remote logins paused' : 'set');
export const secondFactorText = (a: AccountView): string => (a.mfa.enabled ? 'on' : 'off');
export const passkeysText = (a: AccountView): string => count(a.passkeys.length, 'passkey');
export const sessionsText = (a: AccountView): string => `${a.sessions.length} open`;
export const apiKeysText = (a: AccountView): string => count(a.keys.length, 'key');

const ROW_TEXT: Record<AccountRow, (a: AccountView) => string> = { password: passwordText, 'second-factor': secondFactorText, passkeys: passkeysText, sessions: sessionsText, 'api-keys': apiKeysText };

/** What the five rows say now; null while the account is on its way. With no account to show, every row says the same reason. */
export function accountValues(state: AccountState): Record<AccountRow, string> | null {
  if (state.mode === 'unknown') return null;
  const rows = Object.keys(ROW_TEXT) as AccountRow[];
  const text = (row: AccountRow): string => (state.account !== null && state.mode === 'session' ? ROW_TEXT[row](state.account) : state.problem !== null ? 'unknown' : state.mode === 'fresh' ? 'no login yet' : 'not signed in here');
  return Object.fromEntries(rows.map((row) => [row, text(row)])) as Record<AccountRow, string>;
}

/** A session in plain words: the browser and the system as far as the user agent says them, or the name a terminal gave. */
export function sessionName(s: Pick<AccountSession, 'type' | 'label' | 'agent'>): string {
  if (s.type === 'tui') return `Terminal ${s.label === '' ? '(no name)' : s.label}`;
  const { browser, os } = userAgentNames(s.agent);
  return browser !== null && os !== null ? `${browser} on ${os}` : (browser ?? os ?? 'Unknown browser');
}

/** shortcut: the time is UTC and not said, show the browser's own time when the rest of Settings does. */
export const when = (at: number | null): string => (at === null ? 'never' : new Date(at).toISOString().slice(0, 16).replace('T', ' '));

export const fail = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const START: AccountState = { mode: 'unknown', account: null, problem: null };

/**
 * The account, asked once for every row that shows a part of it. The first row on the page asks; a change in any row asks again and
 * tells them all. When the last row leaves the page the answer is dropped, as the one block did when it was taken off.
 */
export function accountStore(ask: () => Promise<AccountView>, status: () => Promise<{ state: string }>): { get(): AccountState; load(): Promise<void>; subscribe(listener: () => void): () => void } {
  let state = START;
  const listeners = new Set<() => void>();
  let flight: Promise<void> | null = null;
  let stale = false;

  const once = async (): Promise<AccountState> => {
    try {
      return { mode: 'session', account: await ask(), problem: null };
    } catch (e) {
      // a page with the first address or a key and no session gets a 401: a state, not a failure
      const problem = (e as { status?: number }).status === 401 ? null : fail(e);
      // a fault while asking again: what is on the page stays, with the fault said. A row may hold a key that is shown once.
      if (problem !== null && state.mode === 'session') return { ...state, problem };
      try {
        return { mode: (await status()).state === 'account' ? 'plain' : 'fresh', account: null, problem };
      } catch {
        return { mode: 'plain', account: null, problem };
      }
    }
  };

  const load = (): Promise<void> => {
    // an answer that was asked before this call may be older than the change that made the call: ask once more after it
    if (flight !== null) {
      stale = true;
      return flight;
    }
    flight = (async () => {
      do {
        stale = false;
        const next = await once();
        if (listeners.size === 0) return;
        state = next;
        for (const listener of [...listeners]) listener();
      } while (stale);
    })().finally(() => {
      flight = null;
    });
    return flight;
  };

  return {
    get: () => state,
    load,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) void load();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) state = START;
      };
    },
  };
}
