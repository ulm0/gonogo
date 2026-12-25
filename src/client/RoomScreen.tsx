/** The room view: the status strip, then the Brief box, the consoles and the selected console's terminal; or, expanded, the terminal with a rail of names. Simple has a room of its own (SimpleRoom.tsx). */
import type { ReactElement } from 'react';
import { Commissioning } from './Rules.js';
import { TerminalBar } from './TerminalBar.js';
import { TerminalPane } from './TerminalPane.js';
import { openConsole, useSimple, useStore } from './store.js';
import './layout.css';
import { NeedsYou } from './NeedsYou.js';
import { noScreen } from './room.js';
import { AnswerFold, Consoles, ConsoleRail, SelectedConsole, StartKey, YourConsole } from './RoomView.js';
import { SimpleRoom } from './SimpleRoom.js';
import { StatusStrip } from './StatusStrip.js';
import { useRoomPrefs } from './roomPrefs.js';
import { Button } from '@/ui/button.js';

/** A phone's room: the selected console's terminal under the list (the first console when none is picked), with the same toolbar and Select. */
function PhoneTerminal(): ReactElement | null {
  const selected = useStore((s) => s.selected);
  const agents = useStore((s) => s.agents);
  const order = useStore((s) => s.order);
  const name = selected !== null && Object.hasOwn(agents, selected) ? selected : (order.find((n) => Object.hasOwn(agents, n)) ?? null);
  const full = useRoomPrefs((s) => s.expanded);
  if (name === null) return null;
  return (
    <section className="module lay-phone-term" aria-label={`Terminal of ${name}`} data-full={full || undefined}>
      <div className="lay-ops-head">
        <h2 className="label">{name.toUpperCase()}</h2>
        <span className="grow" />
        {agents[name].state === 'stopped' && <StartKey agent={agents[name]} />}
        <Button type="button" data-kind="quiet" onClick={() => openConsole(name)}>
          Open console
        </Button>
      </div>
      <AnswerFold key={name} agent={agents[name]} />
      {noScreen(agents[name]) ? (
        <p className="hint">{name.toUpperCase()} is stopped, and its terminal is empty.</p>
      ) : (
        <>
          <TerminalBar phone />
          <TerminalPane agent={agents[name]} />
        </>
      )}
    </section>
  );
}

export function RoomScreen({ phone }: { phone: boolean }): ReactElement {
  const expanded = useRoomPrefs((s) => s.expanded);
  const simple = useSimple();
  if (simple) return <SimpleRoom phone={phone} />;
  if (phone) {
    return (
      <main className="room room-phone lay-room" data-phone="true">
        <StatusStrip phone />
        <NeedsYou room />
        <YourConsole />
        <Commissioning />
        <Consoles phone />
        <PhoneTerminal />
      </main>
    );
  }
  return (
    <>
      <StatusStrip phone={false} />
      <main className="room lay-room" data-expanded={expanded || undefined}>
        {expanded ? (
          <ConsoleRail />
        ) : (
          <div className="room-main">
            {/* the room's first verb first: briefing FLIGHT is above the fold, over the checklist and the consoles */}
            <YourConsole />
            <Commissioning />
            <Consoles phone={false} />
            <NeedsYou room />
          </div>
        )}
        <SelectedConsole />
      </main>
    </>
  );
}
