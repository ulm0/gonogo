/**
 * Settings, Agents: Hire requests. What FLIGHT may hire without asking, the key that stops the agents it hired, and who they are (docs/hire-fire-spec.md,
 * docs/features/relief.md). Raising a rule asks for the password again. One field width, the positions and engines in columns, Autoscale in a fold.
 */
import { useCallback, useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { POSITION_IDS } from '../shared/positions.js';
import { providerInfo, PROVIDERS, RELIEF_MODES, RELIEF_RULES_DEFAULT } from '../shared/protocol.js';
import type { ReliefRules, ReliefView } from '../shared/protocol.js';
import * as api from './api.js';
import { MODE_TEXT } from './agentRowText.js';
import { Checkbox, Switch } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Textarea } from '@/ui/textarea.js';
import { Button } from '@/ui/button.js';
import './settings-form.css';

const ENGINES = PROVIDERS.filter((p) => p !== 'custom');
const AUTOSCALE_TEXT: Record<ReliefRules['autoscale'], string> = { off: 'off', 'dry-run': 'dry run', on: 'on' };
const text = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** `claude: opus, sonnet` per line, to and from the rule. */
const modelsText = (models: ReliefRules['models']): string => Object.entries(models).map(([engine, list]) => `${engine}: ${(list ?? []).join(', ')}`).join('\n');
const modelsOf = (value: string): ReliefRules['models'] => {
  const out: ReliefRules['models'] = {};
  for (const line of value.split('\n')) {
    const at = line.indexOf(':');
    if (at < 0) continue;
    const names = line.slice(at + 1).split(',').map((n) => n.trim()).filter((n) => n !== '');
    if (names.length > 0) out[line.slice(0, at).trim() as keyof ReliefRules['models']] = names;
  }
  return out;
};
const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item));

/** `onSaved` is called after each change the server took, so that the row can say its new value. */
export function ReliefRulesBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [view, setView] = useState<ReliefView | null>(null);
  const [draft, setDraft] = useState<ReliefRules>(RELIEF_RULES_DEFAULT);
  const [modelsDraft, setModelsDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const take = useCallback((next: ReliefView): void => {
    setView(next);
    if (next.rules !== undefined) {
      setDraft(next.rules);
      setModelsDraft(modelsText(next.rules.models));
    }
  }, []);
  useEffect(() => {
    let live = true;
    api.reliefView().then((v) => live && take(v), (e: unknown) => live && setProblem(text(e)));
    return () => {
      live = false;
    };
  }, [take]);

  const run = (work: () => Promise<ReliefView>, done: string): void => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setNote(null);
    work().then((v) => {
      take(v);
      setNote(done);
      onSaved?.();
    }, (e: unknown) => setProblem(text(e))).finally(() => setBusy(false));
  };
  const rules = view?.rules;
  if (view === null || rules === undefined) return <section className="module rules-block" aria-labelledby={`${id}-title`}><h2 className="label" id={`${id}-title`}>Hire requests</h2>{problem !== null ? <p className="error" role="alert">{problem}</p> : <p className="hint">Loading…</p>}</section>;
  const crew = view.crew ?? [];
  const set = (patch: Partial<ReliefRules>): void => setDraft({ ...draft, ...patch });
  const num = (value: string, fallback: number): number => (Number.isFinite(Number(value)) && value.trim() !== '' ? Number(value) : fallback);
  /** One number of the rules: its label over the field, and what an empty field means under it. */
  const field = (key: string, label: string, input: ReactElement, hint?: string): ReactElement => (
    <div className="set-field">
      <label className="label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      {input}
      {hint !== undefined && <p className="hint">{hint}</p>}
    </div>
  );

  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Hire requests
      </h2>
      <div className="set-form">
        <label className="staff-check">
          <Switch role="switch" checked={draft.autoApprove} onChange={(event) => set({ autoApprove: event.target.checked })} />
          FLIGHT may hire by rule, without asking you each time
        </label>
        <p className="hint">Off (the default): every hire waits for your GO. On: a request that fits every rule below is hired at once and its tile says "hired by flight"; any other becomes a request that names the rule.</p>
        {field('crew', 'Agents hired by rule, at most', <Input id={`${id}-crew`} type="number" min={1} max={24} value={draft.maxCrew} onChange={(event) => set({ maxCrew: num(event.target.value, draft.maxCrew) })} />)}
        {field('rate', 'Hires per hour', <Input id={`${id}-rate`} type="number" min={1} max={60} value={draft.ratePerHour} onChange={(event) => set({ ratePerHour: num(event.target.value, draft.ratePerHour) })} />)}
        {field(
          'budget',
          'Budget for them, dollars per day',
          <Input id={`${id}-budget`} type="number" min={0.01} step={0.01} value={draft.crewBudgetUsd ?? ''} onChange={(event) => set({ crewBudgetUsd: event.target.value.trim() === '' ? null : num(event.target.value, draft.crewBudgetUsd ?? 1) })} />,
          'Empty: no daily ceiling; the budget of the room and Auto-stop still apply if set.',
        )}
        {field(
          'mode',
          'Highest permission mode',
          <NativeSelect id={`${id}-mode`} value={draft.maxMode} onChange={(event) => set({ maxMode: event.target.value as ReliefRules['maxMode'] })}>
            {RELIEF_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_TEXT[m]}
              </option>
            ))}
          </NativeSelect>,
        )}
      </div>
      <fieldset className="rules-set">
        <legend className="label">Positions it may hire</legend>
        <div className="rules-checks">
          {POSITION_IDS.map((p) => (
            <label key={p} className="staff-check">
              <Checkbox checked={draft.positions.includes(p)} onChange={(event) => set({ positions: toggle(draft.positions, p, event.target.checked) })} />
              {p.toUpperCase()}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="rules-set">
        <legend className="label">Engines it may hire</legend>
        <p className="hint">None checked: the default engine of the room.</p>
        <div className="rules-checks">
          {ENGINES.map((p) => (
            <label key={p} className="staff-check">
              <Checkbox checked={draft.engines.includes(p)} onChange={(event) => set({ engines: toggle(draft.engines, p, event.target.checked) })} />
              {providerInfo(p).label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="set-form">
        <div className="set-field">
          <label className="label" htmlFor={`${id}-models`}>
            Models it may name
          </label>
          <Textarea variant="field" id={`${id}-models`} rows={3} value={modelsDraft} aria-describedby={`${id}-models-hint`} onChange={(event) => { setModelsDraft(event.target.value); set({ models: modelsOf(event.target.value) }); }} />
          <p className="hint" id={`${id}-models-hint`}>
            One line per engine, for example <code>claude: opus, sonnet</code>. None listed: only the engine&apos;s default.
          </p>
        </div>
      </div>
      <details className="rules-fold">
        <summary className="label">Autoscale: {AUTOSCALE_TEXT[draft.autoscale]}</summary>
        <div className="set-form">
          <p className="hint">The hired agents follow Tasks. It needs hiring by rule on, and is saved with the rules.</p>
          {field(
            'scale',
            'Mode',
            <NativeSelect id={`${id}-scale`} value={draft.autoscale} onChange={(event) => set({ autoscale: event.target.value as ReliefRules['autoscale'] })}>
              <option value="off">off</option>
              <option value="dry-run">dry run: only says what it would do</option>
              <option value="on">on</option>
            </NativeSelect>,
          )}
          {field('todo', 'Hire when unassigned to-do tasks for a position reach', <Input id={`${id}-todo`} type="number" min={1} max={50} value={draft.scaleUpTodo} onChange={(event) => set({ scaleUpTodo: num(event.target.value, draft.scaleUpTodo) })} />)}
          {field(
            'idle',
            'Stop an agent idle with no task for, in minutes',
            <Input id={`${id}-idle`} type="number" min={5} max={1440} value={draft.idleStopMinutes ?? ''} onChange={(event) => set({ idleStopMinutes: event.target.value.trim() === '' ? null : num(event.target.value, draft.idleStopMinutes ?? 60) })} />,
            'Empty: never.',
          )}
          {field(
            'gone',
            'Remove an agent stopped for, in hours',
            <Input id={`${id}-gone`} type="number" min={1} max={720} value={draft.removeStoppedHours ?? ''} onChange={(event) => set({ removeStoppedHours: event.target.value.trim() === '' ? null : num(event.target.value, draft.removeStoppedHours ?? 24) })} />,
            'Empty: never.',
          )}
        </div>
      </details>
      <div className="set-form set-wide">
        <label className="staff-check">
          <Checkbox checked={draft.mayStop} onChange={(event) => set({ mayStop: event.target.checked })} />
          FLIGHT may stop agents with fire_agent (not itself, and not the ones you protect). Protect the agents that gate your work, a reviewer for one, in the agent&apos;s Edit form.
        </label>
        <label className="staff-check">
          <Checkbox checked={draft.mayRemove} onChange={(event) => set({ mayRemove: event.target.checked })} />
          FLIGHT may also remove agents (their record goes; their folder is kept renamed, and an agent with keys of its own is never removed)
        </label>
        <label className="staff-check">
          <Checkbox checked={draft.bypassInCleanRoom} onChange={(event) => set({ bypassInCleanRoom: event.target.checked })} />
          Allow Bypass by rule in a sandbox, only while API key in the sandbox is on and your own MCP servers stay out of it (the agent runs every tool without asking). In the Docker setup a sandbox shares gonogo&apos;s network and reaches every loopback service there, the managed Ollama among them.
        </label>
        <label className="staff-check">
          <Checkbox checked={draft.autoOnHost} onChange={(event) => set({ autoOnHost: event.target.checked })} />
          Allow Auto outside a sandbox (agents FLIGHT hires can then change anything your user can, without asking)
        </label>
        <div className="set-keys">
          <Button type="button" data-kind="primary" aria-disabled={busy || undefined} onClick={() => run(() => api.setReliefRules(draft), 'Saved.')}>
            SAVE RULES
          </Button>
          <Button type="button" data-kind="danger" aria-disabled={busy || undefined} onClick={() => run(() => api.stopCrew(), 'Hired agents stopped, automatic hires are off.')}>
            STOP HIRED AGENTS
          </Button>
        </div>
        <p className="hint">A role FLIGHT writes itself, a custom command, keys, tools and skills, permissions and a folder outside its own always ask you. STOP HIRED AGENTS stops every agent FLIGHT hired by rule and turns hiring by rule off; it asks for no password.</p>
        {note !== null && <p className="hint" role="status">{note}</p>}
        {problem !== null && <p className="error" role="alert">{problem}</p>}
      </div>
      {crew.length > 0 && (
        <div className="rules-crew">
          <h3 className="label">Agents hired by FLIGHT</h3>
          <ul className="rules-checks">{crew.map((name) => <li key={name}>{name}</li>)}</ul>
          <p className="hint set-text">Hired by FLIGHT by rule. Any agent but FLIGHT can be stopped by it unless you protect it in the agent&apos;s Edit form.</p>
        </div>
      )}
    </section>
  );
}
