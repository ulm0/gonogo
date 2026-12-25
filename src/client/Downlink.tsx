/**
 * Downlink: the Director's inbox. Messages the agents sent to the Director and what the server noticed for him (a Redline
 * trip, a T-minus result, a schedule that failed, an Uplink refused, a task an agent blocked), unread first. What is read or
 * archived is kept by the server, so the phone and the desk agree. Every action is a key the keyboard and a screen reader
 * reach; j and k move between rows, e archives and r replies while the view has focus.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement, RefObject } from 'react';
import { ArrowDown01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { AgentView, DownlinkItem } from '../shared/protocol.js';
import { Reply } from './Activity.js';
import * as api from './api.js';
import { afterLeaving, chipTone, eventChip, FILTERS, filterCounts, filterItems, keyAction, rowId, stepId, unreadText, whenText } from './inbox.js';
import type { FilterId } from './inbox.js';
import { legendOf, snippetOf, subjectOf } from './loop.js';
import { useStore } from './store.js';
import { useRun } from './WallView.js';
import { plainPrefix } from './wording.js';
import './loop.css';
import './downlink.css';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';

/** The view draws at most this many rows; unread ones come first, so the rows left out are old read ones. */
const MAX_ROWS = 100;

interface RowProps {
  item: DownlinkItem;
  agents: Readonly<Record<string, AgentView>>;
  now: number;
  open: boolean;
  /** The row that carries the keyboard stop: the others are reached with j and k. */
  stop: boolean;
  onToggle(): void;
  onFocus(): void;
  onRead(): void;
  onArchive(): void;
  onReplied(): void;
}

function Row({ item, agents, now, open, stop, onToggle, onFocus, onRead, onArchive, onReplied }: RowProps): ReactElement {
  const unread = !item.read;
  const title = item.type === 'message' ? subjectOf(item) : plainPrefix(item.text);
  const snippet = item.type === 'message' ? snippetOf(item) : '';
  const label = `${unread ? 'Unread. ' : ''}${item.type === 'message' ? `From ${legendOf(item.from, agents)}` : eventChip(item.kind).text}: ${title}`;
  const lamp = <span className="led [grid-area:led] mt-[5px] max-[699px]:mt-0" data-on={unread} aria-hidden="true" />;
  return (
    <li className="[&+&]:border-t [&+&]:border-border">
      <article id={rowId(item.id)} className="grid grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'head_actions'_'open_open'] items-start gap-x-3.5 gap-y-2 py-2.5 data-[unread]:-mx-3.5 data-[unread]:bg-secondary data-[unread]:px-3.5 data-[unread]:[&_.led]:[--led:var(--work)] max-[699px]:grid-cols-[minmax(0,1fr)] max-[699px]:[grid-template-areas:'head'_'open'_'actions'] max-[699px]:data-[unread]:-mx-3 max-[699px]:data-[unread]:px-3" data-item={item.id} data-unread={unread ? '' : undefined} tabIndex={stop ? 0 : -1} aria-label={label} onFocus={onFocus}>
        {item.type === 'message' ? (
          <button type="button" className="[grid-area:head] grid w-full appearance-none grid-cols-[14px_96px_150px_minmax(0,1fr)_16px] [grid-template-areas:'led_when_who_text_chev'] items-start gap-3.5 rounded-none border-0 bg-transparent px-0 py-0.5 [font:inherit] text-left text-inherit max-[699px]:grid-cols-[14px_minmax(0,1fr)_auto_16px] max-[699px]:[grid-template-areas:'led_who_when_chev'_'text_text_text_text'] max-[699px]:items-center max-[699px]:gap-x-2.5 max-[699px]:gap-y-1 min-h-11 cursor-pointer" aria-expanded={open} onClick={onToggle}>
            {lamp}
            <span className="[grid-area:when] pt-0.5 font-mono text-[11.5px] text-muted-foreground max-[699px]:pt-0 max-[699px]:text-[11px]">{whenText(item.at, now)}</span>
            <span className="[grid-area:who] justify-self-start font-mono text-[11px] leading-[1.5] font-semibold tracking-[0.04em]">{legendOf(item.from, agents)}</span>
            <span className="[grid-area:text] min-w-0 text-[14px] [overflow-wrap:anywhere] [[data-unread]_&]:font-semibold">
              {title}
              {!open && snippet !== '' && <span className="block truncate text-[12.5px] font-normal text-muted-foreground">{snippet}</span>}
            </span>
            <HugeiconsIcon icon={open ? ArrowDown01Icon : ArrowRight01Icon} className="[grid-area:chev] mt-0.5 size-4 text-muted-foreground max-[699px]:mt-0" aria-hidden="true" />
          </button>
        ) : (
          <div className="[grid-area:head] grid w-full appearance-none grid-cols-[14px_96px_150px_minmax(0,1fr)] [grid-template-areas:'led_when_who_text'] items-start gap-3.5 rounded-none border-0 bg-transparent px-0 py-0.5 [font:inherit] text-left text-inherit max-[699px]:grid-cols-[14px_minmax(0,1fr)_auto] max-[699px]:[grid-template-areas:'led_who_when'_'text_text_text'] max-[699px]:items-center max-[699px]:gap-x-2.5 max-[699px]:gap-y-1">
            {lamp}
            <span className="[grid-area:when] pt-0.5 font-mono text-[11.5px] text-muted-foreground max-[699px]:pt-0 max-[699px]:text-[11px]">{whenText(item.at, now)}</span>
            <Badge className="[grid-area:who] justify-self-start font-mono text-[11px] leading-[1.5] font-semibold tracking-[0.04em]" data-tone={chipTone(item)} title={eventChip(item.kind).gloss}>
              {eventChip(item.kind).text}
            </Badge>
            <span className="[grid-area:text] min-w-0 text-[14px] [overflow-wrap:anywhere] [[data-unread]_&]:font-semibold">{title}</span>
          </div>
        )}
        {open && item.type === 'message' && (
          <div className="[grid-area:open] ml-7 flex flex-col items-start gap-3 rounded-lg border border-border bg-card px-3.5 py-3 max-[699px]:ml-0">
            <p className="self-stretch text-[13.5px] leading-[1.55] whitespace-pre-wrap [overflow-wrap:anywhere]">
              {item.body}
              {item.truncated ? ' …(cut)' : ''}
            </p>
            <Reply item={item} agents={agents} onSent={onReplied} />
          </div>
        )}
        <div className="[grid-area:actions] flex flex-wrap gap-2">
          {unread && (
            <Button type="button" data-kind="plain" aria-label={`Mark read: ${title}`} onClick={onRead}>
              Mark read
            </Button>
          )}
          {!item.archived && (
            <Button type="button" data-kind="plain" aria-label={`Archive: ${title}`} onClick={onArchive}>
              Archive
            </Button>
          )}
        </div>
      </article>
    </li>
  );
}

/** The Inbox tab of Messages. `heading` is the view's title: the keyboard goes there when the last row leaves. */
export function Downlink({ heading }: { heading: RefObject<HTMLHeadingElement | null> }): ReactElement {
  const view = useStore((s) => s.downlink);
  const agents = useStore((s) => s.agents);
  const [filter, setFilter] = useState<FilterId>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  // what was read on this visit keeps its place until the page is left (filterItems)
  const [stay, setStay] = useState<ReadonlySet<string>>(() => new Set());
  const keep = (id: string): void => setStay((s) => (s.has(id) ? s : new Set(s).add(id)));
  const { busy, error, run } = useRun();
  const wantReply = useRef<string | null>(null);
  const counts = useMemo(() => filterCounts(view.items), [view.items]);
  const all = useMemo(() => filterItems(view.items, filter, stay), [view.items, filter, stay]);
  const rows = useMemo(() => all.slice(0, MAX_ROWS), [all]);
  const ids = useMemo(() => rows.map((item) => item.id), [rows]);
  // `r` on a row that was closed opens it: the box exists after this render.
  useEffect(() => {
    const id = wantReply.current;
    const input = id === null ? null : document.getElementById(rowId(id))?.querySelector('textarea');
    if (input) {
      wantReply.current = null;
      input.focus();
    }
  });
  const now = useMemo(() => Date.now(), [view.items]);
  const stop = current !== null && ids.includes(current) ? current : (ids[0] ?? null);

  const focusRow = (id: string | null): void => {
    setCurrent(id);
    if (id === null) heading.current?.focus();
    else document.getElementById(rowId(id))?.focus();
  };
  const markRead = (id: string): void => {
    keep(id);
    run(async () => {
      await api.markRead([id]);
      setNotice('Marked read');
    });
  };
  const archive = (id: string): void => {
    if (busy) return;
    focusRow(afterLeaving(ids, id));
    run(async () => {
      await api.archiveItems([id]);
      setNotice('Archived');
    });
  };
  const toggle = (item: DownlinkItem): void => {
    const opening = openId !== item.id;
    setOpenId(opening ? item.id : null);
    // Opening a message is reading it; a failed call leaves it unread, and the button is still there.
    if (opening && !item.read) {
      keep(item.id);
      void api.markRead([item.id]).catch(() => undefined);
    }
  };
  const reply = (item: DownlinkItem): void => {
    if (item.type !== 'message') return;
    const input = document.getElementById(rowId(item.id))?.querySelector('textarea');
    if (input) input.focus();
    else {
      wantReply.current = item.id;
      toggle(item);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    const typing = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    const action = keyAction(event.key, event.ctrlKey || event.metaKey || event.altKey || event.isComposing, typing);
    if (action === null) return;
    const on = target.closest<HTMLElement>('[data-item]')?.dataset.item ?? null;
    const item = rows.find((row) => row.id === on);
    if (action === 'next' || action === 'previous') focusRow(stepId(ids, on ?? current, action === 'next' ? 1 : -1));
    else if (item === undefined) return;
    else if (action === 'archive') {
      if (item.archived) return;
      archive(item.id);
    } else reply(item);
    event.preventDefault();
  };
  // The title and the tabs are the view's (Comms.tsx), and the keyboard starts there: j and k go to the rows from them too.
  useEffect(() => {
    const bar = heading.current?.closest('header');
    bar?.addEventListener('keydown', onKeyDown);
    return () => bar?.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="flex flex-[1_0_auto] flex-col gap-3 px-6 pt-3 pb-5 max-[699px]:gap-2.5 max-[699px]:px-3 max-[699px]:pt-2.5 max-[699px]:pb-3" onKeyDown={(event) => onKeyDown(event.nativeEvent)}>
      <div className="loop-head">
        <Badge data-tone={view.unread > 0 ? 'amber' : 'quiet'}>
          {unreadText(view.unread)}
        </Badge>
        <div className="flex flex-wrap gap-1.5 max-[699px]:order-3 max-[699px]:basis-full max-[699px]:gap-[5px]" role="group" aria-label="Filter">
          {FILTERS.map(({ id, label }) => (
            <Button key={id} type="button" className="text-[11px] max-[699px]:px-2.5 max-[699px]:text-[10.5px]" data-kind={filter === id ? 'primary' : 'quiet'} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label} <span className="ml-1 [font-family:var(--font-lcd)] text-[16px] font-black tracking-[0.02em] tabular-nums max-[699px]:ml-[3px] max-[699px]:text-[14px]">{counts[id]}</span>
            </Button>
          ))}
        </div>
        <Button
          type="button"
          className="text-[11px] max-[699px]:px-2.5 max-[699px]:text-[10.5px]"
          aria-disabled={view.unread === 0 || undefined}
          onClick={() => {
            if (view.unread === 0) return;
            run(async () => {
              await api.markAllRead();
              setNotice('All marked read');
            });
          }}
        >
          Mark all read
        </Button>
      </div>
      <p className="hint m-0 max-[699px]:hidden">Keys: j and k move, e archives, r replies.</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dl-scroll module">
        {rows.length === 0 ? (
          <p className="loop-empty">
            {view.items.length === 0
              ? 'Nothing yet. What the agents send you, and what needs your eye (an Auto-stop trip, the result of a poll, a schedule that failed, a webhook refused, a task blocked or in review), lands here.'
              : 'Nothing in this filter.'}
          </p>
        ) : (
          <ol className="m-0 list-none p-0">
            {rows.map((item) => (
              <Row
                key={item.id}
                item={item}
                agents={agents}
                now={now}
                open={openId === item.id}
                stop={stop === item.id}
                onToggle={() => toggle(item)}
                onFocus={() => setCurrent(item.id)}
                onRead={() => {
                  // the key goes away once the row is read: the keyboard stays on the row
                  focusRow(item.id);
                  markRead(item.id);
                }}
                onArchive={() => archive(item.id)}
                onReplied={() => markRead(item.id)}
              />
            ))}
          </ol>
        )}
        {all.length > rows.length && <p className="hint py-2.5">The newest {MAX_ROWS} of {all.length} are shown. Archive or mark read to reach the older ones.</p>}
      </div>
      <p className="sr-only" role="status">
        {notice}
      </p>
    </div>
  );
}
