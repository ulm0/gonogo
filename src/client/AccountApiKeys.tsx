/** Settings, Account, API keys (docs/login-spec.md): the keys a program signs in with. A new key is on the page once; the server keeps only its hash. */
import { useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import type { AccountView } from './api.js';
import { when } from './accountModel.js';
import { AccountGate, CopyKey, useAccountRun } from './AccountShared.js';
import { Input } from '@/ui/input.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Checkbox } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';

function ApiKeys({ account }: { account: AccountView }): ReactElement {
  const { busy, problem, run } = useAccountRun();
  const [made, setMade] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [scope, setScope] = useState('read');
  const [days, setDays] = useState('90');
  const [remote, setRemote] = useState(false);
  return (
    <>
      {account.keys.length === 0 ? (
        <p className="hint">No keys.</p>
      ) : (
        <ul className="set-list">
          {account.keys.map((k) => (
            <li key={k.id}>
              <span>
                {k.name} · {k.scope}
                {k.remote ? ' · remote' : ''} · expires {when(k.expires).slice(0, 10)} · last used {when(k.last)}
                {k.lastAddress === null ? '' : ` from ${k.lastAddress}`}
                {k.scope === 'full' ? ' · can do almost everything a session can' : ''}
              </span>
              <Button type="button" data-kind="danger" onClick={() => run(() => api.authRevokeKey(k.id))} aria-label={`Revoke the key ${k.name}`}>
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="set-form"
        onSubmit={(event) => {
          event.preventDefault();
          run(async () => {
            const result = await api.authMakeKey({ name: name.trim(), scope, days: days.trim() === '' ? null : Number(days), remote });
            setMade(result.key);
            setName('');
          });
        }}
      >
        <label className="set-field">
          <span className="label">Name of the new key</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
        </label>
        <label className="set-field">
          <span className="label">What it may do</span>
          <NativeSelect value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="read">read</option>
            <option value="act">act (messages, answers, hold, resume)</option>
            <option value="full">full</option>
          </NativeSelect>
        </label>
        <label className="set-field">
          <span className="label">Days until it expires</span>
          <Input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" />
        </label>
        <label className="acct-check">
          <Checkbox checked={remote} onChange={(e) => setRemote(e.target.checked)} />
          Usable from a public name
        </label>
        <div className="set-keys">
          <Button type="submit" data-kind="primary" aria-disabled={busy || undefined}>
            Make key
          </Button>
        </div>
      </form>
      {made !== null && (
        <div className="flood acct-once" data-tone="go" role="status">
          <p>Copy this key now. It is not shown again.</p>
          <p className="lcd acct-secret">{made}</p>
          <div className="set-keys">
            <CopyKey text={made} what="key" />
            <Button type="button" onClick={() => setMade(null)}>
              Done
            </Button>
          </div>
        </div>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function AccountApiKeys(): ReactElement {
  return <AccountGate>{(account) => <ApiKeys account={account} />}</AccountGate>;
}
