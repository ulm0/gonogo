/**
 * What the rows of Settings say before they are opened (docs/shell-spec.md): the state of the setting, never a list of what is inside the row.
 * No React and no browser here, so each line has a unit test (test/settings-blocks.test.ts). The blocks themselves are in settingsBlocks.tsx and in
 * the file of each feature.
 */
import { featureById } from '../shared/features.js';
import type { FeatureGroup } from '../shared/features.js';
import { tokenText } from '../shared/fuel.js';
import { FUEL_WINDOWS, tabTitle } from '../shared/protocol.js';
import type { AutoUpdateView, FuelWindow, LiveryView, PageMode, PhoneMode, PropellantView, RelayView, RolloutView, TabNameView, UplinkKind } from '../shared/protocol.js';
import { currentEntry } from './look.js';
import type { NotifyStatus } from './notify.js';
import type { PushStatus } from './push.js';
import { limitText } from './simple.js';

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/* ---- Room ---- */

export const roomViewNow = (mode: PageMode): string => (mode === 'simple' ? 'Simple' : 'Full');

/** The name of the theme every device shows. */
export const themeNow = (livery: LiveryView): string => currentEntry(livery).name;

/** The name somebody typed, or what the tab says without one. */
export const tabNameNow = (view: TabNameView): string => (view.name !== null && view.name !== '' ? view.name : `not set, the tab says ${tabTitle(view)}`);

const linesOf = (text: string): string[] => text.split(/\r?\n|\r/).filter((line) => line.trim() !== '');

/** Instructions for agents: how much is written. */
export const instructionsNow = (text: string): string => (linesOf(text).length === 0 ? 'none written' : count(linesOf(text).length, 'line'));

/** The closing checklist template: the lines a new mission copies (a comment and a blank line are left out, and a mission holds at most 20). */
export function templateNow(text: string): string {
  const items = Math.min(20, linesOf(text).filter((line) => !line.trim().startsWith('#')).length);
  return items === 0 ? 'none' : count(items, 'item');
}

/** Get started: `away` is the mark this browser keeps once the checklist was put away. */
export const getStartedNow = (marks: ReadonlySet<string>): string => (marks.has('away') ? 'put away in this browser' : 'shows on an empty room');

export const featuresNow = (off: readonly string[]): string => (off.length === 0 ? 'all on' : `${off.length} off`);

export const agentsNow = (hired: number): string => (hired === 0 ? 'none hired' : `${hired} hired`);

/* ---- Features: the same words as the groups and rows of Settings ---- */

/** The headings of the Features list: a group that means the same as a group of Settings has that group's name. */
const FEATURE_GROUP_NAMES: Partial<Record<FeatureGroup, string>> = { Spend: 'Spending and limits', Outside: 'Connections' };
export const featureGroupName = (group: FeatureGroup): string => FEATURE_GROUP_NAMES[group] ?? group;

/**
 * The name of a feature on the page: the name of its row.
 * shortcut: the labels that differ from their rows are renamed here, rename them in src/shared/features.ts when the server texts that print them may change too.
 */
const FEATURE_NAMES: Record<string, string> = { 'knowledge-anchors': 'Knowledge', 'phone-approvals': 'Approve from the phone' };
export const featureName = (id: string): string => FEATURE_NAMES[id] ?? featureById(id)?.label ?? id;

/* ---- Spending and limits ---- */

const PER: Record<FuelWindow, string> = { '5h': 'in 5 hours', day: 'a day', week: 'a week', month: 'a month' };

/** The limits of the room that are set, in tokens and in dollars; `no limit` when there are none. Reads `propellant` of the store. */
export function budgetNow(view: { room: Pick<PropellantView['room'], 'limits'>; cost: { room: Pick<PropellantView['cost']['room'], 'budget'> } }): string {
  const limits = view.room.limits;
  const budget = view.cost.room.budget;
  const parts = FUEL_WINDOWS.flatMap((w) => [...(limits[w] === undefined ? [] : [`${tokenText(limits[w])} tokens ${PER[w]}`]), ...(budget[w] === undefined ? [] : [`${limitText(budget[w])} ${PER[w]}`])]);
  return parts.length === 0 ? 'no limit' : parts.join(', ');
}

export const atOnceNow = (limit: number | null): string => (limit === null ? 'no limit' : `at most ${limit}`);

/* ---- Notifications ---- */

const NOTIFY_NOW: Record<NotifyStatus, string> = {
  on: 'on in this browser',
  off: 'off',
  denied: 'blocked by the browser',
  unsupported: 'not supported by this browser',
  insecure: 'needs https',
  'needs-permission': 'on, the browser has not been asked',
};
export const notifyNow = (status: NotifyStatus): string => NOTIFY_NOW[status];

const PUSH_BLOCKED: Record<Exclude<PushStatus, 'on' | 'off'>, string> = {
  denied: 'blocked by the browser',
  unsupported: 'not supported by this browser',
  insecure: 'needs https',
  'install-first': 'add gonogo to the Home Screen first',
};
/** Push: this device, and the devices that get a push in all (`devices` counts this one when it is on). */
export function pushNow(status: PushStatus, devices: number): string {
  if (status === 'on') return devices > 1 ? `on for this device, ${devices} devices in all` : 'on for this device';
  if (status !== 'off') return PUSH_BLOCKED[status];
  return devices === 0 ? 'off' : `off for this device, on for ${count(devices, 'other')}`;
}

/** The choices of Approve from the phone, as the select and the row say them. */
export const PHONE_TEXT: Record<PhoneMode, string> = { off: 'Off', telegram: 'Telegram buttons', 'remote-control': 'Claude app', both: 'Telegram buttons and Claude app' };
export const phoneNow = (mode: PhoneMode): string => (mode === 'off' ? 'off' : PHONE_TEXT[mode]);

/* ---- Connections ---- */

/** The chat services, in the order the block offers them. */
export const CHAT_SERVICES = ['slack', 'telegram', 'github', 'linear'] as const;
export type ChatService = (typeof CHAT_SERVICES)[number];
export const CHAT_NAMES: Record<ChatService, string> = { slack: 'Slack', telegram: 'Telegram', github: 'GitHub', linear: 'Linear' };

/** A service is connected when gonogo can post to it (a saved target) or it can send to gonogo (a webhook of its kind). */
export function chatConnected(view: Pick<RelayView, 'slack' | 'telegram'> | null, uplinks: ReadonlyArray<{ kind: UplinkKind }>): ChatService[] {
  return CHAT_SERVICES.filter((s) => ((s === 'slack' || s === 'telegram') && view?.[s] != null) || uplinks.some((u) => u.kind === s));
}

export function chatNow(view: Pick<RelayView, 'slack' | 'telegram'> | null, uplinks: ReadonlyArray<{ kind: UplinkKind }>): string {
  const names = chatConnected(view, uplinks).map((s) => CHAT_NAMES[s]);
  return names.length === 0 ? 'none connected' : names.join(', ');
}

const counted = (n: number, one: string, off: number, offWord: string): string => (n === 0 ? 'none' : `${count(n, one)}${off > 0 ? `, ${off} ${offWord}` : ''}`);

export const webhooksNow = (uplinks: ReadonlyArray<{ enabled: boolean }>): string => counted(uplinks.length, 'webhook', uplinks.filter((u) => !u.enabled).length, 'off');
export const schedulesNow = (schedules: ReadonlyArray<{ enabled: boolean }>): string => counted(schedules.length, 'schedule', schedules.filter((s) => !s.enabled).length, 'off');
export const linkedNow = (docks: ReadonlyArray<{ status: string }>): string => counted(docks.length, 'server', docks.filter((d) => d.status === 'down').length, 'not answering');

/* ---- Knowledge ---- */

export const knowledgeNow = (view: { enabled: boolean; repos: readonly unknown[] }): string =>
  !view.enabled ? 'off' : view.repos.length === 0 ? 'on, no repository yet' : `on, ${count(view.repos.length, 'repository', 'repositories')}`;

/* ---- System ---- */

/** The version that runs and what the daily check last saw; null until the page knows the version. */
export function versionNow(version: string, rollout: Pick<RolloutView, 'enabled' | 'latest' | 'checkedAt' | 'newer'> | null): string | null {
  if (version === '') return null;
  if (rollout === null) return version;
  if (!rollout.enabled) return `${version}, the daily check is off`;
  if (rollout.newer && rollout.latest !== null) return `${version}, ${rollout.latest} is out`;
  return rollout.checkedAt === null ? `${version}, not checked yet` : `${version}, up to date`;
}

const VIA_KEY = 'When a newer version is out, press the version in the top bar and then Update';

/**
 * One line on how to update THIS install, from what the server said of it (RolloutView: the install type, the command `gonogo update` prints, whether
 * the Update key works here). `inMain`: the page is room main's; every other room is updated from there.
 */
export function howToUpdate(rollout: Pick<RolloutView, 'command' | 'install' | 'canUpdate' | 'selfUpdate'> | null, inMain: boolean): string {
  if (!inMain) return 'One gonogo runs every room: update it from the main room.';
  if (rollout === null) return 'To see how to update, run in a terminal: gonogo update';
  const { command } = rollout;
  switch (rollout.install) {
    case 'docker':
      if (rollout.selfUpdate === true) return `Docker install. ${VIA_KEY}: it pulls the new image and restarts this container.`;
      return rollout.canUpdate === true ? `Docker install with an update hook. ${VIA_KEY}.` : `Docker install. To update, run on the host, in the folder of compose.yaml: ${command}`;
    case 'npm':
    case 'pnpm':
      return rollout.canUpdate === true ? `Installed with ${rollout.install}. ${VIA_KEY}, or run: ${command}` : `Installed with ${rollout.install}. To update, run in a terminal: ${command}`;
    case 'brew':
      return `Installed with Homebrew. To update, run in a terminal: ${command}`;
    case 'clone':
      return `Running from a git checkout. To update, run in a terminal: ${command}`;
    case 'dlx':
      return 'Started with pnpm dlx: nothing is installed here, and the next run fetches the newest version.';
    case 'other':
      return `How this gonogo was installed is not known. Check this command before you run it: ${command}`;
    default:
      return `To update, run in a terminal: ${command}`;
  }
}

/**
 * Update gonogo by itself: whether the row has anything to show, and why not. `view` is the answer of GET /api/autoupdate, or null when it failed (a room
 * other than main answers 404). Where `show` is false the row is not drawn, or is drawn closed with `why` as its description.
 */
export function autoUpdateRow(view: Pick<AutoUpdateView, 'available' | 'unavailable'> | null): { show: boolean; why: string | null } {
  if (view === null) return { show: false, why: 'Only for the Docker install, in the main room.' };
  if (!view.available && view.unavailable === 'auto-update is for the Docker install') return { show: false, why: 'Only for the Docker install.' };
  if (!view.available && view.unavailable === 'only room main updates') return { show: false, why: 'Only in the main room.' };
  return { show: true, why: null };
}

export function autoUpdateNow(view: Pick<AutoUpdateView, 'enabled' | 'available' | 'plan'>): string {
  if (!view.available) return 'not available here';
  if (!view.enabled) return 'off';
  return view.plan === null ? 'on' : `on, ${view.plan.version} is next`;
}
