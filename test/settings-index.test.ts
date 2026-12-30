/** The one table of Settings (src/client/settingsIndex.ts): groups, rows, the search of "Find a setting", the old group ids and what a change of group is for Back. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { BUDGET_ROW, DOCKING_ROW, openRules, ROOM_VIEW_ROW, takeRulesTarget } from '../src/client/rulesTarget.js';
import { emptyState, showRules, store } from '../src/client/store.js';
import { featureById, FEATURES } from '../src/shared/features.js';
import { GROUPS, SCOPE_TEXT, SETTINGS, groupAlias, groupById, groupOnOpen, groupStep, rowAbout, scopeNote, searchSettings, settingById, shownGroup } from '../src/client/settingsIndex.js';

/** The brief's table: group, row id, name, in its order. */
const TABLE = `
room project-folder Project folder
room room-view Room view
room theme Theme
room tab-name Name in the tab
room room-rules Instructions for agents
room ritual-template Closing checklist template
room startup Start again after a restart
room get-started Get started
room features Features
agents agents Hired agents
agents model Engine and model
agents permission-mode Permission mode
agents tool-permissions Tool permissions
agents payload Tools and skills
agents global-mcp Your own MCP servers
agents skills Skills registry
agents subagents Subagents
agents coauthor Commit and pull request credit
agents room-keys Environment variables for agents
agents auto-review Auto-review
agents relief Hire requests
agents hold Hold all agents
sandbox sandbox-type Sandbox type
sandbox sandbox-engine Sandbox engine
sandbox sandbox-image Sandbox image
sandbox sandbox-key API key in the sandbox
spending budget Budget
spending maxq Agents at once
spending hops Message hops
notifications notify Browser notifications
notifications push Push to this device
notifications phone-approvals Approve from the phone
connections chat Chat integrations
connections webhooks Webhooks
connections docking Linked servers
connections schedules Schedules
knowledge knowledge Knowledge
knowledge semantic Search by meaning
account password Password
account second-factor Second factor
account passkeys Passkeys
account sessions Sessions
account api-keys API keys
system version Version and updates
system auto-update Update gonogo by itself
system engines Engine updates
system reload Restart after an update
system advanced Advanced
`.trim().split('\n').map((line) => {
  const [group = '', id = '', ...name] = line.split(' ');
  return { group, id, name: name.join(' ') };
});

/** The words of the theme before 0.29 (test/words.test.ts bans them in text people read), any case. */
const THEME_WORDS = /\b(?:redline|uplink|relay|relief|docking|docked|station|propellant|max q|payload|livery|hangar|recorder|downlink|comms|commissioning|clearance|telemetry|clean room|flight rules|launch window|mission log|black box|patch panel|crew|the boss|mail)\b/i;

describe('the groups of Settings', () => {
  it('are the nine of the brief, in its order, each with what it applies to and what is in it', () => {
    expect(GROUPS.map((g) => [g.id, g.name])).toEqual([
      ['room', 'Room'],
      ['agents', 'Agents'],
      ['sandbox', 'Sandbox'],
      ['spending', 'Spending and limits'],
      ['notifications', 'Notifications'],
      ['connections', 'Connections'],
      ['knowledge', 'Knowledge'],
      ['account', 'Account'],
      ['system', 'System'],
    ]);
    for (const g of GROUPS) {
      expect(['This room.', 'Every room of this install.', 'This browser only.'], g.id).toContain(SCOPE_TEXT[g.scope]);
      expect(g.holds, g.id).toMatch(/^[A-Z].{10,68}\.$/);
      expect(g.holds, g.id).not.toMatch(THEME_WORDS);
      expect(groupById(g.id)).toBe(g);
    }
  });

  it('every group has a row and every row has its group', () => {
    for (const g of GROUPS) expect(SETTINGS.some((s) => s.group === g.id), g.id).toBe(true);
    for (const s of SETTINGS) expect(GROUPS.some((g) => g.id === s.group), s.id).toBe(true);
  });

  it('an old id in an address is the new group; one it does not know is Room', () => {
    expect(groupAlias('budget')).toBe('spending');
    expect(groupAlias('auto')).toBe('connections');
    expect(groupAlias('security')).toBe('account');
    for (const g of GROUPS) expect(groupAlias(g.id)).toBe(g.id);
    for (const id of ['', 'nowhere', 'constructor', 'toString', 'Room']) expect(groupAlias(id), id).toBe('room');
  });
});

describe('the rows of Settings', () => {
  it('are the rows of the brief: ids, groups, names and order', () => {
    expect(SETTINGS.map(({ group, id, name }) => ({ group, id, name }))).toEqual(TABLE);
  });

  it('every id is one row, and no row has the id of a group of another name', () => {
    expect(new Set(SETTINGS.map((s) => s.id)).size).toBe(SETTINGS.length);
    for (const s of SETTINGS) expect(settingById(s.id)).toBe(s);
  });

  it('says what each is in one line of plain words', () => {
    for (const s of SETTINGS) {
      expect(s.about.length, `${s.id}: ${s.about}`).toBeLessThanOrEqual(80);
      expect(s.about, s.id).toMatch(/^[A-Z0-9].*\.$/);
      expect(s.about, s.id).not.toMatch(/Asks for your password/);
      expect(`${s.name} ${s.about}`, s.id).not.toMatch(THEME_WORDS);
      expect(s.keywords, s.id).toBe(s.keywords.toLowerCase());
      expect(['Change', 'Open'], s.id).toContain(s.verb);
    }
  });

  it('a feature that gates a row is one of the table of features, and can be switched', () => {
    const gated = Object.fromEntries(SETTINGS.filter((s) => s.feature !== null).map((s) => [s.id, s.feature]));
    expect(gated).toEqual({
      theme: 'livery',
      'ritual-template': 'missions',
      relief: 'relief',
      maxq: 'maxq',
      chat: 'relay',
      webhooks: 'uplink',
      docking: 'docking',
      schedules: 'launch-window',
      knowledge: 'knowledge-anchors',
      semantic: 'semantic-search',
    });
    for (const id of Object.values(gated)) {
      const feature = featureById(id ?? '');
      expect(feature?.wired, String(id)).toBe(true);
      expect(feature?.core, String(id)).toBeUndefined();
    }
  });

  it('knows which rows ask for the password again, and which never do', () => {
    const asks = SETTINGS.filter((s) => s.asksPassword).map((s) => s.id);
    for (const id of ['project-folder', 'room-rules', 'ritual-template', 'features', 'permission-mode', 'tool-permissions', 'payload', 'global-mcp', 'skills', 'room-keys', 'auto-review', 'relief', 'sandbox-type', 'sandbox-engine', 'sandbox-image', 'sandbox-key', 'hops', 'phone-approvals', 'chat', 'webhooks', 'docking', 'knowledge', 'semantic', 'password', 'second-factor', 'passkeys', 'sessions', 'api-keys', 'version', 'auto-update', 'engines', 'advanced', 'maxq']) expect(asks, id).toContain(id);
    for (const id of ['room-view', 'theme', 'tab-name', 'startup', 'get-started', 'subagents', 'coauthor', 'hold', 'budget', 'notify', 'push', 'schedules', 'reload']) expect(asks, id).not.toContain(id);
  });

  it('a row says its scope only when it is not the one of its group', () => {
    const notes = Object.fromEntries(SETTINGS.map((s) => [s.id, scopeNote(s)]).filter(([, note]) => note !== null));
    expect(notes).toEqual({ 'get-started': 'This browser only.', push: 'This device only.', 'phone-approvals': 'This room.' });
    for (const s of SETTINGS.filter((x) => x.group === 'account' || x.group === 'system')) expect(s.scope, s.id).toBe('install');
  });

  it('only the rows that hold a list or actions say Open', () => {
    expect(SETTINGS.filter((s) => s.verb === 'Open').map((s) => s.id)).toEqual(['agents', 'sessions']);
  });
});

describe('Find a setting', () => {
  const first = (text: string): string | undefined => searchSettings(text)[0]?.id;

  it.each([
    ['room rules', 'room-rules'],
    ['room keys', 'room-keys'],
    ['runtime settings', 'advanced'],
    ['login', 'password'],
    ['2fa', 'second-factor'],
    ['TOTP', 'second-factor'],
    ['slack', 'chat'],
    ['bypass', 'permission-mode'],
    ['dark', 'theme'],
    ['dollars', 'budget'],
    ['update', 'version'],
    ['flight rules', 'room-rules'],
    ['redline', 'hold'],
    ['MCP', 'global-mcp'],
    ['permission', 'permission-mode'],
    ['theme', 'theme'],
    ['budget', 'budget'],
    ['password', 'password'],
    ['notifications', 'notify'],
    ['push', 'push'],
    ['webhook', 'webhooks'],
    ['sandbox', 'sandbox-type'],
    ['podman', 'sandbox-engine'],
    ['containerd', 'sandbox-engine'],
    ['project folder', 'project-folder'],
    ['tab name', 'tab-name'],
    ['co-author', 'coauthor'],
    ['passkey', 'passkeys'],
    ['model', 'model'],
    ['restart', 'startup'],
    ['GONOGO_MAX_HOPS', 'hops'],
    ['log level', 'advanced'],
    ['server name', 'docking'],
    ['telegram', 'chat'],
    ['bedrock', 'room-keys'],
    ['log out', 'sessions'],
  ])('%s finds %s first', (text, id) => expect(first(text)).toBe(id));

  it('the pi switches are found by their name, in the Features row', () => {
    for (const { id, label } of FEATURES.filter((f) => f.id.startsWith('pi-'))) expect(searchSettings(label).map((s) => s.id), id).toContain('features');
    for (const text of ['safety net', 'cc-safety-net', 'claude subscription']) expect(first(text), text).toBe('features');
  });

  it('nothing typed finds nothing, and so does a word no row has', () => {
    expect(searchSettings('')).toEqual([]);
    expect(searchSettings('   ')).toEqual([]);
    expect(searchSettings('zzzz')).toEqual([]);
  });

  it('every typed word must match, in the name, the description, the keywords or the name of the group', () => {
    expect(searchSettings('slack zzzz')).toEqual([]);
    expect(searchSettings('account').map((s) => s.id)).toEqual(['password', 'second-factor', 'passkeys', 'sessions', 'api-keys']);
    expect(searchSettings('api keys account').map((s) => s.id)).toEqual(['api-keys']);
    expect(searchSettings('gonogo itself')[0]?.id).toBe('auto-update');
  });

  it('ignores case, accents and spaces around the words', () => {
    expect(first('  SLACK ')).toBe('chat');
    expect(first('thème')).toBe('theme');
    expect(first('Páss')).toBe('password');
  });

  it('a name comes before a keyword, a keyword before a description, and rows of one kind keep the order of the page', () => {
    // "update": four names, in the order of the System group
    expect(searchSettings('update').slice(0, 4).map((s) => s.id)).toEqual(['version', 'auto-update', 'engines', 'reload']);
    // "key": the names first, then the rows that only know the word
    const keys = searchSettings('key').map((s) => s.id);
    expect(keys.slice(0, 3)).toEqual(['sandbox-key', 'passkeys', 'api-keys']);
    expect(keys.indexOf('room-keys')).toBeGreaterThan(2);
    // "password": the row of that name, before every row that asks for it
    expect(first('password')).toBe('password');
  });

  it('every row is found by its own name and by its id', () => {
    for (const s of SETTINGS) {
      expect(searchSettings(s.name).map((x) => x.id), s.name).toContain(s.id);
      expect(first(s.name), s.name).toBe(s.id);
    }
  });
});

describe('the group Settings opens on, and what a change of group is for Back', () => {
  it('a key that names a group opens it; the Settings key opens the last one on a desktop and the list on a phone', () => {
    expect(groupOnOpen('account', 'agents', false)).toBe('account');
    expect(groupOnOpen('account', 'agents', true)).toBe('account');
    expect(groupOnOpen(undefined, 'agents', false)).toBe('agents');
    expect(groupOnOpen(undefined, '', false)).toBe('');
    expect(groupOnOpen(undefined, 'agents', true)).toBe('');
  });

  it('on a desktop a change of group is never a step; on a phone the list and a group are two screens', () => {
    expect(groupStep('', 'agents', false)).toBe(false);
    expect(groupStep('room', 'agents', false)).toBe(false);
    expect(groupStep('', 'agents', true)).toBe(true);
    expect(groupStep('agents', '', true)).toBe(true);
    expect(groupStep('room', 'agents', true)).toBe(false);
    expect(groupStep('', '', true)).toBe(false);
  });
});

describe('a key elsewhere that leads to one row of Settings', () => {
  afterEach(() => {
    takeRulesTarget();
    store.setState(emptyState());
  });

  it('names the row by its id; Settings opens on the group of the row and takes the row once', () => {
    store.setState({ ...emptyState(), view: 'plan', form: { mode: 'hire', position: null }, rulesGroup: 'system' });
    const asked = store.getState().rulesAsked;
    openRules('docking');
    expect(store.getState()).toMatchObject({ view: 'rules', form: null, rulesGroup: 'connections', rulesAsked: asked + 1 });
    expect(takeRulesTarget()).toEqual({ group: 'connections', row: 'docking' });
    expect(takeRulesTarget()).toBeNull();
    // while Settings is open too: the count of asks moves, so Settings looks again
    openRules('budget');
    expect(store.getState()).toMatchObject({ rulesGroup: 'spending', rulesAsked: asked + 2 });
    expect(takeRulesTarget()).toEqual({ group: 'spending', row: 'budget' });
  });

  it('the rows that have a key of their own are rows of the table', () => {
    expect([BUDGET_ROW, DOCKING_ROW, ROOM_VIEW_ROW].map((id) => settingById(id).name)).toEqual(['Budget', 'Linked servers', 'Room view']);
  });

  it('a group opened with no row leaves no row to take', () => {
    showRules('account');
    expect(store.getState()).toMatchObject({ view: 'rules', rulesGroup: 'account' });
    expect(takeRulesTarget()).toBeNull();
  });

  it('the chip of the linked servers, the Account line and the lines of Jump to use them', () => {
    const read = (file: string): string => readFileSync(`src/client/${file}`, 'utf8');
    expect(read('StatusStrip.tsx')).toContain('onClick={() => openRules(DOCKING_ROW)}');
    // Account: the group, with no row forced open
    expect(read('TopBar.tsx')).toContain(`<Item label="Account" run={() => showRules('account')} close={close} />`);
    expect(read('TopBar.tsx')).not.toContain('openRules');
    // the Settings key and the Jump line name no group: the one last used
    expect(read('TopBar.tsx')).toContain('onClick={() => showRules()}');
    expect(read('PatchPanel.tsx')).toContain('\n  rules: showRules,\n');
    expect(read('PatchPanel.tsx')).toMatch(/case 'setting':\n\s+openRules\(act\.row\);/);
    expect(read('PatchPanel.tsx')).toMatch(/case 'propellant':[\s\S]{0,200}openRules\(BUDGET_ROW\);/);
  });
});

describe('what a row says under its name', () => {
  it('is its line, then its scope when that is not the one of its group, then that it asks for the password', () => {
    expect(rowAbout(settingById('tab-name'))).toBe('What the tab of the browser calls this room.');
    expect(rowAbout(settingById('get-started'))).toBe('The first steps above the room. Show them again here. This browser only.');
    expect(rowAbout(settingById('project-folder'))).toBe('The folder on this machine that FLIGHT works in. Asks for your password.');
    expect(rowAbout(settingById('phone-approvals'))).toBe('Answer a permission or a hire request from your phone. This room. Asks for your password.');
  });

  it('says why a row has nothing to change in this install, in place of the password line', () => {
    expect(rowAbout(settingById('auto-update'), 'Only for the Docker install.')).toBe('New versions of gonogo, installed in the hours you set. Only for the Docker install.');
  });

  it('a row whose feature is off says that turning it on asks for the password, whatever the row itself asks', () => {
    expect(rowAbout(settingById('schedules'), null, true)).toBe('Messages sent by themselves at the times you set. Asks for your password.');
    expect(rowAbout(settingById('chat'), null, true)).toBe('Slack, Telegram, GitHub and Linear: messages in and out. Asks for your password.');
  });
});

describe('the screen of Settings', () => {
  it('a desktop shows a group beside the list, Room when the address names none', () => {
    expect(shownGroup('', false)).toBe('room');
    expect(shownGroup('agents', false)).toBe('agents');
  });

  it('a phone shows the list of groups alone until one is chosen', () => {
    expect(shownGroup('', true)).toBeNull();
    expect(shownGroup('system', true)).toBe('system');
  });
});
