import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactElement, RefObject } from 'react';
import type { AgentView, ReliefRequest, WorktreeStatus } from '../shared/protocol.js';
import { ANSWER_REASON_MAX_CHARS, MAX_AGENTS, reportsSpend, resumesSession } from '../shared/protocol.js';
import type { Position } from '../shared/positions.js';
import { ConsoleTraffic } from './Activity.js';
import { AgentFuel } from './Propellant.js';
import { Brief } from './Brief.js';
import { AnswerPanel, useSaid } from './AnswerPanel.js';
import { answerThread, panelState } from './answer.js';
import { MassBudget, useMemoryFile } from './MassBudget.js';
import * as api from './api.js';
import { hasBudget, overText } from './mass.js';
import {
  askDetail,
  askTitle,
  asksForGo,
  chipText,
  chipTone,
  cleanRoomPlace,
  subagentChip,
  subagentTypes,
  taskOf,
  worktreePlace,
  consoleMode,
  consoleSubtitle,
  firstWords,
  holdable,
  ledOf,
  legendsOf,
  noScreen,
  onHold,
  panelDetails,
  reasonText,
  seat,
  splitReason,
  staffedText,
  stateText,
  tileKind,
  tileLabel,
  tileLines,
  tripped,
  voteOf,
} from './room.js';
import type { Cell, TileKind } from './room.js';
import { reliefFailure, reliefRows, reliefTitle, roleLabel } from './relief.js';
import { briefedBoss } from './shell.js';
import { reveal } from './reveal.js';
import { needsTerminal } from './simple.js';
import { closeConsole, openConsole, openEdit, openHangar, openHire, openRecorder, showTraffic, useFeature, useNow, useStore } from './store.js';
import { TerminalPane } from './TerminalPane.js';
import { useRun } from './WallView.js';
import { DetailChips } from './DetailChips.js';
import { EditRoomKey } from './EditRoomKey.js';
import { LayoutPop } from './LayoutPop.js';
import { useRoomPrefs } from './roomPrefs.js';
import { TerminalBar } from './TerminalBar.js';
import { legendOf, sinceText } from './wall.js';
import { GLOSS, stoppedCardDetail } from './wording.js';
import { AgentTelemetry } from './TelemetryPanel.js';
import { BackToRoom } from './BackToRoom.js';
import { Checkbox } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';

/* ---- helpers ---- */

const PHONE_QUERY = '(max-width: 699px)';

function subscribePhone(onChange: () => void): () => void {
  const query = typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null;
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

/** A viewport under 700 px gets the phone layout: one column, a bottom bar, a console that opens full screen. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => typeof matchMedia === 'function' && matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/** The agents in room order. A stable array while neither the order nor the agents change. */
export function useAgentList(): AgentView[] {
  const order = useStore((s) => s.order);
  const agents = useStore((s) => s.agents);
  return useMemo(() => order.flatMap((name) => (Object.hasOwn(agents, name) ? [agents[name]] : [])), [order, agents]);
}

/** The seats of the room and the names they give. */
export function useSeats(): { cells: Cell[]; legends: ReturnType<typeof legendsOf> } {
  const list = useAgentList();
  const desks = useStore((s) => s.room.layout?.desks);
  const cells = useMemo(() => seat(list, desks), [list, desks]);
  return { cells, legends: useMemo(() => legendsOf(cells), [cells]) };
}

/** Picking a console is usually the first step of typing to it: on a wide page the terminal gets the keyboard. */
function pick(name: string, phone: boolean): void {
  openConsole(name);
  if (phone) return;
  // after the render: another agent has another terminal
  requestAnimationFrame(() => {
    const screen = document.querySelector<HTMLElement>('.term-host');
    screen?.querySelector('textarea')?.focus({ preventScroll: true });
    reveal(screen);
  });
}

/* ---- the matrix ---- */

/** The status light of a console: it takes its colour from the kind (or the tile it sits in). */
export function Led({ kind }: { kind: TileKind }): ReactElement {
  const { on, blink } = ledOf(kind);
  return <span className="led" data-kind={kind} data-on={on} data-blink={blink} aria-hidden="true" />;
}

function Tile({ cell, selected, phone }: { cell: Cell; selected: boolean; phone: boolean }): ReactElement {
  const now = useNow();
  const poll = useStore((s) => s.poll);
  const planOn = useFeature('flight-plan');
  const task = useStore((s) => (planOn && cell.type === 'agent' ? taskOf(s.tasks, cell.agent.name) : null));
  if (cell.type !== 'agent') {
    const open = cell.type === 'open';
    return (
      <button
        type="button"
        className="tile room-tile"
        data-kind="open"
        aria-label={tileLabel(cell, null)}
        onClick={() => openHire(open ? cell.position.id : null)}
      >
        <span className="tile-head">
          <Led kind="open" />
          <span className="tile-legend" title={open ? cell.position.title : undefined}>{open ? cell.position.callSign : 'SPARE'}</span>
        </span>
        <span className="tile-lcd">
          <span className="tile-sub">{open ? cell.position.summary : 'Any agent or command'}</span>
        </span>
        <span className="tile-foot">
          <span className="tile-state">OPEN</span>
        </span>
      </button>
    );
  }
  const { agent, position } = cell;
  const vote = voteOf(poll, agent.name);
  const [first, second] = tileLines(agent, position, task);
  const right = vote ?? (agent.provider === 'custom' ? 'CUSTOM' : agent.held !== null ? `${agent.queued} HELD` : onHold(agent) ? 'ON HOLD' : '');
  return (
    <button
      type="button"
      className="tile room-tile"
      data-kind={tileKind(agent)}
      data-selected={selected || undefined}
      aria-current={selected ? 'true' : undefined}
      aria-label={tileLabel(cell, vote, task)}
      onClick={() => pick(agent.name, phone)}
    >
      <span className="tile-head">
        <Led kind={tileKind(agent)} />
        <span className="tile-legend" title={cell.seated && position !== null ? position.title : undefined}>{cell.seated && position !== null ? position.callSign : agent.name.toUpperCase()}</span>
      </span>
      <span className="tile-lcd" aria-hidden="true">
        <span className="tile-sub">{first}</span>
        <span className="tile-sub">{second}</span>
      </span>
      <span className="tile-foot" aria-hidden="true">
        <span className="tile-state">{stateText(agent, now, !(phone && (vote !== null || agent.state === 'needs_you')))}</span>
        {vote !== null && <span className="tile-state tile-state-vote">· {vote}</span>}
        <StaleMark name={agent.name} />
        {right === '' && subagentChip(agent) !== '' ? (
          <Badge className="tile-right tile-chip" data-tone="amber">
            {subagentChip(agent)}
          </Badge>
        ) : right === '' && (agent.cleanRoom || agent.worktree) ? (
          <Badge className="tile-right tile-chip" data-tone="quiet">
            {agent.cleanRoom ? 'SANDBOX' : 'WORKTREE'}
          </Badge>
        ) : (
          <span className="tile-state tile-right">{right}</span>
        )}
      </span>
    </button>
  );
}

/** Knowledge anchors: how many Mission Log entries anchored to this agent's repository were last found not confirmed. A count; nothing of the entries. */
function StaleMark({ name }: { name: string }): ReactElement | null {
  const stale = useStore((s) => s.knowledge[name] ?? 0);
  return stale > 0 ? <span className="tile-state tile-state-vote">· {stale} STALE</span> : null;
}

export function Operations({ phone }: { phone: boolean }): ReactElement {
  const { cells } = useSeats();
  const selected = useStore((s) => s.selected);
  return (
    <section className="operations module" aria-label="Agents">
      <div className="operations-head">
        <h2 className="label">Agents</h2>
        <span className="hint">{staffedText(cells)}</span>
        {!phone && <EditRoomKey />}
      </div>
      <div className="matrix">
        {cells.map((cell) => (
          <Tile
            key={cell.type === 'agent' ? `a:${cell.agent.name}` : cell.type === 'open' ? `p:${cell.position.id}` : 'spare'}
            cell={cell}
            selected={cell.type === 'agent' && cell.agent.name === selected}
            phone={phone}
          />
        ))}
      </div>
    </section>
  );
}

/* ---- your console: what needs the Director ---- */

/** Why not, for the agent: only a pi agent with its direct line open can be told (`AgentView.linked`). */
function NoGoReason({ agent, value, onChange }: { agent: AgentView; value: string; onChange: (value: string) => void }): ReactElement | null {
  // what was written stays to be seen when the line drops: the server then says it cannot be told
  if (agent.linked !== true && value === '') return null;
  return <Input type="text" className="no-go-reason" aria-label={`Reason for a NO-GO to ${agent.name}`} placeholder="Reason for a NO-GO (optional)" maxLength={ANSWER_REASON_MAX_CHARS} value={value} onChange={(event) => onChange(event.target.value)} />;
}

function GoButtons({ agent, size }: { agent: AgentView; size: 'row' | 'phone' }): ReactElement {
  const { busy, error, run } = useRun();
  const [reason, setReason] = useState('');
  return (
    <>
      {error !== null && (
        <p className="error need-error" role="alert">
          {error}
        </p>
      )}
      <NoGoReason agent={agent} value={reason} onChange={setReason} />
      <div className="go-buttons" data-size={size}>
        <Button type="button" data-kind="danger" data-size="big" aria-disabled={busy || undefined} onClick={() => run(() => api.answer(agent.name, false, agent.needSeq, reason))}>
          NO-GO
        </Button>
        <Button type="button" data-kind="primary" data-size="big" aria-disabled={busy || undefined} onClick={() => run(() => api.answer(agent.name, true, agent.needSeq))}>
          GO
        </Button>
      </div>
    </>
  );
}

/** Redline: resume gives the agent its mail back, stop ends it. */
function RedlineButtons({ agent, size }: { agent: AgentView; size: 'row' | 'phone' }): ReactElement {
  const { busy, error, run } = useRun();
  return (
    <>
      {error !== null && (
        <p className="error need-error" role="alert">
          {error}
        </p>
      )}
      <div className="go-buttons" data-size={size}>
        <Button type="button" data-kind="danger" data-size={size === 'row' ? 'big' : undefined} aria-disabled={busy || undefined} onClick={() => run(() => api.stopAgent(agent.name))}>
          STOP
        </Button>
        <Button type="button" data-kind="primary" data-size={size === 'row' ? 'big' : undefined} aria-disabled={busy || undefined} onClick={() => run(() => api.resume(agent.name))}>
          RESUME
        </Button>
      </div>
    </>
  );
}

export function Need({ agent, legend, phone }: { agent: AgentView; legend: string; phone: boolean }): ReactElement {
  const now = useNow();
  const ask = asksForGo(agent);
  return (
    <section className="flood need" data-tone="amber" aria-label={askTitle(agent, legend)}>
      <span className="led need-led" data-on="true" data-blink="true" aria-hidden="true" />
      <div className="need-text">
        <h3 className="disp need-title">{askTitle(agent, legend)}</h3>
        <p className="need-detail">{askDetail(agent, now)}</p>
      </div>
      {tripped(agent) ? (
        <RedlineButtons agent={agent} size={phone ? 'phone' : 'row'} />
      ) : ask && !phone ? (
        <GoButtons key={agent.needSeq} agent={agent} size="row" />
      ) : (
        <Button type="button" data-kind="primary" data-size={phone ? undefined : 'big'} onClick={() => pick(agent.name, phone)}>
          {phone ? (ask ? 'Answer' : 'Open') : 'Open the terminal'}
        </Button>
      )}
    </section>
  );
}

/** Relief: the boss asks to hire. Every parameter is here, and GO is the only way the agent is hired. */
export function ReliefNeed({ request, legend, onFail }: { request: ReliefRequest; legend: string; onFail(text: string): void }): ReactElement {
  const now = useNow();
  const { busy, run } = useRun();
  const title = reliefTitle(request, legend);
  // the request leaves the list before the hire runs, so this block is gone when a GO fails: the failure is told by the Needs you list, which stays
  const answer = (go: boolean): void => run(() => api.answerRelief(request.id, go).catch((e: unknown) => onFail(reliefFailure(request.name, go, e))));
  return (
    <section className="flood need relief-need" data-tone="amber" aria-label={title}>
      <span className="led need-led" data-on="true" data-blink="true" aria-hidden="true" />
      <div className="need-text">
        <h3 className="disp need-title">{title}</h3>
        <dl className="relief-rows">
          {reliefRows(request, now).map((row) => (
            <div key={row.label} className="relief-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <p className="relief-role-label" id={`relief-role-${request.id}`}>
          {roleLabel(request)}
        </p>
        {/* the whole text, in a box that scrolls: the Director decides on what he can read */}
        <p className="relief-role" role="group" tabIndex={0} aria-labelledby={`relief-role-${request.id}`}>
          {request.role}
        </p>
      </div>
      <div className="go-buttons">
        <Button type="button" data-kind="danger" data-size="big" aria-disabled={busy || undefined} aria-label={`NO-GO: do not hire ${request.name}`} onClick={() => answer(false)}>
          NO-GO
        </Button>
        <Button type="button" data-kind="primary" data-size="big" aria-disabled={busy || undefined} aria-label={`GO: hire ${request.name}`} onClick={() => answer(true)}>
          GO
        </Button>
      </div>
    </section>
  );
}

/** Once for each load of the page: a second look at the room does not take the keyboard again. */
let greeted = false;

/** `label`: the question over the box, in place of its name (Simple). */
export function YourConsole({ label }: { label?: string }): ReactElement {
  const list = useAgentList();
  const boss = list.find((a) => a.boss) ?? null;
  const phone = usePhone();
  const fresh = useStore((s) => list.length === 1 && boss !== null && !briefedBoss(list, s.activity));
  const state = boss?.state;
  // a new room has one thing to do, so the keyboard starts in the box; never on a phone (it would open the keys over the page), and never away from what somebody chose
  useEffect(() => {
    if (greeted || phone || !fresh || document.activeElement !== document.body) return;
    const box = document.querySelector<HTMLElement>('.your-console .brief-input:not(:disabled)');
    if (box === null) return;
    greeted = true;
    box.focus();
  }, [phone, fresh, state]);
  return (
    <section className="your-console" id="brief" aria-label="Brief FLIGHT">
      <Brief boss={boss} label={label} />
    </section>
  );
}

/* ---- the selected console ---- */

/**
 * The row of actions of a console: what only opens something first, flat; then, apart, what changes the console, as keys, the two that end
 * its work last and in red (Stop and Remove ask first). START stands by the name of a stopped console, not in this row.
 * `stop` and `files` false: that key is on the card already (Simple).
 */
function Actions({ agent, onRemove, removeRef, onStop, stopRef, locked, run, stop = true, files = true }: { agent: AgentView; onRemove(): void; removeRef: RefObject<HTMLButtonElement | null>; onStop(): void; stopRef: RefObject<HTMLButtonElement | null>; locked: boolean; run(action: () => Promise<unknown>): void; stop?: boolean; files?: boolean }): ReactElement {
  const mode = consoleMode(agent);
  const hangarOn = useFeature('hangar');
  const recorderOn = useFeature('recorder');
  return (
    <div className="panel-actions">
      <Button type="button" data-kind="plain" aria-disabled={locked || undefined} onClick={() => !locked && openEdit(agent.name)}>
        Edit
      </Button>
      {files && hangarOn && (
        <Button type="button" data-kind="plain" onClick={() => openHangar(agent.name)}>
          Open files
        </Button>
      )}
      {recorderOn && (
        <Button type="button" data-kind="plain" onClick={() => openRecorder(agent.name)}>
          Open git
        </Button>
      )}
      {holdable(agent) && (
        <Button type="button" data-kind="plain" aria-describedby={`hold-${agent.name}`} aria-disabled={locked || undefined} onClick={() => !locked && run(() => api.hold(agent.name))}>
          Hold
        </Button>
      )}
      {mode !== 'stopped' && (
        <Button type="button" data-kind="plain" aria-disabled={locked || undefined} onClick={() => !locked && run(() => api.restart(agent.name))}>
          Restart
        </Button>
      )}
      {stop && mode !== 'stopped' && mode !== 'starting' && (
        <Button type="button" data-kind="plain" data-ends="" ref={stopRef} aria-disabled={locked || undefined} onClick={() => !locked && onStop()}>
          Stop
        </Button>
      )}
      {!agent.boss && (
        <Button type="button" data-kind="plain" data-ends="" ref={removeRef} aria-disabled={locked || undefined} onClick={() => !locked && onRemove()}>
          Remove
        </Button>
      )}
      {holdable(agent) && (
        <p className="hint" id={`hold-${agent.name}`}>
          Hold stops its work now; its messages wait until you resume it.
        </p>
      )}
    </div>
  );
}

/** Starts a stopped agent. */
export function StartKey({ agent, big = false }: { agent: AgentView; big?: boolean }): ReactElement {
  const { busy, error, run } = useRun();
  const locked = busy || agent.transition !== null;
  return (
    <>
      <Button type="button" data-kind="primary" data-size={big ? 'big' : undefined} aria-disabled={locked || undefined} onClick={() => !locked && run(() => api.restart(agent.name))}>
        Start
      </Button>
      {error !== null && (
        <p className="error basis-full" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** Stop asks first, in place: the console ends its session, and mail to it comes back until it starts again. */
function StopConfirm({ agent, legend, onKeep, onStop, busy }: { agent: AgentView; legend: string; onKeep(): void; onStop(): void; busy: boolean }): ReactElement {
  return (
    <section className="flood remove" data-tone="nogo" role="alertdialog" aria-label={`Stop ${legend}`} aria-describedby={`stop-${agent.name}`}>
      <h3 className="disp">STOP {legend}?</h3>
      <p id={`stop-${agent.name}`}>
        {agent.provider === 'custom'
          ? 'The command ends. Start runs it again.'
          : `Its session ends now. Messages to a stopped agent come back to you undelivered; Start ${resumesSession(agent.provider) ? 'picks up its last session' : 'opens a new session'}.`}
      </p>
      <div className="remove-buttons">
        {/* autoFocus: the safe answer has the keyboard. */}
        <Button type="button" data-size="big" autoFocus onClick={onKeep}>
          KEEP {legend} RUNNING
        </Button>
        <Button type="button" data-kind="danger" data-size="big" aria-disabled={busy || undefined} onClick={onStop}>
          STOP
        </Button>
      </div>
    </section>
  );
}

/** The foot under the terminal: what this state of the console asks of the Director. `over`: it stands over the terminal; `start` false: the Start key is by the name. */
export function Foot({ agent, run, locked, over = false, start = true }: { agent: AgentView; run(action: () => Promise<unknown>): void; locked: boolean; over?: boolean; start?: boolean }): ReactElement | null {
  const now = useNow();
  const mode = consoleMode(agent);
  if (mode === 'ask') {
    const { tool, detail } = splitReason(reasonText(agent));
    return (
      <div className="flood foot-ask" data-tone="amber">
        <h3 className="disp">
          <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
          ASKS FOR A GO
        </h3>
        <p className="need-detail">{tool === null ? detail : `${tool} · ${detail}`}</p>
        <GoButtons key={agent.needSeq} agent={agent} size="row" />
      </div>
    );
  }
  if (mode === 'needs') {
    return (
      <div className="flood foot-ask" data-tone="amber">
        <h3 className="disp">
          <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
          {onHold(agent) ? 'ON HOLD' : tripped(agent) ? 'HIT AUTO-STOP' : 'NEEDS YOU'}
        </h3>
        <p className="need-detail">{askDetail(agent, now)}</p>
        {tripped(agent) ? <RedlineButtons agent={agent} size="row" /> : <p className="need-detail">Answer it in the terminal {over ? 'below' : 'above'}.</p>}
      </div>
    );
  }
  if (mode === 'stopped') {
    const detail = stoppedCardDetail(agent.exit);
    return (
      <div className="foot">
        {detail !== null && <p className="foot-exit">{detail}</p>}
        <p className="hint">
          {agent.provider === 'custom'
            ? 'Start runs the command again.'
            : `Messages to a stopped agent come back to you undelivered. Start ${resumesSession(agent.provider) ? 'picks up its last session' : 'opens a new session'}.`}
        </p>
        {start && <StartKey agent={agent} big />}
      </div>
    );
  }
  if (mode === 'starting') {
    return (
      <div className="foot">
        <p className="hint">Messages wait until {agent.name} is idle. If it asks to trust the folder first, answer that in the terminal.</p>
        <Button type="button" data-kind="quiet" aria-disabled={locked || undefined} onClick={() => !locked && run(() => api.stopAgent(agent.name))}>
          Stop
        </Button>
      </div>
    );
  }
  if (mode === 'custom') {
    return (
      <div className="foot">
        <code className="foot-command">{agent.command ?? ''}</code>
        <p className="hint">No hooks and no messages. Lit means it is printing. It does not count in “Agents at once” and is never polled.</p>
      </div>
    );
  }
  return null;
}

function Remove({ agent, legend, onKeep, onRemove, busy }: { agent: AgentView; legend: string; onKeep(): void; onRemove(deleteWorktree: boolean): void; busy: boolean }): ReactElement {
  const [deleteTree, setDeleteTree] = useState(false);
  return (
    <section className="flood remove" data-tone="nogo" role="alertdialog" aria-label={`Remove ${legend}`} aria-describedby={`remove-${agent.name}`}>
      <h3 className="disp">REMOVE {legend}?</h3>
      <p id={`remove-${agent.name}`}>The agent and its session go. Its notes stay on disk until you delete them.</p>
      {agent.worktree && (
        <div className="staff-check">
          <Checkbox id={`remove-tree-${agent.name}`} checked={deleteTree} onChange={(event) => setDeleteTree(event.target.checked)} />
          <label htmlFor={`remove-tree-${agent.name}`}>Also delete its worktree and branch (git keeps them when they hold unsaved or unmerged work)</label>
          {deleteTree && <p className="hint">Files that git ignores (.env, node_modules, build output) are deleted with the worktree.</p>}
        </div>
      )}
      <div className="remove-buttons">
        {/* autoFocus: the safe answer has the keyboard. */}
        <Button type="button" data-size="big" autoFocus onClick={onKeep}>
          KEEP {legend}
        </Button>
        <Button type="button" data-kind="danger" data-size="big" aria-disabled={busy || undefined} onClick={() => onRemove(deleteTree)}>
          REMOVE
        </Button>
      </div>
    </section>
  );
}

/** Clean Room: where the console works (its branch and its worktree) and how the work comes back. Nothing for a console on the host. */
function CleanRoomLine({ agent }: { agent: AgentView }): ReactElement | null {
  const home = useStore((s) => s.info?.home ?? '');
  const place = cleanRoomPlace(agent, home);
  if (place === null) return null;
  return (
    <p className="panel-clean">
      <Badge data-tone="quiet">
        SANDBOX
      </Badge>{' '}
      Branch <code>{place.branch}</code>, worktree <code>{place.worktree}</code>. Commit in the worktree, then merge the branch.
    </p>
  );
}

/** Subagents: the helpers this console has running now, by kind (docs/features/subagents.md). Nothing when there are none. */
function SubagentsLine({ agent }: { agent: AgentView }): ReactElement | null {
  if (subagentChip(agent) === '') return null;
  return (
    <p className="panel-clean">
      <Badge data-tone="amber">
        {subagentChip(agent)}
      </Badge>{' '}
      {subagentTypes(agent)}. {agent.subagents?.started ?? 0} started since it began.
    </p>
  );
}

/** Worktree: where the console works, and what is in it (uncommitted changes, commits not merged). Nothing for a console without one. */
function WorktreeLine({ agent }: { agent: AgentView }): ReactElement | null {
  const home = useStore((s) => s.info?.home ?? '');
  const place = worktreePlace(agent, home);
  const [status, setStatus] = useState<WorktreeStatus | null>(null);
  useEffect(() => {
    if (place === null) return;
    let live = true;
    api.worktreeStatus(agent.name).then((found) => live && setStatus(found), () => live && setStatus(null));
    return () => {
      live = false;
    };
  }, [agent.name, place === null, agent.stateSince]);
  if (place === null) return null;
  const facts = status === null || !status.exists ? 'Not made yet: it is made when the agent starts.' : `${status.dirty ? 'Unsaved changes' : 'Clean'}, ${status.ahead} ${status.ahead === 1 ? 'commit' : 'commits'} ahead${status.merged ? ', merged' : ''}.`;
  return (
    <p className="panel-clean">
      <Badge data-tone="quiet">
        WORKTREE
      </Badge>{' '}
      Branch <code>{place.branch}</code>, worktree <code>{place.worktree}</code>. {facts}
    </p>
  );
}

/** The agent's last answer as text, over its terminal: closed, with its first words in the title. A plain command answers nothing. */
export function AnswerFold({ agent }: { agent: AgentView }): ReactElement | null {
  const [open, setOpen] = useState(false);
  const activity = useStore((s) => s.activity);
  const { said } = useSaid(agent);
  if (agent.provider === 'custom') return null;
  const words = firstWords(answerThread(activity, agent, said).answers.at(-1)?.text ?? '');
  return (
    <details className="panel-fuel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="label">
        Last answer
        {words !== '' && !open && <span className="fold-words">{words}</span>}
      </summary>
      {open && <AnswerPanel agent={agent} compact />}
    </details>
  );
}

/**
 * `simple`: the same console for the Simple room, and for a phone's too. What the agent answered comes first; the terminal waits behind its key, unless
 * something waits in it (needsTerminal), and everything else about the agent waits behind More.
 */
function ConsolePanel({ agent, legend, position, simple = false, phone = false }: { agent: AgentView; legend: string; position: Position | null; simple?: boolean; phone?: boolean }): ReactElement {
  const [terminal, setTerminal] = useState(false);
  const [more, setMore] = useState(false);
  const massOn = useFeature('mass-budget');
  const telemetryOn = useFeature('telemetry');
  const now = useNow();
  const activity = useStore((s) => s.activity);
  const { busy, error, run } = useRun();
  const [confirming, setConfirming] = useState<'remove' | 'stop' | null>(null);
  const removeRef = useRef<HTMLButtonElement | null>(null);
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const mode = consoleMode(agent);
  const flooded = mode === 'ask' || mode === 'needs';
  const locked = busy || agent.transition !== null;
  const details = panelDetails(agent);
  const memory = useMemoryFile(agent, massOn && (!simple || more));
  // over the terminal only while it asks for something: the file is close to its limit
  const memoryNear = memory.view !== null && overText(memory.view) !== null;
  const keep = (): void => {
    (confirming === 'stop' ? stopRef : removeRef).current?.focus();
    setConfirming(null);
  };
  // Simple: a terminal that goes because nothing waits in it any more leaves the keyboard on the key that opens it again
  const forced = needsTerminal(agent);
  const terminalOn = forced || terminal;
  const held = useRef(false);
  const consoleRef = useRef<HTMLElement | null>(null);
  // only for the person who opens it: one that comes by itself does not move the page
  useEffect(() => {
    if (terminal) reveal(consoleRef.current?.querySelector('.simple-terminal'));
  }, [terminal]);
  useEffect(() => {
    if (terminalOn || !held.current) return;
    held.current = false;
    consoleRef.current?.querySelector<HTMLElement>('[data-terminal-key]')?.focus();
  }, [terminalOn]);
  const failed = error !== null && (
    <p className="error panel-error" role="alert">
      {error}
    </p>
  );
  const places = (
    <>
      <CleanRoomLine agent={agent} />
      <WorktreeLine agent={agent} />
      <SubagentsLine agent={agent} />
    </>
  );
  const asks = (
    <>
      {confirming === 'remove' && (
        <Remove
          agent={agent}
          legend={legend}
          busy={busy}
          onKeep={keep}
          onRemove={(deleteWorktree) => {
            run(() => api.remove(agent.name, deleteWorktree));
            setConfirming(null);
          }}
        />
      )}
      {confirming === 'stop' && (
        <StopConfirm
          agent={agent}
          legend={legend}
          busy={busy}
          onKeep={keep}
          onStop={() => {
            run(() => api.stopAgent(agent.name));
            setConfirming(null);
          }}
        />
      )}
    </>
  );
  const rest = (
    <>
      {reportsSpend(agent.provider) && (
        <details className="panel-fuel">
          <summary className="label" title={GLOSS.propellant}>Budget</summary>
          <AgentFuel name={agent.name} />
        </details>
      )}
      {massOn && !memoryNear && hasBudget(agent) && (
        <details className="panel-fuel">
          <summary className="label" title={GLOSS.massBudget}>Memory</summary>
          <MassBudget agent={agent} memory={memory} />
        </details>
      )}
      {telemetryOn && <AgentTelemetry name={agent.name} />}
      <ConsoleTraffic items={activity} name={agent.name} onOpenLoop={() => showTraffic(agent.name)} />
    </>
  );
  // once the agent is done its card has the key to what it made
  const done = simple && panelState(answerThread(activity, agent, null).brief, agent).text === 'finished';
  const actions = (stop: boolean): ReactElement => (
    <Actions agent={agent} stop={stop} files={!done} onRemove={() => setConfirming('remove')} removeRef={removeRef} onStop={() => setConfirming('stop')} stopRef={stopRef} locked={locked} run={run} />
  );
  // a stopped agent that has nothing on its screen has no terminal to show
  const screen = !noScreen(agent);
  if (simple) {
    // what the agent asks and its Start key come before the terminal, so that they are seen without scrolling
    const over = flooded || mode === 'stopped';
    const foot = <Foot agent={agent} run={run} locked={locked} over={over} />;
    return (
      <section ref={consoleRef} className="simple-console module" aria-label="Selected agent" data-mode={mode}>
        <AnswerPanel agent={agent} terminalOpen={terminal} onOpenTerminal={forced ? undefined : () => setTerminal(!terminal)} />
        {failed}
        {terminalOn && (
          <div className="simple-terminal" onFocus={() => (held.current = true)} onBlur={() => (held.current = false)}>
            {over && foot}
            {details.length > 0 && <p className="panel-details">{details.join(' · ')}</p>}
            {screen && (
              <div className="simple-screen">
                <TerminalBar phone={phone} expand={false} />
                <TerminalPane agent={agent} />
              </div>
            )}
            {!over && foot}
            {phone && screen && <PhoneType agent={agent} legend={legend} />}
            <div className="simple-keys">
              {mode !== 'stopped' && mode !== 'starting' && (
                <Button type="button" data-kind="plain" data-ends="" ref={stopRef} aria-disabled={locked || undefined} onClick={() => !locked && setConfirming('stop')}>
                  Stop {legend}
                </Button>
              )}
              {phone && (
                <Button type="button" data-kind="plain" onClick={() => openConsole(agent.name)}>
                  Full screen
                </Button>
              )}
              <Button type="button" data-kind="plain" aria-expanded={more} onClick={() => setMore(!more)}>
                {more ? 'Less' : 'More'}
              </Button>
            </div>
            {asks}
            {more && (
              <div className="simple-rest">
                {actions(false)}
                <span className="panel-sub">{consoleSubtitle(agent, position)}</span>
                <DetailChips agent={agent} />
                {places}
                {massOn && memoryNear && <MassBudget agent={agent} memory={memory} />}
                {rest}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }
  return (
    <aside className="panel module" aria-label="Selected agent" data-mode={mode}>
      <header className="panel-head">
        <div className="panel-id">
          <div className="panel-title">
            <Led kind={tileKind(agent)} />
            <h2 className="panel-legend">{legend}</h2>
            <Badge data-tone={chipTone(agent.state, flooded)}>
              {chipText(agent, now)}
            </Badge>
            {mode === 'stopped' && <StartKey agent={agent} />}
          </div>
          <span className="panel-sub">{consoleSubtitle(agent, position)}</span>
          <DetailChips agent={agent} />
        </div>
        {actions(true)}
      </header>
      {failed}
      {details.length > 0 && <p className="panel-details">{details.join(' · ')}</p>}
      {places}
      {massOn && memoryNear && <MassBudget agent={agent} memory={memory} />}
      {asks}
      {mode === 'stopped' && <Foot agent={agent} run={run} locked={locked} start={false} />}
      <AnswerFold agent={agent} />
      {screen && <TerminalBar />}
      {screen && <TerminalPane agent={agent} />}
      {mode !== 'stopped' && <Foot agent={agent} run={run} locked={locked} />}
      {rest}
    </aside>
  );
}

/** The console of the Simple room: the current agent's. */
export function SimpleConsole({ cell, legend, phone }: { cell: Extract<Cell, { type: 'agent' }>; legend: string; phone: boolean }): ReactElement {
  return <ConsolePanel key={cell.agent.name} agent={cell.agent} legend={legend} position={cell.position} simple phone={phone} />;
}

/** The right column of a wide page: the console that is selected. */
export function SelectedConsole(): ReactElement {
  const selected = useStore((s) => s.selected);
  const { cells, legends } = useSeats();
  const cell = cells.find((c) => c.type === 'agent' && c.agent.name === selected);
  if (cell === undefined || cell.type !== 'agent') {
    return (
      <aside className="panel module panel-empty" aria-label="Selected agent">
        <TerminalPane agent={null} />
        <p className="hint">Pick an agent to open its console{cells.length - 1 < MAX_AGENTS ? ' or hire a new one' : ''}.</p>
      </aside>
    );
  }
  return <ConsolePanel key={cell.agent.name} agent={cell.agent} legend={legendOf(legends, cell.agent.name)} position={cell.position} />;
}

/* ---- phone: one console, full screen ---- */

const KEYS: ReadonlyArray<{ label: string; name: string | null; data: string; look?: 'danger' | 'primary' }> = [
  { label: 'esc', name: null, data: '\x1b' },
  { label: 'tab', name: null, data: '\t' },
  { label: '↑', name: 'Up', data: '\x1b[A' },
  { label: '↓', name: 'Down', data: '\x1b[B' },
  { label: '^C', name: 'Control C', data: '\x03', look: 'danger' },
  { label: 'Enter', name: null, data: '\r', look: 'primary' },
];

/** What a phone's keyboard lacks for a terminal: the keys, and a field that sends what is typed as it stands. */
function PhoneType({ agent, legend }: { agent: AgentView; legend: string }): ReactElement {
  const [text, setText] = useState('');
  const live = agent.state !== 'stopped';
  const type = (event: FormEvent): void => {
    event.preventDefault();
    if (text === '' || !live) return;
    api.input(agent.name, text);
    setText('');
  };
  return (
    <>
      <div className="phone-keys" role="group" aria-label="Terminal keys">
        {KEYS.map((key) => (
          <Button
            key={key.label}
            type="button"
            className="phone-key"
            data-kind={key.look}
            aria-label={key.name ?? undefined}
            disabled={!live}
            onClick={() => api.input(agent.name, key.data)}
          >
            {key.label}
          </Button>
        ))}
      </div>
      <form className="phone-type" onSubmit={type}>
        <label className="sr-only" htmlFor="phone-type">
          Type into the terminal of {legend}
        </label>
        <Input id="phone-type" type="text" value={text} placeholder={`Text for ${legend}'s terminal`} aria-describedby="phone-type-hint" disabled={!live} autoComplete="off" autoCapitalize="off" onChange={(e) => setText(e.target.value)} />
        <Button type="submit" data-kind="quiet" disabled={!live}>
          Insert
        </Button>
        <p className="hint" id="phone-type-hint">
          Insert puts it in the terminal. Enter sends it.
        </p>
      </form>
    </>
  );
}

function PhoneGo({ agent, legend, onTerminal }: { agent: AgentView; legend: string; onTerminal(): void }): ReactElement {
  const now = useNow();
  const { tool, detail } = splitReason(reasonText(agent));
  const { busy, error, run } = useRun();
  const [reason, setReason] = useState('');
  return (
    <div className="phone-go">
      <header className="phone-go-head">
        <BackToRoom className="phone-back" onClick={closeConsole} />
        <span className="label">{`Waiting ${sinceText(now - agent.stateSince)}`}</span>
      </header>
      <section className="phone-go-card module" aria-label={`${legend} asks for a go`}>
        <p className="phone-go-call">
          <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
          <span className="legend">{legend}</span>
        </p>
        <h1 className="disp phone-go-title">Asks for a go</h1>
        <div className="phone-go-what lcd">
          {tool !== null && <span className="phone-go-tool">{tool}</span>}
          <span className="phone-go-detail">{detail}</span>
          <span className="phone-go-dir">in {agent.dir}</span>
        </div>
        {agent.queued > 0 && (
          <p className="phone-go-held">
            {agent.queued} {agent.queued === 1 ? 'message' : 'messages'} for {legend} {agent.queued === 1 ? 'is' : 'are'} held until you answer.
          </p>
        )}
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <NoGoReason agent={agent} value={reason} onChange={setReason} />
      <div className="phone-go-buttons">
        <Button type="button" className="phone-go-no" data-kind="danger" data-size="big" aria-disabled={busy || undefined} onClick={() => run(() => api.answer(agent.name, false, agent.needSeq, reason))}>
          <span className="led" aria-hidden="true" />
          NO-GO
        </Button>
        <Button type="button" className="phone-go-yes" data-kind="primary" data-size="big" aria-disabled={busy || undefined} onClick={() => run(() => api.answer(agent.name, true, agent.needSeq))}>
          <span className="led" aria-hidden="true" />
          GO
        </Button>
      </div>
      <button type="button" className="link phone-go-link" onClick={onTerminal}>
        Open the terminal
      </button>
    </div>
  );
}

function PhoneConsole({ agent, legend, position }: { agent: AgentView; legend: string; position: Position | null }): ReactElement {
  const massOn = useFeature('mass-budget');
  const telemetryOn = useFeature('telemetry');
  const now = useNow();
  const activity = useStore((s) => s.activity);
  const { busy, error, run } = useRun();
  const [terminalFor, setTerminalFor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [confirming, setConfirming] = useState<'remove' | 'stop' | null>(null);
  const removeRef = useRef<HTMLButtonElement | null>(null);
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const promptKey = `${agent.name}:${agent.stateSince}`;
  const locked = busy || agent.transition !== null;
  const memory = useMemoryFile(agent, massOn && more);
  const stopped = consoleMode(agent) === 'stopped';

  if (asksForGo(agent) && terminalFor !== promptKey) return <PhoneGo key={promptKey} agent={agent} legend={legend} onTerminal={() => setTerminalFor(promptKey)} />;

  return (
    <div className="phone-console" data-mode={consoleMode(agent)}>
      <header className="phone-head">
        <BackToRoom className="phone-back" onClick={closeConsole} />
        <Led kind={tileKind(agent)} />
        <h1 className="phone-legend">{legend}</h1>
        <Badge data-tone={chipTone(agent.state, false)}>
          {chipText(agent, now)}
        </Badge>
      </header>
      <CleanRoomLine agent={agent} />
      <WorktreeLine agent={agent} />
      <SubagentsLine agent={agent} />
      <DetailChips agent={agent} />
      <div className="phone-sub">
        <span className="panel-sub">{consoleSubtitle(agent, position)}</span>
        <Button type="button" data-kind="plain" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Less' : 'More'}
        </Button>
      </div>
      {more && <Actions agent={agent} onRemove={() => setConfirming('remove')} removeRef={removeRef} onStop={() => setConfirming('stop')} stopRef={stopRef} locked={locked} run={run} />}
      {more && massOn && <MassBudget agent={agent} memory={memory} />}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming === 'remove' && (
        <Remove
          agent={agent}
          legend={legend}
          busy={busy}
          onKeep={() => {
            setConfirming(null);
            removeRef.current?.focus();
          }}
          onRemove={(deleteWorktree) => {
            run(() => api.remove(agent.name, deleteWorktree).then(closeConsole));
            setConfirming(null);
          }}
        />
      )}
      {confirming === 'stop' && (
        <StopConfirm
          agent={agent}
          legend={legend}
          busy={busy}
          onKeep={() => {
            setConfirming(null);
            stopRef.current?.focus();
          }}
          onStop={() => {
            run(() => api.stopAgent(agent.name));
            setConfirming(null);
          }}
        />
      )}
      {stopped && <Foot agent={agent} run={run} locked={locked} />}
      <AnswerFold agent={agent} />
      {!noScreen(agent) && <TerminalPane agent={agent} />}
      {!stopped && <Foot agent={agent} run={run} locked={locked} />}
      {/* folded, so that the terminal has the height */}
      <details className="panel-fuel phone-traffic">
        <summary className="label">{telemetryOn ? 'Messages and tool calls' : 'Messages'}</summary>
        {telemetryOn && <AgentTelemetry name={agent.name} />}
        <ConsoleTraffic items={activity} name={agent.name} onOpenLoop={() => showTraffic(agent.name)} />
      </details>
      {!noScreen(agent) && <PhoneType agent={agent} legend={legend} />}
    </div>
  );
}

/** The phone's open console, full screen; null when none is open (or the one that was open is gone). */
export function PhoneConsoleScreen(): ReactElement | null {
  const selected = useStore((s) => s.selected);
  const { cells, legends } = useSeats();
  const cell = cells.find((c) => c.type === 'agent' && c.agent.name === selected);
  useEffect(() => {
    if (cell === undefined) closeConsole();
  }, [cell]);
  if (cell === undefined || cell.type !== 'agent') return null;
  return <PhoneConsole key={cell.agent.name} agent={cell.agent} legend={legendOf(legends, cell.agent.name)} position={cell.position} />;
}

/* ---- the agents, hired first (the room view of docs/ui-semantic.md) ---- */

/** The seats nobody holds: one row of jobs (and a way to staff one), or on a phone one key. */
function OpenSeats({ cells, phone }: { cells: Cell[]; phone: boolean }): ReactElement {
  const shown = phone ? [] : cells.slice(0, 6);
  return (
    <div className="lay-open-seats" role="group" aria-label="Open positions">
      <span className="hint">{cells.length} open {cells.length === 1 ? 'position' : 'positions'}</span>
      {shown.map((cell) => (cell.type === 'open' ? (
        <Button key={cell.position.id} type="button" className="lay-seat" data-kind="quiet" aria-label={`Hire an agent: ${cell.position.job} (${cell.position.callSign}, ${cell.position.title})`} title={`${cell.position.callSign}, ${cell.position.title}`} onClick={() => openHire(cell.position.id)}>
          {cell.position.job}
        </Button>
      ) : null))}
      {!phone && cells.length > shown.length && <span className="hint">+{cells.length - shown.length} more</span>}
      <Button type="button" data-kind="quiet" onClick={() => openHire()}>
        Hire…
      </Button>
    </div>
  );
}

/** AGENTS: the hired ones come first and big; an open position is a job in a row, unless Layout asks for a tile each. */
export function Consoles({ phone }: { phone: boolean }): ReactElement {
  const { cells } = useSeats();
  const selected = useStore((s) => s.selected);
  const seats = useRoomPrefs((s) => s.seats);
  const staffed = cells.filter((c) => c.type === 'agent');
  const open = cells.filter((c) => c.type === 'open');
  const tiles = seats === 'tiles' ? cells : staffed;
  return (
    <section className="operations module lay-ops" aria-label="Agents">
      <div className="lay-ops-head">
        <h2 className="label">Agents</h2>
        <span className="hint">{phone ? `${staffed.length} hired` : staffedText(cells)}</span>
        <span className="grow" />
        <Button type="button" data-kind="primary" aria-label="Hire agent" onClick={() => openHire()}>
          {phone ? '+ Hire' : '+ Hire agent'}
        </Button>
        <LayoutPop phone={phone} />
      </div>
      <div className="matrix lay-matrix">
        {tiles.map((cell) => (
          <Tile key={cell.type === 'agent' ? `a:${cell.agent.name}` : cell.type === 'open' ? `p:${cell.position.id}` : 'spare'} cell={cell} selected={cell.type === 'agent' && cell.agent.name === selected} phone={phone} />
        ))}
      </div>
      {seats === 'row' && open.length > 0 && <OpenSeats cells={open} phone={phone} />}
    </section>
  );
}

/** The consoles as a narrow column of names, while one console has the room. */
export function ConsoleRail(): ReactElement {
  const { cells, legends } = useSeats();
  const selected = useStore((s) => s.selected);
  return (
    <nav className="lay-rail module" aria-label="Agents">
      <span className="label">Agents</span>
      {cells.map((cell) =>
        cell.type === 'agent' ? (
          <Button key={cell.agent.name} type="button" className="lay-rail-key" data-kind={cell.agent.name === selected ? 'primary' : 'quiet'} aria-current={cell.agent.name === selected ? 'true' : undefined} onClick={() => openConsole(cell.agent.name)}>
            <Led kind={tileKind(cell.agent)} />
            {legendOf(legends, cell.agent.name)}
          </Button>
        ) : null,
      )}
    </nav>
  );
}
