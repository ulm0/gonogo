/**
 * Settings, Agents: Engine and model. What an agent starts with when it has none of its own: the engine of a hire that names none, the effort, one model
 * for each engine that takes one, and (folded) one for each position. An agent with a model of its own keeps it; the others use these at their next start
 * (hires, the 16 positions and hire requests included, because they all start without one). The room's default permission mode and sandbox type are two
 * rows of their own (PermissionModeSelect, SandboxTypeSelect), and so is its sandbox engine (SandboxEngineSelect): one select each, for the row itself.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { CleanRoomEngine, CleanRoomFlavor, CleanRoomFlavors, Effort, ModelDefaults, PermissionMode, Provider } from '../shared/protocol.js';
import { POSITIONS } from '../shared/positions.js';
import { CLEAN_ROOM_ENGINE_LABELS, CLEAN_ROOM_ENGINES, CLEAN_ROOM_FLAVORS, EFFORTS, MODEL_PATTERN, modelFormProblem, PROVIDERS, providerInfo } from '../shared/protocol.js';
import * as api from './api.js';
import { FLAVOR_TEXT, flavorText, MODEL_PROVIDERS, SBX_HINT, modelNames, publishModelDefaults, useEngineModels, useModelDefaults } from './models.js';
import type { EngineModelsState } from './models.js';
import { ModelListStatus } from './EngineModelList.js';
import { useRun } from './WallView.js';
import { Input } from '@/ui/input.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Checkbox } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';
import './settings-form.css';

const MODEL_RE = new RegExp(MODEL_PATTERN);

/** One model: its label over the field, the key beside the field, and what the list of names says under it (an engine's line, or a position's). */
function Row({ label, names, saved, set, onSaved, status, provider }: { label: string; names: readonly string[]; saved: string; set(model: string | null): Promise<ModelDefaults>; onSaved(next: ModelDefaults): void; status?: ReactNode; provider?: Provider }): ReactElement {
  const id = useId();
  const [text, setText] = useState(saved);
  const { busy, error, run } = useRun();
  useEffect(() => setText(saved), [saved]);
  const value = text.trim();
  const bad = value !== '' && !MODEL_RE.test(value);
  const changed = value !== saved;
  // a saved default an engine no longer takes (opencode without provider/, kept from before #296): said here, since it is not passed on
  const stale = provider !== undefined && saved !== '' ? modelFormProblem(provider, saved) : null;
  const save = (next: string | null): void => run(async () => onSaved(await set(next)));
  return (
    <li className="set-field">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="rules-pair">
        <Input
          id={id}
          type="text"
          // a call sign or an engine alone is also a check box of Hire requests in the same group: this field says what it holds
          aria-label={`Model of ${label}`}
          list={`${id}-names`}
          value={text}
          placeholder="its own default"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={bad}
          aria-describedby={bad ? `${id}-bad` : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && changed && !bad && !busy) save(value === '' ? null : value);
          }}
        />
        <datalist id={`${id}-names`}>
          {names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Button type="button" aria-label={`${value === '' && saved !== '' ? 'Clear' : 'Set'} the model of ${label}`} aria-disabled={!changed || bad || busy || undefined} onClick={() => changed && !bad && !busy && save(value === '' ? null : value)}>
          {value === '' && saved !== '' ? 'Clear' : 'Set'}
        </Button>
      </div>
      {bad && (
        <p className="error" id={`${id}-bad`}>
          Use letters, digits and . _ : / @ + -, starting with a letter or digit.
        </p>
      )}
      {status !== undefined && <p className="hint">{status}</p>}
      {stale !== null && (
        <p className="error" role="status">
          {`Saved before opencode needed provider/model: ${saved} is not passed to it, so opencode chooses its own. ${stale[0]?.toUpperCase() ?? ''}${stale.slice(1)}.`}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** One select of the block: its label over it, the saved value, '' for none, saved at once on a change. */
function Pick({ label, hint, saved, options, empty, set, onSaved }: { label: string; hint?: string; saved: string; options: ReadonlyArray<{ value: string; text: string; disabled?: boolean }>; empty: string; set(value: string | null): Promise<ModelDefaults>; onSaved(next: ModelDefaults): void }): ReactElement {
  const id = useId();
  const { busy, error, run } = useRun();
  return (
    <div className="set-field">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <NativeSelect id={id} value={saved} disabled={busy} aria-describedby={hint === undefined ? undefined : `${id}-hint`} onChange={(event) => run(async () => onSaved(await set(event.target.value === '' ? null : event.target.value)))}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.text}
          </option>
        ))}
      </NativeSelect>
      {hint !== undefined && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The row Permission mode: the room's default mode, one select for the row itself. Bypass is not saved by a click on the select: it asks for the same
 * confirmation a hire does.
 */
export function PermissionModeSelect(): ReactElement {
  const id = useId();
  const defaults = useModelDefaults();
  const saved = defaults?.mode;
  const { busy, error, run } = useRun();
  const [asking, setAsking] = useState(false);
  const [ok, setOk] = useState(false);
  const save = (mode: PermissionMode | null, confirmBypass = false): void =>
    run(async () => {
      publishModelDefaults(await api.setDefaultMode(mode, confirmBypass));
      setAsking(false);
    });
  return (
    <div className="rules-inline">
      <NativeSelect
        id={id}
        data-fit
        aria-label="Permission mode"
        value={asking ? 'bypassPermissions' : (saved ?? '')}
        disabled={busy || defaults === null}
        onChange={(event) => {
          const value = event.target.value;
          setOk(false);
          setAsking(value === 'bypassPermissions' && saved !== 'bypassPermissions');
          if (value !== 'bypassPermissions') save(value === '' ? null : (value as PermissionMode));
        }}
      >
        <option value="">Ask (default)</option>
        <option value="acceptEdits">Accept edits</option>
        <option value="auto">Auto</option>
        <option value="bypassPermissions">Bypass</option>
      </NativeSelect>
      {asking && (
        <div className="staff-check" role="group" aria-label="Confirm bypass">
          <Checkbox id={`${id}-ok`} checked={ok} onChange={(event) => setOk(event.target.checked)} />
          <label htmlFor={`${id}-ok`}>Hires from the form start in bypass: every tool runs without asking. Agents that hire (hire_agent, hire requests) never get bypass from this.</label>
          <Button type="button" aria-disabled={!ok || busy || undefined} onClick={() => ok && !busy && save('bypassPermissions', true)}>
            Set
          </Button>
        </div>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Which engines answer and which types the room's engine has a runtime for, asked again when the room's engine changes. Null until the answer. */
function useCleanRoomFlavors(engine: CleanRoomEngine | undefined): CleanRoomFlavors | null {
  const [flavors, setFlavors] = useState<CleanRoomFlavors | null>(null);
  useEffect(() => {
    let live = true;
    api.cleanRoomFlavors().then((found) => live && setFlavors(found), () => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  return flavors;
}

/** What is not sure about a sandbox type yet, said in its line of the select. */
const FLAVOR_NOTE: Partial<Record<CleanRoomFlavor, string>> = { gvisor: ", not verified on gonogo's network", microvm: ', cannot start yet' };

/**
 * The row Sandbox type: the room's default sandbox of an agent in a sandbox, one select for the row itself. A type whose runtime Docker does not list shows
 * as not installed and cannot be picked.
 */
export function SandboxTypeSelect(): ReactElement {
  const defaults = useModelDefaults();
  const saved = defaults?.sandbox;
  // Docker Sandboxes are always a microVM: the type is shown, not chosen
  const sbx = defaults?.sandboxEngine === 'sbx';
  const { busy, error, run } = useRun();
  const flavors = useCleanRoomFlavors(defaults?.sandboxEngine);
  const away = (f: CleanRoomFlavor): boolean => flavors !== null && !flavors.available[f];
  return (
    <div className="rules-inline">
      <NativeSelect
        data-fit
        aria-label="Sandbox type"
        value={sbx ? 'microvm' : (saved ?? '')}
        disabled={busy || defaults === null || sbx}
        onChange={(event) =>
          run(async () => publishModelDefaults(await api.setDefaultSandbox(event.target.value === '' ? null : (event.target.value as CleanRoomFlavor))))
        }
      >
        <option value="">{FLAVOR_TEXT.docker}</option>
        {CLEAN_ROOM_FLAVORS.filter((f) => f !== 'docker').map((f) => (
          <option key={f} value={f} disabled={away(f) && saved !== f}>
            {sbx && f === 'microvm' ? flavorText(f, 'sbx') : `${FLAVOR_TEXT[f]}${away(f) ? ' (not installed)' : (FLAVOR_NOTE[f] ?? '')}`}
          </option>
        ))}
      </NativeSelect>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The row Sandbox engine: the program that runs the room's sandboxes, one select for the row itself. An engine whose program does not answer shows as
 * not installed and cannot be picked.
 */
export function SandboxEngineSelect(): ReactElement {
  const defaults = useModelDefaults();
  const saved = defaults?.sandboxEngine;
  const { busy, error, run } = useRun();
  const flavors = useCleanRoomFlavors(saved);
  const away = (e: CleanRoomEngine): boolean => flavors?.engines !== undefined && !flavors.engines[e];
  return (
    <div className="rules-inline">
      <NativeSelect
        data-fit
        aria-label="Sandbox engine"
        value={saved ?? ''}
        disabled={busy || defaults === null}
        onChange={(event) =>
          run(async () => publishModelDefaults(await api.setDefaultSandboxEngine(event.target.value === '' ? null : (event.target.value as CleanRoomEngine))))
        }
      >
        <option value="">{CLEAN_ROOM_ENGINE_LABELS.docker}</option>
        {CLEAN_ROOM_ENGINES.filter((e) => e !== 'docker').map((e) => (
          <option key={e} value={e} disabled={away(e) && saved !== e}>
            {`${CLEAN_ROOM_ENGINE_LABELS[e]}${away(e) ? ' (not installed)' : ''}`}
          </option>
        ))}
      </NativeSelect>
      {saved === 'sbx' && <p className="hint">{SBX_HINT}</p>}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** One engine's model, with what the engine's own list of models says under the field. */
function EngineRow({ provider, saved, onSaved }: { provider: Provider; saved: string; onSaved(next: ModelDefaults): void }): ReactElement {
  const state = useEngineModels(provider);
  return <Row label={providerInfo(provider).label} names={modelNames(provider, state)} provider={provider} saved={saved} set={(model) => api.setModelDefault(provider, model)} onSaved={onSaved} status={<ModelListStatus provider={provider} state={state} />} />;
}

/** The model list of every engine at once. The list of engines is a constant, so the hooks run in one order at every render. */
const useEveryEngineModels = (): EngineModelsState[] => MODEL_PROVIDERS.map((provider) => useEngineModels(provider));

/**
 * One model for each engine. The engines that are not installed here and have no model set are one short line that opens to their fields: a model for a
 * program that is not on this machine is rarely what a person came for, and it can still be set.
 */
function Engines({ defaults, onSaved }: { defaults: ModelDefaults; onSaved(next: ModelDefaults): void }): ReactElement {
  const states = useEveryEngineModels();
  const away = MODEL_PROVIDERS.filter((provider, i) => {
    const state = states[i];
    return state?.state === 'ready' && state.list.source === 'missing' && (defaults.models[provider] ?? '') === '';
  });
  const row = (provider: Provider): ReactElement => <EngineRow key={provider} provider={provider} saved={defaults.models[provider] ?? ''} onSaved={onSaved} />;
  return (
    <>
      <ul className="set-form rules-fields">{MODEL_PROVIDERS.filter((provider) => !away.includes(provider)).map(row)}</ul>
      {away.length > 0 && (
        <details className="rules-fold">
          <summary className="hint">Not installed here: {away.map((provider) => providerInfo(provider).label).join(', ')}</summary>
          <ul className="set-form rules-fields">{away.map(row)}</ul>
        </details>
      )}
    </>
  );
}

/** One model for each position, for the engine that is chosen: folded, because most rooms set none. */
function Positions({ defaults, onSaved }: { defaults: ModelDefaults; onSaved(next: ModelDefaults): void }): ReactElement {
  const id = useId();
  const [engine, setEngine] = useState<Provider>('claude');
  const models = useEngineModels(engine);
  const set = Object.values((engine === 'claude' ? defaults.positions : defaults.enginePositions?.[engine]) ?? {}).filter((model) => model !== '').length;
  return (
    <details className="rules-fold">
      <summary className="label">Model by position{set > 0 ? ` (${set} set for ${providerInfo(engine).label})` : ''}</summary>
      <div className="set-form">
        <p className="hint">An agent in a position starts with its engine&apos;s model for that position before the engine&apos;s own above. The agent&apos;s own model still wins. Each engine has its own list, because model names do not carry from one engine to another.</p>
        <div className="set-field">
          <label className="label" htmlFor={id}>
            Engine of these positions
          </label>
          <NativeSelect id={id} value={engine} onChange={(event) => setEngine(event.target.value as Provider)}>
            {MODEL_PROVIDERS.map((provider) => (
              <option key={provider} value={provider}>
                {providerInfo(provider).label}
              </option>
            ))}
          </NativeSelect>
          <p className="hint">
            <ModelListStatus provider={engine} state={models} where=", by position" />
          </p>
        </div>
        <ul className="set-form rules-fields">
          {POSITIONS.map((p) => (
            <Row
              key={`${engine}-${p.id}`}
              label={p.callSign}
              names={modelNames(engine, models)}
              provider={engine}
              saved={(engine === 'claude' ? defaults.positions?.[p.id] : defaults.enginePositions?.[engine]?.[p.id]) ?? ''}
              set={(model) => api.setPositionModel(p.id, model, engine)}
              onSaved={onSaved}
            />
          ))}
        </ul>
      </div>
    </details>
  );
}

/** The row Engine and model. */
export function ModelDefaultsBlock(): ReactElement {
  const titleId = useId();
  // the page's one copy of the defaults (models.ts): the two selects of the rows Permission mode and Sandbox type read and change the same one
  const defaults = useModelDefaults();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.modelDefaults().then(
      (found) => live && publishModelDefaults(found),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const engine = defaults?.engine;
  const lacks = engine === undefined ? [] : [providerInfo(engine).hooks ? null : 'no Auto-stop or Hold', providerInfo(engine).mcp ? null : 'no gonogo tools'].filter((x) => x !== null);
  return (
    <section className="module rules-block rules-models" aria-labelledby={titleId}>
      <h2 className="label" id={titleId}>
        Engine and model
      </h2>
      <p className="hint set-text">What an agent starts with when it has none of its own. A setting in the agent&apos;s Edit form wins. A change applies at each agent&apos;s next start.</p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {defaults !== null && (
        <>
          <div className="set-form">
            <Pick
              label="Default engine"
              hint={`For a hire that names none: the hire form, hire requests and hire_agent.${lacks.length > 0 && engine !== undefined ? ` ${providerInfo(engine).label}: ${lacks.join(', ')}.` : ''}`}
              saved={defaults.engine ?? ''}
              empty="Claude Code"
              options={PROVIDERS.filter((p) => p !== 'custom' && p !== 'claude').map((p) => ({ value: p, text: providerInfo(p).label }))}
              set={(next) => api.setDefaultEngine(next as Provider | null)}
              onSaved={publishModelDefaults}
            />
            <Pick label="Effort" hint="For the engines that take one: Claude Code, pi, opencode." saved={defaults.effort ?? ''} empty="its own" options={EFFORTS.map((e) => ({ value: e, text: e }))} set={(effort) => api.setDefaultEffort(effort as Effort | null)} onSaved={publishModelDefaults} />
          </div>
          <h3 className="label">Model by engine</h3>
          <Engines defaults={defaults} onSaved={publishModelDefaults} />
          <Positions defaults={defaults} onSaved={publishModelDefaults} />
        </>
      )}
    </section>
  );
}
