import { SUBJECT_MAX_CHARS } from '../shared/protocol.js';
import type { ActivityItem, AgentView, ReceivedApproval, UserMessageRequest } from '../shared/protocol.js';
import { positionById } from '../shared/positions.js';
import { plainActivityNote, plainPrefix } from './wording.js';

// What the comm loop shows, kept out of Activity.tsx so that it can be tested without a DOM.

export const FILTERS = [
  { id: 'all', label: 'ALL' },
  { id: 'you', label: 'TO YOU' },
  { id: 'held', label: 'HELD' },
  { id: 'lost', label: 'UNDELIVERED' },
] as const;
export type FilterId = (typeof FILTERS)[number]['id'];

const MATCHES: Record<FilterId, (item: ActivityItem) => boolean> = {
  all: () => true,
  you: (item) => item.to === 'user',
  held: (item) => item.status === 'held',
  lost: (item) => item.status === 'undelivered',
};

export const filterItems = (items: readonly ActivityItem[], filter: FilterId): ActivityItem[] => items.filter(MATCHES[filter]);

/** The same choice for one message, with the agent picker: what a thread is kept by. */
export const matches = (item: ActivityItem, filter: FilterId, agent: string | null): boolean => MATCHES[filter](item) && (agent === null || item.from === agent || item.to === agent);

export function filterCounts(items: readonly ActivityItem[]): Record<FilterId, number> {
  const counts: Record<FilterId, number> = { all: 0, you: 0, held: 0, lost: 0 };
  for (const item of items) for (const { id } of FILTERS) if (MATCHES[id](item)) counts[id] += 1;
  return counts;
}

export interface Chip {
  text: string;
  tone: 'lit' | 'amber' | 'nogo' | 'quiet';
}

/** The status chip of a row: the three that ask for attention are lit, amber and orange, the rest are quiet. */
export function chipOf(item: ActivityItem): Chip {
  switch (item.status) {
    case 'to_user':
      return { text: 'TO YOU', tone: 'lit' };
    case 'held':
      return { text: 'HELD', tone: 'amber' };
    case 'undelivered':
      return { text: 'UNDELIVERED', tone: 'nogo' };
    default:
      return { text: item.status.toUpperCase(), tone: 'quiet' };
  }
}

/** What the room calls a name: YOU for the human, FLIGHT for the boss, the call sign of a seat, else the name in capitals. */
export function legendOf(name: string, agents: Readonly<Record<string, AgentView>>): string {
  if (name === 'user') return 'YOU';
  const agent = Object.hasOwn(agents, name) ? agents[name] : undefined;
  if (agent?.boss === true) return 'FLIGHT';
  return (positionById(agent?.position)?.callSign ?? name).toUpperCase();
}

export const routeText = (item: ActivityItem, agents: Readonly<Record<string, AgentView>>): string =>
  `${legendOf(item.from, agents)} › ${legendOf(item.to, agents)}`;

const firstLine = (body: string): string => body.trim().split('\n')[0]?.trim() ?? '';

/** The Brief box sends every message under the subject "Brief": that says no more than none. */
const untitled = (item: Pick<ActivityItem, 'subject' | 'body'>): boolean => item.subject.trim() === '' || (item.subject === 'Brief' && item.body.trim() !== '');

/** The subject in the page's words, or the first line of the body when the subject says nothing. */
export const subjectOf = (item: Pick<ActivityItem, 'subject' | 'body'>): string => (untitled(item) ? firstLine(item.body) : plainPrefix(item.subject));

/** The first line of the body, shown under a subject; empty when subjectOf shows that line already. */
export const snippetOf = (item: Pick<ActivityItem, 'subject' | 'body'>): string => (untitled(item) ? '' : firstLine(item.body));

export const noteOf = (item: ActivityItem): string => (item.note === null ? '' : plainActivityNote(item.note));

/** The reply to a message for the Director goes to its sender, in its thread. */
export function replyRequest(item: Pick<ActivityItem, 'id' | 'from' | 'subject'>, body: string): UserMessageRequest {
  const subject = item.subject.trim() === '' ? '' : `Re: ${item.subject}`.slice(0, SUBJECT_MAX_CHARS);
  return { to: item.from, subject, body, inReplyTo: item.id };
}

/** The newest messages to or from one agent (the list is newest first). */
export const trafficOf = (items: readonly ActivityItem[], name: string, limit = 3): ActivityItem[] =>
  items.filter((item) => item.from === name || item.to === name).slice(0, limit);

/** The messages to or from one agent, all of them (the TRAFFIC filter); null is everyone. */
export const ofAgent = (items: readonly ActivityItem[], name: string | null): readonly ActivityItem[] => (name === null ? items : items.filter((item) => item.from === name || item.to === name));

/**
 * What a message's verified go says (docs/director-approval-spec.md): the station whose Director gave it, his words and the message he
 * answered, verbatim. Words only: it grants nothing here.
 */
export function approvalText(a: ReceivedApproval): string {
  return `Verified go: the owner of ${a.station} said "${a.words}", answering ${a.answering.from}: ${plainPrefix(a.answering.subject)}`;
}
