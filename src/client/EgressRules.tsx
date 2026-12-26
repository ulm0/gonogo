import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import { Switch } from '@/ui/checkbox.js';

/**
 * Settings, Sandbox: API key in the sandbox, one switch for the row itself (docs/features/egress.md). On: an agent in a sandbox gets a placeholder and gonogo
 * adds the real Anthropic API key to its requests, so the key is not in the container. Saving asks for the password again. `onSaved` is called after each
 * change the server took.
 */
export function EgressSwitch({ onSaved }: { onSaved?(): void }): ReactElement {
  const [on, setOn] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.egressSettings().then((found) => live && setOn(found.anthropic), (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="rules-inline">
      {on !== null && (
        <label className="staff-check">
          <Switch
 role="switch"
            checked={on}
            onChange={(event) => {
              setProblem(null);
              api.setEgressSettings({ anthropic: event.target.checked }).then((saved) => (setOn(saved.anthropic), onSaved?.()), (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
            }}
          />
          Keep the key out of the container
        </label>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** The old name, kept until Rules.tsx puts EgressSwitch in the row. */
export const EgressBlock = EgressSwitch;
