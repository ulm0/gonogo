import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactElement, ReactNode } from 'react';
import { CLEAN_ROOM_ENGINE_LABELS, CLEAN_ROOM_ENGINES, CLEAN_ROOM_FLAVORS, EFFORTS, KEY_SUGGESTIONS, KEYS_MAX, keyWarning, MAX_AGENTS, PERMISSION_MODES, providerInfo, ROLE_MAX_CHARS, takesCleanRoom, takesEffort, takesPermissions } from '../shared/protocol.js';
import type { AgentView, CleanRoomFlavors, EngineCheck, PermissionMode, PhoneMode, Provider, RoomKeysView } from '../shared/protocol.js';
import { POSITIONS, positionById } from '../shared/positions.js';
import type { Position } from '../shared/positions.js';
import * as api from './api.js';
import { PermissionsEditor } from './PermissionsEditor.js';
import { effectiveEffort, effectiveModel as startModel } from '../shared/details.js';
import { claudeCodeWarning, FLAVOR_TEXT, flavorText, modelNames, SBX_HINT, modelNote, opencodeKeyWarning, bedrockModelWarning, useEngineModels, useModelDefaults } from './models.js';
import { ModelListStatus } from './EngineModelList.js';
import { hasServer, mergeServer } from './registry.js';
import { RegistryPicker } from './RegistryPicker.js';
import {
  BOSS_POSITION,
  callOf,
  chooseCustom,
  chooseEngine,
  chooseEngineAgain,
  withRoomDefaults,
  choosePosition,
  editRequest,
  engineHint,
  engineNote,
  engineOptions,
  FIELDS,
  hireRequest,
  differsFromDefault,
  initialValues,
  leaveBypass,
  needsBypassConfirm,
  payloadRows,
  positionTag,
  submitLabel,
  validate,
} from './form.js';
import type { EngineNote, Field, PayloadRow, Problems, Values } from './form.js';
import type { GlobalMcpView, PayloadDefaults } from '../shared/protocol.js';
import { legendOf } from './loop.js';
import { store, useStore } from './store.js';
import { copyText } from './uplink.js';
import type { ClientState } from './store.js';
import './forms.css';
import { Input } from '@/ui/input.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Textarea } from '@/ui/textarea.js';
import { Checkbox, Switch } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

const SEED_NOTE =
  'Folders added here are trusted automatically: repository hooks and settings run with your credential. Add only repositories you trust.';
const ALL_TOUCHED: Partial<Record<Field, boolean>> = { name: true, role: true, dir: true, mode: true, confirmBypass: true, command: true, 'payload.mcpServers': true, 'payload.skills': true, model: true, keys: true };
const SERVERS_EXAMPLE = '{"files": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"]}}';

type Target = NonNullable<ClientState['form']>;

function closeForm(): void {
  store.setState((s) => (s.form === null ? s : { ...s, form: null }));
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** What a control points `aria-describedby` at: its hint and its error, when they are on screen. */
const describedBy = (id: string, hint: boolean, error: boolean): string | undefined =>
  [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

function Control({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="field" data-invalid={error !== undefined ? '' : undefined}>
      <label htmlFor={id}>
        {label}
        {/* the control's own `required` says it to a screen reader */}
        {required === true && <span aria-hidden="true"> · required</span>}
      </label>
      {children}
      {error !== undefined && (
        <p className="error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      {hint !== undefined && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

function PositionTile({
  position,
  picked,
  seated,
  onPick,
}: {
  position: Position;
  picked: boolean;
  seated: boolean;
  onPick(id: string): void;
}): ReactElement {
  const tag = positionTag(picked, seated);
  return (
    <button
      type="button"
      className="tile staff-pos"
      data-kind={picked ? 'working' : seated ? undefined : 'open'}
      aria-pressed={picked}
      aria-label={[position.job, position.callSign, position.title, tag.toLowerCase()].filter(Boolean).join(', ')}
      onClick={() => onPick(position.id)}
    >
      <span className="staff-tile-head">
        {(picked || seated) && <span className="led" data-on={picked ? 'true' : undefined} aria-hidden="true" />}
        <span className="tile-legend">{position.job}</span>
      </span>
      <span className="tile-sub staff-pos-sign">{position.callSign}</span>
      {tag !== '' && <span className="tile-state">{tag}</span>}
    </button>
  );
}

/** Pad Check under the engine select: whether its program is there and, when it is not, the vendor's install command to copy. gonogo never runs it. */
function EngineNoteView({ note, id }: { note: EngineNote; id: string }): ReactElement {
  const [copied, setCopied] = useState<boolean | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const install = note.install;
  const copy = (): void => {
    if (install === null) return;
    // Over plain http from another machine the browser has no clipboard: the command is selected in its field, to copy by hand.
    void copyText(install).then((ok) => {
      setCopied(ok);
      if (!ok) field.current?.select();
    });
  };
  return (
    <div className="staff-engine-note">
      <p className="staff-engine-state" id={id} role="status">
        <span className="led" data-on={note.found ? 'true' : undefined} aria-hidden="true" />
        {note.text}
      </p>
      {install !== null && (
        <div className="staff-install">
          <label htmlFor={`${id}-cmd`} className="label">
            Install command
          </label>
          <Input ref={field} id={`${id}-cmd`} type="text" readOnly value={install} spellCheck={false} onFocus={(event) => event.currentTarget.select()} />
          <Button type="button" onClick={copy}>
            {copied === null ? 'Copy' : copied ? 'Copied' : 'Not copied'}
          </Button>
        </div>
      )}
      {!note.found && (
        <p className="hint">
          {install === null ? 'No install command was checked for it. ' : 'The vendor documents it here: '}
          <a href={note.docs} target="_blank" rel="noreferrer">
            install page
          </a>
          . gonogo never installs an agent CLI.
        </p>
      )}
    </div>
  );
}

function RoomFull(): ReactElement {
  return (
    <section className="staff-full module" aria-labelledby="staff-full-title">
      <h2 id="staff-full-title" className="disp">
        <span className="led" data-on="true" aria-hidden="true" />
        ROOM FULL
      </h2>
      <p>All {MAX_AGENTS} agents are hired. Remove one to hire another.</p>
    </section>
  );
}

function Page({ title, count, children }: { title: string; count: number | null; children: ReactNode }): ReactElement {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement | null>(null);
  // The page replaces the room: the keyboard starts at its title, not on a button that is gone.
  useEffect(() => heading.current?.focus(), []);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) closeForm();
  };
  return (
    <main className="staff" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <header className="staff-head">
        <h1 id={titleId} ref={heading} tabIndex={-1} className="disp staff-title">
          {title}
        </h1>
        {count !== null && (
          <p className="staff-count">
            <span className="lcd staff-lcd">
              <span className="lcd-num">{count}</span>
            </span>{' '}
            of {MAX_AGENTS} agents hired
          </p>
        )}
        <Button type="button" data-kind="quiet" onClick={closeForm}>
          Cancel
        </Button>
      </header>
      {children}
    </main>
  );
}

function Staff({ form }: { form: Target }): ReactElement {
  const [roomDefaults, setRoomDefaults] = useState<PayloadDefaults | null>(null);
  const [globalServers, setGlobalServers] = useState<GlobalMcpView | null>(null);
  useEffect(() => {
    let live = true;
    api.payloadDefaults().then((found) => live && setRoomDefaults(found), () => undefined);
    api.globalMcp().then((found) => live && setGlobalServers(found), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  const id = useId();
  const agents = useStore((s) => s.agents);
  const info = useStore((s) => s.info);
  const editing = form.mode === 'edit';
  const current = form.mode === 'edit' && Object.hasOwn(agents, form.name) ? agents[form.name] : null;
  const lastSeen = useRef<AgentView | null>(null);
  if (current !== null) lastSeen.current = current;

  const [values, setValues] = useState<Values>(() => initialValues(form, current, agents, info?.cwd ?? ''));
  // what the form opened with: an edit that picks the engine back gets its settings back
  const [opened] = useState<Values>(values);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);
  const [serverProblems, setServerProblems] = useState<Problems>({});
  const [attempts, setAttempts] = useState(0);
  const [foldOpen, setFoldOpen] = useState(() => values.servers !== '' || values.skills !== '');
  const [keysOpen, setKeysOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() => form.mode === 'edit' && differsFromDefault(values, Object.keys(current?.keys ?? {}).length));
  const [checks, setChecks] = useState<EngineCheck[]>([]);
  const [allEngines, setAllEngines] = useState(false);
  const roomModels = useModelDefaults();
  const engineModels = useEngineModels(values.provider);
  // the room's keys, for the warning on an opencode model whose provider needs one (asked once, when the engine is opencode)
  const [roomKeys, setRoomKeys] = useState<RoomKeysView['keys'] | null>(null);
  const wantsRoomKeys = (values.provider === 'opencode' || values.provider === 'pi') && roomKeys === null;
  useEffect(() => {
    if (!wantsRoomKeys) return;
    let live = true;
    api.roomKeys().then((view) => live && setRoomKeys(view.keys), () => live && setRoomKeys([]));
    return () => {
      live = false;
    };
  }, [wantsRoomKeys]);
  const [flavors, setFlavors] = useState<CleanRoomFlavors | null>(null);
  useEffect(() => {
    let live = true;
    api.cleanRoomFlavors().then((found) => live && setFlavors(found), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  // The room's default engine preselects a new hire, once the defaults are known and only while the form is still as it opened.
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || form.mode !== 'hire' || roomModels === null) return;
    preselected.current = true;
    setValues((v) => withRoomDefaults(v, roomModels));
  }, [roomModels, form.mode]);
  const formRef = useRef<HTMLFormElement | null>(null);
  const engineSelect = useRef<HTMLSelectElement | null>(null);
  const bypassTile = useRef<HTMLButtonElement | null>(null);
  const confirmBox = useRef<HTMLInputElement | null>(null);

  // A rename removes the old name before the answer of the request arrives: keep the form while it is waiting for it.
  const original = current ?? (busy ? lastSeen.current : null);
  const nameLocked = original !== null && original.state !== 'stopped';
  const problems = validate(values, agents, original, nameLocked);
  const valid = Object.keys(problems).length === 0;
  // the form does not name what to fix before the Director has touched it: an empty form is a form to fill, not a mistake
  const started = values !== opened || Object.keys(touched).length > 0;
  const confirming = needsBypassConfirm(values, original);

  // The fieldset is disabled while the request runs, which drops the focus to the page: a refused request puts it back on the field it names, else on the alert.
  useEffect(() => {
    if (busy || topError === null) return;
    const el = formRef.current;
    (el?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? el?.querySelector<HTMLElement>('.staff-alert'))?.focus();
  }, [busy, topError]);

  // A press on the big button while the form is invalid shows every problem and lands on the first.
  useEffect(() => {
    if (attempts > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempts]);

  // Pad Check: where each engine's program is, asked once when a hire opens. Without an answer the note falls back to what the server saw at start.
  useEffect(() => {
    if (editing) return;
    let live = true;
    api.engines().then(
      (list) => live && setChecks(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [editing]);

  // BYPASS opens the confirmation: the keyboard goes to its checkbox.
  useEffect(() => {
    if (confirming) confirmBox.current?.focus();
  }, [confirming]);

  if (editing && original === null) {
    return (
      <Page title="NO SUCH AGENT" count={null}>
        <section className="staff-full module" role="alert">
          <p>{form.mode === 'edit' ? form.name : ''} no longer exists.</p>
        </section>
      </Page>
    );
  }
  const count = Object.keys(agents).length;
  if (!editing && count >= MAX_AGENTS) {
    return (
      <Page title="Hire an agent" count={count}>
        <RoomFull />
      </Page>
    );
  }

  const shown = (field: Field): string | undefined => serverProblems[field] ?? (touched[field] === true ? problems[field] : undefined);
  const change = (patch: Partial<Values>, field: Field): void => {
    setValues((v) => ({ ...v, ...patch }));
    setServerProblems((p) => ({ ...p, [field]: undefined }));
  };
  const touch = (field: Field) => (): void => setTouched((t) => ({ ...t, [field]: true }));
  const custom = values.provider === 'custom';
  const position = positionById(values.position);
  const noPosition = !custom && position === null;
  const call = callOf(values);
  const seated = new Set<string>();
  for (const agent of Object.values(agents)) if (agent.position !== null) seated.add(agent.position);

  const pick = (apply: (v: Values) => Values): void => {
    setValues(apply);
    setServerProblems((p) => ({ ...p, position: undefined, name: undefined, role: undefined, command: undefined }));
  };
  const backFromBypass = (): void => {
    change(leaveBypass(values, original), 'mode');
    bypassTile.current?.focus();
  };

  async function submit(restartAsked: boolean): Promise<void> {
    let restart = restartAsked;
    if (busy) return;
    if (!valid) {
      setTouched(ALL_TOUCHED);
      setAttempts((n) => n + 1);
      if (problems['payload.mcpServers'] !== undefined || problems['payload.skills'] !== undefined) setFoldOpen(true);
      if (problems.keys !== undefined) setKeysOpen(true);
      return;
    }
    setBusy(true);
    setTopError(null);
    setServerProblems({});
    try {
      let view: AgentView;
      if (original === null) {
        view = await api.hire(hireRequest(values));
      } else {
        // Only what changed: the server answers 400 to an edit with nothing in it, and a name is a rename.
        const changes = editRequest(values, original, nameLocked);
        // a switch of engine restarts the console itself: now with SAVE AND RESTART, else when its turn ends
        const switching = changes?.provider !== undefined;
        if (changes !== null && switching && restart) changes.switchNow = true;
        if (switching) restart = false;
        if (changes === null) {
          if (!restart) {
            closeForm();
            return;
          }
          view = original;
        } else view = await api.edit(original.name, changes);
      }
      if (restart) {
        try {
          await api.restart(view.name);
        } catch (e) {
          throw new Error(`Saved, but it did not restart: ${messageOf(e)}`);
        }
      }
      // After a rename the old name's removal has already moved the selection to the boss: select the new name.
      store.setState((s) => ({ ...s, form: null, selected: view.name }));
    } catch (e) {
      const field = e instanceof Error && 'field' in e ? (e as api.ApiFailure).field : undefined;
      setTopError(messageOf(e));
      if (field !== undefined && FIELDS.includes(field)) setServerProblems({ [field]: messageOf(e) });
      if (field?.startsWith('payload')) setFoldOpen(true);
      if (field === 'keys') setKeysOpen(true);
      setBusy(false);
    }
  }

  /** The engine switch that waits for the end of a turn: now (switchNow) or not at all (the engine it runs on). */
  async function switchPending(now: boolean): Promise<void> {
    if (busy || original === null) return;
    setBusy(true);
    setTopError(null);
    try {
      await api.edit(original.name, now ? { switchNow: true } : { provider: original.provider });
      store.setState((s) => ({ ...s, form: null, selected: original.name }));
    } catch (e) {
      setTopError(messageOf(e));
      setBusy(false);
    }
  }

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submit(false);
  };

  const nameError = shown('name');
  const roleError = shown('role');
  const dirError = shown('dir');
  const commandError = shown('command');
  const confirmError = shown('confirmBypass');
  const serversError = shown('payload.mcpServers');
  const skillsError = shown('payload.skills');
  const cleanError = shown('cleanRoom');
  const rulesError = shown('permissions');
  const [roomDeny, setRoomDeny] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    api.permissionDefaults().then((found) => live && setRoomDeny(found.permissions.deny ?? []), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  // the box is shown when the room starts the consoles that were running again
  const [startsAgain, setStartsAgain] = useState(false);
  useEffect(() => {
    let live = true;
    api.startupSettings().then((found) => live && setStartsAgain(found.policy === 'running'), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  const remoteError = shown('remoteControl');
  // offered only when Flight Rules chose a phone path that uses the Claude app (or the agent has it on already)
  const [phoneMode, setPhoneMode] = useState<PhoneMode>('off');
  useEffect(() => {
    let live = true;
    api.getRelay().then((view) => live && setPhoneMode(view.phone), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  // with your own extensions on, the provider may be yours
  const claudeCodeOn = useStore((s) => !s.features.includes('pi-claude-code') || !s.features.includes('pi-own-extensions'));
  const worktreeError = shown('worktree');
  const modelError = shown('model');
  const keysError = shown('keys');
  const modelHints = providerInfo(values.provider).model === null ? null : modelNames(values.provider, engineModels);
  // a name that cannot be used is not shown as a branch
  const hintName = problems.name === undefined ? values.name : 'name';
  const storedKeys = Object.keys(original?.keys ?? {}).sort();
  const startsWith = startModel({ model: values.model.trim() || null, provider: values.provider, position: values.position === '' ? null : values.position }, roomModels)?.name ?? '';
  const keyNames = [...storedKeys.filter((n) => !values.keysRemoved.includes(n)), ...values.keys.map((row) => row.name.trim()).filter((n) => n !== ''), ...(roomKeys ?? []).filter((k) => !values.cleanRoom || k.cleanRoom).map((k) => k.name)];
  const keyWarningOfModel = values.provider === 'opencode' && roomKeys !== null && startsWith !== '' ? opencodeKeyWarning(startsWith, keyNames, values.cleanRoom && values.egress !== 'off') : null;
  const bedrockWarning = roomKeys !== null ? bedrockModelWarning(values.provider, startsWith, keyNames, values.cleanRoom) : null;
  const claudeWarning = roomKeys !== null ? claudeCodeWarning(values.provider, startsWith, keyNames, claudeCodeOn, values.cleanRoom ? { egress: values.egress } : null) : null;
  const setRows = (keys: Values['keys']): void => change({ keys }, 'keys');
  const toggleRemoved = (name: string): void =>
    change({ keysRemoved: values.keysRemoved.includes(name) ? values.keysRemoved.filter((n) => n !== name) : [...values.keysRemoved, name] }, 'keys');
  const payloadKind = providerInfo(values.provider).payload;
  const roleLength = values.role.trim().length;
  const title = editing ? `Edit ${legendOf(original?.name ?? '', agents)}` : 'Hire an agent';

  const nameField = (
    <Control
      id={`${id}-name`}
      label="Name"
      hint={nameLocked ? 'Stop the agent to rename it.' : 'A short name. You and the other agents reach this agent by it: lowercase letters, digits and hyphens.'}
      error={nameError}
      required={!nameLocked}
    >
      <Input
        id={`${id}-name`}
        type="text"
        required={!nameLocked}
        value={values.name}
        readOnly={nameLocked}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={nameError !== undefined}
        aria-describedby={describedBy(`${id}-name`, true, nameError !== undefined)}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={touch('name')}
      />
    </Control>
  );
  const dirField = (
    <Control
      id={`${id}-dir`}
      label="Working directory"
      hint={
        custom ? (
          'The command is saved in plain text. Keep secrets out of it: set them as keys below.'
        ) : (
          <>
            The project folder this agent works in, on the machine where gonogo runs. It starts as the room’s Project folder.
            {info?.seed === true && <span className="staff-block">{SEED_NOTE}</span>}
          </>
        )
      }
      error={dirError}
      required
    >
      <Input
        id={`${id}-dir`}
        type="text"
        required
        value={values.dir}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={dirError !== undefined}
        aria-describedby={describedBy(`${id}-dir`, true, dirError !== undefined)}
        onChange={(event) => change({ dir: event.target.value }, 'dir')}
        onBlur={touch('dir')}
      />
    </Control>
  );
  const commandField = custom && (
    <Control
      id={`${id}-command`}
      label="Command"
      hint={'Words split on spaces, or a JSON array when an argument has spaces. No shell: pipes and quotes need the array form, for example ["sh","-c","make watch"].'}
      error={commandError}
      required
    >
      <Input
        id={`${id}-command`}
        type="text"
        required
        value={values.command}
        placeholder={'htop   or   ["node","server.js"]'}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={commandError !== undefined}
        aria-describedby={describedBy(`${id}-command`, true, commandError !== undefined)}
        onChange={(event) => change({ command: event.target.value }, 'command')}
        onBlur={touch('command')}
      />
    </Control>
  );
  // what the server saw at its start, and what is there now
  const here = [...(info?.installed ?? []), ...checks.filter((c) => c.path !== null).map((c) => c.provider)];
  const engines = engineOptions(here);
  const listed = allEngines ? engines : engineOptions(here, values.provider);
  const engineField = !custom && (
    <>
      <Control id={`${id}-engine`} label="Engine" hint={engineHint(values.provider)}>
        <NativeSelect
          ref={engineSelect}
          id={`${id}-engine`}
          className="staff-engine"
          value={values.provider}
          aria-describedby={`${id}-engine-hint ${id}-engine-note`}
          onChange={(event) => pick((v) => (editing ? chooseEngineAgain(v, event.target.value as Provider, opened) : chooseEngine(v, event.target.value as Provider)))}
        >
          {listed.map((option) => (
            <option key={option.provider} value={option.provider}>
              {option.text}
            </option>
          ))}
        </NativeSelect>
      </Control>
      {listed.length < engines.length && (
        <Button
          type="button"
          data-kind="plain"
          className="staff-engines-more"
          onClick={() => {
            setAllEngines(true);
            // the key goes away: the keyboard moves to the list it opened
            engineSelect.current?.focus();
          }}
        >
          Other engines…
        </Button>
      )}
      <EngineNoteView key={values.provider} id={`${id}-engine-note`} note={engineNote(values.provider, here, checks.find((c) => c.provider === values.provider))} />
    </>
  );
  const modelField = modelHints !== null && (
    <Control
      id={`${id}-model`}
      label="Model"
      hint={
        <>
          {`${values.provider === 'opencode' ? 'Written into its config as its model (provider/model).' : `Passed to ${providerInfo(values.provider).label} as --model.`} ${modelNote(values.model, roomModels, values.provider, providerInfo(values.provider).label, values.position === '' ? null : values.position)}`} <ModelListStatus provider={values.provider} state={engineModels} />
          {values.provider === 'opencode' && " opencode's free models (opencode/...) run only when one is picked here: with another model or none, a provider without a key for this agent stops it with a question instead."}
        </>
      }
      error={modelError}
    >
      <Input
        id={`${id}-model`}
        type="text"
        list={`${id}-models`}
        value={values.model}
        placeholder={startModel({ model: null, provider: values.provider, position: values.position === '' ? null : values.position }, roomModels)?.name ?? 'its default'}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={modelError !== undefined}
        aria-describedby={describedBy(`${id}-model`, true, modelError !== undefined)}
        onChange={(event) => change({ model: event.target.value }, 'model')}
        onBlur={touch('model')}
      />
      <datalist id={`${id}-models`}>
        {modelHints.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {keyWarningOfModel !== null && (
        <p className="hint" role="status">
          {keyWarningOfModel}
        </p>
      )}
      {bedrockWarning !== null && (
        <p className="hint" role="status">
          {bedrockWarning}
        </p>
      )}
      {claudeWarning !== null && (
        <p className="hint" role="status">
          {claudeWarning}
        </p>
      )}
    </Control>
  );
  const roomEffort = effectiveEffort({ provider: values.provider, effort: null }, roomModels);
  // how each engine takes the level: Claude Code's flag, pi's thinking level, opencode's variant of its model
  const EFFORT_FLAG: Partial<Record<Provider, string>> = { claude: '--effort', pi: '--thinking', opencode: 'the variant of its model (only with a model set)' };
  const effortField = takesEffort(values.provider) && (
    <Control id={`${id}-effort`} label="Effort" hint={`Passed to ${providerInfo(values.provider).label} as ${EFFORT_FLAG[values.provider] ?? '--effort'}. ${roomEffort === null ? 'Empty uses its own.' : `Empty: the room's default ${roomEffort.level} applies.`} A setting changed inside the console only changes that session.`} error={undefined}>
      <NativeSelect id={`${id}-effort`} value={values.effort} onChange={(event) => change({ effort: event.target.value }, 'effort')}>
        <option value="">{roomEffort === null ? 'its own' : `room default (${roomEffort.level})`}</option>
        {/* a stored level this page does not know (a newer server) stays selected instead of falling back to blank, which a save would clear */}
        {values.effort !== '' && !(EFFORTS as readonly string[]).includes(values.effort) && <option value={values.effort}>{values.effort}</option>}
        {EFFORTS.map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </NativeSelect>
    </Control>
  );
  const roleField = !custom && (
    <Control
      id={`${id}-role`}
      label="Role"
      hint={`${position !== null && !editing ? `The default for ${position.callSign}. Yours to rewrite. ` : ''}${roleLength} / ${ROLE_MAX_CHARS}`}
      error={roleError}
      required
    >
      <Textarea variant="field"
        id={`${id}-role`}
        required
        className="staff-role"
        value={values.role}
        aria-invalid={roleError !== undefined}
        aria-describedby={describedBy(`${id}-role`, true, roleError !== undefined)}
        onChange={(event) => change({ role: event.target.value }, 'role')}
        onBlur={touch('role')}
      />
    </Control>
  );
  const { modes: engineModes, modesBy } = providerInfo(values.provider);
  const chosenMode = engineModes?.[values.mode];
  const modes = !custom && (
    <fieldset className="staff-modes">
      <legend className="label">Permissions</legend>
      <div className="staff-mode-tiles">
        {PERMISSION_MODES.map((value) => {
          const mode = engineModes?.[value];
          if (mode === undefined) return null;
          const pressed = values.mode === value;
          const danger = value === 'bypassPermissions';
          return (
            <button
              key={value}
              ref={danger ? bypassTile : undefined}
              type="button"
              className="tile staff-mode"
              data-kind={pressed && !danger ? 'working' : undefined}
              data-danger={danger ? '' : undefined}
              aria-pressed={pressed}
              onClick={() => change({ mode: value, confirm: false }, 'mode')}
            >
              <span className="staff-tile-head">
                <span className="led" data-on={pressed ? 'true' : undefined} aria-hidden="true" />
                <span className="tile-legend">{mode.label}</span>
              </span>
              <span className="tile-sub staff-mode-hint">{mode.hint}</span>
            </button>
          );
        })}
      </div>
      <p className="hint">
        {chosenMode && <span className="staff-mode-chosen">{chosenMode.hint}. </span>}
        {modesBy}
        {chosenMode?.flags && <> gonogo passes {chosenMode.flags.length > 0 ? <code>{chosenMode.flags.join(' ')}</code> : 'no flag'}.</>}
      </p>
    </fieldset>
  );
  const confirmPanel = confirming && (
    <section className="staff-confirm flood" data-tone="nogo" role="alertdialog" aria-labelledby={`${id}-bypass`} aria-describedby={`${id}-bypass-text`}>
      <h2 id={`${id}-bypass`} className="disp">
        <span className="led" data-on="true" aria-hidden="true" />
        BYPASS PERMISSIONS?
      </h2>
      <p id={`${id}-bypass-text`}>
        What bypass is for {call === 'AN AGENT' ? 'this agent' : call}: {chosenMode?.hint}. That covers shell commands, file edits and the network. It runs as you, with your {providerInfo(values.provider).label} login.
      </p>
      <div className="staff-check">
        <Checkbox
          id={`${id}-ok`}
          ref={confirmBox}
          required
          checked={values.confirm}
          aria-invalid={confirmError !== undefined}
          aria-describedby={confirmError !== undefined ? `${id}-ok-error` : undefined}
          onChange={(event) => change({ confirm: event.target.checked }, 'confirmBypass')}
          onBlur={touch('confirmBypass')}
        />
        <label htmlFor={`${id}-ok`}>I understand. Let it run without asking.</label>
      </div>
      {confirmError !== undefined && (
        <p className="error" id={`${id}-ok-error`} role="alert">
          {confirmError}
        </p>
      )}
      <Button type="button" data-kind="quiet" onClick={backFromBypass}>
        Back
      </Button>
    </section>
  );
  const roomEngine = roomModels?.sandboxEngine ?? 'docker';
  const sandboxEngine = values.sandboxEngine === '' ? roomEngine : values.sandboxEngine;
  // the list of types is for the room's engine: under another one gonogo does not know which runtimes it has, and the server checks at the start
  const roomTypes = flavors !== null && sandboxEngine === (flavors.engine ?? 'docker');
  const sandboxSelect = values.cleanRoom && (
    <>
      <Control id={`${id}-sandbox-engine`} label="Sandbox engine" hint={sandboxEngine === 'sbx' ? SBX_HINT : 'The program that runs the container. Podman and containerd (nerdctl) take the same settings as Docker.'}>
        <NativeSelect id={`${id}-sandbox-engine`} value={values.sandboxEngine} onChange={(event) => change({ sandboxEngine: event.target.value as Values['sandboxEngine'] }, 'cleanRoom')}>
          <option value="">Room default ({CLEAN_ROOM_ENGINE_LABELS[roomEngine]})</option>
          {CLEAN_ROOM_ENGINES.map((engine) => {
            const missing = flavors?.engines !== undefined && !flavors.engines[engine];
            return (
              <option key={engine} value={engine} disabled={missing && values.sandboxEngine !== engine}>
                {CLEAN_ROOM_ENGINE_LABELS[engine]}
                {missing ? ' (not installed)' : ''}
              </option>
            );
          })}
        </NativeSelect>
      </Control>
      <Control id={`${id}-sandbox`} label="Sandbox type" hint={sandboxEngine === 'sbx' ? 'Docker Sandboxes are always a microVM.' : `How the container is walled off. Docker is the default wall; gVisor and a microVM need their runtime installed in the engine (docker info lists Docker's). The room's default is ${FLAVOR_TEXT[roomModels?.sandbox ?? 'docker']}. gVisor with gonogo's container network is not verified yet. The microVM cannot start yet: it needs a network mode gonogo does not have.`}>
        <NativeSelect id={`${id}-sandbox`} value={sandboxEngine === 'sbx' ? 'microvm' : values.sandbox} disabled={sandboxEngine === 'sbx'} onChange={(event) => change({ sandbox: event.target.value as Values['sandbox'] }, 'cleanRoom')}>
          <option value="">Room default ({FLAVOR_TEXT[roomModels?.sandbox ?? 'docker']})</option>
          {CLEAN_ROOM_FLAVORS.map((flavor) => {
            const missing = roomTypes && !flavors.available[flavor];
            return (
              <option key={flavor} value={flavor} disabled={missing && values.sandbox !== flavor}>
                {flavorText(flavor, flavor === 'microvm' ? sandboxEngine : undefined)}
                {missing ? ' (not installed)' : ''}
              </option>
            );
          })}
        </NativeSelect>
      </Control>
    </>
  );
  const cleanRoomBox = takesCleanRoom(values.provider) && (
    <div className="staff-clean" data-invalid={cleanError !== undefined ? '' : undefined}>
      <div className="staff-check">
        <Checkbox
          id={`${id}-clean`}
          checked={values.cleanRoom}
          aria-invalid={cleanError !== undefined}
          aria-describedby={describedBy(`${id}-clean`, true, cleanError !== undefined)}
          onChange={(event) => change({ cleanRoom: event.target.checked }, 'cleanRoom')}
        />
        <label htmlFor={`${id}-clean`}>Sandbox</label>
      </div>
      {cleanError !== undefined && (
        <p className="error" id={`${id}-clean-error`} role="alert">
          {cleanError}
        </p>
      )}
      {values.cleanRoom && (
        <div className="field">
          <label htmlFor={`${id}-clean-egress`}>Anthropic API key</label>
          <NativeSelect id={`${id}-clean-egress`} value={values.egress} onChange={(event) => change({ egress: event.target.value as Values['egress'] }, 'cleanRoom')}>
            <option value="">Follow the room's setting</option>
            <option value="on">Keep it out of the container (a proxy holds it)</option>
            <option value="off">Leave it in the container</option>
          </NativeSelect>
        </div>
      )}
      <p className="hint" id={`${id}-clean-hint`}>
        Runs in a container that holds only a copy of the project (a git worktree on the branch gonogo/{hintName}) and this agent's own files. Its sandbox engine must be running and the folder must be inside a git repository. To
        take the work back, commit in the worktree and merge the branch. Use it for an agent you do not trust: one outside a sandbox runs as you and can type as you.
      </p>
      {sandboxSelect}
    </div>
  );
  // a Clean Room has a worktree already
  const worktreeBox = !(takesCleanRoom(values.provider) && values.cleanRoom) && (
    <div className="staff-clean" data-invalid={worktreeError !== undefined ? '' : undefined}>
      <div className="staff-check">
        <Checkbox
          id={`${id}-worktree`}
          checked={values.worktree}
          aria-invalid={worktreeError !== undefined}
          aria-describedby={describedBy(`${id}-worktree`, true, worktreeError !== undefined)}
          onChange={(event) => change({ worktree: event.target.checked }, 'worktree')}
        />
        <label htmlFor={`${id}-worktree`}>Own git worktree</label>
      </div>
      {worktreeError !== undefined && (
        <p className="error" id={`${id}-worktree-error`} role="alert">
          {worktreeError}
        </p>
      )}
      <p className="hint" id={`${id}-worktree-hint`}>
        Starts in its own copy of the project on the branch gonogo/{hintName}, so it does not step on other agents. The folder must be inside a git repository. Commit in the worktree, then merge the branch.
      </p>
    </div>
  );
  const autostartBox = (startsAgain || !values.autostart) && (
    <div className="staff-clean">
      <div className="staff-check">
        <Checkbox id={`${id}-autostart`} checked={values.autostart} onChange={(event) => change({ autostart: event.target.checked }, 'autostart')} aria-describedby={`${id}-autostart-hint`} />
        <label htmlFor={`${id}-autostart`}>Start with gonogo</label>
      </div>
      <p className="hint" id={`${id}-autostart-hint`}>
        After a restart of gonogo, start this agent again if it was running (Settings has the policy). Unticked: it stays stopped.
      </p>
    </div>
  );
  // a Clean Room has no git of the Director's inside: nothing to mark
  const coauthorBox = !values.cleanRoom && (
    <div className="staff-clean">
      <div className="staff-check">
        <Checkbox id={`${id}-coauthor`} checked={values.coauthor} onChange={(event) => change({ coauthor: event.target.checked }, 'coauthor')} aria-describedby={`${id}-coauthor-hint`} />
        <label htmlFor={`${id}-coauthor`}>Co-author line in its commits</label>
      </div>
      <p className="hint" id={`${id}-coauthor-hint`}>
        Its commits end with a Co-Authored-By line naming this agent (gonogo), so you can tell its work in the history. Settings turns it off for the room. Applies at its next start.
      </p>
    </div>
  );
  const protectBox = editing && original !== null && !original.boss && (
    <div className="staff-clean">
      <div className="staff-check">
        <Checkbox id={`${id}-protected`} checked={values.protectedAgent} onChange={(event) => change({ protectedAgent: event.target.checked }, 'coauthor')} aria-describedby={`${id}-protected-hint`} />
        <label htmlFor={`${id}-protected`}>Protect it from FLIGHT's fire_agent</label>
      </div>
      <p className="hint" id={`${id}-protected-hint`}>
        FLIGHT may stop this agent (only FLIGHT is fixed). Ticked: it never will; mark the agents that gate your work (a reviewer, say) protected. Unticking asks for the password again.
      </p>
    </div>
  );
  const remoteBox = values.provider === 'claude' && !values.cleanRoom && (values.remoteControl || phoneMode === 'remote-control' || phoneMode === 'both') && (
    <div className="staff-clean" data-invalid={remoteError !== undefined ? '' : undefined}>
      <div className="staff-check">
        <Checkbox
          id={`${id}-remote`}
          checked={values.remoteControl}
          aria-invalid={remoteError !== undefined}
          aria-describedby={describedBy(`${id}-remote`, true, remoteError !== undefined)}
          onChange={(event) => change({ remoteControl: event.target.checked }, 'remoteControl')}
        />
        <label htmlFor={`${id}-remote`}>Approve in the Claude app</label>
      </div>
      {remoteError !== undefined && (
        <p className="error" id={`${id}-remote-error`} role="alert">
          {remoteError}
        </p>
      )}
      <p className="hint" id={`${id}-remote-hint`}>
        Starts Claude Code with --remote-control, so its session shows in the Claude app as gonogo-{hintName} and you can approve there. Needs a claude.ai login on this machine: it does not work with an API key or a token. gonogo does not see what you answer in the app.
      </p>
    </div>
  );
  // Claude Code, pi and opencode take rules gonogo can set: the others say so
  const rulesFold = (
    <details className="staff-fold">
      <summary className="label">Tool permissions</summary>
      {takesPermissions(values.provider) ? (
        <PermissionsEditor id={`${id}-rules`} value={values.rules} onChange={(next) => change({ rules: next }, 'permissions')} error={rulesError} inheritedDeny={roomDeny} />
      ) : (
        <p className="hint">Not supported for {providerInfo(values.provider).label}: only Claude Code, pi and opencode have rules gonogo can set.</p>
      )}
    </details>
  );
  const rows = payloadRows(roomDefaults, values, globalServers);
  const toggle = (row: PayloadRow, on: boolean): void => {
    const key = row.kind === 'server' ? 'offServers' : 'offSkills';
    const rest = values[key].filter((name) => name !== row.name);
    change({ [key]: on ? rest : [...rest, row.name] }, 'payload.mcpServers');
  };
  const roomPayload = rows.length > 0 && (
    <div className="staff-room" role="group" aria-label="This agent's tools and skills">
      <p className="hint">
        What this agent starts with, and where each item comes from. The room&apos;s defaults (Settings) are in it unless you switch one off here; an item of this agent&apos;s own with the same name replaces the room&apos;s. This agent wins.
      </p>
      <ul className="staff-room-list">
        {rows.map((row) => (
          <li key={`${row.from}-${row.kind}-${row.name}`}>
            {row.from !== 'agent' ? (
              <label>
                <Switch role="switch" checked={row.on} disabled={!row.canSwitch} onChange={(event) => toggle(row, event.target.checked)} /> {row.name}
              </label>
            ) : (
              <span>{row.name}</span>
            )}{' '}
            <Badge data-tone="quiet">
              {row.from === 'global' ? 'GLOBAL' : row.from === 'room' ? 'ROOM' : 'THIS AGENT'} · {row.kind}
            </Badge>
            {row.note !== '' && <span className="hint"> {row.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
  const payloadFold = payloadKind !== null && (
    <details className="staff-fold" open={foldOpen} onToggle={(event) => setFoldOpen(event.currentTarget.open)}>
      <summary className="label">Tools and skills</summary>
      <div className="staff-fold-body">
        {takesCleanRoom(values.provider) && values.cleanRoom && roomDefaults !== null && (roomDefaults.mcpServers.length > 0 || roomDefaults.skills.length > 0) && <p className="hint">An agent in a sandbox gets none of the room's tools and skills: their env and headers hold keys. Only what is written below.</p>}
        {roomPayload}
        <Control
          id={`${id}-servers`}
          label="MCP servers"
          hint="One JSON object: a server name, then its command, args and env, or type http or sse with url and headers. The values are saved in plain text, keys and tokens included. Their tools are not allowed in advance: the permission mode decides."
          error={serversError}
        >
          <Textarea variant="field"
            id={`${id}-servers`}
            className="staff-servers"
            value={values.servers}
            placeholder={SERVERS_EXAMPLE}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={serversError !== undefined}
            aria-describedby={describedBy(`${id}-servers`, true, serversError !== undefined)}
            onChange={(event) => change({ servers: event.target.value }, 'payload.mcpServers')}
            onBlur={touch('payload.mcpServers')}
          />
        </Control>
        <RegistryPicker
          payload={payloadKind}
          has={(serverId) => hasServer(values.servers, serverId)}
          onAdd={(entry) => {
            const merged = mergeServer(values.servers, entry);
            if (merged.ok) change({ servers: merged.text }, 'payload.mcpServers');
            else setServerProblems((p) => ({ ...p, 'payload.mcpServers': 'The servers box is not a JSON object: fix it, then add from the list.' }));
          }}
        />
        {payloadKind === 'all' && (
          <Control
            id={`${id}-skills`}
            label="Skill folders"
            hint={`One absolute folder per line, each with a SKILL.md. ${providerInfo(values.provider).label} loads them for this agent only.`}
            error={skillsError}
          >
            <Textarea variant="field"
              id={`${id}-skills`}
              className="staff-skills"
              value={values.skills}
              placeholder="/Users/you/skills/my-skill"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={skillsError !== undefined}
              aria-describedby={describedBy(`${id}-skills`, true, skillsError !== undefined)}
              onChange={(event) => change({ skills: event.target.value }, 'payload.skills')}
              onBlur={touch('payload.skills')}
            />
          </Control>
        )}
      </div>
    </details>
  );
  const keysFold = (
    <details className="staff-fold" open={keysOpen} onToggle={(event) => setKeysOpen(event.currentTarget.open)}>
      <summary className="label">Keys{storedKeys.length > 0 ? ` · ${storedKeys.length} set` : ''}</summary>
      <div className="staff-fold-body">
        <p className="hint" id={`${id}-keys-hint`}>
          Environment variables for this agent only, such as an API key. They are saved on the gonogo machine (keys.json, mode 0600), given only to this agent's process and never shown again: a saved key says SET. A name typed again
          replaces its value; the agent picks changes up at its next start. At most {KEYS_MAX}.
        </p>
        {storedKeys.length > 0 && (
          <ul className="staff-keys" aria-label="Keys that are set">
            {storedKeys.map((name) => {
              const removed = values.keysRemoved.includes(name);
              return (
                <li key={name}>
                  <code>{name}</code>
                  <Badge data-tone={removed ? 'amber' : 'go'}>
                    {removed ? 'REMOVED ON SAVE' : 'SET'}
                  </Badge>
                  <Button type="button" data-kind="quiet" aria-pressed={removed} aria-label={`${removed ? 'Keep' : 'Remove'} ${name}`} onClick={() => toggleRemoved(name)}>
                    {removed ? 'Keep' : 'Remove'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {values.keys.map((row, i) => (
          <div className="staff-key-row" key={i}>
            <div className="field">
              <label htmlFor={`${id}-key-name-${i}`}>Key name</label>
              <Input
                id={`${id}-key-name-${i}`}
                type="text"
                list={`${id}-key-names`}
                value={row.name}
                placeholder="OPENAI_API_KEY"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-invalid={keysError !== undefined}
                aria-describedby={`${id}-keys-hint`}
                onChange={(event) => setRows(values.keys.map((r, j) => (j === i ? { ...r, name: event.target.value } : r)))}
                onBlur={touch('keys')}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-key-value-${i}`}>Value</label>
              <Input
                id={`${id}-key-value-${i}`}
                type="password"
                value={row.value}
                autoComplete="new-password"
                spellCheck={false}
                aria-invalid={keysError !== undefined}
                aria-describedby={`${id}-keys-hint`}
                onChange={(event) => setRows(values.keys.map((r, j) => (j === i ? { ...r, value: event.target.value } : r)))}
                onBlur={touch('keys')}
              />
            </div>
            <Button type="button" data-kind="quiet" aria-label={`Drop key row ${i + 1}`} onClick={() => setRows(values.keys.filter((_, j) => j !== i))}>
              Drop
            </Button>
          </div>
        ))}
        {values.keys.map((row, i) => {
          const warning = keyWarning(row.name.trim());
          return warning === null ? null : (
            <p className="hint" role="status" key={`warn-${i}`}>
              {warning}
            </p>
          );
        })}
        <datalist id={`${id}-key-names`}>
          {KEY_SUGGESTIONS.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {keysError !== undefined && (
          <p className="error" id={`${id}-keys-error`} role="alert">
            {keysError}
          </p>
        )}
        <div>
          <Button type="button" onClick={() => setRows([...values.keys, { name: '', value: '' }])}>
            Add a key
          </Button>
        </div>
      </div>
    </details>
  );
  // Up front: engine, name, folder (and the role of an agent with no position, which has none yet). The rest is optional and sits under MORE SETTINGS, which opens by itself for a problem in it, a bypass to confirm, or an agent that already has something set there.
  const roleUp = noPosition && !custom;
  const inMore: Field[] = ['role', 'model', 'effort', 'mode', 'confirmBypass', 'cleanRoom', 'worktree', 'remoteControl', 'permissions', 'payload.mcpServers', 'payload.skills', 'keys'];
  const moreShown = moreOpen || confirming || inMore.some((f) => (f !== 'role' || !roleUp) && shown(f) !== undefined);
  const more = (children: ReactElement): ReactElement => (
    <details className="staff-fold staff-more" open={moreShown} onToggle={(event) => setMoreOpen(event.currentTarget.open)}>
      <summary className="label">More settings (optional)</summary>
      <div className="staff-fold-body">{children}</div>
    </details>
  );
  const alert = topError !== null && (
    <p className="error staff-alert" role="alert" tabIndex={-1}>
      {topError}
    </p>
  );

  if (editing && original !== null) {
    const running = original.state !== 'stopped';
    return (
      <Page title={title} count={null}>
        <div className="staff-body">
          <form className="staff-form module" data-edit="" aria-label="Edit an agent" noValidate ref={formRef} onSubmit={onSubmit}>
            <h2 className="label">Agent</h2>
            {running && (
              <p className="staff-notice" data-lit="">
                <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
                <span>
                  {legendOf(original.name, agents)} is running. Changes apply at its next start.
                  {values.provider !== original.provider && ` Saving moves it to ${providerInfo(values.provider).label}: it restarts when its turn ends, in a new session.`}
                </span>
              </p>
            )}
            {original.pendingEngine != null && (
              <p className="staff-notice" data-lit="">
                <span>{`Switches to ${providerInfo(original.pendingEngine).label} when its turn ends; its messages wait until then.`}</span>
                <Button type="button" disabled={busy} onClick={() => void switchPending(true)}>
                  SWITCH NOW
                </Button>
                <Button type="button" disabled={busy} onClick={() => void switchPending(false)}>
                  CANCEL SWITCH
                </Button>
              </p>
            )}
            <fieldset className="staff-fields" disabled={busy}>
              {nameField}
              {commandField}
              {roleUp && roleField}
              {dirField}
              {engineField}
              {more(
                <>
                  {!roleUp && roleField}
                  {modelField}
                  {effortField}
                  {cleanRoomBox}
                  {worktreeBox}
                  {remoteBox}
                  {coauthorBox}
                  {protectBox}
                  {autostartBox}
                  {modes}
                  {confirmPanel}
                  {payloadFold}
                  {rulesFold}
                  {keysFold}
                </>,
              )}
            </fieldset>
            {alert}
            <div className="staff-foot">
              <div className="staff-actions">
                <Button type="submit" data-size="big" data-kind={running ? undefined : 'primary'} aria-disabled={!valid || busy}>
                  {busy ? 'SAVING…' : 'SAVE'}
                </Button>
                {running && (
                  <Button type="button" data-size="big" data-kind="primary" aria-disabled={!valid || busy} onClick={() => void submit(true)}>
                    SAVE AND RESTART
                  </Button>
                )}
              </div>
            </div>
          </form>
        </div>
      </Page>
    );
  }

  return (
    <Page title={title} count={count}>
      <div className="staff-body">
        <section className="staff-pick module" aria-label="Position">
          <h2 className="label">Position</h2>
          <div className="staff-wide-row">
            <button
              type="button"
              className="tile staff-wide"
              data-kind={noPosition ? 'working' : undefined}
              aria-pressed={noPosition}
              onClick={() => pick((v) => choosePosition(v, '', agents, true))}
            >
              <span className="staff-tile-head">
                <span className="led" data-on={noPosition ? 'true' : undefined} aria-hidden="true" />
                <span className="tile-legend">NO POSITION</span>
              </span>
              <span className="tile-sub">An agent with your own name and role</span>
            </button>
            <button
              type="button"
              className="tile staff-wide"
              data-kind={custom ? 'working' : undefined}
              aria-pressed={custom}
              onClick={() => pick((v) => chooseCustom(v, agents))}
            >
              <span className="staff-tile-head">
                <span className="led" data-on={custom ? 'true' : undefined} aria-hidden="true" />
                <span className="tile-legend">CUSTOM COMMAND</span>
              </span>
              <span className="tile-sub">Any program in a terminal. No hooks, no messages.</span>
            </button>
          </div>
          <h3 className="label">Or start from a template</h3>
          <p className="hint">A template fills in the name and the role. You can change both.</p>
          <div className="staff-matrix-scroll">
            <div className="staff-matrix">
              {POSITIONS.filter((p) => p.id !== BOSS_POSITION).map((p) => (
                <PositionTile
                  key={p.id}
                  position={p}
                  picked={!custom && values.position === p.id}
                  seated={seated.has(p.id)}
                  onPick={(positionId) => pick((v) => choosePosition(v, positionId, agents, true))}
                />
              ))}
            </div>
          </div>
          {custom ? (
            <p className="staff-notice">Any program in a terminal. No position, no permissions, no hooks and no messages.</p>
          ) : (
            position !== null && (
              <section className="staff-picked ink flood" data-tone="lit" aria-label="Picked position">
                <span className="led" data-on="true" aria-hidden="true" />
                <span className="disp staff-picked-name">{position.job}</span>
                <span className="staff-picked-title">{`${position.callSign}, ${position.title}`}</span>
                {/* "Planner: breaks the brief into tasks" under a large Planner */}
                <span className="staff-picked-text">{position.summary.replace(`${position.job}: `, '').replace(/^./, (c) => c.toUpperCase())}.</span>
              </section>
            )
          )}
        </section>
        <form className="staff-form module" aria-label="Agent" noValidate ref={formRef} onSubmit={onSubmit}>
          <h2 className="label">Agent</h2>
          <p className="hint staff-lead">Name it, say what it does and point it at a folder. Everything else can wait.</p>
          <fieldset className="staff-fields" disabled={busy}>
            {engineField}
            {nameField}
            {commandField}
            {roleUp && roleField}
            {dirField}
            {more(
              <>
                {!roleUp && roleField}
                {modelField}
                {effortField}
                {cleanRoomBox}
                {worktreeBox}
                {remoteBox}
                {coauthorBox}
                {protectBox}
                {modes}
                {confirmPanel}
                {payloadFold}
                {rulesFold}
                {keysFold}
              </>,
            )}
          </fieldset>
          {alert}
          <div className="staff-foot">
            <Button
              type="submit"
              className="staff-go"
              data-size="big"
              data-kind="primary"
              data-tone={confirming && valid ? 'nogo' : undefined}
              aria-disabled={(!valid && started) || busy}
            >
              {busy ? 'HIRING…' : submitLabel(started ? problems : {}, call, confirming)}
            </Button>
          </div>
        </form>
      </div>
    </Page>
  );
}

/** The staffing screen: hire, edit and the custom command, a full page that replaces the room while `store.form` is set. */
export function HireForm(): ReactElement | null {
  const form = useStore((s) => s.form);
  if (form === null) return null;
  const key = form.mode === 'edit' ? `edit:${form.name}` : `hire:${form.position ?? ''}:${form.custom === true}`;
  return <Staff key={key} form={form} />;
}
