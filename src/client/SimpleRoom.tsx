/**
 * The Simple room, the first screen of a new install: one column with the question, where it builds, what it may spend, what needs you,
 * what the current agent answered, the other agents, and the way to the full room. There is one current agent (`selected`): the box writes to it, the card
 * shows it and its row is marked. It only leaves things out of the page: every feature and every agent tool stays.
 */
import { useId, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { MONEY_HINT, parseMoney } from '../shared/fuel.js';
import * as api from './api.js';
import { LayoutPop } from './LayoutPop.js';
import { NeedsYou } from './NeedsYou.js';
import { Pop } from './Pop.js';
import { ProjectFolderBlock } from './ProjectFolder.js';
import { stateText, tileKind, tileLabel, tileLines, taskOf, voteOf } from './room.js';
import type { Cell } from './room.js';
import { Led, SimpleConsole, useSeats, YourConsole } from './RoomView.js';
import { Commissioning } from './Rules.js';
import { showCard, spendingText } from './simple.js';
import { StatusStrip } from './StatusStrip.js';
import { openHire, selectAgent, useFeature, useNow, useStore } from './store.js';
import { legendOf, withBudget } from './wall.js';
import { useRun } from './WallView.js';
import './simple.css';
import { Button } from '@/ui/button.js';
import { Input } from '@/ui/input.js';

type AgentCell = Extract<Cell, { type: 'agent' }>;

/** The dollars a day the room may spend. The other limits (tokens, other windows, one agent) are in Settings. */
function LimitForm({ close }: { close(): void }): ReactElement {
  const id = useId();
  const budget = useStore((s) => s.propellant.cost.room.budget);
  const [text, setText] = useState(budget.day === undefined ? '' : String(budget.day));
  const [invalid, setInvalid] = useState(false);
  const { busy, error, run } = useRun();
  const save = (usd: number | null): void =>
    run(async () => {
      await api.setPropellant({ budget: { room: withBudget(budget, 'day', usd) } });
      close();
    });
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const usd = parseMoney(text);
    setInvalid(usd === null);
    if (usd !== null) save(usd);
  };
  return (
    <form className="simple-limit" noValidate onSubmit={submit}>
      <label htmlFor={`${id}-usd`}>Dollars a day</label>
      <div className="simple-limit-row">
        <Input id={`${id}-usd`} type="text" inputMode="decimal" autoComplete="off" autoFocus value={text} aria-invalid={invalid || undefined} aria-describedby={`${id}-hint${invalid ? ` ${id}-bad` : ''}`} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" data-kind="primary" aria-disabled={busy || undefined}>
          Set limit
        </Button>
      </div>
      {invalid && (
        <p className="error" id={`${id}-bad`} role="alert">
          {MONEY_HINT}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint" id={`${id}-hint`}>
        At the limit gonogo stops the agents. The amount is an estimate at list prices, not a bill.
      </p>
      {budget.day !== undefined && (
        <Button type="button" data-kind="plain" aria-disabled={busy || undefined} onClick={() => save(null)}>
          Remove the daily limit
        </Button>
      )}
    </form>
  );
}

/** Where FLIGHT builds and what the room may spend, each with the key that changes it. */
function Facts({ boss }: { boss: AgentCell | undefined }): ReactElement | null {
  const spending = useStore((s) => spendingText(s.propellant.cost.room.budget, s.propellant.room.limits));
  // the project folder is another one than FLIGHT runs in: it was changed and FLIGHT was not restarted
  const next = useStore((s) => s.info?.cwd ?? null);
  if (boss === undefined) return null;
  const unlimited = spending === 'no limit';
  return (
    <div className="simple-facts">
      <div className="simple-fact">
        <span className="simple-fact-text">
          Builds in{' '}
          {/* a long path loses its start, not its end: the last folder is the one you know */}
          <code className="simple-dir" title={boss.agent.dir}>
            <bdi>{boss.agent.dir}</bdi>
          </code>
        </span>
        <Pop label="Change" name="Change the folder FLIGHT works in" dialog="Project folder" kind="plain">
          {(close) => (
            <div className="lay-block">
              <ProjectFolderBlock onDone={close} />
            </div>
          )}
        </Pop>
      </div>
      {next !== null && next !== boss.agent.dir && (
        <div className="simple-fact simple-fact-text" role="status">
          Waits for a restart of FLIGHT:{' '}
          <code className="simple-dir" title={next}>
            <bdi>{next}</bdi>
          </code>
        </div>
      )}
      <div className="simple-fact">
        <span className="simple-fact-text">{`Spending: ${spending}`}</span>
        <Pop label={unlimited ? 'Set a limit' : 'Change'} name={unlimited ? 'Set a limit on spending' : 'Change the limit on spending'} dialog="Limit on spending" kind="plain">
          {(close) => <LimitForm close={close} />}
        </Pop>
      </div>
    </div>
  );
}

function AgentRow({ cell, legend, current, phone }: { cell: AgentCell; legend: string; current: boolean; phone: boolean }): ReactElement {
  const now = useNow();
  const { agent, position } = cell;
  const vote = useStore((s) => voteOf(s.poll, agent.name));
  const planOn = useFeature('flight-plan');
  const task = useStore((s) => (planOn ? taskOf(s.tasks, agent.name) : null));
  return (
    <li>
      <button type="button" className="simple-agent" data-kind={tileKind(agent)} aria-current={current ? 'true' : undefined} aria-label={tileLabel(cell, vote, task)} onClick={() => (selectAgent(agent.name), showCard())}>
        <Led kind={tileKind(agent)} />
        <span className="legend">{legend}</span>
        <span className="simple-agent-does">{tileLines(agent, position, task)[0]}</span>
        <span className="simple-agent-state">{stateText(agent, now, !phone)}</span>
      </button>
    </li>
  );
}

/** The hired agents, once FLIGHT is not alone: a press makes that one the current agent. */
function Agents({ cells, shown, legends, phone }: { cells: AgentCell[]; shown: string | null; legends: ReturnType<typeof useSeats>['legends']; phone: boolean }): ReactElement {
  return (
    <section className="simple-agents" aria-label="Agents">
      <div className="lay-ops-head">
        <h2 className="label">AGENTS</h2>
        <span className="grow" />
        <Button type="button" data-kind="quiet" onClick={() => openHire()}>
          + Hire agent
        </Button>
        <LayoutPop phone={phone} />
      </div>
      <ul className="module">
        {cells.map((cell) => (
          <AgentRow key={cell.agent.name} cell={cell} legend={legendOf(legends, cell.agent.name)} current={cell.agent.name === shown} phone={phone} />
        ))}
      </ul>
    </section>
  );
}

/** The way out, for everybody: the choice is the room's. */
function FullKey(): ReactElement {
  const { busy, error, run } = useRun();
  return (
    <div className="simple-out">
      <Button type="button" data-kind="quiet" aria-disabled={busy || undefined} onClick={() => run(() => api.setPageMode('full').then(() => scrollTo(0, 0)))}>
        Show the full room
      </Button>
      <p className="hint">Every panel, for everyone in this room. The Simple view key there brings this one back.</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function SimpleRoom({ phone }: { phone: boolean }): ReactElement {
  const { cells, legends } = useSeats();
  const selected = useStore((s) => s.selected);
  const hired = cells.filter((c): c is AgentCell => c.type === 'agent');
  const boss = hired.find((c) => c.agent.boss);
  const shown = hired.find((c) => c.agent.name === selected) ?? boss ?? hired[0];
  return (
    <main className="simple">
      <StatusStrip phone={phone} />
      <div className="simple-ask">
        <YourConsole label="What do you want built?" />
        <Facts boss={boss} />
      </div>
      <NeedsYou room except={shown?.agent.name} />
      {shown !== undefined && <SimpleConsole cell={shown} legend={legendOf(legends, shown.agent.name)} phone={phone} />}
      {hired.length > 1 && <Agents cells={hired} shown={shown?.agent.name ?? null} legends={legends} phone={phone} />}
      <Commissioning simple />
      <FullKey />
    </main>
  );
}
