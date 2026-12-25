/** Messages: one view with two tabs, the threads a toggle in All messages; the old show functions are aliases; the tab is remembered; the agent filter; the keys of the bars. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActivityItem } from '../src/shared/protocol.js';
import { Comms } from '../src/client/Comms.js';
import { matches, ofAgent } from '../src/client/loop.js';
import { chooseCommsTab, COMMS_TAB_STORAGE_KEY, emptyState, openConsole, readStored, setCommsAgent, showComms, showDownlink, showLoop, showParty, showTraffic, store } from '../src/client/store.js';

afterEach(() => {
  vi.unstubAllGlobals();
  store.setState({ ...emptyState() });
});

const item = (id: string, from: string, to: string): ActivityItem => ({ id, from, to, subject: 's', body: '', at: 1, status: 'delivered' }) as unknown as ActivityItem;

describe('the aliases', () => {
  it('Loop, Downlink and Party Line are tabs of COMMS, and a console that was open is left', () => {
    openConsole('ana');
    showLoop();
    expect(store.getState()).toMatchObject({ view: 'comms', commsTab: 'traffic', consoleOpen: false, commsAgent: null });
    showDownlink();
    expect(store.getState()).toMatchObject({ view: 'comms', commsTab: 'inbox' });
    showParty();
    expect(store.getState()).toMatchObject({ view: 'comms', commsTab: 'threads' });
  });

  it('the console link opens TRAFFIC filtered to that agent; the other tabs keep the filter for the way back', () => {
    showTraffic('ana');
    expect(store.getState()).toMatchObject({ commsTab: 'traffic', commsAgent: 'ana' });
    setCommsAgent(null);
    expect(store.getState().commsAgent).toBeNull();
  });

  it('COMMS with no tab opens the one last used', () => {
    chooseCommsTab('threads');
    store.setState((s) => ({ ...s, view: 'room' }));
    showComms();
    expect(store.getState()).toMatchObject({ view: 'comms', commsTab: 'threads' });
  });
});

describe('opening COMMS with no tab', () => {
  it('opens INBOX when something waits, else the tab used last, and clears the agent filter', () => {
    showTraffic('ana');
    showComms();
    expect(store.getState()).toMatchObject({ commsTab: 'traffic', commsAgent: null });
    store.setState((s) => ({ ...s, downlink: { unread: 2, items: [] } }));
    showComms();
    expect(store.getState().commsTab).toBe('inbox');
  });
});

describe('the remembered tab', () => {
  it('is written when a tab is chosen in the bar, and not by an alias', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    chooseCommsTab('traffic');
    expect(readStored(COMMS_TAB_STORAGE_KEY)).toBe('traffic');
    showParty();
    expect(readStored(COMMS_TAB_STORAGE_KEY)).toBe('traffic');
  });
});

describe('the agent filter', () => {
  it('keeps what an agent sent or got, and everything for null', () => {
    const items = [item('1', 'ana', 'ben'), item('2', 'ben', 'user'), item('3', 'cy', 'ana')];
    expect(ofAgent(items, 'ana').map((i) => i.id)).toEqual(['1', '3']);
    expect(ofAgent(items, null)).toBe(items);
    expect(ofAgent(items, 'nobody')).toEqual([]);
  });
});

describe('a message that fits the filter and the agent', () => {
  it('needs both', () => {
    const held = { ...item('1', 'ana', 'ben'), status: 'held' } as ActivityItem;
    expect(matches(held, 'all', null)).toBe(true);
    expect(matches(held, 'held', 'ben')).toBe(true);
    expect(matches(held, 'held', 'cy')).toBe(false);
    expect(matches(held, 'lost', 'ana')).toBe(false);
    expect(matches(item('2', 'ana', 'user'), 'you', 'ana')).toBe(true);
  });
});

describe('the view', () => {
  it('draws two tabs under one title, the selected one marked, with the hint of the tab', () => {
    store.setState({ ...emptyState(), commsTab: 'traffic' });
    const out = renderToString(createElement(Comms));
    expect(out).toContain('role="tablist"');
    expect(out.match(/role="tab"/g)).toHaveLength(2);
    expect(out).toMatch(/aria-selected="true"[^>]*>All messages</);
    // one title for the view, not one more for each tab
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toMatch(/<h1 [^>]*>Messages<\/h1>/);
    expect(out).toContain('What you send the agents, what they send each other, and what they send you. An answer to a brief is not a message: read it in the room, at the agent.');
    expect(out).toContain('role="tabpanel"');
    expect(out).toMatch(/aria-pressed="false"[^>]*>Threads</);
  });

  it('keeps the filters, the agent picker and the Brief box when Threads is on', () => {
    store.setState({ ...emptyState(), commsTab: 'threads' });
    const out = renderToString(createElement(Comms));
    expect(out).toMatch(/aria-selected="true"[^>]*>All messages</);
    expect(out).toMatch(/aria-pressed="true"[^>]*>Threads</);
    for (const label of ['ALL', 'TO YOU', 'HELD', 'UNDELIVERED']) expect(out).toMatch(new RegExp(`>${label}(<!-- -->)? <`));
    expect(out).toContain('<option value="" selected="">everyone</option>');
    expect(out).toContain('brief-input');
    expect(out).not.toContain('loop-scroll');
  });

  it('has no Threads toggle, agent picker or Brief box on Inbox', () => {
    store.setState({ ...emptyState(), commsTab: 'inbox' });
    const out = renderToString(createElement(Comms));
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toMatch(/aria-selected="true"[^>]*>Inbox</);
    expect(out).toContain('Mark all read');
    expect(out).not.toMatch(/>Threads<|>everyone<|brief-input/);
  });

  it('shows the unread count on Inbox only', () => {
    store.setState({ ...emptyState(), commsTab: 'inbox', downlink: { unread: 3, items: [] } });
    const out = renderToString(createElement(Comms));
    expect(out).toContain('aria-label="Inbox, 3 unread"');
    expect(out).toMatch(/Inbox<span [^>]*data-tone="amber" aria-hidden="true"[^>]*>3</);
    expect(out).not.toMatch(/All messages<span class="chip"/);
  });

  it('shows the start of a message under its subject, and which rows open', () => {
    const message = { ...item('m1', 'ana', 'user'), type: 'message', subject: 'Done', body: '\nThe page is ready.\nMore.', read: false, archived: false };
    const event = { type: 'event', id: 'e1', kind: 'notice', text: 'A login', at: 1, read: true, archived: false };
    store.setState({ ...emptyState(), commsTab: 'inbox', downlink: { unread: 1, items: [message, event] as never } });
    const [first = '', second = ''] = renderToString(createElement(Comms)).split('<article').slice(1);
    expect(first).toContain('>The page is ready.<');
    expect(first).not.toContain('More.');
    expect(first).toMatch(/<svg[^>]*grid-area:chev/);
    // an event is one line and does not open
    expect(second).not.toMatch(/aria-expanded|grid-area:chev/);
  });
});
