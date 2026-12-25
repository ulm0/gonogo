/** Flight Rules: what gonogo starts again after the server was stopped (docs/features/autostart.md). */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { STARTUP_POLICIES, SUBAGENT_LIMIT_MAX, SUBAGENT_MODES } from '../shared/protocol.js';
import type { StartupPolicy, StartupSettings, SubagentMode, SubagentSettings } from '../shared/protocol.js';
import * as api from './api.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Input } from '@/ui/input.js';
import { Checkbox, Switch } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';

/** Who starts again after a restart, in words: the choices of the block, and the line of its row. */
export const STARTUP_TEXT: Record<StartupPolicy, string> = { boss: 'FLIGHT only', running: 'Every agent that was running', off: 'Nobody' };
const HINT: Record<StartupPolicy, string> = {
  boss: 'After a restart only FLIGHT starts; you start the others (the default, as before).',
  running: 'After a restart the agents that were running start again, FLIGHT first and then three at a time. An agent you stopped, held, or that tripped Auto-stop stays stopped. An agent can opt out in its Edit form.',
  off: 'After a restart nothing starts, FLIGHT included.',
};

/** ALL STOP and ALL RESUME: the Hold of every console at once. */
export function AllStopBlock(): ReactElement {
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<string>): void => {
    if (busy) return;
    setBusy(true);
    work().then(setNote, (e: unknown) => setNote(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false));
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        All stop
      </h2>
      <p className="hint">Holds every agent that can be held: its turn is interrupted and its messages wait, as with the Hold key. An agent at a dialog, without hooks or stopped is left as it is. ALL RESUME lets the held ones go on; an agent that tripped Auto-stop is resumed by its own key.</p>
      <div className="rules-buttons">
        <Button type="button" data-kind="primary" aria-disabled={busy || undefined} onClick={() => run(async () => { const r = await api.holdAll(); return `${r.held.length} held${r.skipped.length > 0 ? `; left alone: ${r.skipped.join(', ')}` : ''}.`; })}>
          ALL STOP
        </Button>
        <Button type="button" aria-disabled={busy || undefined} onClick={() => run(async () => `${(await api.resumeAll()).resumed.length} resumed.`)}>
          ALL RESUME
        </Button>
      </div>
      {note !== null && <p className="hint" role="status">{note}</p>}
    </section>
  );
}

const SUB_TEXT: Record<SubagentMode, string> = { allow: 'Allowed', limit: 'At most N at once', none: 'None' };

/** Flight Rules: what a Claude Code console may do with its own helpers (docs/features/subagents.md). */
export function SubagentsBlock(): ReactElement {
  const id = useId();
  const [settings, setSettings] = useState<SubagentSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.subagentSettings().then((found) => live && setSettings(found), (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: Partial<SubagentSettings>): void => {
    setProblem(null);
    api.setSubagentSettings(patch).then(setSettings, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Subagents
      </h2>
      {settings !== null && (
        <>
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
          <p className="hint">
            What a Claude Code agent may do with the helpers it starts. A limit is Claude Code's own, and it does not apply while a session runs ultracode. None denies the Agent tool. A helper still uses the agent's gonogo tools, as the agent. Applies at each agent's next start.
          </p>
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

/** Flight Rules: the Co-Authored-By line an agent's commits carry (docs/features/coauthor.md). */
export function CoauthorBlock(): ReactElement {
  const id = useId();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [footer, setFooter] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const apply = (found: { enabled: boolean; prFooter: boolean }): void => {
    setEnabled(found.enabled);
    setFooter(found.prFooter);
  };
  useEffect(() => {
    let live = true;
    api.coauthorSettings().then((found) => live && apply(found), (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Co-author line and PR footer
      </h2>
      {enabled !== null && (
        <label className="staff-check">
          <Switch
 role="switch"
            checked={enabled}
            onChange={(event) => {
              setProblem(null);
              api.setCoauthorSettings({ enabled: event.target.checked }).then(apply, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
            }}
          />
          Add a gonogo co-author line to commits agents make
        </label>
      )}
      {footer !== null && (
        <label className="staff-check">
          <Switch
 role="switch"
            checked={footer}
            onChange={(event) => {
              setProblem(null);
              api.setCoauthorSettings({ prFooter: event.target.checked }).then(apply, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
            }}
          />
          End the pull requests agents write with &quot;Generated with gonogo&quot; (Claude Code agents)
        </label>
      )}
      <p className="hint">
        A commit an agent makes ends with Co-Authored-By: its name (gonogo) and an address that is never a real account. It is added by a git hook gonogo sets for the agent alone: your repository and your git config are not written. Commits you make through Git get none. An agent can opt out in its form. The switch and the opt-out apply at each agent&apos;s next restart: one that is running keeps what it started with. The PR footer is Claude Code&apos;s own pull-request attribution, set to a link to gonogo in place of its default; it applies to Claude Code agents at their next restart, and commits keep the attribution they have.
      </p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

export function StartupBlock(): ReactElement {
  const id = useId();
  const [settings, setSettings] = useState<StartupSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.startupSettings().then(
      (found) => live && setSettings(found),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: Partial<StartupSettings>): void => {
    setProblem(null);
    api.setStartupSettings(patch).then(setSettings, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Start again after a restart
      </h2>
      {settings !== null && (
        <>
          <NativeSelect data-fit aria-label="Start again after a restart" value={settings.policy} onChange={(event) => change({ policy: event.target.value as StartupPolicy })}>
            {STARTUP_POLICIES.map((policy) => (
              <option key={policy} value={policy}>
                {STARTUP_TEXT[policy]}
              </option>
            ))}
          </NativeSelect>
          <p className="hint">{HINT[settings.policy]}</p>
          <label className="staff-check">
            <Checkbox checked={settings.bossMayStart} onChange={(event) => change({ bossMayStart: event.target.checked })} />
            FLIGHT may start agents (the start_agent tool, for an agent that is stopped; never one on hold)
          </label>
          <label className="staff-check">
            <Checkbox checked={settings.carryOn} onChange={(event) => change({ carryOn: event.target.checked })} />
            Tell an agent that was in the middle of a turn to carry on
          </label>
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
