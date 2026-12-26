/** Settings, System: AUTO-UPDATE (docs/features/update.md): the Docker self-update that runs by itself, off unless the Director turns it on. */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { AutoUpdateView, AutoUpdateWindow } from '../shared/protocol.js';
import * as api from './api.js';
import { autoUpdateRow } from './settingsBlocksModel.js';
import { More } from './SettingsMore.js';
import './settings-form.css';
import './settings-blocks.css';
import { Checkbox } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The windows as the text box shows them: `02:00-05:00, 13:00-14:00`. */
export const windowsText = (windows: readonly AutoUpdateWindow[]): string => windows.map((w) => `${w.from}-${w.to}`).join(', ');

/** The text box back to windows, or null when a part is not HH:MM-HH:MM (24 hours) or from equals to. */
export function parseWindows(text: string): AutoUpdateWindow[] | null {
  const parts = text.split(',').map((p) => p.trim()).filter((p) => p !== '');
  if (parts.length === 0 || parts.length > 4) return null;
  const out: AutoUpdateWindow[] = [];
  for (const part of parts) {
    const m = /^(\d\d:\d\d)\s*-\s*(\d\d:\d\d)$/.exec(part);
    if (m === null || !TIME.test(m[1] as string) || !TIME.test(m[2] as string) || m[1] === m[2]) return null;
    out.push({ from: m[1] as string, to: m[2] as string });
  }
  return out;
}

const hour = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * The body of the row Update gonogo by itself. It never opens on an empty box: where it has nothing to set (another install than Docker, another
 * room than main) it says why in one line, the same line `autoUpdateRow` gives the row.
 */
export function AutoUpdateBlock(): ReactElement {
  const id = useId();
  // undefined: not read yet; null: the server has no such route here (another room answers 404)
  const [view, setView] = useState<AutoUpdateView | null | undefined>(undefined);
  const [windows, setWindows] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.autoUpdate().then(
      (found) => {
        if (!live) return;
        setView(found);
        setWindows(windowsText(found.windows));
      },
      () => live && setView(null),
    );
    return () => {
      live = false;
    };
  }, []);
  if (view === undefined) return <p className="hint">Reading…</p>;
  const row = autoUpdateRow(view);
  if (view === null || !row.show) return <p className="hint set-text">{row.why}</p>;
  const apply = (work: Promise<AutoUpdateView>): void => {
    setProblem(null);
    work.then(
      (found) => {
        setView(found);
        setWindows(windowsText(found.windows));
      },
      (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)),
    );
  };
  const parsed = parseWindows(windows);
  const newest = view.latest;
  return (
    <section className="set-block" aria-labelledby={`${id}-title`}>
      <h2 className="sr-only" id={`${id}-title`}>
        Update gonogo by itself
      </h2>
      <p className="hint set-text">
        <strong>Turning it on lets the publisher&apos;s next patch run on this machine, with the Docker socket, without you reading it.</strong>
      </p>
      <div className="set-form">
        <label className="set-switch">
          <Checkbox checked={view.enabled} disabled={view.source === 'env' || !view.available} onChange={(event) => apply(api.setAutoUpdate({ enabled: event.target.checked }))} />
          Install the next patch in the hours below
        </label>
        {view.source === 'env' && <p className="hint">GONOGO_AUTO_UPDATE sets this switch: change the environment of the container.</p>}
        {!view.available && <p className="hint">Not available here: {view.unavailable}.</p>}
        <div className="field set-field">
          <label htmlFor={`${id}-windows`}>Hours (24 hours, local time)</label>
          <Input
            id={`${id}-windows`}
            value={windows}
            aria-invalid={parsed === null || undefined}
            aria-describedby={`${id}-windows-hint`}
            onChange={(event) => setWindows(event.target.value)}
            onBlur={() => parsed !== null && windowsText(view.windows) !== windowsText(parsed) && apply(api.setAutoUpdate({ windows: parsed }))}
          />
          <p className={parsed === null ? 'error' : 'hint'} id={`${id}-windows-hint`}>
            Such as 02:00-05:00, with commas between up to four; an end before the start runs over midnight. Saved when you leave the field.
          </p>
        </div>
      </div>
      {view.enabled && view.plan !== null && (
        <div className="set-keys" role="status">
          <span className="hint">
            Updates to {view.plan.version} at about {hour(view.plan.startsAt)} if nothing changes.
          </span>
          <Button type="button" onClick={() => apply(api.skipAutoUpdate(view.plan?.version ?? ''))}>
            SKIP THIS VERSION
          </Button>
        </div>
      )}
      {view.enabled && view.plan === null && view.waiting !== null && newest !== null && <p className="hint set-text">Next: {newest} waits ({view.waiting}).</p>}
      {view.skipped.length > 0 && <p className="hint set-text">Skipped: {view.skipped.join(', ')}.</p>}
      {view.note !== null && (
        <p className="error" role="alert">
          {view.note}
        </p>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <More about="what it installs, and when">
        It takes only the next patch of the version that runs (a new minor, such as 0.7.0, never installs by itself while gonogo is 0.x), one that has been out for a day, inside the hours you set, once per version, and only after nothing has been working, waiting for you or open as a poll
        for 10 minutes, in every room. It tells the Inbox before and after, and uses the Update key&apos;s health check, rollback and UNDO. A version it rolled back is never tried again and it turns itself off.
      </More>
    </section>
  );
}
