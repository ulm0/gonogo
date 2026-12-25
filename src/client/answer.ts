/**
 * What an agent answered, and whether it is done: the conversation of the answer panel (AnswerPanel.tsx) and the line under the Brief
 * box (Brief.tsx), kept out of the components so that they can be tested without a DOM. An end is said only when its hook was seen.
 */
import { providerInfo, STATE_LABELS } from '../shared/protocol.js';
import type { ActivityItem, AgentView, LastSaid, Provider, RecorderCommit, RecorderStatus } from '../shared/protocol.js';
import { typedByYou } from './wall.js';
import { briefSentText } from './wording.js';

export type BriefState = 'waiting' | 'working' | 'finished' | 'stopped_short';

const taken = (item: ActivityItem): boolean => item.status === 'delivered' || item.status === 'read';

/** When the agent had the message. The hub writes its "not read" note at the end of the turn itself, a moment after the Stop: that is not a new delivery. */
const takenAt = (item: ActivityItem): number => (item.note?.startsWith('not read:') === true ? item.updatedAt - 1000 : item.updatedAt);

/**
 * How far the agent is with a message. A Stop after it was taken is the end only when the agent is idle too: at a Stop it can be handed
 * more mail and go on. The end of a turn with no Stop (an API error, Esc) is seen in its history; after a restart there is no such turn.
 */
export function briefState(item: ActivityItem, agent: AgentView): BriefState {
  if (!taken(item) || !providerInfo(agent.provider).hooks || agent.answeredAt === undefined) return 'waiting';
  if (agent.state === 'working') return 'working';
  if (agent.state !== 'idle') return 'waiting';
  if (agent.answeredAt !== null && agent.answeredAt > takenAt(item)) return 'finished';
  const [before, last] = agent.history.slice(-2);
  return before?.state === 'working' && last?.state === 'idle' && last.at >= takenAt(item) ? 'stopped_short' : 'waiting';
}

/** Whether the engine tells gonogo what the agent said at the end of a turn. opencode reports the end, not the text. */
export const reportsAnswer = (provider: Provider | undefined): boolean => providerInfo(provider).hooks && provider !== 'opencode';

export interface Answer {
  /** The message's id, or `said` for the text of the last turn. */
  id: string;
  at: number;
  text: string;
  /** A message: the server has the rest of it. The last turn's text: only the terminal has. */
  truncated: boolean;
}

export interface AnswerThread {
  brief: ActivityItem | null;
  answers: Answer[];
}

/** The newest brief to this agent, what it sent you after that, and what it said last when that came after the brief too. `activity` is newest first. */
export function answerThread(activity: readonly ActivityItem[], agent: AgentView, said: LastSaid | null): AnswerThread {
  const brief = activity.find((i) => typedByYou(i) && i.to === agent.name && i.status !== 'undelivered') ?? null;
  const sent = activity.filter((i) => i.from === agent.name && i.to === 'user' && (brief === null || i.at >= brief.at));
  const answers = (brief === null ? sent.slice(0, 1) : sent.reverse()).map((i): Answer => ({ id: i.id, at: i.at, text: i.body, truncated: i.truncated }));
  const answersIt = said !== null && (brief === null || (taken(brief) && said.at > takenAt(brief)));
  if (answersIt && !answers.some((a) => a.text.trim() === said.text.trim())) answers.push({ id: 'said', ...said });
  return { brief, answers };
}

const turnEnded = (brief: ActivityItem | null, agent: AgentView): boolean => (brief === null ? agent.state === 'idle' && typeof agent.answeredAt === 'number' : briefState(brief, agent) === 'finished');

/** The chip beside the panel's heading. */
export function panelState(brief: ActivityItem | null, agent: AgentView): { text: string; tone: 'lit' | 'go' | 'amber' | 'quiet' } {
  if (agent.state === 'working') return { text: 'working', tone: 'lit' };
  if (turnEnded(brief, agent)) return { text: 'finished', tone: 'go' };
  if (brief !== null && briefState(brief, agent) === 'stopped_short') return { text: 'no answer', tone: 'amber' };
  return { text: STATE_LABELS[agent.state], tone: agent.state === 'needs_you' ? 'amber' : 'quiet' };
}

/** The line under the answers, or in their place: what the agent does now, or why nothing is here. null when the answers say it all. */
export function waitText(brief: ActivityItem | null, answers: number, agent: AgentView, shown: string): string | null {
  if (agent.state === 'working') return `${shown} is working…`;
  if (agent.state === 'starting') return `${shown} is starting…`;
  if (agent.state === 'needs_you') return `${shown} needs you first.`;
  if (agent.state === 'stopped') return `${shown} is not running.`;
  if (answers > 0) return null;
  if (brief !== null && !taken(brief)) return briefSentText(brief.note, agent.name, shown);
  if (!providerInfo(agent.provider).hooks && !providerInfo(agent.provider).mcp) return 'This engine shows its answers only in the terminal.';
  if (!reportsAnswer(agent.provider)) return 'This engine does not report its answer here. Read it in the terminal.';
  if (brief !== null && briefState(brief, agent) === 'stopped_short') return `${shown} stopped without an answer. Look in its terminal.`;
  if (turnEnded(brief, agent)) return `${shown} ended its turn without a text. Look in its terminal.`;
  return brief === null ? `Nothing said yet. What ${shown} answers shows here.` : `No answer from ${shown} yet.`;
}

/* ---- what was made ---- */

// shortcut: counts what differs from the last commit, not what this brief did; record HEAD at send when people mix their own edits in
export interface Work {
  files: number;
  /** A new folder is one entry, whatever is in it. */
  atLeast: boolean;
  commits: number;
}

/** What the folder holds now: the files that differ from the last commit and the commits since `since` (none counted when that is not known). null when it is not a repository. */
export function workOf(status: RecorderStatus, log: readonly RecorderCommit[], since: number | null): Work | null {
  if (!status.repo) return null;
  // git keeps whole seconds
  const from = since === null ? Infinity : Math.floor(since / 1000) * 1000;
  return { files: status.files.length + status.more, atLeast: status.files.some((f) => f.path.endsWith('/')), commits: log.filter((c) => c.at >= from).length };
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** `3 files changed, 2 new commits`; `against` goes after the files. */
export function changesText(work: Work, against = ''): string {
  const files = work.files === 0 ? '' : `${work.atLeast ? 'At least ' : ''}${count(work.files, 'file')} changed${against}`;
  const commits = work.commits === 0 ? '' : count(work.commits, 'new commit');
  return [files, commits].filter((p) => p !== '').join(', ') || 'No file changes';
}

/** The line under the Brief box once the turn ended. `others`: the other agents that work now. */
export function finishedText(shown: string, work: Work | null, others: number): string {
  const made = work === null ? '' : ` ${changesText(work, ' since the last commit')}.`;
  const still = others === 0 ? '' : ` ${count(others, 'other agent')} ${others === 1 ? 'is' : 'are'} still working.`;
  return `Sent. ${shown} finished.${made}${still}`;
}
