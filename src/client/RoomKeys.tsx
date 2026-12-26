/**
 * Settings, Agents: Environment variables for agents (docs/features/room-keys.md), the variables every agent of the room gets, such as the settings of Amazon
 * Bedrock. One an agent has of its own (Keys in the agent's Edit form) wins. A value is saved and never shown again: the list says when it was set. An agent in
 * a sandbox gets only the ones marked for it, so the default keeps keys out of the container. Every change asks for the password.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { KEY_NAME_PATTERN, keyWarning } from '../shared/protocol.js';
import type { RoomKeysView } from '../shared/protocol.js';
import * as api from './api.js';
import { More } from './SettingsMore.js';
import { useRun } from './WallView.js';
import { Switch } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import './settings-form.css';

const NAME_RE = new RegExp(KEY_NAME_PATTERN);

/** One saved variable: its name and when it was set, whether an agent in a sandbox gets it (a switch), and Remove. */
function Row({ entry, onSaved }: { entry: RoomKeysView['keys'][number]; onSaved(next: RoomKeysView): void }): ReactElement {
  const { busy, error, run } = useRun();
  return (
    <li>
      <span>
        <span className="rules-call">{entry.name}</span> <Badge data-tone="quiet">Set {new Date(entry.at).toLocaleDateString()}</Badge>
      </span>
      <label className="staff-check">
        <Switch role="switch" aria-label={`${entry.name}: also in a sandbox`} checked={entry.cleanRoom} disabled={busy} onChange={(event) => run(async () => onSaved(await api.setRoomKey(entry.name, { cleanRoom: event.target.checked })))} />
        Also in a sandbox
      </label>
      <Button type="button" data-kind="danger" aria-label={`Remove ${entry.name}`} aria-disabled={busy || undefined} onClick={() => !busy && run(async () => onSaved(await api.removeRoomKey(entry.name)))}>
        Remove
      </Button>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** `onSaved` is called after each change the server took, so that the row can say its new value. */
export function RoomKeysBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [view, setView] = useState<RoomKeysView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [clean, setClean] = useState(false);
  const add = useRun();
  useEffect(() => {
    let live = true;
    api.roomKeys().then(
      (found) => live && setView(found),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const saved = (next: RoomKeysView): void => {
    setView(next);
    onSaved?.();
  };
  const bad = name !== '' && !NAME_RE.test(name);
  const ready = name !== '' && !bad && value !== '';
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Environment variables for agents
      </h2>
      <p className="hint set-text">Every agent of this room gets them at its next start, such as the settings of Amazon Bedrock. A value is saved and never shown again.</p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {view !== null && (
        <>
          {view.keys.length === 0 ? (
            <p className="hint">None set.</p>
          ) : (
            <ul className="set-list">
              {view.keys.map((entry) => (
                <Row key={entry.name} entry={entry} onSaved={saved} />
              ))}
            </ul>
          )}
          <div className="set-form">
            <div className="set-field">
              <label htmlFor={`${id}-name`} className="label">
                Name
              </label>
              <Input id={`${id}-name`} type="text" value={name} placeholder="AWS_REGION" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={bad || undefined} aria-describedby={`${id}-name-hint`} onChange={(event) => setName(event.target.value.trim())} />
              <p className={bad ? 'error' : 'hint'} id={`${id}-name-hint`}>
                Capital letters, digits and _, starting with a letter.
              </p>
              {keyWarning(name) !== null && (
                <p className="hint" role="status">
                  {keyWarning(name)}
                </p>
              )}
            </div>
            <div className="set-field">
              <label htmlFor={`${id}-value`} className="label">
                Value
              </label>
              <Input id={`${id}-value`} type="password" value={value} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={`${id}-value-hint`} onChange={(event) => setValue(event.target.value)} />
              <p className="hint" id={`${id}-value-hint`}>
                No spaces. To change a value, set the same name again.
              </p>
            </div>
            <label className="staff-check">
              <Switch role="switch" checked={clean} onChange={(event) => setClean(event.target.checked)} />
              Also for agents in a sandbox
            </label>
            <div className="set-keys">
              <Button
                type="button"
                aria-disabled={!ready || add.busy || undefined}
                onClick={() =>
                  ready &&
                  !add.busy &&
                  add.run(async () => {
                    saved(await api.setRoomKey(name, { value, cleanRoom: clean }));
                    setName('');
                    setValue('');
                    setClean(false);
                  })
                }
              >
                Set variable
              </Button>
            </div>
            {add.error !== null && (
              <p className="error" role="alert">
                {add.error}
              </p>
            )}
          </div>
          <More about="these variables">
            For Amazon Bedrock: <code>CLAUDE_CODE_USE_BEDROCK</code>, <code>AWS_REGION</code>, <code>AWS_BEARER_TOKEN_BEDROCK</code>. A variable an agent has of its own (Keys in the agent&apos;s Edit form) wins over the room&apos;s of the same name. An agent in a sandbox gets only the ones switched on here for it: the container exists to keep keys out. Values are saved in plain text on this machine (mode 0600). A running agent keeps what it started with.
          </More>
        </>
      )}
    </section>
  );
}
