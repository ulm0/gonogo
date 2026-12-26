/**
 * Settings, Account, Passkeys (docs/login-spec.md): the list, a new one for the name this page has, and taking one away, which asks
 * for the password and a code as the server does (a stolen session alone cannot take a passkey away).
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { when } from './accountModel.js';
import { AccountGate, useAccountRun } from './AccountShared.js';
import { passkeysSupported } from './passkey.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

function Passkeys({ account }: { account: AccountView }): ReactElement {
  const { busy, problem, run } = useAccountRun();
  const [removing, setRemoving] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const target = account.passkeys.find((p) => p.id === removing);
  const forget = (): void => {
    setRemoving(null);
    setPassword('');
    setCode('');
  };
  return (
    <>
      {account.passkeys.length === 0 ? (
        <p className="hint">No passkeys.</p>
      ) : (
        <ul className="set-list">
          {account.passkeys.map((p) => (
            <li key={p.id}>
              <span>
                {p.name} · for {p.rpId} · added {when(p.created).slice(0, 10)} · last used {when(p.last)}
                {p.backedUp ? ' · synced' : ''}
              </span>
              <Button type="button" data-kind="danger" aria-expanded={p.id === removing} aria-label={`Remove the passkey ${p.name}`} onClick={() => setRemoving(p.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {target !== undefined && (
        <form
          className="set-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await api.authPasskeyRemove(target.id, password, code);
              forget();
            });
          }}
        >
          <p>Removing the passkey {target.name} asks for your password and a code.</p>
          <label className="set-field">
            <span className="label">Password</span>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="set-field">
            <span className="label">Code or recovery code</span>
            <Input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required />
          </label>
          <div className="set-keys">
            <Button type="submit" data-kind="danger" aria-disabled={busy || undefined}>
              Remove the passkey
            </Button>
            <Button type="button" onClick={forget}>
              Keep it
            </Button>
          </div>
        </form>
      )}
      {account.passkeyHere !== null && passkeysSupported() && !account.mfa.enabled ? (
        <p className="hint set-text">Turn on the second factor first: it is the way back if the name of this page ever changes and the passkey stops working.</p>
      ) : account.passkeyHere !== null && passkeysSupported() ? (
        <form
          className="set-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await api.authPasskeyAdd(name.trim() || 'passkey');
              setName('');
            });
          }}
        >
          <label className="set-field">
            <span className="label">Name of the new passkey</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="this laptop, my phone" maxLength={60} />
          </label>
          <div className="set-keys">
            <Button type="submit" aria-disabled={busy || undefined}>
              Add a passkey for {account.passkeyHere}
            </Button>
          </div>
        </form>
      ) : (
        <p className="hint set-text">A passkey is made on a public name opened over https, in a browser that has them: this page is neither, or not both. A passkey works only at the name it was made for, and is the password and the second factor in one step.</p>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function AccountPasskeys(): ReactElement {
  return <AccountGate>{(account) => <Passkeys account={account} />}</AccountGate>;
}
