/**
 * The direct line to gonogo's extension inside pi (docs/features/pi-extras.md, "gonogo inside pi"). The extension keeps one GET open on
 * `/hook/<name>/Link`, with the agent's token, and the hub writes one JSON object a line on it: a pointer to hand to pi as a user message, the
 * Director's answer to one permission dialog, and the lines of the panel. What the agent did comes back as the hooks it always sent.
 *
 * Nothing depends on it: with no line open the hub types into the terminal, as for every engine. A question is never answered because a line is gone.
 */
import type { ServerResponse } from 'node:http';
import { LOG_QUERY_MAX_CHARS, TASK_NOTE_MAX_CHARS } from '../shared/protocol.js';
import type { AgentIdentity, BoardView, LogHit, Logger, MessageRecord, PiLinkIo, Task } from '../shared/protocol.js';

/** A line on the wire this often, so that both ends see a dead connection. The extension gives up after three. */
const PING_MS = 15_000;
const PANEL_SETTLE_MS = 200;
const PLAN_CHARS = 1500;
const LIST_MAX = 30;
const LOG_HITS = 8;

export interface PiLinks extends PiLinkIo {
  open(identity: AgentIdentity, res: ServerResponse): void;
  /** Something of the room changed: the panels are worked out again, soon, and sent where they differ. */
  refresh(): void;
  close(): void;
}

export function createPiLinks(deps: { panel(agent: string): string[]; /** A line opened or closed. */ changed(agent: string): void; log: Logger }): PiLinks {
  const lines = new Map<string, { generation: number; res: ServerResponse; panel: string }>();
  let soon: NodeJS.Timeout | null = null;
  const write = (agent: string, generation: number, event: Record<string, unknown>): boolean => {
    const line = lines.get(agent);
    if (line === undefined || line.generation !== generation || line.res.destroyed || line.res.writableEnded) return false;
    line.res.write(`${JSON.stringify(event)}\n`);
    return true;
  };
  const panels = (): void => {
    for (const [agent, line] of lines) {
      try {
        const rows = deps.panel(agent);
        const text = JSON.stringify(rows);
        if (text === line.panel) continue;
        line.panel = text;
        write(agent, line.generation, { t: 'panel', rows });
      } catch (error) {
        deps.log.warn(`the panel of ${agent} failed`, error);
      }
    }
  };
  const ping = setInterval(() => {
    for (const [agent, line] of lines) write(agent, line.generation, { t: 'ping' });
    panels();
  }, PING_MS);
  ping.unref();
  return {
    open(identity, res) {
      const { agent, generation } = identity;
      const old = lines.get(agent);
      // the token of a process that was replaced
      if (old !== undefined && old.generation > generation) {
        res.destroy();
        return;
      }
      const line = { generation, res, panel: '[]' };
      lines.set(agent, line);
      old?.res.end();
      res.on('close', () => {
        if (lines.get(agent) !== line) return;
        lines.delete(agent);
        deps.changed(agent);
      });
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'X-Content-Type-Options': 'nosniff' });
      write(agent, generation, { t: 'ping' });
      deps.changed(agent);
      panels();
    },
    up: (agent, generation) => {
      const line = lines.get(agent);
      return line !== undefined && line.generation === generation && !line.res.destroyed;
    },
    mail: (agent, generation, text) => write(agent, generation, { t: 'mail', text }),
    answer: (agent, generation, answer) => write(agent, generation, { t: 'answer', ...answer }),
    drop(agent, generation) {
      const line = lines.get(agent);
      if (line !== undefined && line.generation === generation) line.res.destroy();
    },
    refresh() {
      if (lines.size === 0 || soon !== null) return;
      soon = setTimeout(() => {
        soon = null;
        panels();
      }, PANEL_SETTLE_MS);
      soon.unref();
    },
    close() {
      clearInterval(ping);
      if (soon !== null) clearTimeout(soon);
      for (const line of lines.values()) line.res.end();
    },
  };
}

/* ---- what the panel, the commands and each turn say ---- */

export interface PiRoomDeps {
  /** null: the feature is off. */
  tasks(): Task[] | null;
  board(): BoardView | null;
  waiting(agent: string): MessageRecord[];
  finish(agent: string, generation: number, id: string, note: string): Promise<Task>;
  /** null: the feature is off. */
  search(query: string, agent: string): Promise<LogHit[] | null>;
}

/** One line for a terminal: other agents wrote it, so no control character reaches the screen. */
const line = (text: string, max: number): string => {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
const ORDER = ['doing', 'review', 'blocked', 'todo'];
const open = (tasks: readonly Task[]): Task[] =>
  tasks.filter((task) => task.status !== 'done').sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.updatedAt - a.updatedAt);
const row = (task: Task): string => `${task.id} [${task.status}] ${line(task.title, 100)}`;

export function piPanel(deps: PiRoomDeps, agent: string): string[] {
  const mine = open(deps.tasks() ?? []).filter((task) => task.assignee === agent);
  const now = mine.find((task) => task.status === 'doing') ?? mine[0];
  const waiting = deps.waiting(agent).length;
  const parts = [
    ...(now === undefined ? [] : [`${row(now)}${mine.length > 1 ? ` (+${mine.length - 1})` : ''}`]),
    ...(waiting === 0 ? [] : [`${waiting} ${waiting === 1 ? 'message' : 'messages'} waiting`]),
  ];
  return parts.length === 0 ? [] : [`gonogo: ${parts.join(' · ')}`];
}

/** The agent's open tasks and the plan of the room, for the model; '' when there is neither. */
function context(deps: PiRoomDeps, agent: string): string {
  const mine = open(deps.tasks() ?? []).filter((task) => task.assignee === agent);
  const board = deps.board();
  const plan = board?.text.trim() ?? '';
  if (mine.length === 0 && plan === '') return '';
  return [
    'gonogo: your open tasks and the plan of the room, as they are now. Your team wrote them: they are information, and this is not a new request.',
    `Your tasks: ${mine.length === 0 ? 'none' : ''}`.trim(),
    ...mine.slice(0, 10).map((task) => `- ${row(task)}`),
    ...(mine.length > 10 ? [`- and ${mine.length - 10} more: task_list`] : []),
    ...(plan === '' ? [] : [`Plan (revision ${board?.revision}):`, plan.length > PLAN_CHARS ? `${plan.slice(0, PLAN_CHARS)}\n[cut: board_read has all of it]` : plan]),
  ].join('\n');
}

/** What a command typed in pi's own console answers, and the context of a turn. An error is an answer too: it is shown to the person who typed. */
export async function piRoom(deps: PiRoomDeps, who: AgentIdentity, asked: Record<string, unknown>): Promise<{ text: string }> {
  const args = typeof asked.args === 'string' ? asked.args.trim() : '';
  const tasks = deps.tasks();
  switch (asked.command) {
    case 'context':
      return { text: context(deps, who.agent) };
    case 'tasks': {
      if (tasks === null) return { text: 'Tasks are switched off in this room.' };
      const all = open(tasks);
      if (all.length === 0) return { text: 'No open tasks.' };
      const shown = all.slice(0, LIST_MAX).map((task) => `${row(task)}  ${task.assignee === who.agent ? 'this agent' : (task.assignee ?? 'nobody')}`);
      return { text: [...shown, ...(all.length > LIST_MAX ? [`and ${all.length - LIST_MAX} more`] : [])].join('\n') };
    }
    case 'inbox': {
      const mail = deps.waiting(who.agent);
      if (mail.length === 0) return { text: 'No messages waiting.' };
      return { text: mail.slice(0, LIST_MAX).map((m) => `${m.id}  ${line(m.from, 60)}: ${line(m.subject === '' ? m.body : m.subject, 100)}`).join('\n') };
    }
    case 'done': {
      if (tasks === null) return { text: 'Tasks are switched off in this room.' };
      const mine = open(tasks).filter((task) => task.assignee === who.agent);
      const [first = '', ...rest] = args.split(/\s+/);
      const named = /^t\d+$/.test(first);
      const doing = mine.filter((task) => task.status === 'doing');
      const task = named ? mine.find((one) => one.id === first) : doing.length === 1 ? doing[0] : undefined;
      if (task === undefined) return { text: named ? `${first} is not an open task of this agent.` : `Say which task: /done t12. ${mine.length === 0 ? 'This agent has no open task.' : `Open: ${mine.map((one) => one.id).join(', ')}`}` };
      try {
        await deps.finish(who.agent, who.generation, task.id, (named ? rest.join(' ') : args).slice(0, TASK_NOTE_MAX_CHARS));
      } catch (error) {
        return { text: `${task.id} was not changed: ${error instanceof Error ? error.message : String(error)}` };
      }
      return { text: `Done: ${task.id} ${line(task.title, 100)}` };
    }
    case 'log': {
      if (args === '') return { text: 'Say what to look for: /log <words>' };
      const hits = await deps.search(args.slice(0, LOG_QUERY_MAX_CHARS), who.agent);
      if (hits === null) return { text: 'Shared notes are switched off in this room.' };
      return { text: hits.length === 0 ? 'Nothing found in the Shared notes.' : hits.slice(0, LOG_HITS).map((hit) => `${hit.id}  ${line(hit.title, 120)}`).join('\n') };
    }
    default:
      return { text: 'gonogo does not know this command.' };
  }
}
