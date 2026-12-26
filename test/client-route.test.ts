/** Addresses (src/client/route.ts): the view as the # of the address, so that a reload, a bookmark and the browser's Back work. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentView, ServerInfo } from '../src/shared/protocol.js';
import type { ClientState } from '../src/client/store.js';

type Route = typeof import('../src/client/route.js');
type Stores = typeof import('../src/client/store.js');
let route: Route;
let stores: Stores;

/** The history of a tab: entries with a state and an address. A traversal answers with popstate, at once. */
class Tab {
  entries: Array<{ state: unknown; url: string }>;
  i = 0;
  pop: () => void = () => undefined;
  constructor(url: string) {
    this.entries = [{ state: null, url }];
  }
  get url(): URL {
    return new URL(this.entries[this.i]!.url, 'http://127.0.0.1');
  }
  get state(): unknown {
    return this.entries[this.i]!.state;
  }
  replaceState(state: unknown, _: string, url: string): void {
    this.entries[this.i] = { state, url };
  }
  pushState(state: unknown, _: string, url: string): void {
    this.entries.splice(this.i + 1);
    this.entries.push({ state, url });
    this.i += 1;
  }
  go(by: number): void {
    this.i += by;
    this.pop();
  }
  /** An address typed over this one: a new entry with no state. */
  type(url: string): void {
    this.pushState(null, '', url);
    this.pop();
  }
}

let tab: Tab;
let phone = false;
let layer = false;
let escapes = 0;
let tops = 0;
let unlisten = (): void => undefined;

function open(url: string): void {
  tab = new Tab(url);
  phone = false;
  layer = false;
  escapes = 0;
  tops = 0;
  vi.stubGlobal('history', tab);
  vi.stubGlobal('location', { get hash() { return tab.url.hash; }, get pathname() { return tab.url.pathname; }, get search() { return tab.url.search; } });
  vi.stubGlobal('window', { addEventListener: (type: string, l: () => void) => type === 'popstate' && (tab.pop = l), removeEventListener: (_: string, l: () => void) => tab.pop === l && (tab.pop = () => undefined), matchMedia: () => ({ matches: phone }), scrollTo: () => (tops += 1) });
  vi.stubGlobal('document', {
    querySelector: () => (layer ? {} : null),
    dispatchEvent: () => {
      escapes += 1;
      layer = false;
    },
  });
  vi.stubGlobal('KeyboardEvent', class {});
}

const agent = (name: string): AgentView => ({ name, desk: 0, boss: false }) as AgentView;
const arrive = (...names: string[]): void =>
  stores.store.setState((s) => ({ ...s, info: {} as ServerInfo, agents: Object.fromEntries(names.map((n) => [n, agent(n)])), order: names, selected: s.selected !== null && names.includes(s.selected) ? s.selected : (names[0] ?? null) }));
const now = (): ClientState => stores.store.getState();
const hashes = (): string[] => tab.entries.map((e) => new URL(e.url, 'http://x').hash);

beforeEach(async () => {
  vi.resetModules();
  stores = await import('../src/client/store.js');
  route = await import('../src/client/route.js');
});
afterEach(() => {
  unlisten();
  unlisten = () => undefined;
  vi.unstubAllGlobals();
});

describe('the address of what is shown', () => {
  const at = (patch: Partial<ClientState>): string => route.hashOf({ ...stores.emptyState(), ...patch });
  it.each<[string, Partial<ClientState>]>([
    ['', {}],
    ['#/console/ana', { consoleOpen: true, selected: 'ana' }],
    ['#/comms/inbox', { view: 'comms', commsTab: 'inbox' }],
    ['#/comms/traffic', { view: 'comms', commsTab: 'traffic' }],
    ['#/comms/threads', { view: 'comms', commsTab: 'threads' }],
    ['#/rules', { view: 'rules', rulesGroup: '' }],
    ['#/rules/account', { view: 'rules', rulesGroup: 'account' }],
    ['#/missions', { view: 'missions' }],
    ['#/missions/ms1', { view: 'missions', selectedMission: 'ms1' }],
    ['#/window', { view: 'window' }],
    ['#/window/history', { view: 'window', launchTab: 'history' }],
    ['#/plan', { view: 'plan' }],
    ['#/log', { view: 'log' }],
    ['#/livery', { view: 'livery' }],
    ['#/board', { view: 'board' }],
    ['#/blackbox', { view: 'blackbox' }],
    ['#/hangar/ana', { view: 'hangar', selected: 'ana' }],
    ['#/recorder/ana', { view: 'recorder', selected: 'ana' }],
    ['#/hire', { form: { mode: 'hire', position: null } }],
    ['#/hire/fido', { form: { mode: 'hire', position: 'fido' } }],
    ['#/edit/ana', { form: { mode: 'edit', name: 'ana' } }],
  ])('%s goes there and back', (hash, patch) => {
    expect(at(patch)).toBe(hash);
    const found = route.routeOf(hash);
    expect(found).toMatchObject(patch);
    expect(at(found ?? {})).toBe(hash);
  });

  it('the form is over the view: its address wins', () => expect(at({ view: 'plan', form: { mode: 'edit', name: 'ana' } })).toBe('#/edit/ana'));

  it('a token, a link of the page and other text are not ours', () => {
    for (const hash of ['#token=0123abcd', '#brief', '#:r1:-g-room', '#/rules/a/b', '#/Rules', '#/x=1&y=2']) expect(route.routeOf(hash), hash).toBeNull();
  });

  it('a group of Settings under its old id is the new one, and a group it does not know is Room', () => {
    for (const [old, group] of [['security', 'account'], ['budget', 'spending'], ['auto', 'connections'], ['nothing', 'room'], ['constructor', 'room']] as const) {
      const found = route.routeOf(`#/rules/${old}`);
      expect(found, old).toMatchObject({ view: 'rules', rulesGroup: group });
      expect(at(found ?? {}), old).toBe(`#/rules/${group}`);
    }
  });

  it('a word it does not know is the room, a missing or wrong part is the first of its kind', () => {
    for (const hash of ['#/nowhere', '#/constructor', '#/room', '#/edit']) expect(route.routeOf(hash), hash).toMatchObject({ view: 'room', form: null, consoleOpen: false });
    expect(route.routeOf('#/comms/nothing')).toMatchObject({ view: 'comms', commsTab: 'inbox' });
    expect(route.routeOf('#/window/nothing')).toMatchObject({ launchTab: 'triggers' });
  });
});

describe('the browser history', () => {
  const start = (url: string, ...names: string[]): void => {
    open(url);
    unlisten = route.startRoutes();
    if (names.length > 0) arrive(...names);
  };

  it('two views are two entries, and Back walks through them', () => {
    start('/r/main/?x=1', 'flight', 'ana');
    stores.showPlan();
    stores.showRules('account');
    expect(tab.entries.map((e) => e.url)).toEqual(['/r/main/?x=1', '/r/main/?x=1#/plan', '/r/main/?x=1#/rules/account']);
    tab.go(-1);
    expect(now().view).toBe('plan');
    tab.go(-1);
    expect(now().view).toBe('room');
    tab.go(2);
    expect(now()).toMatchObject({ view: 'rules', rulesGroup: 'account' });
    expect(tab.entries).toHaveLength(3);
  });

  it('a view opens at its top; Back and a change inside a view leave the scroll alone', () => {
    start('/r/main/', 'flight', 'ana');
    expect(tops).toBe(0);
    stores.showPlan();
    stores.showRules('room');
    expect(tops).toBe(2);
    stores.setRulesGroup('account');
    tab.go(-1);
    expect(tops).toBe(2);
  });

  it('an old address of a group of Settings is rewritten to the new one, at the start and when it is typed', () => {
    start('/r/main/#/rules/security', 'flight');
    expect(now()).toMatchObject({ view: 'rules', rulesGroup: 'account' });
    expect(hashes()).toEqual(['#/rules/account']);
    tab.type('/r/main/#/rules/budget');
    expect(now().rulesGroup).toBe('spending');
    expect(hashes()).toEqual(['#/rules/account', '#/rules/spending']);
  });

  it('the Settings key opens the group last used on a desktop: none at first, and a change of group replaces the entry', () => {
    start('/r/main/', 'flight');
    stores.showRules();
    expect(now()).toMatchObject({ view: 'rules', rulesGroup: '' });
    stores.setRulesGroup('agents');
    stores.setRulesGroup('system');
    expect(hashes()).toEqual(['', '#/rules/system']);
    stores.showRoom();
    stores.showRules();
    expect(now().rulesGroup).toBe('system');
    stores.showRules('account');
    expect(hashes()).toEqual(['', '#/rules/system', '', '#/rules/account']);
  });

  it('on a phone the Settings key opens the list of groups, and a group is a step of its own: Back returns to the list', () => {
    start('/r/main/', 'flight');
    phone = true;
    stores.showRules('agents');
    stores.showRoom();
    stores.showRules();
    expect(now().rulesGroup).toBe('');
    stores.setRulesGroup('system');
    expect(hashes()).toEqual(['', '#/rules/agents', '', '#/rules', '#/rules/system']);
    tab.go(-1);
    expect(now()).toMatchObject({ view: 'rules', rulesGroup: '' });
    // "All settings" is a step too, as a link would be
    tab.go(1);
    stores.setRulesGroup('');
    expect(hashes().slice(-3)).toEqual(['#/rules', '#/rules/system', '#/rules']);
  });

  it('another tab, group or agent of the same screen replaces the entry; a mission is one of its own', () => {
    start('/r/main/', 'flight', 'ana');
    stores.showComms('inbox');
    stores.chooseCommsTab('traffic');
    stores.openHangar('ana');
    stores.selectConsole('flight');
    stores.showMissions();
    stores.selectMission('ms1');
    expect(hashes()).toEqual(['', '#/comms/traffic', '#/hangar/flight', '#/missions', '#/missions/ms1']);
  });

  it('a console is an entry on a phone, and not on a wide page where it is beside the room', () => {
    start('/r/main/', 'flight', 'ana');
    stores.openConsole('ana');
    expect(hashes()).toEqual(['#/console/ana']);
    stores.showRoom();
    phone = true;
    stores.openConsole('ana');
    expect(hashes()).toEqual(['', '#/console/ana']);
    tab.go(-1);
    expect(now().consoleOpen).toBe(false);
  });

  it('a reload shows what the address says once the agents are known; an agent that is gone is the room', () => {
    start('/r/main/#/recorder/ana');
    expect(now()).toMatchObject({ view: 'recorder', selected: 'ana' });
    arrive('flight', 'ana');
    expect(now()).toMatchObject({ view: 'recorder', selected: 'ana' });
    expect(hashes()).toEqual(['#/recorder/ana']);
    unlisten();
    for (const hash of ['#/recorder/ben', '#/console/ben', '#/edit/ben']) {
      stores.store.setState(stores.emptyState());
      start(`/r/two/${hash}`, 'flight', 'ana');
      expect(now(), hash).toMatchObject({ view: 'room', form: null, consoleOpen: false, selected: 'flight' });
      expect(tab.entries.map((e) => e.url)).toEqual(['/r/two/']);
      unlisten();
    }
  });

  it('Back with a dialog or a menu open closes it and stays', () => {
    start('/r/main/', 'flight');
    stores.showPlan();
    layer = true;
    tab.go(-1);
    expect(escapes).toBe(1);
    expect(now().view).toBe('plan');
    expect(tab.i).toBe(1);
    tab.go(-1);
    expect(now().view).toBe('room');
    expect(escapes).toBe(1);
  });

  it('a typed address is followed and counted; a token is left for the page to read', () => {
    start('/r/main/', 'flight');
    tab.type('/r/main/#/log');
    expect(now().view).toBe('log');
    expect(tab.state).toEqual({ at: 1 });
    tab.type(`/r/main/#token=${'a'.repeat(64)}`);
    expect(now().view).toBe('log');
    expect(tab.url.hash).toBe(`#token=${'a'.repeat(64)}`);
  });

  it('text after # that is not ours, at the start, is the room', () => {
    start('/r/main/#brief', 'flight');
    expect(hashes()).toEqual(['']);
    stores.showPlan();
    tab.go(-1);
    expect(now().view).toBe('room');
  });

  it('once ended it follows neither the page nor Back', () => {
    start('/r/main/', 'flight');
    stores.showPlan();
    unlisten();
    tab.go(-1);
    expect(now().view).toBe('plan');
    stores.showLog();
    expect(hashes()).toEqual(['', '#/plan']);
  });

  it('a browser that refuses the write still shows the view', () => {
    start('/r/main/', 'flight');
    tab.pushState = () => {
      throw new Error('SecurityError');
    };
    expect(() => stores.showPlan()).not.toThrow();
    expect(now().view).toBe('plan');
  });
});

describe('the keys of the top bar while the hire form is open', () => {
  it('every view closes the form', () => {
    const { store } = stores;
    const shows: Array<() => void> = [stores.showRoom, stores.showComms, stores.showWindow, stores.showHistory, stores.showPlan, stores.showLog, stores.showLivery, stores.showRules, stores.showMissions, stores.openNewMission, stores.showBoard, stores.showBlackBox, stores.showHangar, stores.showRecorder, () => stores.openHangar('a'), () => stores.openRecorder('a'), () => stores.openConsole('a')];
    for (const show of shows) {
      stores.openHire();
      show();
      expect(store.getState().form, String(show)).toBeNull();
    }
  });
});
