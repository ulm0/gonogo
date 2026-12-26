/**
 * CHECK NOW (docs/features/update.md): asks the registry for the newest gonogo now, instead of at the next daily check. The server allows one ask a minute and
 * answers the seconds to wait inside that time. The answer reaches every page as the rollout frame; this only says when the last check was and how it went.
 */
import { useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import * as api from './api.js';
import { inMain } from './newer.js';
import { howToUpdate } from './settingsBlocksModel.js';
import { useStore } from './store.js';
import './settings-form.css';
import './settings-blocks.css';
import { Button } from '@/ui/button.js';

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
export function checkedAgo(at: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} d ago`;
}

/**
 * Settings, System: the body of the row Version and updates. One line on how THIS install is updated (what the server says of itself: how it was
 * installed and whether it can update from the page), then the daily check with its key. It is never empty: where no check runs, it says so.
 * `children` is the place of the setting that turns the daily check on or off (Advanced settings own it).
 */
export function VersionCheckBlock({ children }: { children?: ReactNode } = {}): ReactElement {
  const rollout = useStore((s) => s.rollout);
  return (
    <section className="set-block" aria-labelledby="version-check-title">
      <h2 className="sr-only" id="version-check-title">
        Version and updates
      </h2>
      <p className="hint set-text">{howToUpdate(rollout, inMain)}</p>
      {inMain && (rollout?.enabled === true ? <CheckNow /> : <p className="hint set-text">gonogo does not ask for a newer version by itself here: the daily check is off.</p>)}
      {children}
    </section>
  );
}

export function CheckNow(): ReactElement | null {
  const rollout = useStore((s) => s.rollout);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (rollout === null || !rollout.enabled) return null;
  const press = (): void => {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    api.checkUpdateNow().then(
      (answer) => {
        setBusy(false);
        setSaid(answer.waitS === undefined ? null : `Asked a moment ago: try again in ${answer.waitS} s.`);
      },
      (e: unknown) => {
        setBusy(false);
        setSaid(e instanceof Error ? e.message : String(e));
      },
    );
  };
  return (
    <span className="check-now">
      <Button type="button" data-kind="quiet" aria-disabled={busy || undefined} onClick={press}>
        {busy ? 'CHECKING…' : 'CHECK NOW'}
      </Button>
      <span className="hint" role="status">
        {said ?? (rollout.checkedAt === null ? 'Not checked yet.' : `Checked ${checkedAgo(rollout.checkedAt)}${rollout.latest === null ? '' : `: newest is ${rollout.latest}`}.`)}
      </span>
    </span>
  );
}
