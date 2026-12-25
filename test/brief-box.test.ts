/** The Brief box drawn to a string: whom it writes to and the text it keeps; and the answer panel: markdown, never HTML. */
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
    expect(html).toMatch(/<label for="([^"]*)">Send to<\/label><select[^>]*id="\1"/);
    expect([...html.matchAll(/<option value="([^"]*)"( disabled="")?( selected="")?>([^<]*)/g)].map((m) => [m[1], m[2] !== undefined, m[3] !== undefined, m[4]])).toEqual([
      ['boss', false, true, 'FLIGHT'],
      ['ana', false, false, 'ANA'],
      ['ben', true, false, 'BEN (stopped)'],
    ]);
  });

  it('shows one name beside the box: "Brief FLIGHT" alone, "Send to" once there is a list', () => {
    room(agent('flight'));
    expect(box(agent('flight'))).toMatch(/<label class="brief-label"[^>]*>Brief FLIGHT<\/label>/);
    room(agent('flight'), agent('ana'));
    expect(box(agent('flight'))).toMatch(/<label class="sr-only"[^>]*>Brief FLIGHT<\/label><span class="brief-whom"><label for="[^"]*">Send to</);
  });

  it('lets a room without FLIGHT brief the others', () => {
    room(agent('ana'));
    const html = box(null);
    expect(html).toContain('FLIGHT (not hired)');
    expect(html).toContain('This room has no FLIGHT to brief.');
    room();
    expect(box(null)).not.toContain('<select');
  });

  it('is marked while it writes to FLIGHT: the key that briefs FLIGHT asks for that, and opens its dialog when the box is for another agent', () => {
    room(agent('flight'), agent('ana'));
    const simple = (): string => plain(renderToString(createElement(Brief, { boss: agent('flight'), label: 'What do you want built?' })));
    expect(simple()).toMatch(/<form [^>]*data-flight="true"/);
    store.setState((s) => ({ ...s, selected: 'ana' }));
    expect(simple()).not.toContain('data-flight');
    // the full room has its own list, which starts at FLIGHT
    expect(box(agent('flight'))).toMatch(/<form [^>]*data-flight="true"/);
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

  it('draws what was asked as text, and what was answered with its marks, never as HTML and never with a hidden address', () => {
    const html = panel();
    expect(html).toContain('Build it');
    expect(html).toContain('&lt;b&gt;Done&lt;/b&gt; x (<a href="https://evil.example"');
    expect(html).toContain('>https://evil.example</a>)');
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it('shows the last question and its answer; the older ones wait behind a key', () => {
    const flight = agent('flight', { answeredAt: 30 });
    room(flight);
    const draw = (activity: ActivityItem[]): string => {
      store.setState((s) => ({ ...s, activity }));
      return plain(renderToString(createElement(AnswerPanel, { agent: flight })));
    };
    expect(draw([item('m1', 'user', 'flight', 10, 'Build it')])).not.toContain('Show earlier');
    const html = draw([item('m3', 'user', 'flight', 25, 'Now blue'), item('m2', 'flight', 'user', 20, 'It is red'), item('m1', 'user', 'flight', 10, 'Build it')]);
    expect(html).toContain('Now blue');
    expect(html).not.toContain('Build it');
    expect(html).not.toContain('It is red');
    expect(html).toMatch(/aria-expanded="false"[^>]*>Show earlier</);
  });

  it('a long text is cut at a whole line, with the key that shows all of it, and only the answer has a copy key', () => {
    const flight = agent('flight', { answeredAt: 30 });
    room(flight);
    const lines = (n: number, word: string): string => Array.from({ length: n }, (_, i) => `${word} ${i + 1}.`).join('\n');
    store.setState((s) => ({ ...s, activity: [item('m2', 'flight', 'user', 20, lines(60, 'answer')), item('m1', 'user', 'flight', 10, lines(9, 'ask'))] }));
    const html = plain(renderToString(createElement(AnswerPanel, { agent: flight })));
    expect(html).toContain('answer 30.');
    expect(html).not.toContain('answer 31.');
    expect(html).toContain('ask 4. …');
    expect(html.match(/>Show all</g)).toHaveLength(2);
    expect(html).toContain('aria-label="Show all of your message"');
    expect(html.match(/>Copy answer</g)).toHaveLength(1);
    // the full height of the answer: only the fold of the full room has a box that scrolls
    expect(html).not.toContain('overflow-y-auto');
    expect(plain(renderToString(createElement(AnswerPanel, { agent: flight, compact: true })))).toContain('overflow-y-auto');
  });

  it('shows a task as its title', () => {
    const flight = agent('flight', { answeredAt: 30 });
    room(flight);
    store.setState((s) => ({ ...s, activity: [{ ...item('m1', 'user', 'flight', 10, '(no detail)\n\nAssigned by the Director. Set its status with task_update.'), subject: 'Flight Plan: t1 assigned to you: Write the notes' }] }));
    const html = plain(renderToString(createElement(AnswerPanel, { agent: flight })));
    expect(html).toContain('Task: Write the notes');
    expect(html).not.toContain('task_update');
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
