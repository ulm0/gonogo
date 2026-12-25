/** What a closed row of the settings says now: a value, never "see Edit". */
import { describe, expect, it } from 'vitest';
import { RELIEF_RULES_DEFAULT } from '../src/shared/protocol.js';
import type { AccountView } from '../src/client/api.js';
import { accountText, hireText, loginText, semanticText, skillsText } from '../src/client/settingsRows.js';

const account = (sessions: number, enabled: boolean): AccountView => ({ user: 'admin', sessions: Array.from({ length: sessions }, () => ({})), mfa: { enabled } }) as unknown as AccountView;
const failed = (status?: number): Promise<never> => Promise.reject(Object.assign(new Error('no'), { status }));

describe('the value of a settings row', () => {
  it('counts the skills', () => {
    expect([0, 1, 2].map(skillsText)).toEqual(['no skills', '1 skill', '2 skills']);
  });

  it('says the mode and the model of the search by meaning, or that it is not set up', () => {
    expect(semanticText({ configured: true, mode: 'managed', model: 'bge-m3' })).toBe('managed, bge-m3');
    expect(semanticText({ configured: false, mode: 'managed', model: '' })).toBe('not set up');
  });

  it('says who is signed in, the sessions and the second factor', () => {
    expect(accountText(account(1, false))).toBe('admin, 1 session, second factor off');
    expect(accountText(account(3, true))).toBe('admin, 3 sessions, second factor on');
  });

  it('asks for the account only when there is one, and tells "not signed in" from a failure', async () => {
    let asked = 0;
    const ask = (): Promise<AccountView> => ((asked += 1), Promise.resolve(account(1, false)));
    expect(await loginText(Promise.resolve({ state: 'fresh' }), ask)).toBe('no login yet');
    expect(asked).toBe(0);
    expect(await loginText(Promise.resolve({ state: 'account' }), ask)).toBe('admin, 1 session, second factor off');
    expect(await loginText(Promise.resolve({ state: 'account' }), () => failed(401))).toBe('not signed in here');
    await expect(loginText(Promise.resolve({ state: 'account' }), () => failed())).rejects.toThrow('no');
  });

  it('says whether FLIGHT may hire by rule', () => {
    expect(hireText(undefined)).toBe('asks you each time');
    expect(hireText(RELIEF_RULES_DEFAULT)).toBe('asks you each time');
    expect(hireText({ ...RELIEF_RULES_DEFAULT, autoApprove: true, maxCrew: 3 })).toBe('by rule, at most 3');
  });
});
