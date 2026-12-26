/**
 * Docking: stations that are connected to this one. The body of the Linked servers row of Settings (docs/shell-spec.md): it too is a way
 * for work to arrive that the Director did not type. It shows this station's name, one row for each docked station (the state
 * of its last answer, its agents, Undock) and the two keys that make a connection: Make a code (here) and Pair (with a code
 * from the other station). The code holds a one-time token and is on screen once, in the state of this component.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { roomOrigin } from './base.js';
import type { FormEvent, KeyboardEvent, ReactElement, ReactNode } from 'react';
import { DOCKS_MAX } from '../shared/protocol.js';
import type { DockCode, DockView, Task, TaskStatus } from '../shared/protocol.js';
import * as api from './api.js';
import { DockRulesBlock } from './DockRulesBlock.js';
import { KnowledgeAsk } from './KnowledgeAsk.js';
import { LinkBoard } from './LinkBoard.js';
import { OutboundBlock } from './OutboundBlock.js';
import { addressProblem, codeProblem, expiresText, handoffChoices, handoffRequest, localNote, NO_TERMS, offerProblems, statusText, suggestedAddress, toneOf, undockedText, wordOf } from './docking.js';
import type { OfferTerms } from './docking.js';
import { OfferTermsFields } from './OfferTermsFields.js';
import { useNow, useStore } from './store.js';
import { copyText } from './uplink.js';
import { useRun } from './WallView.js';
import './loop.css';
import './launch.css';
import './uplink.css';
import './docking.css';
import './settings-form.css';
import './settings-blocks.css';
import { Input } from '@/ui/input.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const selectAll = (event: { currentTarget: HTMLInputElement }): void => event.currentTarget.select();
type Mode = 'code' | 'pair';
interface Problems {
  address?: string;
  code?: string;
}

/** The address of this station, and for Pair the code. Make a code answers with the code, Pair with a new row. */
function Form({ mode, onDone, onMade, onNotice }: { mode: Mode; onDone(): void; onMade(made: DockCode): void; onNotice(text: string): void }): ReactElement {
  const id = useId();
  const [address, setAddress] = useState(roomOrigin());
  const [container, setContainer] = useState(false);
  const typed = useRef(false);
  // the computer's own network address, when the page was opened as localhost: only where the Director has not typed one
  useEffect(() => {
    let alive = true;
    void api.dockHints().then(
      (hints) => {
        if (!alive) return;
        setContainer(hints.container);
        if (!typed.current) setAddress(suggestedAddress(roomOrigin(), hints.addresses));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  const [code, setCode] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement | null>(null);
  useEffect(() => first.current?.focus(), []);
  const note = localNote(address.trim(), container);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const found: Problems = { address: addressProblem(address), ...(mode === 'pair' ? { code: codeProblem(code) } : {}) };
    setProblems(found);
    setTopError(null);
    const bad = mode === 'pair' && found.code !== undefined ? 'code' : found.address !== undefined ? 'address' : null;
    if (bad !== null) {
      document.getElementById(`${id}-${bad}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (mode === 'code') onMade(await api.createDockCode(address.trim()));
      else onNotice(`Linked to ${(await api.pairDock(code.trim(), address.trim())).name}.`);
      onDone();
    } catch (e) {
      const field = (e as { field?: unknown }).field;
      if (field === 'url' || field === 'code') {
        const key = field === 'url' ? 'address' : 'code';
        setProblems({ [key]: messageOf(e) });
        document.getElementById(`${id}-${key}`)?.focus();
      } else setTopError(messageOf(e));
      setBusy(false);
    }
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) onDone();
  };
  const addressField = (
    <div className="field" data-invalid={problems.address !== undefined ? '' : undefined}>
      <label htmlFor={`${id}-address`}>Address of this server</label>
      <Input
        id={`${id}-address`}
        ref={mode === 'code' ? first : undefined}
        value={address}
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={problems.address !== undefined}
        aria-describedby={[`${id}-address-hint`, problems.address !== undefined ? `${id}-address-error` : ''].filter(Boolean).join(' ')}
        onChange={(e) => {
          typed.current = true;
          setAddress(e.target.value);
          setProblems((p) => ({ ...p, address: undefined }));
        }}
      />
      {problems.address !== undefined && (
        <p className="error" id={`${id}-address-error`}>
          {problems.address}
        </p>
      )}
      <p className="hint" id={`${id}-address-hint`}>
        How the other server reaches this one. Its name has to be allowed here (--allow-host). For a room other than main, end it with /r/&lt;room&gt;.{note === null ? '' : ` ${note}`}
      </p>
    </div>
  );
  return (
    <form className="win-form module" aria-label={mode === 'code' ? 'Make a link code' : 'Pair with a link code'} noValidate onSubmit={(e) => void submit(e)} onKeyDown={onKeyDown}>
      <h3 className="label">{mode === 'code' ? 'Make a code' : 'Pair'}</h3>
      <fieldset className="win-fields" disabled={busy}>
        {mode === 'pair' && (
          <div className="field" data-invalid={problems.code !== undefined ? '' : undefined}>
            <label htmlFor={`${id}-code`}>Code from the other server</label>
            <Input
              id={`${id}-code`}
              ref={first}
              value={code}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={problems.code !== undefined}
              aria-describedby={problems.code !== undefined ? `${id}-code-error` : undefined}
              onChange={(e) => {
                setCode(e.target.value);
                setProblems((p) => ({ ...p, code: undefined }));
              }}
            />
            {problems.code !== undefined && (
              <p className="error" id={`${id}-code-error`}>
                {problems.code}
              </p>
            )}
          </div>
        )}
        {addressField}
      </fieldset>
      {topError !== null && (
        <p className="error" role="alert">
          {topError}
        </p>
      )}
      <div className="win-actions">
        <Button type="submit" data-kind="primary" data-size="big" aria-disabled={busy || undefined}>
          {busy ? 'Working…' : mode === 'code' ? 'Make code' : 'Pair'}
        </Button>
        <Button type="button" data-size="big" data-kind="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The one time a code is on screen. The field is selected, so that copying is one keystroke where the clipboard key is refused. */
function CodePanel({ made, now, onDone, onNotice }: { made: DockCode; now: number; onDone(): void; onNotice(text: string): void }): ReactElement {
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  return (
    <div className="dk-code flood" data-tone="amber" role="group" aria-label="Link code">
      <p>
        <strong>Link code.</strong> {expiresText(made.expiresAt, now)} Give it to the owner of the other server: they paste it under Pair, with the address of their own server. gonogo will not show it again.
      </p>
      {made.warning !== undefined && <p className="error">{made.warning}</p>}
      <Input ref={field} readOnly className="up-value" aria-label="Link code" value={made.code} spellCheck={false} onFocus={selectAll} />
      <div className="up-keys">
        <Button type="button" onClick={() => void copyText(made.code).then((ok) => onNotice(ok ? 'Code copied.' : 'Could not copy. Select the code and copy it.'))}>
          Copy code
        </Button>
        <Button type="button" data-kind="primary" onClick={onDone}>
          I have it
        </Button>
      </div>
    </div>
  );
}

function Row({ dock, now, onNotice }: { dock: DockView; now: number; onNotice(text: string): void }): ReactElement {
  const { busy, error, run } = useRun();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(dock.url);
  const problem = editing ? addressProblem(url) : undefined;
  const keep = useRef<HTMLButtonElement | null>(null);
  const key = useRef<HTMLButtonElement | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    // focus moves to Keep when the question opens, and back to Undock when Keep closes it
    if (confirming) keep.current?.focus();
    else if (asked.current) key.current?.focus();
    asked.current = confirming;
  }, [confirming]);
  return (
    <li className="up-row" data-off={dock.status === 'down' ? '' : undefined}>
      <div className="win-main">
        <h3 className="win-name">
          {dock.name}{' '}
          <Badge data-tone={toneOf(dock)}>
            {wordOf(dock)}
          </Badge>
        </h3>
        <p className="win-to">{dock.url}</p>
      </div>
      <p className="win-last">{statusText(dock, now)}</p>
      <details className="up-log">
        <summary>Agents ({dock.agents.length})</summary>
        {dock.agents.length === 0 ? (
          <p className="hint">None yet. Agents write to them as name@{dock.name}.</p>
        ) : (
          <ul className="dk-agents">
            {dock.agents.map((agent) => (
              <li key={agent.name}>
                <span className="dk-name">
                  {agent.name}@{dock.name}
                </span>
                <Badge data-tone={agent.state === 'working' ? 'go' : agent.state === 'needs_you' ? 'amber' : 'quiet'}>
                  {agent.state.replace('_', ' ')}
                </Badge>
                {agent.boss && <Badge data-tone="quiet">FLIGHT</Badge>}
                <span className="dk-role">{agent.role}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
      <DockRulesBlock dock={dock} />
      <OutboundBlock dock={dock} />
      <KnowledgeAsk dock={dock} />
      <div className="win-buttons">
        <Button type="button" aria-label={`Change the address of ${dock.name}`} aria-disabled={busy || undefined} onClick={() => { setUrl(dock.url); setEditing(!editing); }}>
          Change address
        </Button>
        <Button type="button" ref={key} data-kind="danger" aria-label={`Unlink ${dock.name}`} aria-disabled={busy || undefined} onClick={() => setConfirming(true)}>
          Unlink
        </Button>
      </div>
      {editing && (
        <div className="dk-address set-form" role="group" aria-label={`Address of ${dock.name}`}>
          <div className="field set-field">
            <label htmlFor={`addr-${dock.id}`}>Address of {dock.name}</label>
            <Input id={`addr-${dock.id}`} value={url} spellCheck={false} aria-invalid={problem !== undefined} aria-describedby={`addr-${dock.id}-hint`} onChange={(e) => setUrl(e.target.value)} />
            {problem !== undefined && <p className="error">{problem}</p>}
            <p className="hint" id={`addr-${dock.id}-hint`}>
              Where this server calls {dock.name}. The link stays: its name and its secret do not change. If it lives in another room of that server, end the address with /r/&lt;room&gt;. Its name has to be allowed there (--allow-host).
            </p>
          </div>
          <div className="set-keys">
          <Button
            type="button"
            data-kind="primary"
            aria-disabled={busy || problem !== undefined || url.trim() === dock.url || undefined}
            onClick={() => {
              if (problem !== undefined || url.trim() === dock.url) return;
              run(async () => {
                const changed = await api.setDockAddress(dock.id, url.trim());
                setEditing(false);
                onNotice(changed.status === 'ok' ? `${dock.name} answers at ${changed.url}.` : `Address of ${dock.name} changed to ${changed.url}; it does not answer yet${changed.error === null ? '' : `: ${changed.error}`}`);
              });
            }}
          >
            Save address
          </Button>
          <Button type="button" data-kind="quiet" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          </div>
        </div>
      )}
      {confirming && (
        <div className="win-confirm flood" data-tone="nogo" role="group" aria-label={`Unlink ${dock.name}?`}>
          <p>
            <strong>Unlink {dock.name}?</strong> Its agents can no longer write to yours and yours cannot write to theirs. Link again with a new code.
          </p>
          <Button type="button" ref={keep} onClick={() => setConfirming(false)}>
            Keep
          </Button>
          <Button
            type="button"
            data-kind="danger"
            aria-disabled={busy || undefined}
            onClick={() => {
              setConfirming(false);
              run(async () => onNotice(undockedText(dock.name, await api.undock(dock.id))));
            }}
          >
            Unlink
          </Button>
        </div>
      )}
      {error !== null && (
        <p className="error win-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * The body of the Linked servers row of Settings. `serverName` is the place for the setting that names this server (Advanced settings own it):
 * it is drawn right under the line that says the name, where a person who wants another one looks.
 */
export function DockingPanel({ serverName }: { serverName?: ReactNode } = {}): ReactElement {
  const titleId = useId();
  const docking = useStore((s) => s.docking);
  const now = useNow();
  const [mode, setMode] = useState<Mode | null>(null);
  const [made, setMade] = useState<DockCode | null>(null);
  const [notice, setNotice] = useState('');
  const add = useRef<HTMLButtonElement | null>(null);
  const full = docking.docks.length >= DOCKS_MAX;
  /** Closes the form or the code panel and leaves the keyboard on the key that opens a form. */
  const closeTo = (clear: () => void): void => {
    clear();
    add.current?.focus();
  };
  return (
    <section className="dk set-block" aria-labelledby={titleId}>
      <h2 id={titleId} className="sr-only">
        Linked servers
      </h2>
      {docking.station !== '' && (
        <p className="dk-station set-text">
          This server is <strong>{docking.station}</strong>: its agents are written to as name@{docking.station}. Link only with people you trust: their agents can reach yours.
        </p>
      )}
      {serverName}
      <div className="set-keys">
        <Button type="button" ref={add} data-kind="primary" aria-disabled={full || undefined} onClick={() => !full && setMode('code')}>
          Make a code
        </Button>
        <Button type="button" aria-disabled={full || undefined} onClick={() => !full && setMode('pair')}>
          Pair
        </Button>
      </div>
      {mode !== null && <Form key={mode} mode={mode} onDone={() => closeTo(() => setMode(null))} onMade={setMade} onNotice={setNotice} />}
      {made !== null && <CodePanel made={made} now={now} onDone={() => closeTo(() => setMade(null))} onNotice={setNotice} />}
      {docking.docks.length === 0 ? (
        <p className="hint set-text">No server is linked. A link connects this server to another gonogo so that their agents can message each other and hand off tasks. One side makes a code and the other pairs with it.</p>
      ) : (
        <ul className="win-rows set-wide-list">
          {docking.docks.map((d) => (
            <Row key={d.id} dock={d} now={now} onNotice={setNotice} />
          ))}
        </ul>
      )}
      <LinkBoard />
      <p className="hint up-notice" role="status">
        {notice}
      </p>
    </section>
  );
}

/**
 * The form of a card of the Flight Plan that hands its task to a docked station: which station (when there are several) and
 * which of its agents. The task is copied to that board and is done here, so the board puts the keyboard on the card again
 * once it has moved (`willMove`).
 */
export function HandOff({ task, willMove, onNotice, onClose }: { task: Task; willMove(move: { id: string; status: TaskStatus } | null): void; onNotice(text: string): void; onClose(): void }): ReactElement {
  const id = useId();
  const docks = useStore((s) => s.docking.docks);
  const [dockId, setDockId] = useState(docks[0]?.id ?? '');
  const [assignee, setAssignee] = useState('');
  const [terms, setTerms] = useState<OfferTerms>(NO_TERMS);
  const problems = offerProblems(terms);
  const { busy, error, run } = useRun();
  const first = useRef<HTMLSelectElement | null>(null);
  useEffect(() => first.current?.focus(), []);
  const dock = docks.find((d) => d.id === dockId) ?? docks[0];
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) onClose();
  };
  if (dock === undefined) {
    return (
      <p className="hint" role="status">
        No server is linked any more.{' '}
        <Button type="button" data-kind="quiet" onClick={onClose}>
          Close
        </Button>
      </p>
    );
  }
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (problems.due !== undefined || problems.budget !== undefined) return;
    run(async () => {
      willMove({ id: task.id, status: 'done' });
      try {
        await api.handOffTask(dock.id, handoffRequest(task, assignee, terms));
        onNotice(`${task.id} handed off to ${assignee === '' ? '' : `${assignee}@`}${dock.name}`);
      } catch (e) {
        willMove(null);
        throw e;
      }
    });
  };
  return (
    <form className="dk-handoff" aria-label={`Hand off ${task.id}`} onSubmit={submit} onKeyDown={onKeyDown}>
      {docks.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-station`}>Server</label>
          <NativeSelect
            id={`${id}-station`}
            ref={first}
            value={dock.id}
            onChange={(e) => {
              setDockId(e.target.value);
              setAssignee('');
            }}
          >
            {docks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-agent`}>{`Hand off to ${dock.name}`}</label>
        <NativeSelect id={`${id}-agent`} ref={docks.length > 1 ? undefined : first} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          {handoffChoices(dock).map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <OfferTermsFields id={id} station={dock.name} terms={terms} problems={problems} onChange={setTerms} />
      <Button type="submit" data-kind="primary" aria-disabled={busy || undefined}>
        {busy ? 'Handing off…' : 'Hand off'}
      </Button>
      <Button type="button" data-kind="quiet" onClick={onClose}>
        Cancel
      </Button>
      <p className="hint dk-hint">Copies the task to that server&rsquo;s board and marks it done here.</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
