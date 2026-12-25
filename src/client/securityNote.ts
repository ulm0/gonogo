/** The security note of the first screens (Rules.tsx): only what applies to this page now, and first whether the reader must do anything. */
import { UNATTENDED_MODES } from '../shared/protocol.js';
import type { AgentView } from '../shared/protocol.js';

export interface NoteFacts {
  /** The state of the login, null while the server has not said it. */
  login: string | null;
  /** The class of the address this page is open on: loopback, private or public. */
  host: string;
  https: boolean;
  /** The agents that work without asking, outside a sandbox. */
  unasked: readonly string[];
  /** Another gonogo server is linked to this one. */
  linked: boolean;
}

/** The agents that work without asking, outside a sandbox. */
export const unaskedAgents = (agents: readonly AgentView[]): string[] => agents.filter((a) => UNATTENDED_MODES.has(a.mode) && a.cleanRoom === null).map((a) => a.name);

/** `server`: the class the server gives the connection. In a container it sees the gateway of Docker, not that the page is open on this computer. */
export const pageHost = (hostname: string, server: string): string => (/^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname) ? 'loopback' : server);

export function securityNote(facts: NoteFacts): { todo: string | null; lines: string[] } {
  const { login, host, https, unasked, linked } = facts;
  const one = unasked.length === 1;
  const names = one ? unasked[0] : `${unasked.slice(0, -1).join(', ')} and ${unasked.at(-1)}`;
  const check = unasked.length === 0 ? null : `To check: ${names} ${one ? 'runs commands and changes' : 'run commands and change'} files without asking you. If you do not want that, edit ${one ? 'it' : 'them'}.`;
  const todo =
    login === null
      ? null
      : login !== 'account'
        ? 'To do: set up your login. Until then, anyone who has the address gonogo printed can use this room.'
        : host === 'private' && !https
          ? 'To do: put HTTPS in front of gonogo, or use this address only on a network you trust. Others on it can read your password.'
          : (check ?? 'You do not have to do anything.');
  return {
    todo,
    lines: [
      ...(check === null || todo === null || todo === check ? [] : [check]),
      'Your agents run as you: they can read every file you can, and the keys gonogo keeps.',
      ...(host === 'loopback' ? ['To open this page from another device, use HTTPS or a private network.'] : []),
      ...(linked ? ['Agents of a linked server can write to yours: link only with people you trust.'] : []),
    ],
  };
}
