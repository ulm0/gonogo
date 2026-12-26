/**
 * The five Account rows of Settings as the one block the old Login row draws (docs/login-spec.md).
 * shortcut: kept only so that the old row still works, delete this file when Rules.tsx mounts the five rows of settingsIndex.ts.
 */
import { useId } from 'react';
import type { ReactElement } from 'react';
import { AccountApiKeys } from './AccountApiKeys.js';
import { AccountPasskeys } from './AccountPasskeys.js';
import { AccountPassword } from './AccountPassword.js';
import { AccountSecondFactor } from './AccountSecondFactor.js';
import { AccountSessions } from './AccountSessions.js';

export function AccountBlock(): ReactElement {
  const id = useId();
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Login
      </h2>
      <h3 className="label">Password</h3>
      <AccountPassword />
      <h3 className="label">Second factor</h3>
      <AccountSecondFactor />
      <h3 className="label">Passkeys</h3>
      <AccountPasskeys />
      <h3 className="label">Sessions</h3>
      <AccountSessions />
      <h3 className="label">API keys</h3>
      <AccountApiKeys />
    </section>
  );
}
