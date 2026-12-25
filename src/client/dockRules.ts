/** Docking 2 per-dock rules and the Director's GO on a handoff FLIGHT asks to send (docs/docking-collab-spec.md, section 4 and 6), with no React. */
import type { DockRules, HandoffAsk } from '../shared/protocol.js';

export interface RuleField {
  key: 'handoff' | 'incoming' | 'autoAccept' | 'reportCost' | 'serve' | 'ask';
  label: string;
  /** One plain line: what it does. */
  help: (station: string) => string;
  options: ReadonlyArray<{ value: string; label: string }>;
}

export const RULE_FIELDS: readonly RuleField[] = [
  {
    key: 'handoff',
    label: 'FLIGHT sends tasks to this server',
    help: (s) => `Ask: FLIGHT's every handoff to ${s} waits for your GO, with the whole text that would leave. Allow: it sends without asking. Your own Hand off key always works.`,
    options: [{ value: 'ask', label: 'Ask me first' }, { value: 'allow', label: 'Allow' }],
  },
  {
    key: 'incoming',
    label: 'Tasks that arrive from this server',
    help: (s) => `Take them: a task from ${s} becomes a card for FLIGHT, and you see one line. Refuse: none are taken.`,
    options: [{ value: 'auto', label: 'Take them' }, { value: 'off', label: 'Refuse' }],
  },
  {
    key: 'autoAccept',
    label: 'When this server says it is done',
    help: (s) => `You review the delivery, or the task closes by itself when ${s} delivers it.`,
    options: [{ value: 'false', label: 'I review it' }, { value: 'true', label: 'Close it by itself' }],
  },
  {
    key: 'reportCost',
    label: 'Tell this server what its tasks cost here',
    help: (s) => `Dollars to the cent, as an estimate, nothing else. Off: ${s} sees "cost not reported".`,
    options: [{ value: 'false', label: 'Do not report' }, { value: 'true', label: 'Report' }],
  },
  {
    key: 'ask',
    label: 'FLIGHT asks this server what it knows',
    help: (s) => `Off: only you can ask ${s} (the Ask key of its row). On: FLIGHT can ask it with its own tool; the question leaves for ${s}, and you can read it under What left.`,
    options: [{ value: 'false', label: 'Only me' }, { value: 'true', label: 'FLIGHT too' }],
  },
  {
    key: 'serve',
    label: 'Answer knowledge questions from this server',
    help: (s) => `Only for the entries of the Shared notes and the claims you marked as shareable with ${s}. Off: it gets nothing.`,
    options: [{ value: 'false', label: 'Do not answer' }, { value: 'true', label: 'Answer' }],
  },
];

const BOOLEAN_KEYS: ReadonlyArray<RuleField['key']> = ['autoAccept', 'reportCost', 'serve', 'ask'];

/** The value a select shows (the on/off rules are 'true'/'false'), and the patch a choice makes. */
export const valueOf = (rules: DockRules, key: RuleField['key']): string => String(rules[key]);
export const patchOf = (key: RuleField['key'], value: string): Partial<DockRules> => ({ [key]: BOOLEAN_KEYS.includes(key) ? value === 'true' : value }) as Partial<DockRules>;

export const STALE_HELP = (s: string): string => `A task ${s} accepted and has not touched for this many hours tells FLIGHT. 0 turns it off.`;

/** The staleHours box: a whole number of hours from 0 to 30 days; a message when it is not one. */
export function staleProblem(text: string): string | undefined {
  return /^\d{1,3}$/.test(text.trim()) && Number(text) <= 720 ? undefined : 'Type a whole number of hours, 0 to 720.';
}

/** The box that turns the rule to Allow in the GO of a handoff: the words the spec fixes (outgoing is a new data path). */
export const alwaysText = (station: string): string => `Always for ${station}: FLIGHT can then send tasks, and what it writes in them, to ${station} without asking you.`;

export const askTitle = (ask: HandoffAsk, legend: string): string => `${legend} wants to send a task to ${ask.dockName}`;

/** The whole text that would leave, in the order it is read: the title, then the detail. */
export const askText = (ask: HandoffAsk): string => (ask.detail === '' ? ask.title : `${ask.title}\n\n${ask.detail}`);

/** What else goes with it, one line each: whom it is for, when, how urgent, how much it may spend, and whether the other station may pass it on to a third. */
export function askRows(ask: HandoffAsk): Array<{ label: string; value: string }> {
  return [
    { label: 'For', value: ask.assignee === null ? 'nobody yet: it lands with FLIGHT there' : `${ask.assignee} at ${ask.dockName}` },
    ...(ask.due === null ? [] : [{ label: 'Due', value: ask.due }]),
    ...(ask.priority === 'normal' ? [] : [{ label: 'Priority', value: ask.priority }]),
    ...(ask.budget === null ? [] : [{ label: 'Budget', value: '$' + ask.budget.toFixed(2) + `, enforced by ${ask.dockName}` }]),
    ...(ask.onward ? [{ label: 'Onward', value: `${ask.dockName} may pass it on to another server, with this text` }] : []),
  ];
}

/** The trust toggle of a dock (docs/director-approval-spec.md, PR 2): its name and, under it, what it means, in the spec's words. */
export const TRUST_LABEL = "Trust the approvals of this server's owner";
export const TRUST_TEXT = "Its agents outside a sandbox can read the secret of the link and make one, and so can anyone who takes over that server. They reach your agents' words only, never your step-up or gates.";
