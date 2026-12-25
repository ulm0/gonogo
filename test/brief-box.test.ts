/** The Brief box drawn to a string: whom it writes to and the text it keeps; and the answer panel: plain text, never markup. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnswerPanel } from '../src/client/AnswerPanel.js';
import type { AnswerPanelProps } from '../src/client/AnswerPanel.js';
import { Brief } from '../src/client/Brief.js';
import { emptyState, store } from '../src/client/store.js';
import type { ActivityItem, AgentView } from '../src/shared/protocol.js';

const agent = (name: string, patch: Partial<AgentView> = {}): AgentView =>
  ({ name, boss: name === 'flight', provider: 'claude', position: null, state: 'idle', stateSince: 1, history: [], answeredAt: null, ...patch }) as AgentView;

function room(...agents: AgentView[]): void {
  store.setState(() => ({ ...emptyState(), agents: Object.fromEntries(agents.map((a) => [a.name, a])), order: agents.map((a) => a.name) }));
}
const plain = (html: string): string => html.replaceAll('<!-- -->', '');
const box = (boss: AgentView | null): string => plain(renderToString(createElement(Brief, { boss })));

afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(emptyState);
});

describe('whom the Brief box writes to', () => {
  it('has no list while FLIGHT is the only one that can be briefed', () => {
    room(agent('flight'));
    expect(box(agent('flight'))).not.toContain('<select');
    // an engine that cannot read messages is not one to brief
    room(agent('flight'), agent('sh', { provider: 'custom' }));
    expect(box(agent('flight'))).not.toContain('<select');
  });

  it('lists the agents that read messages, FLIGHT first and picked; a stopped one cannot be picked', () => {
    room(agent('flight'), agent('ana'), agent('ben', { state: 'stopped' }), agent('sh', { provider: 'custom' }));
    const html = box(agent('flight'));
    expect(html).toContain('aria-label="Send to"');
    expect([...html.matchAll(/<option value="([^"]*)"( disabled="")?( selected="")?>([^<]*)/g)].map((m) => [m[1], m[2] !== undefined, m[3] !== undefined, m[4]])).toEqual([
      ['boss', false, true, 'FLIGHT'],
      ['ana', false, false, 'ANA'],
      ['ben', true, false, 'BEN (stopped)'],
    ]);
  });

  it('lets a room without FLIGHT brief the others', () => {
    room(agent('ana'));
    const html = box(null);
    expect(html).toContain('FLIGHT (not hired)');
    expect(html).toContain('This room has no FLIGHT to brief.');
    room();
    expect(box(null)).not.toContain('<select');
  });

  it('says how Enter works', () => {
    room(agent('flight'));
    expect(box(agent('flight'))).toContain('Enter sends, Shift+Enter is a new line.');
  });
});

describe('a text not sent yet', () => {
  it('comes back after a reload, for its own box', () => {
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => (key === 'gonogo.brief-draft::comms' ? 'kept' : null) });
    room(agent('flight'));
    const html = plain(renderToString(createElement(Brief, { boss: agent('flight'), slot: 'comms' })));
    expect(html).toMatch(/<textarea[^>]*>kept<\/textarea>/);
    expect(box(agent('flight'))).toMatch(/<textarea[^>]*><\/textarea>/);
  });

  it('does not stop the box when the browser keeps nothing', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked'); } });
    room(agent('flight'));
    expect(box(agent('flight'))).toContain('brief-input');
  });
});

describe('the answer panel', () => {
  const item = (id: string, from: string, to: string, at: number, body: string): ActivityItem =>
    ({ id, from, to, subject: '', body, at, updatedAt: at, status: to === 'user' ? 'to_user' : 'read', note: null, truncated: false }) as ActivityItem;
  const panel = (props: Partial<AnswerPanelProps> = {}): string => {
    const flight = agent('flight', { answeredAt: 30 });
    room(flight);
    store.setState((s) => ({ ...s, activity: [item('m2', 'flight', 'user', 20, '<b>Done</b> [x](https://evil.example)'), item('m1', 'user', 'flight', 10, 'Build it')] }));
    return plain(renderToString(createElement(AnswerPanel, { agent: flight, ...props })));
  };

  it('draws what was asked and answered as text, never as a tag or a link', () => {
    const html = panel();
    expect(html).toContain('Build it');
    expect(html).toContain('&lt;b&gt;Done&lt;/b&gt; [x](https://evil.example)');
    expect(html).not.toContain('<a ');
  });

  it('has the state at its heading and the key of the terminal when the screen hides one', () => {
    expect(panel()).toMatch(/FLIGHT<\/h2>.*finished/);
    expect(panel()).not.toContain('terminal</button>');
    expect(panel({ onOpenTerminal: () => undefined })).toMatch(/aria-expanded="false"[^>]*>Open terminal<\/button>/);
    expect(panel({ onOpenTerminal: () => undefined, terminalOpen: true })).toMatch(/aria-expanded="true"[^>]*>Hide terminal<\/button>/);
    expect(panel({ heading: 'The answer' })).toContain('The answer</h2>');
  });

  it('is only the conversation inside a fold', () => {
    const html = panel({ compact: true });
    expect(html).not.toContain('<h2');
    expect(html).toContain('&lt;b&gt;Done');
  });
});
