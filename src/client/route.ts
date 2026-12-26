/**
 * Addresses: what the page shows, as the part after # of its address, so that a reload, a bookmark and the browser's Back work. The room has
 * none, and the segments are the ids of the code, not the names on the screen. Only `#/word` and `#/word/part` are ours: with no = in it,
 * an address of ours is never read as the setup token (`#token=`), and the token is never read as one of ours.
 * shortcut: a settings row, a task, a note and a filter have no address, add a second part (#/rules/<group>/<row>, the ids of settingsIndex.ts) when people ask for links to one setting.
 * shortcut: with a dialog open on the first entry of a tab, Back leaves the page as it always did, give a dialog an entry of its own when that catches people.
 */
import { groupAlias, groupStep } from './settingsIndex.js';
import { COMMS_TABS, store } from './store.js';
import type { ClientState, CommsTab } from './store.js';

const OURS = /^(?:#(?:\/[a-z]+(?:\/[A-Za-z0-9._-]{1,64})?)?)?$/;
const PART = /^[A-Za-z0-9._-]{1,64}$/;

/** The views that need no more than their name. */
const PLAIN = ['plan', 'log', 'livery', 'board', 'blackbox'] as const;

const address = (word: string, part: string | null | undefined = null): string => `#/${word}${typeof part === 'string' && PART.test(part) ? `/${part}` : ''}`;

export function hashOf(s: ClientState): string {
  if (s.form !== null) return s.form.mode === 'edit' ? address('edit', s.form.name) : address('hire', s.form.position);
  switch (s.view) {
    case 'room':
      return s.consoleOpen ? address('console', s.selected) : '';
    case 'comms':
      return address('comms', s.commsTab);
    case 'rules':
      return address('rules', s.rulesGroup);
    case 'missions':
      return address('missions', s.selectedMission);
    case 'window':
      return address('window', s.launchTab === 'history' ? 'history' : null);
    case 'hangar':
    case 'recorder':
      return address(s.view, s.selected);
    default:
      return address(s.view);
  }
}

/** What an address shows, or null when it is not ours. A word it does not know is the room. */
export function routeOf(hash: string): Partial<ClientState> | null {
  if (!OURS.test(hash)) return null;
  const [, word = '', part = null] = hash.split('/') as [string, string?, string?];
  const room: Partial<ClientState> = { form: null, view: 'room', consoleOpen: false, commsAgent: null, missionDraft: null };
  const named = part === null ? {} : { selected: part };
  if ((PLAIN as readonly string[]).includes(word)) return { ...room, view: word as (typeof PLAIN)[number] };
  switch (word) {
    case 'console':
      return { ...room, ...named, consoleOpen: true };
    case 'comms':
      return { ...room, view: 'comms', commsTab: (COMMS_TABS as readonly (string | null)[]).includes(part) ? (part as CommsTab) : 'inbox' };
    case 'rules':
      // no group is the first one on a desktop and the list of groups on a phone; an old id is its new group, and `go` then rewrites the address
      return { ...room, view: 'rules', rulesGroup: part === null ? '' : groupAlias(part) };
    case 'missions':
      return { ...room, view: 'missions', selectedMission: part };
    case 'window':
      return { ...room, view: 'window', launchTab: part === 'history' ? 'history' : 'triggers' };
    case 'hangar':
    case 'recorder':
      return { ...room, ...named, view: word };
    case 'hire':
      return { ...room, form: { mode: 'hire', position: part } };
    case 'edit':
      return part === null ? room : { ...room, form: { mode: 'edit', name: part } };
    default:
      return room;
  }
}

const wordOf = (hash: string): string => hash.split('/')[1] ?? '';
const phone = (): boolean => window.matchMedia('(max-width: 699px)').matches;

const partOf = (hash: string): string => hash.split('/')[2] ?? '';

/** A change inside one screen (a tab, a group, an agent) is not a step for Back; nor is a console on a wide page, where it is beside the room. A mission opened from the list is one, and so is a group of Settings on a phone, where the list of groups is a screen of its own. */
function sameScreen(from: string, to: string): boolean {
  const [a, b] = [wordOf(from), wordOf(to)];
  if (a === 'rules' && b === 'rules') return !groupStep(partOf(from), partOf(to), phone());
  if (a === b) return a !== 'missions';
  return ['', 'console'].includes(a) && ['', 'console'].includes(b) && !phone();
}

const LAYER = '[data-slot="dialog-content"], [data-slot="popover-content"]';

/** Joins the address to the store. Once, by main.tsx, after the token has been taken off the address. */
export function startRoutes(): () => void {
  const atOf = (): number | null => {
    const at: unknown = (history.state as { at?: unknown } | null)?.at;
    return typeof at === 'number' ? at : null;
  };
  /** Where this entry is in the history of the tab: popstate does not say whether it was Back or Forward. */
  let at = atOf() ?? 0;
  let shown = '';
  let known = store.getState().info !== null;

  const write = (how: 'pushState' | 'replaceState', hash: string): void => {
    shown = hash;
    try {
      history[how]({ at }, '', location.pathname + location.search + hash);
    } catch {
      // a browser that refuses (a sandboxed frame, Safari after 100 changes in a short time) keeps the old address; the view is right all the same
    }
  };

  const go = (hash: string): void => {
    const s = store.getState();
    let route = routeOf(hash) ?? routeOf('') ?? {};
    const name = route.form?.mode === 'edit' ? route.form.name : route.selected;
    if (s.info !== null && typeof name === 'string' && !Object.hasOwn(s.agents, name)) route = routeOf('') ?? {};
    const next = { ...s, ...route };
    write('replaceState', hashOf(next));
    store.setState(next);
  };

  go(location.hash);

  const off = store.subscribe(() => {
    const s = store.getState();
    if (!known && s.info !== null) {
      // the agents are known now: an address of one that is gone is the room
      known = true;
      if (routeOf(location.hash) !== null) go(location.hash);
      return;
    }
    const hash = hashOf(s);
    if (hash === shown) return;
    if (sameScreen(shown, hash)) return write('replaceState', hash);
    at += 1;
    write('pushState', hash);
    // a new screen starts at its top; the browser has kept the place of the one that is left, for Back
    window.scrollTo(0, 0);
  });

  const onPop = (): void => {
    // a token pasted over the address: api.ts reloads the page for it
    if (routeOf(location.hash) === null) return;
    const to = atOf();
    if (to !== null && to !== at && document.querySelector(LAYER) !== null) {
      // Back with a dialog or a menu open closes that and nothing else
      history.go(at - to);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return;
    }
    // an address that was typed has no number yet: it is one step further, unless it is the one on show (the browser then replaces the entry)
    if (location.hash === shown) {
      if (to === null) write('replaceState', shown);
      else at = to;
      return;
    }
    at = to ?? at + 1;
    go(location.hash);
  };
  window.addEventListener('popstate', onPop);
  return () => {
    off();
    window.removeEventListener('popstate', onPop);
  };
}
