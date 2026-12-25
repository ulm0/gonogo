/**
 * MESSAGES: one door for what is said in the room (docs/comms-analysis.md). Three tabs over the three views that were separate, each as it was:
 * Inbox is the Downlink of the server (what needs the Director, read and archived kept on the server, the badge), All messages is the Loop (every message, with
 * an agent filter) and Threads is Party Line. Nothing is merged underneath. The tab is remembered in this browser.
 */
import { lazy, Suspense, useId } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { Loop } from './Activity.js';
import { Downlink } from './Downlink.js';
import { NeedsYou } from './NeedsYou.js';
import { COMMS_NAMES, unreadText } from './inbox.js';
import { useAgentList } from './RoomView.js';
import { VIEW_NAMES } from './shell.js';
import { chooseCommsTab, COMMS_TABS, openConsole, setCommsAgent, showRoom, useStore } from './store.js';
import type { CommsTab } from './store.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

// THREADS is the shadcn pilot: its libraries (Radix, Nexus UI, motion) load with the tab, not with the first screen
const PartyLine = lazy(() => import('./PartyLine.js').then((m) => ({ default: m.PartyLine })));

export const COMMS_TAB_TEXT: Record<CommsTab, { label: string; hint: string }> = {
  inbox: { label: COMMS_NAMES.inbox, hint: 'Messages to you and what the server noticed.' },
  traffic: { label: COMMS_NAMES.traffic, hint: 'Everything the agents send each other and you.' },
  threads: { label: COMMS_NAMES.threads, hint: 'The same messages as conversations.' },
};

export function Comms(): ReactElement {
  const id = useId();
  const tab = useStore((s) => s.commsTab);
  const agent = useStore((s) => s.commsAgent);
  const unread = useStore((s) => s.downlink.unread);
  const activity = useStore((s) => s.activity);
  const agents = useStore((s) => s.agents);
  const list = useAgentList();
  const move = (event: KeyboardEvent): void => {
    const last = COMMS_TABS.length - 1;
    const at = COMMS_TABS.indexOf(tab);
    const to = event.key === 'ArrowRight' ? (at + 1) % COMMS_TABS.length : event.key === 'ArrowLeft' ? (at + last) % COMMS_TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (to === null) return;
    event.preventDefault();
    const next = COMMS_TABS[to] as CommsTab;
    chooseCommsTab(next);
    requestAnimationFrame(() => document.getElementById(`${id}-${next}`)?.focus());
  };
  return (
    <div className="comms flex flex-[1_0_auto] flex-col">
      <NeedsYou />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-6 pt-3 max-[760px]:px-3 max-[760px]:pt-2">
        <div className="tabs" role="tablist" aria-label={VIEW_NAMES.comms} onKeyDown={move}>
          {COMMS_TABS.map((t) => (
            <Button
              key={t}
              id={`${id}-${t}`}
              type="button"
              role="tab"
              className="tab"
              data-kind={tab === t ? 'primary' : 'quiet'}
              aria-label={t === 'inbox' && unread > 0 ? `${COMMS_NAMES.inbox}, ${unreadText(unread)}` : undefined}
              aria-selected={tab === t}
              aria-controls={`${id}-panel`}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => chooseCommsTab(t)}
            >
              {COMMS_TAB_TEXT[t].label}
              {t === 'inbox' && unread > 0 && (
                <Badge data-tone="amber" aria-hidden="true">
                  {unread}
                </Badge>
              )}
            </Button>
          ))}
        </div>
        <span className="hint comms-hint">{COMMS_TAB_TEXT[tab].hint}</span>
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="flex flex-[1_0_auto] flex-col">
        {tab === 'inbox' && <Downlink />}
        {tab === 'traffic' && <Loop items={activity} agents={agents} boss={list.find((a) => a.boss) ?? null} onSelect={openConsole} onClose={showRoom} agent={agent} onAgent={setCommsAgent} />}
        {tab === 'threads' && (
          <Suspense fallback={<p className="hint">Loading the threads…</p>}>
            <PartyLine />
          </Suspense>
        )}
      </div>
    </div>
  );
}
