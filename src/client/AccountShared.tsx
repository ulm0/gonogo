/**
 * What the five Account rows of Settings share (docs/login-spec.md): the one load of the account, the lines for an install with no
 * account or a tab with no session, the way a change is run, and the key that copies a secret.
 */
import { useState, useSyncExternalStore } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { accountStore, accountValues } from './accountModel.js';
import type { AccountRow } from './accountModel.js';
import { copyText } from './audit.js';
import { useRun } from './WallView.js';
import { Button } from '@/ui/button.js';
import './settings-form.css';
import './account.css';

const store = accountStore(api.authAccount, api.authStatus);
const useAccount = (): ReturnType<typeof store.get> => useSyncExternalStore(store.subscribe, store.get, store.get);

/** What the five rows say now, from the same answer their blocks draw: null while it is on its way. It follows every change made in a row. */
export const useAccountValues = (): Record<AccountRow, string> | null => accountValues(useAccount());

/** One change of the account: its problem is said in the row that made it, and every row gets the account as it is after it. */
export function useAccountRun(): { busy: boolean; problem: string | null; run(action: () => Promise<unknown>): void } {
  const { busy, error, run } = useRun();
  return {
    busy,
    problem: error,
    run: (action) =>
      run(async () => {
        await action();
        await store.load();
      }),
  };
}

/** The body of an Account row: the part of the account it is about, or the one line that says why there is none to show. */
export function AccountGate({ children }: { children(account: AccountView): ReactElement }): ReactElement {
  const { mode, account, problem } = useAccount();
  return (
    <div className="acct">
      {mode === 'fresh' && (
        <p className="set-text">
          No account yet: this install still opens with the address that has the key in it.{' '}
          <Button asChild>
            <a href="/setup">Set up the login</a>
          </Button>
        </p>
      )}
      {mode === 'plain' && <p className="hint set-text">This tab is not signed in with an account, so the account is not shown. Log in to see it.</p>}
      {mode === 'session' && account !== null && children(account)}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** The key that copies a secret, and the line that says whether the browser took it: a page on plain http from another machine has no clipboard. */
export function CopyKey({ text, what }: { text: string; what: string }): ReactElement {
  const [said, setSaid] = useState('');
  return (
    <>
      <Button type="button" aria-label={`Copy the ${what}`} onClick={() => void copyText(text).then((ok) => setSaid(ok ? 'Copied.' : `Not copied: the browser refused. Select the ${what} and copy it.`))}>
        Copy
      </Button>
      <span className="hint" role="status">
        {said}
      </span>
    </>
  );
}
