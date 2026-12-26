/**
 * Settings: the runtime settings (docs/runtime-settings-spec.md). The GONOGO_* values the Director can change here instead of in the compose file, for this room
 * or for all rooms. One item for each: the value, where it comes from (this room, all rooms, environment, built-in default) and when a change applies. A row of
 * Settings shows the ones that are its own (runtimeRowOf in runtimeSettingsModel.ts): each setting is in one row only. A write asks for the password again (the
 * dialog of api.ts); a refusal is said in the editor, in the words of the server.
 */
import { useEffect, useId, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { ApiFailure } from './api.js';
import * as api from './api.js';
import type { RuntimeSettingKey, RuntimeSettingRow, RuntimeSettingScope } from '../shared/protocol.js';
import { allRoomsLayer, APPLIES_TEXT, canReset, FROM_TEXT, layerValue, LIMIT_IN_ADVANCED, refusalText, runtimeRowOf, SETTING_TEXT, settingsOfRow, SOURCE_TEXT, startScope, valueText } from './runtimeSettingsModel.js';
import type { RuntimeRowId } from './runtimeSettingsModel.js';
import { useFeature } from './store.js';
import './settings-form.css';
import { NativeSelect } from '@/ui/native-select.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';
import { More } from './SettingsMore.js';

/** The settings that hold long text (a command, an image name, a list of names): the others keep the width of a form. */
const LONG: readonly RuntimeSettingKey[] = ['agentCmd', 'cleanRoomImage', 'scrubEnv'];

/** The editor of one setting: for this room or for all rooms, a field (or a choice), SET, RESET of the layer, CANCEL. `scope`: the one layer it writes, with no choice. */
function Editor({ row, scope: fixed, onSaved, onClose }: { row: RuntimeSettingRow; scope?: RuntimeSettingScope; onSaved(next: RuntimeSettingRow): void; onClose?(): void }): ReactElement {
  const id = useId();
  const text = SETTING_TEXT[row.key];
  const [scope, setScope] = useState<RuntimeSettingScope>(fixed ?? startScope(row));
  const [value, setValue] = useState(layerValue(row, fixed ?? startScope(row)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = (next: RuntimeSettingScope): void => {
    setScope(next);
    setValue(layerValue(row, next));
    setError(null);
  };
  const send = (next: string | null): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    api
      .setRuntimeSetting(row.key, scope, next)
      .then(onSaved, (e: unknown) => setError(refusalText(e as ApiFailure, scope) || null))
      .finally(() => setBusy(false));
  };
  // an empty Max Q is a value (no limit, set on purpose); any other setting needs a word
  const ready = row.key === 'maxWorking' ? true : value.trim() !== '';
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (ready) send(value);
  };
  return (
    <form className={`rt-editor set-form${LONG.includes(row.key) ? ' set-wide' : ''}`} onSubmit={submit} aria-label={`Change ${text.label}`}>
      {fixed === undefined &&
        (row.scope === 'both' ? (
          <div className="rt-scope" role="group" aria-label={`${text.label}: change it for`}>
            {(['room', 'global'] as const).map((s) => (
              <Button key={s} type="button" data-kind={scope === s ? 'primary' : 'quiet'} aria-pressed={scope === s} onClick={() => choose(s)}>
                {s === 'room' ? 'This room' : 'All rooms'}
              </Button>
            ))}
          </div>
        ) : (
          <p className="hint">All rooms: this is one setting for every room.</p>
        ))}
      <div className="set-field">
        <label className="label" htmlFor={id}>{`${text.label} value`}</label>
        {text.input.kind === 'choice' ? (
          <NativeSelect id={id} data-fit value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Choose…</option>
            {text.input.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <Input id={id} type="text" autoComplete="off" spellCheck={false} placeholder={text.input.placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
        )}
      </div>
      {text.warning !== undefined && (
        <p className="flood rt-warning" data-tone="amber" role="note">
          {text.warning}
        </p>
      )}
      <div className="set-keys">
        {/* named in full, as Reset is: a group of Settings can show two of these, and the Set of another row */}
        <Button type="submit" data-kind="primary" aria-label={`Set ${text.label}`} aria-disabled={busy || !ready || undefined}>
          Set
        </Button>
        {canReset(row, scope) && (
          <Button type="button" aria-label={`Reset ${text.label}${row.scope === 'both' ? (scope === 'room' ? ' for this room' : ' for all rooms') : ''}`} aria-disabled={busy || undefined} onClick={() => send(null)}>
            Reset
          </Button>
        )}
        {onClose !== undefined && (
          <Button type="button" data-kind="quiet" onClick={onClose}>
            Cancel
          </Button>
        )}
      </div>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** The layers that hold a value, when there is more than one (so that a person can see what a Reset would bring back). */
function layers(row: RuntimeSettingRow): string | null {
  const held: string[] = [];
  if (row.scope === 'both' && row.room !== null) held.push(`this room: ${valueText({ key: row.key, value: row.room })}`);
  if (row.global !== null) held.push(`all rooms: ${valueText({ key: row.key, value: row.global })}`);
  if (row.envValue !== null) held.push(`environment: ${valueText({ key: row.key, value: row.envValue })}`);
  return held.length > 1 ? held.join(' · ') : null;
}

/**
 * `named`: the row of Settings carries the name of this setting already, so it is not drawn again. `title`: the name it has beside a block of its own.
 * `all`: the item is the value for all rooms only (Agents at once: the keys above it are the value of this room).
 */
function Item({ row, named, title, help, all, editing, onEdit, onClose, onSaved }: { row: RuntimeSettingRow; named: boolean; title?: string; help?: string; all: boolean; editing: boolean; onEdit(): void; onClose(): void; onSaved(next: RuntimeSettingRow): void }): ReactElement {
  const text = SETTING_TEXT[row.key];
  const held = layers(row);
  const now = all ? { ...row, ...allRoomsLayer(row) } : row;
  return (
    <li className="rt-item">
      {!named && <span className="rt-name">{title ?? text.label}</span>}
      {/* what it is now and what it does, in plain words; where the value comes from and its name in the environment are for the few who ask, folded last */}
      {named ? (
        // the row has said the name and the value, and its key said Change: it opens on the field (a save draws it again from what the server holds)
        <>
          <Editor key={`${row.room}|${row.global}`} row={row} onSaved={onSaved} />
          <p className="hint set-text">
            {text.help} A change {APPLIES_TEXT[row.applies]}.
          </p>
        </>
      ) : (
        <>
          <p className="rt-now">
            <span className="rt-value" data-words={now.value === null || undefined}>{now.value === null ? SOURCE_TEXT.default : valueText(now)}</span>
            <span className="hint">A change {APPLIES_TEXT[row.applies]}.</span>
          </p>
          <p className="hint set-text">{help ?? text.help}</p>
          {editing ? (
            <Editor row={row} scope={all ? 'global' : undefined} onSaved={onSaved} onClose={onClose} />
          ) : (
            <Button type="button" data-kind="quiet" aria-label={`Change ${text.label}`} onClick={onEdit}>
              Change
            </Button>
          )}
        </>
      )}
      <More about={`where the value of ${text.label} comes from`}>
        {FROM_TEXT[now.source]}
        {held !== null && ` ${held}.`} A value for this room wins over the one for all rooms, then the environment, then the built-in default; Reset goes back one step. In the environment it is <code>{row.env}</code>.
      </More>
    </li>
  );
}

const ROW_TITLE: Readonly<Record<RuntimeRowId, string>> = { 'sandbox-image': 'Sandbox image', hops: 'Message hops', maxq: 'The limit for all rooms', docking: 'Server name', version: 'Update check', advanced: 'Advanced' };

/**
 * The runtime settings of one row of Settings (`row`), or every one of them when no row is named. `onSaved` is called after each change that the server took,
 * so that the row can ask for its value again.
 */
export function RuntimeSettingsBlock({ row, onSaved }: { row?: RuntimeRowId; onSaved?(): void }): ReactElement {
  const id = useId();
  const [rows, setRows] = useState<RuntimeSettingRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.runtimeSettings().then(
      (found) => live && setRows(found),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  // a row with one setting is named after it (Sandbox image, Message hops), or holds it beside a block of its own (Agents at once under the keys of this room, Linked servers, Version and updates)
  const one = row !== undefined && settingsOfRow(row).length === 1;
  const beside = row === 'docking' || row === 'version' || row === 'maxq';
  // Agents at once is off: Advanced draws its limit for all rooms (Rules.tsx), far from the row and its keys
  const maxqOn = useFeature('maxq');
  const inAdvanced = row === 'maxq' && !maxqOn;
  const shown = rows?.filter((r) => row === undefined || runtimeRowOf(r.key) === row) ?? null;
  return (
    <section className="module rules-block" aria-labelledby={beside ? undefined : `${id}-title`} aria-label={beside ? (inAdvanced ? LIMIT_IN_ADVANCED.title : ROW_TITLE[row]) : undefined}>
      {!beside && (
        <h2 className="label" id={`${id}-title`}>
          {row === undefined ? 'Runtime settings' : ROW_TITLE[row]}
        </h2>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {shown !== null && (
        <ul className="rt-list">
          {shown.map((r) => (
            <Item
              key={r.key}
              row={r}
              named={one && !beside}
              title={beside ? (inAdvanced ? LIMIT_IN_ADVANCED.title : ROW_TITLE[row]) : undefined}
              help={inAdvanced ? LIMIT_IN_ADVANCED.help : undefined}
              all={row === 'maxq'}
              editing={editing === r.key}
              onEdit={() => setEditing(r.key)}
              onClose={() => setEditing(null)}
              onSaved={(next) => {
                setRows((all) => (all === null ? all : all.map((x) => (x.key === next.key ? next : x))));
                setEditing(null);
                onSaved?.();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
