/**
 * MESSAGES: one door for what is said in the room (docs/comms-analysis.md), with one title and two tabs. Inbox is the Downlink of the
 * server (what needs the Director, read and archived kept on the server, the badge). All messages is the Loop (every message, with an
 * agent filter); its Threads toggle shows the same messages as conversations. The two lists are not merged underneath: an event of the
 * server is only in Inbox. What was open last is remembered in this browser.
 */
import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { Loop } from './Activity.js';
import { BackToRoom } from './BackToRoom.js';
import { Downlink } from './Downlink.js';
import { NeedsYou } from './NeedsYou.js';
import { COMMS_NAMES, unreadText } from './inbox.js';
import { useAgentList } from './RoomView.js';
import { VIEW_NAMES } from './shell.js';
import { chooseCommsTab, openConsole, setCommsAgent, useStore } from './store.js';
import type { CommsTab } from './store.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

const TABS = ['inbox', 'traffic'] as const;
const HINTS: Record<CommsTab, string> = {
  inbox: 'Messages to you and what the server noticed.',
  traffic: 'What you send the agents, what they send each other, and what they send you. An answer to a brief is not a message: read it in the room, at the agent.',
  threads: 'The same messages as conversations. An answer to a brief is not a message: read it in the room, at the agent.',
};

export function Comms(): ReactElement {
  const id = useId();
  const tab = useStore((s) => s.commsTab);
  const agent = useStore((s) => s.commsAgent);
  const unread = useStore((s) => s.downlink.unread);
  const activity = useStore((s) => s.activity);
  const agents = useStore((s) => s.agents);
  const list = useAgentList();
  const heading = useRef<HTMLHeadingElement | null>(null);
  const selected = tab === 'inbox' ? 'inbox' : 'traffic';
  // coming back to All messages finds Threads as it was left
  const all = useRef<CommsTab>('traffic');
  useEffect(() => {
    if (tab !== 'inbox') all.current = tab;
  }, [tab]);
  // The page replaces the room: the keyboard starts at its title, not on a button that is gone.
  useEffect(() => heading.current?.focus(), []);
  const choose = (next: (typeof TABS)[number]): void => {
    if (next !== selected) chooseCommsTab(next === 'inbox' ? 'inbox' : all.current);
  };
  const move = (event: KeyboardEvent): void => {
    const next = event.key === 'Home' ? 'inbox' : event.key === 'End' ? 'traffic' : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (selected === 'inbox' ? 'traffic' : 'inbox') : null;
    if (next === null) return;
    event.preventDefault();
    choose(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <div className="comms flex flex-[1_0_auto] flex-col">
      <NeedsYou />
      <header className="flex flex-col gap-1.5 px-6 pt-4 max-[699px]:px-3 max-[699px]:pt-2.5">
        <div className="loop-head">
          <h1 ref={heading} tabIndex={-1} className="disp loop-title dl-heading">
            {VIEW_NAMES.comms}
          </h1>
          <div className="tabs max-[760px]:order-3" role="tablist" aria-label={VIEW_NAMES.comms} onKeyDown={move}>
            {TABS.map((t) => (
              <Button
                key={t}
                id={`${id}-${t}`}
                type="button"
                role="tab"
                className="tab"
                data-kind={selected === t ? 'primary' : 'quiet'}
                aria-label={t === 'inbox' && unread > 0 ? `${COMMS_NAMES.inbox}, ${unreadText(unread)}` : undefined}
                aria-selected={selected === t}
                aria-controls={`${id}-panel`}
                tabIndex={selected === t ? 0 : -1}
                onClick={() => choose(t)}
              >
                {COMMS_NAMES[t]}
                {t === 'inbox' && unread > 0 && (
                  <Badge data-tone="amber" aria-hidden="true">
                    {unread}
                  </Badge>
                )}
              </Button>
            ))}
          </div>
          <BackToRoom />
        </div>
        <p className="hint px-0.5">{HINTS[tab]}</p>
      </header>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${selected}`} className="flex flex-[1_0_auto] flex-col">
        {tab === 'inbox' ? (
          <Downlink heading={heading} />
        ) : (
          <Loop items={activity} agents={agents} boss={list.find((a) => a.boss) ?? null} onSelect={openConsole} agent={agent} onAgent={setCommsAgent} threads={tab === 'threads'} onThreads={(on) => chooseCommsTab(on ? 'threads' : 'traffic')} />
        )}
      </div>
    </div>
  );
}
