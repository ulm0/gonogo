/**
 * COMMS, above the tabs: everything that waits on the Director, each with its answer on the spot: a console that asks for a go or a permission, a hire request, a handoff FLIGHT asks to send, and a message that asks something
 * (GO or NO-GO keys for a go/no-go, a reply box for a question). An answered one leaves the list. Nothing is moved: the same requests are still in the room, answered by the same keys.
 */
import { useId, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { AgentView, DownlinkMessage, HandoffAsk, ReliefRequest } from '../shared/protocol.js';
import { Reply } from './Activity.js';
import * as api from './api.js';
import { HandoffNeed } from './HandoffAsks.js';
import { useHandoffAsks } from './linksData.js';
import { replyRequest, subjectOf, legendOf as nameOf } from './loop.js';
import { asksOf, needsCount, needsTitle, wantsGoNoGo } from './needsModel.js';
import { needingYou } from './room.js';
import { Need, ReliefNeed, useAgentList, usePhone, useSeats } from './RoomView.js';
import { useStore } from './store.js';
import { legendOf } from './wall.js';
import { useRun } from './WallView.js';
import { Button } from '@/ui/button.js';

function Ask({ item, agents }: { item: DownlinkMessage; agents: Readonly<Record<string, AgentView>> }): ReactElement {
  const id = useId();
  const { busy, error, run } = useRun();
  const title = subjectOf(item);
  const done = async (): Promise<void> => void (await api.markRead([item.id]));
  const answer = (word: 'GO' | 'NO-GO'): void =>
    run(async () => {
      await api.sendMessage(replyRequest(item, word));
      await done();
    });
  return (
    <section className="flood need needs-ask" data-tone="amber" aria-labelledby={`${id}-t`}>
      <span className="led need-led" data-on="true" data-blink="true" aria-hidden="true" />
      <div className="need-text">
        <h3 className="disp need-title" id={`${id}-t`}>
          {nameOf(item.from, agents)}: {title}
        </h3>
        <p className="self-stretch text-[13.5px] leading-[1.55] whitespace-pre-wrap [overflow-wrap:anywhere] max-h-[10em] overflow-auto whitespace-pre-wrap">
          {item.body}
          {item.truncated ? ' …(cut)' : ''}
        </p>
        {wantsGoNoGo(item) ? (
          <div className="go-buttons">
            <Button type="button" data-kind="danger" data-size="big" aria-disabled={busy || undefined} aria-label={`NO-GO: ${title}`} onClick={() => answer('NO-GO')}>
              NO-GO
            </Button>
            <Button type="button" data-kind="primary" data-size="big" aria-disabled={busy || undefined} aria-label={`GO: ${title}`} onClick={() => answer('GO')}>
              GO
            </Button>
          </div>
        ) : (
          <Reply item={item} agents={agents} onSent={() => void done()} />
        )}
        <Button type="button" data-kind="quiet" aria-label={`Mark handled: ${title}`} aria-disabled={busy || undefined} onClick={() => run(done)}>
          Mark handled
        </Button>
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

/** What waits on the Director, from the same state the room and COMMS draw: one place for the list and for the count of the Comms key. */
export function useNeeds(): { consoles: AgentView[]; asks: DownlinkMessage[]; relief: ReliefRequest[]; handoffs: HandoffAsk[]; n: number } {
  const items = useStore((s) => s.downlink.items);
  const relief = useStore((s) => s.relief);
  const handoffs = useHandoffAsks();
  const consoles = needingYou(useAgentList());
  const asks = useMemo(() => asksOf(items), [items]);
  return { consoles, asks, relief, handoffs, n: needsCount(consoles.length, asks.length, relief.length, handoffs.length) };
}

/** `room`: drawn in the room, under the Brief box, with no gutter of its own (the room has one). `except`: the agent whose own card on the page already asks (Simple). */
export function NeedsYou({ room = false, except }: { room?: boolean; except?: string }): ReactElement | null {
  const agents = useStore((s) => s.agents);
  const { legends } = useSeats();
  const phone = usePhone();
  const { consoles: all, asks, relief, handoffs } = useNeeds();
  const consoles = all.filter((a) => a.name !== except);
  const n = needsCount(consoles.length, asks.length, relief.length, handoffs.length);
  const [failed, setFailed] = useState<string | null>(null);
  if (n === 0 && failed === null) return null;
  return (
    <section className="needs-you flex flex-col gap-2 px-6 pt-3 data-[room]:p-0 max-[760px]:[&:not([data-room])]:px-3 max-[760px]:[&:not([data-room])]:pt-2" data-room={room || undefined} aria-label={needsTitle(n)}>
      <h2 className="label m-0 max-[760px]:[[data-room]>&]:px-3">{needsTitle(n)}</h2>
      {failed !== null && (
        <section className="flood need" data-tone="nogo" role="alert">
          <p className="need-text relief-failed">{failed}</p>
          <Button type="button" data-size="big" onClick={() => setFailed(null)}>
            DISMISS
          </Button>
        </section>
      )}
      {consoles.map((agent) => (
        <Need key={agent.name} agent={agent} legend={legendOf(legends, agent.name)} phone={phone} />
      ))}
      {relief.map((request) => (
        <ReliefNeed key={request.id} request={request} legend={legendOf(legends, request.by)} onFail={setFailed} />
      ))}
      {handoffs.map((ask) => (
        <HandoffNeed key={ask.id} ask={ask} legend="FLIGHT" />
      ))}
      {asks.map((item) => (
        <Ask key={item.id} item={item} agents={agents} />
      ))}
    </section>
  );
}
