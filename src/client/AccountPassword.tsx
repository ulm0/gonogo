/** Settings, Account, Password (docs/login-spec.md): the change of the password, and the confirmation that ends the pause after the tamper alarm. */
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { AccountGate, useAccountRun } from './AccountShared.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

function Password({ account }: { account: AccountView }): ReactElement {
  const id = useId();
  const { busy, problem, run } = useAccountRun();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [changed, setChanged] = useState(false);
  return (
    <>
      {account.locked && (
        <form
          className="flood acct-once"
          data-tone="nogo"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await api.authConfirm(confirm);
              setConfirm('');
            });
          }}
        >
          <p role="alert">gonogo saw its account file change outside gonogo. Remote logins are paused until you confirm with your password.</p>
          <label className="set-field">
            <span className="label">Password</span>
            <Input type="password" autoComplete="current-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </label>
          <div className="set-keys">
            <Button type="submit" data-kind="primary" aria-disabled={busy || undefined}>
              Confirm
            </Button>
          </div>
        </form>
      )}
      <form
        className="set-form"
        onSubmit={(event) => {
          event.preventDefault();
          setChanged(false);
          run(async () => {
            await api.authChangePassword(current, next);
            setCurrent('');
            setNext('');
            setChanged(true);
          });
        }}
      >
        <label className="set-field">
          <span className="label">Current password</span>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </label>
        <div className="set-field">
          <label className="label" htmlFor={`${id}-next`}>
            New password
          </label>
          <Input id={`${id}-next`} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} minLength={12} aria-describedby={`${id}-hint`} required />
          <p className="hint" id={`${id}-hint`}>
            At least 12 characters. Changing it ends every other session.
          </p>
        </div>
        <div className="set-keys">
          <Button type="submit" aria-disabled={busy || undefined}>
            Change password
          </Button>
          <span role="status">{changed ? 'Password changed.' : ''}</span>
        </div>
      </form>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function AccountPassword(): ReactElement {
  return <AccountGate>{(account) => <Password account={account} />}</AccountGate>;
}
