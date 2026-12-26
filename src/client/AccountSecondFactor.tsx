/**
 * Settings, Account, Second factor (docs/login-spec.md): the code of an authenticator app. Turning it on shows its key once; new
 * recovery codes and turning it off ask for the password and a code, as the server does.
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { AccountGate, CopyKey, useAccountRun } from './AccountShared.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

function SecondFactor({ account }: { account: AccountView }): ReactElement {
  const { busy, problem, run } = useAccountRun();
  const [secret, setSecret] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');
  const [offCode, setOffCode] = useState('');
  const forget = (): void => {
    setPassword('');
    setOffCode('');
  };
  return (
    <>
      {!account.mfa.enabled && secret === null && (
        <>
          <div className="set-keys">
            <Button type="button" aria-disabled={busy || undefined} onClick={() => run(async () => setSecret(await api.authMfaBegin()))}>
              Turn on
            </Button>
          </div>
          <p className="hint set-text">An authenticator app makes a six-digit code every 30 seconds. With it on, signing in and the changes that matter ask for a code. A public address cannot be signed in to without it.</p>
        </>
      )}
      {!account.mfa.enabled && secret !== null && (
        <form
          className="flood acct-once"
          data-tone="go"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              setRecovery(await api.authMfaEnable(code));
              setSecret(null);
              setCode('');
            });
          }}
        >
          <p>Add this key to your authenticator app, or open the address on this device. Then give the first code the app shows.</p>
          {/* shortcut: no QR code, add one when a QR library is allowed */}
          <div className="set-field">
            <span className="label">Key</span>
            <p className="lcd acct-secret">{secret.secret}</p>
            <div className="set-keys">
              <CopyKey text={secret.secret} what="key" />
            </div>
          </div>
          <div className="set-field">
            <span className="label">Address</span>
            <a className="acct-secret" href={secret.uri}>
              {secret.uri}
            </a>
          </div>
          <label className="set-field">
            <span className="label">First code from the app</span>
            <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
          </label>
          <div className="set-keys">
            <Button type="submit" data-kind="primary" aria-disabled={busy || undefined}>
              Confirm
            </Button>
            <Button
              type="button"
              onClick={() => {
                setSecret(null);
                setCode('');
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {recovery !== null && (
        <div className="flood acct-once" data-tone="go" role="status">
          <p>Keep these recovery codes somewhere safe. Each works once, instead of a code. They are not shown again.</p>
          <p className="lcd acct-secret">{recovery.join('  ')}</p>
          <div className="set-keys">
            <Button type="button" onClick={() => setRecovery(null)}>
              Done
            </Button>
          </div>
        </div>
      )}
      {account.mfa.enabled && (
        <>
          <p>On. {account.mfa.recoveryLeft} recovery codes left.</p>
          <form
            className="set-form"
            onSubmit={(event) => {
              event.preventDefault();
              run(async () => {
                setRecovery(await api.authMfaRecovery(password, offCode));
                forget();
              });
            }}
          >
            <p className="hint">New recovery codes and turning it off both ask for your password and a code.</p>
            <label className="set-field">
              <span className="label">Password</span>
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <label className="set-field">
              <span className="label">Code or recovery code</span>
              <Input value={offCode} onChange={(e) => setOffCode(e.target.value)} autoComplete="one-time-code" required />
            </label>
            <div className="set-keys">
              <Button type="submit" aria-disabled={busy || undefined}>
                New recovery codes
              </Button>
              <Button
                type="button"
                data-kind="danger"
                aria-disabled={busy || undefined}
                onClick={(event) => {
                  // the same two fields as the key beside it: an empty one is said here, before the server refuses it
                  if (event.currentTarget.form?.reportValidity() === false) return;
                  run(async () => {
                    await api.authMfaDisable(password, offCode);
                    forget();
                  });
                }}
              >
                Turn off
              </Button>
            </div>
          </form>
        </>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function AccountSecondFactor(): ReactElement {
  return <AccountGate>{(account) => <SecondFactor account={account} />}</AccountGate>;
}
