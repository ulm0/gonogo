import { STATE_LABELS } from '../shared/protocol.js';
import type { ActivityItem, AgentView, ExitSummary } from '../shared/protocol.js';

// Words the owner reads, kept out of the components so that they can be tested without a DOM.

/** Shown by the page and by the terminal pane when the server stays away. */
export const SERVER_GONE_TEXT = 'The gonogo server is not reachable. Is it still running? Retrying every 10 s.';

/**
 * What the brief box says once the server took the message: the note of contract 5.8 in plain words (the owner has never
 * heard of a pointer). A note that is not listed gets the generic sentence, so a server that learns a new note cannot
 * put its own jargon in the box. `boss` is the name in the server's notes; `shown` is what the room calls the agent (FLIGHT for the boss).
 */
export function briefSentText(note: string | null, boss: string, shown: string = boss): string {
  if (note === null) return 'Sent.';
  return `Sent. ${plainNote(note, boss, shown)}`;
}

function plainNote(note: string, boss: string, shown: string): string {
  switch (note) {
    case `waiting: ${boss} is starting`:
      return `${shown} is starting and will see it when ready.`;
    case `waiting: ${boss} is working`:
      return `${shown} is working and will see it when its turn ends.`;
    case `waiting: ${boss} needs you`:
      return `${shown} needs you first and will see it after you answer.`;
    case 'waiting: about to type the pointer':
    case 'waiting: confirming the pointer':
      return `${shown} will see it in a moment.`;
    case `waiting: ${boss} is not ready for input`:
      return `${shown} is not ready for input and will see it soon.`;
    case `waiting: ${boss} is restarting`:
      return `${shown} is restarting and will see it afterwards.`;
    case `waiting: ${boss} has not read it yet`:
      return `${shown} has not read it yet; gonogo will remind it.`;
    case `held: text in ${boss}'s input`:
      return `It waits until the text typed in ${shown}'s terminal is sent or cleared.`;
    case 'held: pointer not confirmed within 2 s':
      return `On hold: ${shown} did not pick it up. Check its terminal.`;
    case `held: no hook has reached gonogo from ${boss}; is its folder trusted?`:
      return `On hold: gonogo is not hearing from ${shown}. Is its folder trusted?`;
    default:
      return `${shown} will see it as soon as it can.`;
  }
}

/** The same line while the message goes its way: the hub changes its status and note, and the page holds it live. */
export function briefLiveText(item: Pick<ActivityItem, 'status' | 'note'>, agent: Pick<AgentView, 'name' | 'state'>, shown: string): string {
  switch (item.status) {
    case 'undelivered':
      return item.note ?? 'The message could not be delivered.';
    case 'delivered':
    case 'read':
      if (agent.state === 'working') return `Sent. ${shown} is working on it.`;
      return item.status === 'read' ? `Sent. ${shown} read it.` : `Sent. ${shown} has it.`;
    default:
      return briefSentText(item.note, agent.name, shown);
  }
}

/** What the stopped card adds under "<name> is stopped": the exit text, unless it only repeats that (a stop the owner asked for is just "stopped"). */
export function stoppedCardDetail(exit: ExitSummary | null): string | null {
  if (exit === null || exit.text === '' || exit.text === STATE_LABELS.stopped) return null;
  return exit.text;
}

export { plainPrefix } from '../shared/wire-words.js';

/** The short answers of the server that are not a sentence, in one that says what to do. */
const SHORT_ANSWERS: ReadonlyMap<string, string> = new Map([
  ['internal error', 'gonogo hit an error. The reason is in its log. Try again.'],
  ['unauthorized', 'This tab is not signed in. Log in again.'],
  ['not found', 'This gonogo does not have that. Reload the page: it may be older than the server.'],
  ['method not allowed', 'This gonogo does not have that. Reload the page: it may be older than the server.'],
  ['starting', 'gonogo is starting. Try again in a moment.'],
]);

/** What a refused request says on the page: the server's own sentence, or a sentence in place of a short answer. */
export const plainError = (message: string): string => SHORT_ANSWERS.get(message) ?? message;

const LOAD_LIMIT_NOTE = /^waiting: load limit \((\d+) of (\d+) agents working(?:, (\d+) with no hook for (\d+) min: stale)?\)$/;

/** A note of the hub in the room's words; a note that is not listed is shown as it came. */
export function plainActivityNote(note: string): string {
  const load = LOAD_LIMIT_NOTE.exec(note);
  if (load !== null) return `waiting for the working limit: ${load[1]} of ${load[2]} agents working${load[3] === undefined ? '' : `, ${load[3]} of them silent for ${load[4]} min (stale)`}`;
  return note;
}

/**
 * What a word of the room means and what it was called before 0.29, for the title of the key or chip that shows it (a pointer's hover, and the description a screen reader
 * reads after the name). Help has the long form (docs/guide/glossary.md).
 */
export const GLOSS = {
  maxq: 'Working limit: the most Claude agents that may work at the same time (was Max Q)',
  poll: 'Poll: the agents vote go or no-go before you go ahead (was T-minus)',
  propellant: 'Budget: how many tokens or dollars the room and its agents may use (was Propellant)',
  redline: 'Auto-stop: stops an agent by itself after a loop, an error storm or a budget that is used up (was Redline)',
  relief: 'Hire request: FLIGHT asks to hire an agent; your GO hires it (was Relief)',
  reflect: 'Condense: asks the agent to make its memory file shorter (was Reflect)',
  massBudget: 'Memory: the size of this agent’s memory file (was Mass Budget)',
  staticFire: 'Stress test: the tester agents try to break what you name, before it ships (was Static fire)',
} as const;
