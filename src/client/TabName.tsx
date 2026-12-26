/**
 * Settings, Room: the name of this room in the title of the browser tab, so that several gonogo sessions can be told apart. Kept on the
 * server, so every browser shows it. Empty goes back to the default (the station name when GONOGO_STATION is set, else `gonogo`).
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { TAB_NAME_MAX_CHARS } from '../shared/protocol.js';
import * as api from './api.js';
import { tabTitle } from '../shared/protocol.js';
import { useStore } from './store.js';
import { useRun } from './WallView.js';
import './settings-form.css';
import './settings-blocks.css';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

export function TabNameBlock(): ReactElement {
  const id = useId();
  const view = useStore((s) => s.tabName);
  const [text, setText] = useState(view.name ?? '');
  const { busy, error, run } = useRun();
  // another browser changed it: this field follows
  useEffect(() => setText(view.name ?? ''), [view.name]);
  const changed = text.trim() !== (view.name ?? '');
  const save = (): void => {
    if (changed && !busy) run(() => api.setTabName(text.trim() === '' ? null : text));
  };
  return (
    <section className="set-block" aria-labelledby={`${id}-title`}>
      <h2 className="sr-only" id={`${id}-title`}>
        Name in the tab
      </h2>
      <div className="set-form">
        <div className="field set-field">
          <label htmlFor={`${id}-name`}>Name</label>
          <Input
            id={`${id}-name`}
            value={text}
            maxLength={TAB_NAME_MAX_CHARS}
            placeholder={view.fallback ?? 'gonogo'}
            autoComplete="off"
            aria-describedby={`${id}-says`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
          <p className="hint" id={`${id}-says`}>{`The tab says: ${tabTitle({ name: text.trim() === '' ? null : text.trim(), fallback: view.fallback })}`}</p>
        </div>
        <div className="set-keys">
          <Button type="button" aria-label={text.trim() === '' && view.name !== null ? 'Clear the name in the tab' : 'Set the name in the tab'} aria-disabled={!changed || busy || undefined} onClick={save}>
            {text.trim() === '' && view.name !== null ? 'Clear' : 'Set'}
          </Button>
        </div>
        <p className="hint">Tells this room from another in the browser&apos;s tabs. Every browser shows it.</p>
      </div>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
