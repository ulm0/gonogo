/** The security note of the first screens (Rules.tsx): only what applies to this page now, and first whether the reader must do anything. */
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

export function securityNote(facts: NoteFacts): { todo: string | null; lines: string[] } {
  const { login, host, https, unasked, linked } = facts;
  const one = unasked.length === 1;
  const names = one ? unasked[0] : `${unasked.slice(0, -1).join(', ')} and ${unasked.at(-1)}`;
  const todo =
    login === null
      ? null
      : login !== 'account'
        ? 'To do: set up your login. Until then, anyone who has the address gonogo printed can use this room.'
        : host === 'private' && !https
          ? 'To do: put HTTPS in front of gonogo, or use this address only on a network you trust. Others on it can read your password.'
          : unasked.length > 0
            ? `To check: ${names} ${one ? 'runs commands and changes' : 'run commands and change'} files without asking you. If you do not want that, edit ${one ? 'it' : 'them'}.`
            : 'You do not have to do anything.';
  return {
    todo,
    lines: [
      'Your agents run as you: they can read every file you can, and the keys gonogo keeps.',
      ...(host === 'loopback' ? ['To open this page from another device, use HTTPS or a private network.'] : []),
      ...(linked ? ['Agents of a linked server can write to yours: link only with people you trust.'] : []),
    ],
  };
}
