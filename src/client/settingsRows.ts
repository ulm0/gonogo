/** What the closed rows of the settings say now, from the answers of the server (Rules.tsx draws them). */
import type { ReliefRules, SemanticView } from '../shared/protocol.js';
import type { AccountView } from './api.js';

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

export const skillsText = (n: number): string => (n === 0 ? 'no skills' : count(n, 'skill'));

export const semanticText = (v: Pick<SemanticView, 'configured' | 'mode' | 'model'>): string => (v.configured ? `${v.mode}, ${v.model}` : 'not set up');

export const accountText = (a: AccountView): string => `${a.user}, ${count(a.sessions.length, 'session')}, second factor ${a.mfa.enabled ? 'on' : 'off'}`;

/** The account is asked for only when there is one: a page with the first address or a key and no session gets a 401 for it, which is a state and not a failure. */
export async function loginText(status: Promise<{ state: string }>, ask: () => Promise<AccountView>): Promise<string> {
  if ((await status).state !== 'account') return 'no login yet';
  try {
    return accountText(await ask());
  } catch (e) {
    if ((e as { status?: number }).status === 401) return 'not signed in here';
    throw e;
  }
}

/** An older server sends no rules: every hire is then asked for. */
export const hireText = (rules: ReliefRules | undefined): string => (rules?.autoApprove === true ? `by rule, at most ${rules.maxCrew}` : 'asks you each time');
