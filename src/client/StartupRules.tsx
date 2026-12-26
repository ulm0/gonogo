/**
 * Settings: four small settings of the agents, each as the form of its row, with no heading and no paragraph (the row has the name and one line that says
 * what it is): Hold all agents (two keys), Subagents (one select), Commit and pull request credit (two switches), and Start again after a restart
 * (docs/features/autostart.md), which is a select and two ticks and so opens as a fold. `onSaved` is called after each change the server took.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { STARTUP_POLICIES, SUBAGENT_LIMIT_MAX, SUBAGENT_MODES } from '../shared/protocol.js';
import type { StartupPolicy, StartupSettings, SubagentMode, SubagentSettings } from '../shared/protocol.js';
import * as api from './api.js';
import { STARTUP_TEXT } from './agentRowText.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Input } from '@/ui/input.js';
import { Checkbox, Switch } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';
import './settings-form.css';

export { STARTUP_TEXT };

const HINT: Record<StartupPolicy, string> = {
  boss: 'After a restart only FLIGHT starts; you start the others (the default, as before).',
  running: 'After a restart the agents that were running start again, FLIGHT first and then three at a time. An agent you stopped, held, or that tripped Auto-stop stays stopped. One agent can opt out, in the agent’s Edit form.',
  off: 'After a restart nothing starts, FLIGHT included.',
};
const text = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Hold all agents: ALL STOP and ALL RESUME, the Hold of every agent at once (docs/features/hold.md). Neither asks for the password. */
export function HoldKeys({ onSaved }: { onSaved?(): void }): ReactElement {
  // `seen`: the note says more than the count, which the row shows already as its value (an agent left alone, an error); the count alone is only read out
  const [note, setNote] = useState<{ text: string; seen: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<{ text: string; seen: boolean }>): void => {
    if (busy) return;
    setBusy(true);
    work().then((said) => (setNote(said), onSaved?.()), (e: unknown) => setNote({ text: text(e), seen: true })).finally(() => setBusy(false));
  };
  return (
    <div className="rules-inline">
      <div className="set-keys">
        <Button type="button" data-kind="primary" aria-disabled={busy || undefined} onClick={() => run(async () => { const r = await api.holdAll(); return r.skipped.length > 0 ? { text: `Left alone: ${r.skipped.join(', ')}.`, seen: true } : { text: `${r.held.length} held.`, seen: false }; })}>
          ALL STOP
        </Button>
        <Button type="button" aria-disabled={busy || undefined} onClick={() => run(async () => ({ text: `${(await api.resumeAll()).resumed.length} resumed.`, seen: false }))}>
          ALL RESUME
        </Button>
      </div>
      {note !== null && <p className={note.seen ? 'hint' : 'sr-only'} role="status">{note.text}</p>}
    </div>
  );
}

const SUB_TEXT: Record<SubagentMode, string> = { allow: 'Allowed', limit: 'At most N at once', none: 'None' };

/** Subagents: what a Claude Code agent may do with the helpers it starts (docs/features/subagents.md). One select, and the number beside it when there is a limit. */
export function SubagentsForm({ onSaved }: { onSaved?(): void }): ReactElement {
  const [settings, setSettings] = useState<SubagentSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.subagentSettings().then((found) => live && setSettings(found), (e: unknown) => live && setProblem(text(e)));
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: Partial<SubagentSettings>): void => {
    setProblem(null);
    api.setSubagentSettings(patch).then((next) => (setSettings(next), onSaved?.()), (e: unknown) => setProblem(text(e)));
  };
  return (
    <div className="rules-inline">
      {settings !== null && (
        <div className="set-keys">
          <NativeSelect data-fit aria-label="Subagents" value={settings.mode} onChange={(event) => change({ mode: event.target.value as SubagentMode })}>
            {SUBAGENT_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {SUB_TEXT[mode]}
              </option>
            ))}
          </NativeSelect>
          {settings.mode === 'limit' && (
            <Input data-fit aria-label="Most subagents at once" type="number" min={1} max={SUBAGENT_LIMIT_MAX} value={settings.limit} onChange={(event) => change({ limit: Number(event.target.value) })} />
          )}
        </div>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Commit and pull request credit: the Co-Authored-By line of an agent's commits and the footer of its pull requests (docs/features/coauthor.md). Two switches. */
export function CoauthorForm({ onSaved }: { onSaved?(): void }): ReactElement {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [footer, setFooter] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const apply = (found: { enabled: boolean; prFooter: boolean }): void => {
    setEnabled(found.enabled);
    setFooter(found.prFooter);
  };
  useEffect(() => {
    let live = true;
    api.coauthorSettings().then((found) => live && apply(found), (e: unknown) => live && setProblem(text(e)));
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: { enabled?: boolean; prFooter?: boolean }): void => {
    setProblem(null);
    api.setCoauthorSettings(patch).then((found) => (apply(found), onSaved?.()), (e: unknown) => setProblem(text(e)));
  };
  return (
    <div className="rules-inline">
      <div className="rules-switches" role="group" aria-label="Credit to gonogo">
        {enabled !== null && (
          <label className="staff-check">
            <Switch role="switch" checked={enabled} onChange={(event) => change({ enabled: event.target.checked })} />
            On commits
          </label>
        )}
        {footer !== null && (
          <label className="staff-check">
            <Switch role="switch" checked={footer} onChange={(event) => change({ prFooter: event.target.checked })} />
            On pull requests
          </label>
        )}
      </div>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Start again after a restart: who starts, and two ticks. More than one select, so its row is a fold. */
export function StartupBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [settings, setSettings] = useState<StartupSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.startupSettings().then(
      (found) => live && setSettings(found),
      (e: unknown) => live && setProblem(text(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: Partial<StartupSettings>): void => {
    setProblem(null);
    api.setStartupSettings(patch).then((next) => (setSettings(next), onSaved?.()), (e: unknown) => setProblem(text(e)));
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Start again after a restart
      </h2>
      {settings !== null && (
        <div className="set-form">
          <div className="set-field">
            <label className="label" htmlFor={`${id}-policy`}>
              Agents that start
            </label>
            <NativeSelect id={`${id}-policy`} aria-describedby={`${id}-hint`} value={settings.policy} onChange={(event) => change({ policy: event.target.value as StartupPolicy })}>
              {STARTUP_POLICIES.map((policy) => (
                <option key={policy} value={policy}>
                  {STARTUP_TEXT[policy]}
                </option>
              ))}
            </NativeSelect>
            <p className="hint" id={`${id}-hint`}>
              {HINT[settings.policy]}
            </p>
          </div>
          <label className="staff-check">
            <Checkbox checked={settings.bossMayStart} onChange={(event) => change({ bossMayStart: event.target.checked })} />
            FLIGHT may start agents (the start_agent tool, for an agent that is stopped; never one on hold)
          </label>
          <label className="staff-check">
            <Checkbox checked={settings.carryOn} onChange={(event) => change({ carryOn: event.target.checked })} />
            Tell an agent that was in the middle of a turn to carry on
          </label>
        </div>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
