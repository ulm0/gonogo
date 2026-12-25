/** The names the server and the agents write at the head of a subject, and the word a person reads for each. */
const WIRE_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ['Flight Plan', 'Task'],
  ['Launch Window', 'Schedule'],
  ['Uplink', 'Webhook'],
  ['T-minus', 'Poll'],
  ['Static fire', 'Stress test'],
  ['Relief', 'Hire request'],
  ['Mass Budget', 'Memory'],
  ['Livery', 'Theme'],
];

/**
 * A subject, a reason or an event in the words of the page, for display only (the page, the terminal UI, a chat, a phone): agents and saved messages keep the names on the wire, so an
 * old message reads the same as a new one. Never use it on text that goes back to the server.
 */
export function plainPrefix(text: string): string {
  const reply = /^(?:(?:re|fwd?): ?)*/i.exec(text)?.[0] ?? '';
  const rest = text.slice(reply.length);
  const found = WIRE_PREFIXES.find(([old]) => rest.startsWith(`${old}:`));
  if (found !== undefined) return `${reply}${found[1]}${rest.slice(found[0].length)}`;
  const loop = /^(?:redline: |([a-z0-9-]{1,32}): )loop: (.*) (\d+) times in a row( \(a subagent\))?$/.exec(text);
  if (loop !== null) return `${loop[1] ?? 'It'} made the same call ${loop[3]} times in a row${loop[4] ?? ''}, so gonogo paused it: ${(loop[2] as string).replace(/^mcp__gonogo__/, '')}`;
  return text.replace(/^redline: /, '').replace(/^((?:[a-z0-9-]{1,32}: )?(?:room )?)out of propellant\b/, '$1over budget');
}
