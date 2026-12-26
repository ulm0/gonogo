// What the rows of Settings say before they are opened (src/client/settingsBlocksModel.ts): the state, never a list of what is inside.
import { describe, expect, it } from 'vitest';
import {
  agentsNow,
  atOnceNow,
  autoUpdateNow,
  autoUpdateRow,
  budgetNow,
  chatConnected,
  chatNow,
  featureGroupName,
  featureName,
  featuresNow,
  getStartedNow,
  howToUpdate,
  instructionsNow,
  knowledgeNow,
  linkedNow,
  notifyNow,
  phoneNow,
  pushNow,
  roomViewNow,
  schedulesNow,
  tabNameNow,
  templateNow,
  themeNow,
  versionNow,
  webhooksNow,
} from '../src/client/settingsBlocksModel.js';
import { FEATURE_GROUPS } from '../src/shared/features.js';
import { defaultView } from '../src/shared/livery.js';
import type { AutoUpdateView, PropellantView, RelayView, RolloutView } from '../src/shared/protocol.js';

const relay = (over: Partial<RelayView> = {}): RelayView => ({ slack: null, telegram: null, forward: [], phone: 'off', ...over });
const target = { to: 'C01', last: null } as unknown as NonNullable<RelayView['slack']>;
const rollout = (over: Partial<RolloutView> = {}): RolloutView => ({ enabled: true, current: '0.29.0', latest: null, checkedAt: null, newer: false, command: 'npm install -g @ulm0/gonogo@latest', ...over });
const auto = (over: Partial<AutoUpdateView> = {}): AutoUpdateView => ({ enabled: false, source: 'file', available: true, unavailable: null, windows: [], skipped: [], tried: [], note: null, latest: null, waiting: null, plan: null, ...over });

describe('Room', () => {
  it('the room view, the tab name, the two texts and Get started say their state', () => {
    expect(roomViewNow('simple')).toBe('Simple');
    expect(roomViewNow('full')).toBe('Full');
    expect(themeNow(defaultView())).toBe(defaultView().liveries.find((l) => l.slug === defaultView().current)?.name);
    expect(themeNow({ ...defaultView(), current: 'no-such' }).length).toBeGreaterThan(0);
    expect(tabNameNow({ name: 'Review', fallback: 'lab' })).toBe('Review');
    expect(tabNameNow({ name: null, fallback: 'lab' })).toBe('not set, the tab says lab · gonogo');
    expect(tabNameNow({ name: null, fallback: null })).toBe('not set, the tab says gonogo');
    expect(instructionsNow('')).toBe('none written');
    expect(instructionsNow('Branch from main.')).toBe('1 line');
    expect(instructionsNow('a\n\nb\n')).toBe('2 lines');
    expect(templateNow('')).toBe('none');
    expect(templateNow('# only a comment\n\n')).toBe('none');
    expect(templateNow('Tests pass\n# note\nNotes written')).toBe('2 items');
    expect(templateNow(Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n'))).toBe('20 items');
    expect(getStartedNow(new Set())).toBe('shows on an empty room');
    expect(getStartedNow(new Set(['note']))).toBe('shows on an empty room');
    expect(getStartedNow(new Set(['away']))).toBe('put away in this browser');
  });
  it('Features counts what is off, and the agents who is hired', () => {
    expect(featuresNow([])).toBe('all on');
    expect(featuresNow(['maxq'])).toBe('1 off');
    expect(featuresNow(['maxq', 'relay'])).toBe('2 off');
    expect(agentsNow(0)).toBe('none hired');
    expect(agentsNow(3)).toBe('3 hired');
  });
});

describe('Features: the headings and the names are those of the groups and rows of Settings', () => {
  it('a group that means the same as a group of Settings has its name; the others keep theirs', () => {
    expect(FEATURE_GROUPS.map(featureGroupName)).toEqual(['Room', 'Records', 'Spending and limits', 'Work', 'Connections', 'Look']);
  });
  it('Knowledge has one name', () => {
    expect(featureName('knowledge-anchors')).toBe('Knowledge');
    expect(featureName('semantic-search')).toBe('Search by meaning');
    expect(featureName('relay')).toBe('Chat integrations');
    expect(featureName('phone-approvals')).toBe('Approve from the phone');
    expect(featureName('no-such')).toBe('no-such');
  });
});

describe('Spending and limits', () => {
  const view = (budget: PropellantView['cost']['room']['budget'], limits: PropellantView['room']['limits']): Pick<PropellantView, 'room' | 'cost'> =>
    ({ room: { used: { '5h': 0, day: 0, week: 0, month: 0 }, limits }, cost: { room: { budget } } }) as unknown as Pick<PropellantView, 'room' | 'cost'>;
  it('the budget says the limits that are set, or "no limit"', () => {
    expect(budgetNow(view({}, {}))).toBe('no limit');
    expect(budgetNow(view({ day: 5 }, {}))).toBe('$5 a day');
    expect(budgetNow(view({}, { '5h': 200_000 }))).toBe('200k tokens in 5 hours');
    expect(budgetNow(view({ day: 5 }, { '5h': 200_000 }))).toBe('200k tokens in 5 hours, $5 a day');
  });
  it('agents at once', () => {
    expect(atOnceNow(null)).toBe('no limit');
    expect(atOnceNow(2)).toBe('at most 2');
  });
});

describe('Notifications', () => {
  it('this browser: on, off, blocked by the browser, not supported', () => {
    expect(notifyNow('on')).toBe('on in this browser');
    expect(notifyNow('off')).toBe('off');
    expect(notifyNow('denied')).toBe('blocked by the browser');
    expect(notifyNow('unsupported')).toBe('not supported by this browser');
    expect(notifyNow('insecure')).toBe('needs https');
    expect(notifyNow('needs-permission')).toBe('on, the browser has not been asked');
  });
  it('push: this device, and how many devices get one', () => {
    expect(pushNow('on', 1)).toBe('on for this device');
    expect(pushNow('on', 3)).toBe('on for this device, 3 devices in all');
    expect(pushNow('off', 0)).toBe('off');
    expect(pushNow('off', 2)).toBe('off for this device, on for 2 others');
    expect(pushNow('off', 1)).toBe('off for this device, on for 1 other');
    expect(pushNow('denied', 0)).toBe('blocked by the browser');
    expect(pushNow('install-first', 0)).toBe('add gonogo to the Home Screen first');
    expect(pushNow('unsupported', 0)).toBe('not supported by this browser');
    expect(pushNow('insecure', 0)).toBe('needs https');
  });
  it('approving from the phone', () => {
    expect(phoneNow('off')).toBe('off');
    expect(phoneNow('telegram')).toBe('Telegram buttons');
    expect(phoneNow('remote-control')).toBe('Claude app');
    expect(phoneNow('both')).toBe('Telegram buttons and Claude app');
  });
});

describe('Connections', () => {
  it('a chat service is connected when gonogo can post to it or it has a webhook', () => {
    expect(chatConnected(relay(), [])).toEqual([]);
    expect(chatConnected(relay({ slack: target }), [{ kind: 'github' }, { kind: 'generic' }])).toEqual(['slack', 'github']);
    expect(chatConnected(null, [{ kind: 'telegram' }])).toEqual(['telegram']);
  });
  it('the row names the connected services, in the order of the tabs, or says none', () => {
    expect(chatNow(relay(), [])).toBe('none connected');
    expect(chatNow(relay(), [{ kind: 'generic' }])).toBe('none connected');
    expect(chatNow(relay({ telegram: target, slack: target }), [{ kind: 'linear' }, { kind: 'github' }])).toBe('Slack, Telegram, GitHub, Linear');
    expect(chatNow(relay({ slack: target }), [{ kind: 'github' }])).toBe('Slack, GitHub');
  });
  it('webhooks, linked servers and schedules are counted, and "none" when there are none', () => {
    expect(webhooksNow([])).toBe('none');
    expect(webhooksNow([{ enabled: true }])).toBe('1 webhook');
    expect(webhooksNow([{ enabled: true }, { enabled: false }])).toBe('2 webhooks, 1 off');
    expect(linkedNow([])).toBe('none');
    expect(linkedNow([{ status: 'ok' }])).toBe('1 server');
    expect(linkedNow([{ status: 'ok' }, { status: 'down' }])).toBe('2 servers, 1 not answering');
    expect(schedulesNow([])).toBe('none');
    expect(schedulesNow([{ enabled: true }, { enabled: true }])).toBe('2 schedules');
    expect(schedulesNow([{ enabled: false }])).toBe('1 schedule, 1 off');
  });
});

describe('Knowledge', () => {
  it('says on and how many repositories', () => {
    expect(knowledgeNow({ enabled: false, repos: [] })).toBe('off');
    expect(knowledgeNow({ enabled: true, repos: [] })).toBe('on, no repository yet');
    expect(knowledgeNow({ enabled: true, repos: [{}] })).toBe('on, 1 repository');
    expect(knowledgeNow({ enabled: true, repos: [{}, {}] })).toBe('on, 2 repositories');
  });
});

describe('System', () => {
  it('the version, and the newer one when it is out', () => {
    expect(versionNow('0.29.0', null)).toBe('0.29.0');
    expect(versionNow('0.29.0', rollout({ enabled: false }))).toBe('0.29.0, the daily check is off');
    expect(versionNow('0.29.0', rollout())).toBe('0.29.0, not checked yet');
    expect(versionNow('0.29.0', rollout({ checkedAt: 1, latest: '0.29.0' }))).toBe('0.29.0, up to date');
    expect(versionNow('0.29.0', rollout({ checkedAt: 1, latest: '0.30.0', newer: true }))).toBe('0.29.0, 0.30.0 is out');
    expect(versionNow('', null)).toBeNull();
  });

  it('one line on how to update this install, from what the server said of it', () => {
    expect(howToUpdate(rollout({ install: 'npm', canUpdate: true }), true)).toBe('Installed with npm. When a newer version is out, press the version in the top bar and then Update, or run: npm install -g @ulm0/gonogo@latest');
    expect(howToUpdate(rollout({ install: 'pnpm', canUpdate: true, command: 'pnpm add -g @ulm0/gonogo@0.30.0' }), true)).toBe('Installed with pnpm. When a newer version is out, press the version in the top bar and then Update, or run: pnpm add -g @ulm0/gonogo@0.30.0');
    expect(howToUpdate(rollout({ install: 'brew', command: 'brew upgrade gonogo' }), true)).toBe('Installed with Homebrew. To update, run in a terminal: brew upgrade gonogo');
    expect(howToUpdate(rollout({ install: 'docker', canUpdate: true, selfUpdate: true, command: 'docker compose pull && docker compose up -d' }), true)).toBe(
      'Docker install. When a newer version is out, press the version in the top bar and then Update: it pulls the new image and restarts this container.',
    );
    expect(howToUpdate(rollout({ install: 'docker', canUpdate: true, command: 'docker compose pull && docker compose up -d' }), true)).toBe('Docker install with an update hook. When a newer version is out, press the version in the top bar and then Update.');
    expect(howToUpdate(rollout({ install: 'docker', command: 'docker compose pull && docker compose up -d' }), true)).toBe('Docker install. To update, run on the host, in the folder of compose.yaml: docker compose pull && docker compose up -d');
    expect(howToUpdate(rollout({ install: 'clone', command: 'git pull && pnpm install && pnpm build' }), true)).toBe('Running from a git checkout. To update, run in a terminal: git pull && pnpm install && pnpm build');
    expect(howToUpdate(rollout({ install: 'dlx', command: 'pnpm dlx @ulm0/gonogo@latest' }), true)).toBe('Started with pnpm dlx: nothing is installed here, and the next run fetches the newest version.');
    expect(howToUpdate(rollout({ install: 'other', command: 'pnpm add -g @ulm0/gonogo@latest' }), true)).toBe('How this gonogo was installed is not known. Check this command before you run it: pnpm add -g @ulm0/gonogo@latest');
    // an older server names no install type: the command is all the page knows
    expect(howToUpdate(rollout({ command: 'npm install -g @ulm0/gonogo@latest' }), true)).toBe('To update, run in a terminal: npm install -g @ulm0/gonogo@latest');
  });
  it('a room other than main is updated from main, and a server that says nothing gets the command of the terminal', () => {
    expect(howToUpdate(rollout({ install: 'npm', canUpdate: true }), false)).toBe('One gonogo runs every room: update it from the main room.');
    expect(howToUpdate(null, true)).toBe('To see how to update, run in a terminal: gonogo update');
  });

  it('Update gonogo by itself: the row is drawn only where the block has something to show, and says why not', () => {
    expect(autoUpdateRow(auto())).toEqual({ show: true, why: null });
    expect(autoUpdateRow(auto({ available: false, unavailable: 'auto-update is for the Docker install' }))).toEqual({ show: false, why: 'Only for the Docker install.' });
    expect(autoUpdateRow(auto({ available: false, unavailable: 'only room main updates' }))).toEqual({ show: false, why: 'Only in the main room.' });
    // a room other than main answers 404, and so does an older server: there is no view
    expect(autoUpdateRow(null)).toEqual({ show: false, why: 'Only for the Docker install, in the main room.' });
    // Docker, but the socket is missing: the block says what is missing, so the row opens
    expect(autoUpdateRow(auto({ available: false, unavailable: 'needs the Docker socket' }))).toEqual({ show: true, why: null });
  });
  it('and what it says when it is drawn', () => {
    expect(autoUpdateNow(auto())).toBe('off');
    expect(autoUpdateNow(auto({ enabled: true }))).toBe('on');
    expect(autoUpdateNow(auto({ enabled: true, plan: { version: '0.29.1', startsAt: 0 } }))).toBe('on, 0.29.1 is next');
    expect(autoUpdateNow(auto({ available: false, unavailable: 'needs the Docker socket' }))).toBe('not available here');
    expect(autoUpdateNow(auto({ enabled: true, available: false, unavailable: 'needs the Docker socket' }))).toBe('not available here');
  });
});
