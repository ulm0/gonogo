import { lazy, Suspense, useId, useMemo, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactElement } from 'react';
import { ArrowDown01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ActivityItem, AgentView, ReceivedApproval } from '../shared/protocol.js';
import * as api from './api.js';
import { longTextKind, longTextNote } from '../shared/longtext.js';
import { Brief, enterSends } from './Brief.js';
import { approvalText, chipOf, FILTERS, filterCounts, filterItems, legendOf, matches, noteOf, replyRequest, routeText, snippetOf, subjectOf, ofAgent, trafficOf } from './loop.js';
import type { FilterId } from './loop.js';
import { useStore } from './store.js';
import { briefSentText } from './wording.js';
import { COMMS_NAMES } from './inbox.js';
import './loop.css';
import { Textarea } from '@/ui/textarea.js';
import { NativeSelect } from '@/ui/native-select.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

// Threads is the shadcn pilot: its libraries (Radix, Nexus UI, motion) load with it, not with the first screen
const PartyLine = lazy(() => import('./PartyLine.js').then((m) => ({ default: m.PartyLine })));

/** The loop draws at most this many rows; the store keeps more. */
const MAX_ROWS = 100;
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function clockOf(at: number): string {
  try {
    return timeFormat.format(at);
  } catch {
    // An `at` outside the range of a Date must not take the whole page down with it.
    return '--:--';
  }
}

/** The box under a message for the Director: the answer goes to the sender, in the same thread. `onSent` runs once it was accepted. */
export function Reply({
  item,
  agents,
  onSent,
}: {
  item: Pick<ActivityItem, 'id' | 'from' | 'subject'>;
  agents: Readonly<Record<string, AgentView>>;
  onSent?(): void;
}): ReactElement {
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; failed: boolean } | null>(null);
  const to = legendOf(item.from, agents);
  // a long reply goes as a file, as a long brief does (shared/longtext.ts)
  const kind = longTextKind(text.trim().length);
  const long = longTextNote(text.trim().length, to);

  async function send(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const body = text.trim();
    if (busy || body === '' || kind === 'too_long') return;
    setBusy(true);
    setResult(null);
    try {
      const sent = await api.sendMessage(replyRequest(item, body));
      if (!sent.ok || sent.status === 'undelivered') {
        setResult({ text: sent.note ?? 'The message could not be delivered.', failed: true });
      } else {
        setText('');
        const sentText = briefSentText(sent.note, sent.to, to);
        setResult({ text: kind === 'file' ? `${sentText} The whole text was saved as a file; ${to} got its path and the first lines.` : sentText, failed: false });
        onSent?.();
      }
    } catch (e) {
      setResult({ text: e instanceof Error ? e.message : String(e), failed: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-wrap items-center gap-2 self-stretch" onSubmit={(event) => void send(event)}>
      <label className="legend" htmlFor={`${id}-reply`}>
        Reply to {to}
      </label>
      <Textarea variant="field"
        id={`${id}-reply`}
        className="max-h-40 min-h-11 w-auto flex-[1_1_200px] resize-none px-3 py-2.5 text-[13.5px] leading-[1.5] [field-sizing:content]"
        rows={1}
        value={text}
        autoComplete="off"
        aria-describedby={`${id}-result ${id}-long`}
        aria-invalid={kind === 'too_long' || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
          if (enterSends(event)) void send(event);
        }}
      />
      <Button type="submit" data-kind="primary" aria-disabled={busy || text.trim() === '' || kind === 'too_long'}>
        {busy ? 'Sending…' : 'Send'}
      </Button>
      <p id={`${id}-long`} className={long?.tone === 'danger' ? 'error basis-full empty:hidden' : 'hint basis-full empty:hidden'}>
        {long?.text}
      </p>
      <p id={`${id}-result`} className={result?.failed === true ? 'error basis-full empty:hidden' : 'hint basis-full empty:hidden'} role="status">
        {result?.text}
      </p>
    </form>
  );
}

/** A message that carries a docked station's Director's go, checked by this station: words only, it grants nothing. */
function VerifiedGo({ approval, className }: { approval: ReceivedApproval; className?: string }): ReactElement {
  const text = approvalText(approval);
  return (
    <Badge className={className} data-tone="go" title={text} aria-label={text}>
      verified go
    </Badge>
  );
}

function Row({
  item,
  agents,
  open,
  onToggle,
  onSelect,
}: {
  item: ActivityItem;
  agents: Readonly<Record<string, AgentView>>;
  open: boolean;
  onToggle(): void;
  onSelect(name: string): void;
}): ReactElement {
  const chip = chipOf(item);
  const note = noteOf(item);
  const snippet = snippetOf(item);
  const toYou = item.to === 'user';
  const sender = item.from !== 'user' && Object.hasOwn(agents, item.from) ? item.from : null;
  return (
    <li className="[&+&]:border-t [&+&]:border-border max-[699px]:data-[to-you]:-mx-3 max-[699px]:data-[to-you]:bg-secondary max-[699px]:data-[to-you]:px-3" data-to-you={toYou ? '' : undefined} data-status={item.status}>
      <button type="button" className="loop-row-btn grid w-full cursor-pointer appearance-none grid-cols-[56px_210px_minmax(0,1fr)_150px_16px] [grid-template-areas:'time_route_text_chip_chev'] items-start gap-[18px] rounded-none border-0 bg-transparent px-0 py-3 [font:inherit] text-left text-inherit hover:bg-[color-mix(in_srgb,var(--well)_60%,transparent)] max-[699px]:grid-cols-[minmax(0,1fr)_auto_auto_16px] max-[699px]:[grid-template-areas:'route_chip_time_chev'_'text_text_text_text'] max-[699px]:items-center max-[699px]:gap-x-2 max-[699px]:gap-y-1 max-[699px]:py-[11px]" aria-expanded={open} onClick={onToggle}>
        <span className="[grid-area:time] pt-0.5 font-mono text-[11.5px] text-muted-foreground max-[699px]:pt-0 max-[699px]:text-[11px]">{clockOf(item.at)}</span>
        <span className="[grid-area:route] font-mono text-[11px] leading-[1.5] font-semibold tracking-[0.04em] max-[699px]:text-[10.5px]">{routeText(item, agents)}</span>
        <span className="[grid-area:text] flex min-w-0 flex-col gap-[3px]">
          <span className="line-clamp-2 text-[14px] font-semibold [overflow-wrap:anywhere] max-[699px]:leading-[1.3]">{subjectOf(item)}</span>
          {!open && snippet !== '' && <span className="truncate text-[12.5px] text-muted-foreground">{snippet}</span>}
          {note !== '' && <span className="text-[12.5px] leading-[1.5] text-muted-foreground max-[699px]:text-[11.5px] max-[699px]:leading-[1.4]">{note}</span>}
          {item.approval !== undefined && <VerifiedGo approval={item.approval} className="self-start" />}
        </span>
        <Badge className="[grid-area:chip] justify-self-end max-[699px]:justify-self-auto" data-tone={chip.tone}>
          {chip.text}
        </Badge>
        <HugeiconsIcon icon={open ? ArrowDown01Icon : ArrowRight01Icon} className="[grid-area:chev] mt-0.5 size-4 text-muted-foreground max-[699px]:mt-0" aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-0 mr-[202px] mb-3 ml-[292px] flex flex-col items-start gap-3 rounded-lg border border-border bg-secondary px-3.5 py-3 max-[699px]:m-0 max-[699px]:mb-3">
          {item.approval !== undefined && <p className="hint [overflow-wrap:anywhere]">{approvalText(item.approval)}</p>}
          <p className="self-stretch text-[13.5px] leading-[1.55] whitespace-pre-wrap [overflow-wrap:anywhere]">
            {item.body}
            {item.truncated ? ' …(cut)' : ''}
          </p>
          {toYou && <Reply item={item} agents={agents} />}
          {sender !== null && (
            <Button
              type="button"
              className="loop-console"
              data-kind="quiet"
              onClick={() => onSelect(sender)}
            >
              Open {legendOf(sender, agents)}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The All messages tab of Messages: every message in the room, newest first or as threads, with the brief box at its foot. */
export function Loop({
  items,
  agents,
  boss,
  onSelect,
  agent = null,
  onAgent,
  threads = false,
  onThreads,
}: {
  items: readonly ActivityItem[];
  agents: Readonly<Record<string, AgentView>>;
  boss: AgentView | null;
  onSelect(name: string): void;
  /** The agent the list is filtered to, or null for everyone; with `onAgent` the head shows the picker. */
  agent?: string | null;
  onAgent?(name: string | null): void;
  /** The same messages as conversations; with `onThreads` the head shows the toggle. */
  threads?: boolean;
  onThreads?(on: boolean): void;
}): ReactElement {
  const [filter, setFilter] = useState<FilterId>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const mine = useMemo(() => ofAgent(items, agent), [items, agent]);
  const counts = useMemo(() => filterCounts(mine), [mine]);
  const rows = useMemo(() => filterItems(mine, filter).slice(0, MAX_ROWS), [mine, filter]);

  return (
    <div className="loop">
      <div className="loop-head">
        <div className="flex flex-wrap gap-1.5 max-[699px]:order-3 max-[699px]:basis-full max-[699px]:gap-[5px]" role="group" aria-label="Filter">
          {FILTERS.map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              className="text-[11px] max-[699px]:px-2.5 max-[699px]:text-[10.5px]"
              data-kind={filter === id ? 'primary' : 'quiet'}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label} <span className="font-semibold tabular-nums">{counts[id]}</span>
            </Button>
          ))}
        </div>
        {onAgent !== undefined && (
          <label className="inline-flex items-center gap-1.5">
            <span className="label">Agent</span>
            <NativeSelect value={agent ?? ''} onChange={(event) => onAgent(event.target.value === '' ? null : event.target.value)}>
              <option value="">everyone</option>
              {agent !== null && !Object.hasOwn(agents, agent) && <option value={agent}>{agent}</option>}
              {Object.keys(agents).sort().map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
        {onThreads !== undefined && (
          <Button type="button" data-kind={threads ? 'primary' : 'quiet'} aria-pressed={threads} onClick={() => onThreads(!threads)}>
            {COMMS_NAMES.threads}
          </Button>
        )}
      </div>
      {threads ? (
        <Suspense fallback={<p className="hint">Loading the threads…</p>}>
          <PartyLine shown={(item) => matches(item, filter, agent)} />
        </Suspense>
      ) : (
        <div className="loop-scroll module">
          {rows.length === 0 ? (
            <p className="loop-empty">{mine.length === 0 ? 'No messages yet.' : 'Nothing in this filter.'}</p>
          ) : (
            <ol className="m-0 min-w-[720px] list-none p-0 max-[699px]:min-w-0">
              {rows.map((item) => (
                <Row key={item.id} item={item} agents={agents} open={openId === item.id} onToggle={() => setOpenId(openId === item.id ? null : item.id)} onSelect={onSelect} />
              ))}
            </ol>
          )}
        </div>
      )}
      <div className="loop-foot module">
        <Brief boss={boss} slot="comms" />
      </div>
    </div>
  );
}

/** The last three messages to or from one agent, for its console panel. */
export function ConsoleTraffic({
  items,
  name,
  onOpenLoop,
}: {
  items: readonly ActivityItem[];
  name: string;
  onOpenLoop(): void;
}): ReactElement {
  const agents = useStore((s) => s.agents);
  const rows = trafficOf(items, name);
  const who = legendOf(name, agents);
  return (
    <section className="flex flex-col gap-0.5 border-t border-border px-[var(--panel-pad,14px)] pt-1 pb-1.5" aria-label={`Messages of ${who}`}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className="label">Messages · {who}</h2>
        <Button type="button" className="loop-link" data-kind="quiet" onClick={onOpenLoop}>
          All messages
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="pt-1 pb-2 text-[12px] text-muted-foreground">No messages yet.</p>
      ) : (
        <ol className="m-0 list-none p-0">
          {rows.map((item) => {
            const chip = chipOf(item);
            return (
              <li key={item.id} className="grid grid-cols-[40px_150px_minmax(0,1fr)_auto] [grid-template-areas:'time_route_text_chip'] items-center gap-2.5 py-[7px] text-[12px] [&+&]:border-t [&+&]:border-border max-[699px]:grid-cols-[40px_minmax(0,1fr)_auto] max-[699px]:[grid-template-areas:'time_route_chip'_'time_text_text'] max-[699px]:gap-x-2.5 max-[699px]:gap-y-0.5">
                <span className="[grid-area:time] pt-0 font-mono text-[11px] text-muted-foreground">{clockOf(item.at)}</span>
                <span className="[grid-area:route] font-mono text-[10.5px] leading-[1.5] font-semibold tracking-[0.04em]">{routeText(item, agents)}</span>
                <span className="[grid-area:text] flex min-w-0 items-center gap-1.5">
                  <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{subjectOf(item)}</span>
                  {item.approval !== undefined && <VerifiedGo approval={item.approval} className="flex-none" />}
                </span>
                <Badge className="[grid-area:chip] justify-self-end max-[699px]:justify-self-auto" data-tone={chip.tone}>
                  {chip.text}
                </Badge>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
