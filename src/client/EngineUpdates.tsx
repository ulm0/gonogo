/**
 * Engine updates (docs/features/engine-updates.md): a newer Claude Code, pi or opencode in the Docker install. The notice sits
 * where the gonogo update note does and names the engines that hired agents use; Flight Rules lists all three, with the way back.
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { type BundledEngine, type EngineUpdateRow, type EngineUpdatesView, PROVIDER_INFO } from '../shared/protocol.js';
import * as api from './api.js';
import { checkedAgo } from './CheckNow.js';
import { Row } from './Row.js';
import { More } from './SettingsMore.js';
import './settings-form.css';
import './settings-blocks.css';
import { readStored, useStore, writeStored } from './store.js';
import { Button } from '@/ui/button.js';
import { Checkbox } from '@/ui/checkbox.js';

/** Where this browser remembers what the Director dismissed on the notice. */
const DISMISSED_KEY = 'gonogo.engines.dismissed';

const label = (engine: BundledEngine): string => PROVIDER_INFO[engine].label;

/** What Dismiss remembers: this release, or this result of it. */
export const noticeKey = (row: EngineUpdateRow): string => (row.state === 'idle' ? `${row.engine}@${row.latest}` : `${row.engine}@${row.target}:${row.state}`);

/** The rows of the notice: engines a hired agent uses, with a newer release or a result to report, not dismissed. */
export function noticeRows(view: EngineUpdatesView | null, dismissed: string | null = null): EngineUpdateRow[] {
  const gone = new Set((dismissed ?? '').split(' '));
  return (view?.engines ?? []).filter((row) => row.usedBy > 0 && (row.latest !== null || row.state !== 'idle') && !gone.has(noticeKey(row)));
}

export function rowText(row: EngineUpdateRow): string {
  const name = label(row.engine);
  if (row.state === 'installing') return `Installing ${name} ${row.target}...`;
  if (row.state === 'done') return `${name} ${row.target} installed. Running agents keep ${row.previous} until relaunched.`;
  if (row.state === 'failed') return `${name} ${row.target} did not install: ${row.reason}. ${row.previous} stays.`;
  return `${name} ${row.latest} is out (this is ${row.current}). ${row.usedBy} ${row.usedBy === 1 ? 'agent uses' : 'agents use'} it.`;
}

/** What the Flight Rules row says before it is opened. */
export function engineSummary(view: EngineUpdatesView): string {
  if (!view.checking) return 'check off';
  const newer = view.engines.filter((row) => row.latest !== null).length;
  const now = newer > 0 ? `${newer} newer` : view.checkedAt === null ? 'not checked yet' : view.engines.some((row) => row.unanswered) ? 'could not check' : 'up to date';
  return view.auto ? `${now} · by itself` : now;
}

/** Under the rows: when the registry was last asked, and for which engines it did not answer. */
export function checkedText(view: EngineUpdatesView): string {
  if (!view.checking) return 'The update check is off here.';
  if (view.checkedAt === null) return 'Not checked yet.';
  const silent = view.engines.filter((row) => row.unanswered).map((row) => label(row.engine));
  return `Checked ${checkedAgo(view.checkedAt)}.${silent.length > 0 ? ` No answer from the registry for ${silent.join(', ')}.` : ''}`;
}

/** The actions; a refusal (or a cancelled password) is said under the rows. */
function useEngineActions() {
  const [error, setError] = useState<string | null>(null);
  const run = (act: Promise<void>): void => {
    setError(null);
    act.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  return {
    error,
    update: (engine: BundledEngine, version: string) => run(api.updateEngine(engine, version)),
    back: (engine: BundledEngine) => run(api.backToImageEngine(engine)),
    setAuto: (enabled: boolean) => run(api.setEngineAuto(enabled)),
  };
}

export function EngineStrip(): ReactElement | null {
  const view = useStore((s) => s.engineUpdates);
  const [dismissed, setDismissed] = useState(() => readStored(DISMISSED_KEY));
  const { error, update } = useEngineActions();
  const rows = noticeRows(view, dismissed);
  if (view === null || rows.length === 0) return null;
  const busy = view.engines.some((row) => row.state === 'installing');
  const dismiss = (): void => {
    const next = [...(dismissed ?? '').split(' ').filter(Boolean), ...rows.map(noticeKey)].slice(-20).join(' ');
    setDismissed(next);
    writeStored(DISMISSED_KEY, next);
  };
  return (
    <aside className="rollout-strip" aria-label="Engine updates">
      {rows.map((row) => {
        const offered = row.latest;
        return (
          <div className="engine-line" key={row.engine}>
            <span role="status">{rowText(row)}</span>
            {offered !== null && (
              <Button type="button" aria-label={row.state === 'failed' ? `Try again, ${label(row.engine)}` : undefined} aria-disabled={busy || undefined} onClick={() => (busy ? undefined : update(row.engine, offered))}>
                {row.state === 'failed' ? 'Try again' : `Update ${label(row.engine)}`}
              </Button>
            )}
          </div>
        );
      })}
      <Button type="button" data-kind="quiet" onClick={dismiss}>
        Dismiss
      </Button>
      {error !== null && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </aside>
  );
}

/** The body of the row Engine updates: each engine with its version and its keys, when the registry was asked, then the switch that lets it update by itself. */
export function EnginesBlock({ view }: { view: EngineUpdatesView }): ReactElement {
  const { error, update, back, setAuto } = useEngineActions();
  const busy = view.engines.some((row) => row.state === 'installing');
  return (
    <section className="set-block" aria-labelledby="engines-title">
      <h2 className="sr-only" id="engines-title">
        Engine updates
      </h2>
      <ul className="engine-rows">
        {view.engines.map((row) => {
          const offered = row.latest;
          return (
            <li key={row.engine}>
              <span className="engine-name">{label(row.engine)}</span>
              <span className="engine-version">{row.current ?? 'unknown'}</span>
              <span className="hint engine-source">{row.updated ? 'updated here' : 'from the image'}</span>
              {offered !== null && (
                <Button type="button" aria-label={`Update to ${offered}, ${label(row.engine)}`} aria-disabled={busy || undefined} onClick={() => (busy ? undefined : update(row.engine, offered))}>
                  Update to {offered}
                </Button>
              )}
              {row.updated && row.image !== null && (
                <Button type="button" data-kind="quiet" aria-label={`Use the image's ${row.image}, ${label(row.engine)}`} aria-disabled={busy || undefined} onClick={() => (busy ? undefined : back(row.engine))}>
                  Use the image&apos;s {row.image}
                </Button>
              )}
              {row.state !== 'idle' && (
                <span className="engine-result" role="status">
                  {rowText(row)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="hint set-text">{checkedText(view)}</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <label className="set-switch">
        <Checkbox checked={view.auto} disabled={!view.checking && !view.auto} onChange={(event) => setAuto(event.target.checked)} />
        Update these engines by itself
      </label>
      <p className="hint set-text">
        <strong>With it on, the publisher&apos;s code runs on this machine without you clicking.</strong>
      </p>
      <More about="what it installs, and when">It installs a release once it has been out for a day, for engines your agents use, never a new major version. Running agents keep the old copy. Going back to the image&apos;s copy turns this off.</More>
    </section>
  );
}

/** Flight Rules: nothing where there are no engine updates (outside the Docker install, or a room other than main). */
export function EnginesRow(): ReactElement | null {
  const view = useStore((s) => s.engineUpdates);
  if (view === null) return null;
  return (
    <Row name="Engines" now={engineSummary(view)}>
      <EnginesBlock view={view} />
    </Row>
  );
}
