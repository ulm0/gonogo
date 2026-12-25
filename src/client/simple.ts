/** The rules of the Simple room (SimpleRoom.tsx), kept out of the components so that they can be tested without a DOM. */
import { tokenText } from '../shared/fuel.js';
import { FUEL_WINDOWS } from '../shared/protocol.js';
import type { AgentView, Budget, FuelLimits, FuelWindow } from '../shared/protocol.js';
import { reportsAnswer } from './answer.js';
import { consoleMode } from './room.js';

/** The terminal is on the page whatever its key says: something waits in it, the agent is not up, or its answer is only there. */
export const needsTerminal = (agent: AgentView): boolean => !reportsAnswer(agent.provider) || consoleMode(agent) !== 'running';

const PER: Record<FuelWindow, string> = { '5h': 'in 5 hours', day: 'a day', week: 'a week', month: 'a month' };

/** `$10`, `$12.50`: an amount somebody typed, so with cents only when it has some. */
export const limitText = (usd: number): string => `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`;

/** The limits of the room on one line, in dollars and in tokens; `no limit` when there are none. */
export function spendingText(budget: Budget, limits: FuelLimits): string {
  const parts = FUEL_WINDOWS.flatMap((w) => [
    ...(budget[w] === undefined ? [] : [`${limitText(budget[w])} ${PER[w]}`]),
    ...(limits[w] === undefined ? [] : [`${tokenText(limits[w])} tokens ${PER[w]}`]),
  ]);
  return parts.length === 0 ? 'no limit' : `at most ${parts.join(' and ')}`;
}
