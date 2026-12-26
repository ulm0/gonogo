/** Settings, Agents: Tool permissions, the tool rules of every Claude Code agent that has none of its own (docs/features/permissions.md). Saving asks for the password. */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import { PermissionsEditor } from './PermissionsEditor.js';
import { parseRulesText, rulesOf, rulesToText } from './permissions.js';
import { Button } from '@/ui/button.js';
import { More } from './SettingsMore.js';
import './settings-form.css';

/** `onSaved` is called after each save the server took, so that the row can say its new value. */
export function PermissionDefaultsBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api.permissionDefaults().then(
      (found) => {
        if (!live) return;
        const next = rulesToText(found.permissions);
        setSaved(next);
        setText(next);
      },
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const invalid = parseRulesText(text).problem;
  return (
    <section className="module rules-block rules-perms" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Tool permissions
      </h2>
      <p className="hint set-text">The tools a Claude Code agent may use without asking, must ask about, or may never use. It applies at each agent&apos;s next start.</p>
      {saved !== null && (
        <>
          <PermissionsEditor id={id} value={text} onChange={setText} error={invalid ?? undefined} />
          <Button
            type="button"
            aria-disabled={busy || invalid !== null || text === saved || undefined}
            onClick={() => {
              if (busy || invalid !== null || text === saved) return;
              setBusy(true);
              setProblem(null);
              api
                .setPermissionDefaults(rulesOf(text) ?? {})
                .then(
                  (found) => {
                    const next = rulesToText(found.permissions);
                    setSaved(next);
                    setText(next);
                    onSaved?.();
                  },
                  (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)),
                )
                .finally(() => setBusy(false));
            }}
          >
            Save
          </Button>
          <More about="an agent with rules of its own">
            An agent with rules of its own (Tool permissions in the agent&apos;s Edit form) uses its own allow and ask instead of these, and its allow can undo a room ask. A room deny always applies. A deny or ask of Read, Edit or Write also covers the agent&apos;s own memory.md.
          </More>
        </>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
