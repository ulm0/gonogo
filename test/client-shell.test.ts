import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultView } from '../src/shared/livery.js';
import type { AgentView, PollView } from '../src/shared/protocol.js';
import { briefedBoss, commands, commissioningSteps, fuzzyCost, isBriefKey, isPanelKey, matchCommands, nextStep, readMarks, showCommissioning, stepIndex, VIEW_NAMES } from '../src/client/shell.js';
import type { CommandInput } from '../src/client/shell.js';
import { COMMS_NAMES, commsName } from '../src/client/inbox.js';
import { plainError, plainPrefix } from '../src/client/wording.js';
import { NO_PROPELLANT } from '../src/client/store.js';
import { SETTINGS } from '../src/client/settingsIndex.js';

function agent(name: string, extra: Partial<AgentView> = {}): AgentView {
  return { name, boss: false, provider: 'claude', position: null, state: 'idle', transition: null, ...extra } as AgentView;
}

const flight = agent('flight', { boss: true, position: 'flight' });
const ana = agent('ana', { position: 'fido' });
const input = (extra: Partial<CommandInput> = {}): CommandInput => ({ agents: [flight, ana], legends: { flight: 'FLIGHT', ana: 'FIDO' }, poll: null, unread: 0, livery: defaultView(), ...extra });
const ids = (extra: Partial<CommandInput> = {}): string[] => commands(input(extra)).map((c) => c.id);

describe('Jump panel lines', () => {
  it('has every console by its call sign, every view, and the actions that can run', () => {
    const list = commands(input());
    expect(list.find((c) => c.id === 'console:ana')?.label).toBe('Open FIDO');
    for (const view of Object.keys(VIEW_NAMES).filter((v) => v !== 'comms')) expect(list.map((c) => c.id)).toContain(`view:${view}`);
    expect(list.map((c) => c.id)).toEqual(expect.arrayContaining(['comms:inbox', 'comms:traffic', 'comms:threads']));
    expect(ids()).toEqual(expect.arrayContaining(['hire', 'brief', 'poll', 'livery:night-shift', 'livery:low-ink', 'livery:low-ink-dark', 'livery:high-contrast', 'livery:high-contrast-dark']));
    // the livery in use is not offered, nor reading an empty inbox
    expect(ids()).not.toContain('livery:instrument');
    expect(ids()).not.toContain('read');
    expect(ids({ unread: 2 })).toContain('read');
  });

  it('has a Rooms line only in a room behind the rooms supervisor', () => {
    expect(ids()).not.toContain('rooms');
    expect(commands(input({ inRoom: true })).find((x) => x.id === 'rooms')).toMatchObject({ label: 'Rooms', group: 'Action', act: { kind: 'rooms' } });
  });

  it('has a Docs line that opens the online docs', () => {
    expect(commands(input()).find((x) => x.id === 'docs')).toMatchObject({ label: 'Docs', group: 'Action', act: { kind: 'docs' } });
  });

  it('has a Help line, in the app, which the old word for the page of the words finds first', () => {
    const list = commands(input());
    expect(list.find((x) => x.id === 'help')).toMatchObject({ group: 'Action', act: { kind: 'help' } });
    expect(matchCommands(list, 'glossary')[0]?.id).toBe('help');
    expect(matchCommands(list, 'help')[0]?.id).toBe('help');
  });

  it('offers a poll only when one can start and somebody can answer it', () => {
    expect(ids({ agents: [flight] })).not.toContain('poll');
    expect(ids({ agents: [flight, agent('ana', { state: 'stopped' })] })).not.toContain('poll');
    expect(ids({ poll: { status: 'open' } as PollView })).not.toContain('poll');
    expect(ids({ agents: [ana] })).not.toContain('brief');
  });
});

describe('fuzzy match', () => {
  it('needs the letters in order, any case', () => {
    expect(fuzzyCost('fpl', 'Flight Plan')).not.toBeNull();
    expect(fuzzyCost('FLIGHT', 'flight plan')).toBe(0);
    expect(fuzzyCost('lpf', 'Flight Plan')).toBeNull();
    expect(fuzzyCost('', 'anything')).toBe(0);
  });

  it('ranks word starts and runs first, keeps the panel order on a tie, and finds hidden words last', () => {
    const list = commands(input());
    expect(matchCommands(list, 'fp')[0]?.label).toBe('Tasks');
    expect(matchCommands(list, 'ml')[0]?.label).toBe('Shared notes');
    expect(matchCommands(list, 'down')[0]?.label).toBe('Inbox');
    expect(matchCommands(list, 'party')[0]?.label).toBe('Threads');
    expect(matchCommands(list, 'loop')[0]?.label).toBe('All messages');
    expect(matchCommands(list, 'settings')[0]?.label).toBe('Settings');
    expect(matchCommands(list, 'ana')[0]?.label).toBe('Open FIDO');
    // with nothing typed: every line but the themes and the rows of Settings, which are most of the list and come with a letter or two
    expect(matchCommands(list, ' ')).toEqual(list.filter((c) => !c.id.startsWith('livery:') && !c.id.startsWith('setting:')));
    expect(list.length - matchCommands(list, '').length).toBe(5 + SETTINGS.length);
    expect(matchCommands(list, 'night')[0]?.label).toBe('Apply theme Night Shift');
    expect(matchCommands(list, 'zzzz')).toEqual([]);
  });

  // the names before 0.29: whoever learned one still gets where it led
  it.each([
    ['Downlink', 'Inbox'],
    ['Comms', 'Inbox'],
    ['Comm Loop', 'All messages'],
    ['Traffic', 'All messages'],
    ['Party Line', 'Threads'],
    ['Plot Board', 'Plan'],
    ['Black Box', 'Audit log'],
    ['Hangar', 'Files'],
    ['Recorder', 'Git'],
    ['Post-Flight Review', 'Git'],
    ['Launch Window', 'Schedules'],
    ['Flight Plan', 'Tasks'],
    ['Mission Log', 'Shared notes'],
    ['Star Chart', 'Shared notes'],
    ['Livery', 'Theme'],
    ['Sequence', 'Room'],
    ['Operations', 'Room'],
    ['Consoles', 'Room'],
    ['Link up', 'Room'],
    ['Flight Rules', 'Settings'],
    ['Redline', 'Settings: Hold all agents'],
    ['Max Q', 'Settings: Agents at once'],
    ['Payload', 'Settings: Tools and skills'],
    ['Uplink', 'Settings: Webhooks'],
    ['Relay', 'Settings: Chat integrations'],
    ['Docking', 'Settings: Linked servers'],
    ['Station', 'Settings: Linked servers'],
    ['Relief', 'Settings: Hire requests'],
    ['Clean Room', 'Settings: Sandbox type'],
    ['Clearance', 'Settings: Environment variables for agents'],
    ['Commissioning', 'Settings: Get started'],
    ['Mass Budget', 'Settings'],
    ['Reflect', 'Settings'],
    ['Telemetry', 'Settings'],
    ['Propellant', 'Budget: prices'],
    ['Propellant: prices', 'Budget: prices'],
    ['Propellant: budget', 'Budget: limits'],
    ['T-minus', 'Start a go/no-go poll'],
    ['Static fire', 'Start a go/no-go poll'],
    ['Staff a console', 'Hire agent'],
    ['Mark the Downlink read', 'Mark the inbox read'],
    ['Apply livery', 'Apply theme Night Shift'],
  ])('finds the old name %s first at %s', (old, label) => {
    expect(matchCommands(commands(input({ unread: 1 })), old)[0]?.label).toBe(label);
  });

  it('has one line for every row of Settings, which opens that row; a row whose feature is off keeps its line', () => {
    const list = commands(input({ off: ['livery', 'missions', 'relief', 'maxq', 'relay', 'uplink', 'docking', 'launch-window', 'knowledge-anchors', 'semantic-search'] }));
    for (const s of SETTINGS) expect(list.find((c) => c.id === `setting:${s.id}`), s.id).toEqual({ id: `setting:${s.id}`, label: `Settings: ${s.name}`, group: 'Setting', also: s.keywords, act: { kind: 'setting', row: s.id } });
    expect(list.filter((c) => c.act.kind === 'setting')).toHaveLength(SETTINGS.length);
    // the line of the whole view and the two of the budget are still there
    expect(list.map((c) => c.id)).toEqual(expect.arrayContaining(['view:rules', 'propellant:prices', 'propellant:budget']));
    expect(list.findIndex((c) => c.id === 'view:rules')).toBeLessThan(list.findIndex((c) => c.act.kind === 'setting'));
  });

  // the plain words of a setting find its row, before any other line
  it.each([
    ['password', 'Password'],
    ['login', 'Password'],
    ['2fa', 'Second factor'],
    ['totp', 'Second factor'],
    ['second factor', 'Second factor'],
    ['passkey', 'Passkeys'],
    ['notifications', 'Browser notifications'],
    ['push', 'Push to this device'],
    ['webhook', 'Webhooks'],
    ['slack', 'Chat integrations'],
    ['sandbox', 'Sandbox type'],
    ['features', 'Features'],
    ['project folder', 'Project folder'],
    ['tab name', 'Name in the tab'],
    ['knowledge', 'Knowledge'],
    ['co-author', 'Commit and pull request credit'],
    ['subagents', 'Subagents'],
    ['phone', 'Approve from the phone'],
    ['linked servers', 'Linked servers'],
    ['hire requests', 'Hire requests'],
    ['model', 'Engine and model'],
    ['mcp', 'Your own MCP servers'],
    ['version', 'Version and updates'],
    ['update', 'Version and updates'],
    ['restart', 'Start again after a restart'],
    ['search', 'Search by meaning'],
    ['room view', 'Room view'],
    ['permission', 'Permission mode'],
    ['bypass', 'Permission mode'],
    ['room rules', 'Instructions for agents'],
    ['room keys', 'Environment variables for agents'],
    ['runtime settings', 'Advanced'],
  ])('%s finds Settings: %s first', (typed, name) => {
    expect(matchCommands(commands(input({ unread: 1 })), typed)[0]?.label).toBe(`Settings: ${name}`);
  });

  it('a view or an action of the same word comes before the row of Settings', () => {
    const list = commands(input({ unread: 1 }));
    expect(matchCommands(list, 'budget').slice(0, 3).map((c) => c.label)).toEqual(['Budget: prices', 'Budget: limits', 'Settings: Budget']);
    expect(matchCommands(list, 'dollars')[0]?.label).toBe('Budget: prices');
    expect(matchCommands(list, 'theme')[0]?.label).toBe('Theme');
    expect(matchCommands(list, 'schedules').slice(0, 2).map((c) => c.label)).toEqual(['Schedules', 'Settings: Schedules']);
    expect(matchCommands(list, 'hold').slice(0, 2).map((c) => c.label)).toEqual(['ALL STOP: hold every agent', 'Settings: Hold all agents']);
    expect(matchCommands(list, 'settings').slice(0, 2).map((c) => c.label)).toEqual(['Settings', 'Settings: Project folder']);
  });

  it('finds a word wherever it is in the text, not only where its first letter is first', () => {
    expect(fuzzyCost('factor', 'settings: second factor')).toBe(1);
    expect(fuzzyCost('clearance', 'room keys env secrets clearance')).toBe(1);
    expect(fuzzyCost('ab', 'a x ab')).toBe(1);
    expect(fuzzyCost('abz', 'a x ab')).toBeNull();
  });

  it('finds every new name first too', () => {
    const list = commands(input({ unread: 1 }));
    for (const [view, name] of Object.entries(VIEW_NAMES)) if (view !== 'comms') expect(matchCommands(list, name)[0]?.id).toBe(`view:${view}`);
    for (const [tab, name] of Object.entries(COMMS_NAMES)) expect(matchCommands(list, name)[0]?.id).toBe(`comms:${tab}`);
    expect(matchCommands(list, 'hire')[0]?.label).toBe('Hire agent');
  });

  it('calls the Messages view the same on its key', () => {
    expect(commsName(0)).toBe(VIEW_NAMES.comms);
  });
});

describe('names on the wire, in the words of the page', () => {
  it.each([
    ['Flight Plan: t1 assigned to you: Fix it', 'Task: t1 assigned to you: Fix it'],
    ['Launch Window: nightly: report', 'Schedule: nightly: report'],
    ['Uplink: ci', 'Webhook: ci'],
    ['T-minus: all go', 'Poll: all go'],
    ['Static fire: the login', 'Stress test: the login'],
    ['Relief: guido is hired', 'Hire request: guido is hired'],
    ['Mass Budget: condense your memory file', 'Memory: condense your memory file'],
    ['Livery: design request', 'Theme: design request'],
    ['Re: Fwd: Uplink: ci', 'Re: Fwd: Webhook: ci'],
    ['redline: loop: Bash: ls 5 times in a row', 'It made the same call 5 times in a row, so gonogo paused it: Bash: ls'],
    ['flight: loop: mcp__gonogo__read_messages 5 times in a row', 'flight made the same call 5 times in a row, so gonogo paused it: read_messages'],
    ['ana: loop: Bash: npm test 6 times in a row (a subagent)', 'ana made the same call 6 times in a row (a subagent), so gonogo paused it: Bash: npm test'],
    ['redline: room out of propellant: 2M of 1M tokens in day', 'room over budget: 2M of 1M tokens in day'],
    ['ana: out of propellant: 2M of 1M tokens in 5h', 'ana: over budget: 2M of 1M tokens in 5h'],
  ])('shows %s as %s', (wire, shown) => {
    expect(plainPrefix(wire)).toBe(shown);
  });

  it('leaves any other text alone', () => {
    for (const text of ['', 'Fix the Uplink: it is slow', 'Uplinks: three', 'The Livery is nice', 'Redline', 'we ran out of propellant', 'Re: hello', 'on hold', 'loop: it failed 5 times in a row']) expect(plainPrefix(text)).toBe(text);
  });
});

describe('the short answers of the server, in a sentence', () => {
  it.each([
    ['internal error', 'gonogo hit an error. The reason is in its log. Try again.'],
    ['unauthorized', 'This tab is not signed in. Log in again.'],
    ['not found', 'This gonogo does not have that. Reload the page: it may be older than the server.'],
    ['method not allowed', 'This gonogo does not have that. Reload the page: it may be older than the server.'],
    ['starting', 'gonogo is starting. Try again in a moment.'],
  ])('%s', (wire, shown) => expect(plainError(wire)).toBe(shown));

  it('leaves a written sentence, and a word that only looks like a key, alone', () => {
    for (const text of ['', 'agent "ana" not found', 'The server answered 502.', 'constructor', 'Could not reach the gonogo server.']) expect(plainError(text)).toBe(text);
  });

  it('is what every caller of the API puts around the text of the server', () => {
    const api = readFileSync('src/client/api.ts', 'utf8');
    expect(api.match(/plainError\(error\.error\) : `The server answered/g)).toHaveLength(3);
    expect(api.match(/`The server answered/g)).toHaveLength(3);
  });
});

describe('Jump panel keys', () => {
  const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }>) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
  it('opens on Cmd+K and Ctrl+K only', () => {
    expect(isPanelKey(key('k', { metaKey: true }))).toBe(true);
    expect(isPanelKey(key('K', { ctrlKey: true }))).toBe(true);
    expect(isPanelKey(key('k', {}))).toBe(false);
    expect(isPanelKey(key('k', { ctrlKey: true, shiftKey: true }))).toBe(false);
  });

  it('knows the brief key: B with Cmd or Ctrl, no Alt or Shift', () => {
    expect(isBriefKey(key('b', { metaKey: true }))).toBe(true);
    expect(isBriefKey(key('B', { ctrlKey: true }))).toBe(true);
    expect(isBriefKey(key('b', {}))).toBe(false);
    expect(isBriefKey(key('b', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isBriefKey(key('b', { metaKey: true, altKey: true }))).toBe(false);
    expect(isBriefKey(key('k', { ctrlKey: true }))).toBe(false);
  });

  it('moves with the arrows and wraps', () => {
    expect(stepIndex(0, 3, 'ArrowDown')).toBe(1);
    expect(stepIndex(2, 3, 'ArrowDown')).toBe(0);
    expect(stepIndex(0, 3, 'ArrowUp')).toBe(2);
    expect(stepIndex(1, 3, 'End')).toBe(2);
    expect(stepIndex(1, 3, 'Home')).toBe(0);
    expect(stepIndex(0, 0, 'ArrowDown')).toBe(-1);
  });
});

describe('Get started', () => {
  it('reads only the marks it knows, and survives bad storage', () => {
    expect([...readMarks('["away","note","bogus"]')]).toEqual(['away', 'note']);
    expect(readMarks('{')).toEqual(new Set());
    expect(readMarks('"away"')).toEqual(new Set());
    expect(readMarks(null)).toEqual(new Set());
  });

  it('shows on a room with FLIGHT alone, until it is put away', () => {
    expect(showCommissioning([flight], new Set())).toBe(true);
    expect(showCommissioning([], new Set())).toBe(true);
    expect(showCommissioning([flight, ana], new Set())).toBe(false);
    expect(showCommissioning([flight], new Set(['away']))).toBe(false);
  });

  it('ticks each step from the state of the room and this browser', () => {
    const done = (s: ReturnType<typeof commissioningSteps>): string[] => s.filter((x) => x.done).map((x) => x.id);
    expect(done(commissioningSteps([agent('flight', { boss: true, state: 'needs_you' })], NO_PROPELLANT, defaultView(), new Set()))).toEqual([]);
    const limited = { ...NO_PROPELLANT, room: { ...NO_PROPELLANT.room, limits: { day: 1_000_000 } } };
    expect(done(commissioningSteps([flight], limited, { ...defaultView(), current: 'night-shift' }, new Set(['note']), true))).toEqual(['flight', 'brief', 'note', 'propellant', 'livery']);
    expect(done(commissioningSteps([flight], limited, { ...defaultView(), current: 'night-shift' }, new Set(['note'])))).toEqual(['flight', 'note', 'propellant', 'livery']);
    // a budget in dollars is a budget too
    const dollars = { ...NO_PROPELLANT, cost: { ...NO_PROPELLANT.cost, room: { ...NO_PROPELLANT.cost.room, budget: { day: 10 } } } };
    expect(done(commissioningSteps([flight], dollars, defaultView(), new Set()))).toEqual(['flight', 'propellant']);
    // a FLIGHT that is still starting, or that needs you (a startup question, a sign-in that is missing), is not staffed
    expect(done(commissioningSteps([agent('flight', { boss: true, state: 'starting' })], NO_PROPELLANT, defaultView(), new Set()))).toEqual([]);
    expect(done(commissioningSteps([flight], NO_PROPELLANT, defaultView(), new Set(['livery'])))).toEqual(['flight', 'livery']);
  });

  it('has one next step: FLIGHT, the brief, the note, then the two that can wait, then none', () => {
    const next = (briefed: boolean, marks: ('note' | 'livery')[], boss = flight): string | null => nextStep(commissioningSteps([boss], NO_PROPELLANT, defaultView(), new Set(marks), briefed))?.id ?? null;
    expect(next(false, [], agent('flight', { boss: true, state: 'starting' }))).toBe('flight');
    expect(next(false, [])).toBe('brief');
    expect(next(true, [])).toBe('note');
    expect(next(true, ['note'])).toBe('propellant');
    expect(nextStep([{ id: 'flight', done: true }, { id: 'note', done: true }])).toBeNull();
  });

  it('counts FLIGHT as briefed once you sent it a message, not when somebody else did', () => {
    const sent = (from: string, to: string) => ({ from, to }) as never;
    expect(briefedBoss([flight, ana], [])).toBe(false);
    expect(briefedBoss([flight, ana], [sent('ana', 'flight'), sent('user', 'ana')])).toBe(false);
    expect(briefedBoss([flight, ana], [sent('user', 'flight')])).toBe(true);
    expect(briefedBoss([], [sent('user', 'flight')])).toBe(false);
  });
});
