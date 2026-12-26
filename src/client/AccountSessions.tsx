/**
 * Settings, Account, Sessions (docs/login-spec.md): who is signed in and from where, the names this gonogo answers on, the end of
 * one session or of all the others, and log out. It says plainly what a session is worth: it can run anything on this machine.
 */
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { sessionName, when } from './accountModel.js';
import { AccountGate, useAccountRun } from './AccountShared.js';
import { exposureText } from './exposure.js';
import { Button } from '@/ui/button.js';

/** Which names this gonogo answers on, and whether the login stands behind them (docs/expose-spec.md). */
function ExposureLine({ exposure, login, mfa }: { exposure: AccountView['exposure']; login: string; mfa: boolean }): ReactElement {
  const { line, warn } = exposureText(exposure, login, mfa);
  return (
    <p className={warn ? 'error' : 'hint set-text'} role={warn ? 'alert' : undefined}>
      {line}
    </p>
  );
}

function Sessions({ account }: { account: AccountView }): ReactElement {
  const { busy, problem, run } = useAccountRun();
  return (
    <>
      <p className="set-text">
        Signed in as <strong>{account.user}</strong>
        {account.host === 'public' ? '' : account.host === 'private' ? ' (plain http on your network: not encrypted)' : ' (this machine)'}.
      </p>
      <ExposureLine exposure={account.exposure} login={account.state} mfa={account.mfa.enabled} />
      <ul className="set-list">
        {account.sessions.map((s, i) => (
          <li key={s.id}>
            <span>
              {sessionName(s)} · last used {when(s.last)} · from {s.address}
              {s.id === account.current ? ' · this one' : ''}
            </span>
            {/* this one ends with Log out, below. The number: two logins of one browser in one minute read alike, and each key needs a name of its own */}
            <Button type="button" onClick={() => run(() => api.authRevokeSession(s.id))} disabled={s.id === account.current} aria-label={`End session ${i + 1}: ${sessionName(s)} from ${s.address}, last used ${when(s.last)}`}>
              End
            </Button>
          </li>
        ))}
      </ul>
      <div className="set-keys">
        <Button type="button" aria-disabled={busy || undefined} disabled={account.sessions.every((s) => s.id === account.current)} onClick={() => run(() => api.authLogoutAll())}>
          End all others
        </Button>
        <Button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() =>
            run(async () => {
              await api.authLogout();
              location.assign('/login');
            })
          }
        >
          Log out
        </Button>
      </div>
      <p className="hint set-text">
        A signed-in session can run anything on this machine: it can type into every agent&apos;s terminal, including one that is allowed to do anything. Use a long password, keep the page off the internet unless you need it there, and run agents in a sandbox when it is.
      </p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function AccountSessions(): ReactElement {
  return <AccountGate>{(account) => <Sessions account={account} />}</AccountGate>;
}
