/** The words of the runtime settings in Settings (docs/runtime-settings-spec.md): what each setting is called and says, where its value comes from, when it applies, what a refusal means, and which row of Settings holds it. */
import type { RuntimeSettingKey, RuntimeSettingRow, RuntimeSettingScope } from '../shared/protocol.js';

export interface SettingText {
  label: string;
  help: string;
  /** How the value is typed: a field, or a choice of fixed words. */
  input: { kind: 'text'; placeholder: string } | { kind: 'choice'; options: readonly string[] };
  /** A plain warning shown with the editor, for a setting that decides what runs or what an agent can see. */
  warning?: string;
}

export const SETTING_TEXT: Readonly<Record<RuntimeSettingKey, SettingText>> = {
  maxHops: { label: 'Message hops', help: 'How many times a message may be passed on from agent to agent before gonogo stops it. The built-in limit is 8.', input: { kind: 'text', placeholder: 'a number from 1 to 100' } },
  maxWorking: { label: 'Agents at once', help: 'The limit for every room that has none of its own. Empty means no limit. The keys above, and Agents at once in the room, set it for this room: once it is moved, this room keeps its own value and no longer follows the one for all rooms.', input: { kind: 'text', placeholder: 'a number, or empty for no limit' } },
  agentCmd: {
    label: 'Agent command',
    help: 'The program that runs an agent, in place of claude. The agents that are running keep theirs.',
    input: { kind: 'text', placeholder: 'e.g. claude, or a wrapper' },
    warning: 'This command runs with the agents’ rights, for every agent it reaches. Only your own signed-in session can change it.',
  },
  cleanRoomImage: { label: 'Sandbox image', help: 'The Docker image an agent in a sandbox runs in.', input: { kind: 'text', placeholder: 'an image name or id' } },
  scrubEnv: {
    label: 'Scrubbed variables',
    help: 'Names of environment variables kept away from every agent, on top of the built-in list: names only, separated by commas (a name ending in _ is a prefix), never values. It can add to the list, not take from it.',
    input: { kind: 'text', placeholder: 'e.g. AWS_, MY_TOKEN' },
    warning: 'A name left out of the scrub reaches every agent. Only your own signed-in session can change it.',
  },
  logLevel: { label: 'Log level', help: 'How much gonogo writes to its log. It is one setting for all rooms.', input: { kind: 'choice', options: ['debug', 'info', 'warn', 'error'] } },
  station: { label: 'Server name', help: 'How this gonogo is named to the servers it links to. It is one setting for all rooms.', input: { kind: 'text', placeholder: 'a name of up to 31 characters' } },
  updateCheck: { label: 'Update check', help: 'Whether gonogo asks the npm registry once a day for a newer version. It is one setting for all rooms.', input: { kind: 'choice', options: ['on', 'off'] } },
};

/** Agents at once as Advanced draws it while its row is off: the title of the row is not there to say what the limit is of, and no keys stand above it. */
export const LIMIT_IN_ADVANCED = { title: 'Agents at once, for all rooms', help: 'The limit for every room that has none of its own. Empty means no limit. Agents at once is switched off in this room, so no limit holds here.' };

export const SOURCE_TEXT: Readonly<Record<RuntimeSettingRow['source'], string>> = { room: 'this room', global: 'all rooms', env: 'environment', default: 'built-in default' };

/** Where the value comes from, as a sentence: said in the fold under a setting, not beside its value. */
export const FROM_TEXT: Readonly<Record<RuntimeSettingRow['source'], string>> = {
  room: 'It is set for this room.',
  global: 'It is set for all rooms.',
  env: 'It comes from the environment.',
  default: 'Nothing is set: this is the built-in default.',
};

export const APPLIES_TEXT: Readonly<Record<RuntimeSettingRow['applies'], string>> = {
  live: 'applies at once',
  'next-start': 'applies at the next start of an agent',
  restart: 'needs a restart of gonogo',
};

/** What the value is, in words: an empty Max Q is "no limit"; nothing set anywhere is "not set" (the chip beside it says it is the built-in default). */
export function valueText(row: Pick<RuntimeSettingRow, 'key' | 'value'>): string {
  if (row.value === null) return 'not set';
  if (row.value === '') return row.key === 'maxWorking' ? 'no limit' : 'empty';
  return row.value;
}

/** The layer an editor opens on: the one that has a value of its own, this room's first; a setting for all rooms only is always that one. */
export function startScope(row: Pick<RuntimeSettingRow, 'scope' | 'room' | 'global'>): RuntimeSettingScope {
  if (row.scope === 'global') return 'global';
  if (row.room !== null) return 'room';
  return row.global !== null ? 'global' : 'room';
}

/** What a layer holds, for the field (an unset layer starts empty). */
export const layerValue = (row: Pick<RuntimeSettingRow, 'room' | 'global'>, scope: RuntimeSettingScope): string => (scope === 'room' ? row.room : row.global) ?? '';

/** A setting as all rooms have it, without the value of this room: what all rooms hold, else the environment, else the built-in default (null). */
export function allRoomsLayer(row: Pick<RuntimeSettingRow, 'global' | 'envValue'>): Pick<RuntimeSettingRow, 'value' | 'source'> {
  if (row.global !== null) return { value: row.global, source: 'global' };
  return row.envValue !== null ? { value: row.envValue, source: 'env' } : { value: null, source: 'default' };
}

/** Whether Reset has something to remove: the layer in question holds a value. */
export const canReset = (row: Pick<RuntimeSettingRow, 'room' | 'global'>, scope: RuntimeSettingScope): boolean => (scope === 'room' ? row.room : row.global) !== null;

/** The line of a row that holds several settings: how many are changed from the built-in or the environment. */
export function summary(rows: readonly Pick<RuntimeSettingRow, 'source'>[]): string {
  const changed = rows.filter((r) => r.source === 'room' || r.source === 'global').length;
  return changed === 0 ? 'all as the environment has them' : `${changed} changed here`;
}

/** A refusal in words: the parser's reason as it is; nothing for a password step the person cancelled (api.ts throws the question again, which is no answer); the 403 of a setting only the owner's own login may change (any other 403, a terminal told to use the browser, says what the server says); the 409 of a room started by hand. */
export function refusalText(error: { message: string; status?: number; stepUp?: boolean }, scope: RuntimeSettingScope): string {
  if (error.stepUp === true) return '';
  if (error.status === 403 && /own login/.test(error.message)) return 'Only the owner’s own signed-in session can change this.';
  if (error.status === 409 && scope === 'global') return 'This room was started by hand, without the supervisor, so there is no setting for all rooms to change. Change it for this room.';
  return error.message;
}

/** Every runtime setting, in the order the page lists them. */
export const RUNTIME_SETTING_IDS: readonly RuntimeSettingKey[] = ['maxHops', 'maxWorking', 'agentCmd', 'cleanRoomImage', 'scrubEnv', 'logLevel', 'station', 'updateCheck'];

/** The rows of Settings (src/client/settingsIndex.ts) that show runtime settings. Agents at once, Linked servers and Version and updates hold one beside their own block. */
export const RUNTIME_ROWS = ['sandbox-image', 'hops', 'maxq', 'docking', 'version', 'advanced'] as const;
export type RuntimeRowId = (typeof RUNTIME_ROWS)[number];

const PLACED: Partial<Record<RuntimeSettingKey, RuntimeRowId>> = { cleanRoomImage: 'sandbox-image', maxHops: 'hops', maxWorking: 'maxq', station: 'docking', updateCheck: 'version' };

/** The one row a setting is shown in: its own place, or Advanced for every other, so that a new setting is never lost. */
export const runtimeRowOf = (key: RuntimeSettingKey): RuntimeRowId => PLACED[key] ?? 'advanced';

/** The settings a row shows. */
export const settingsOfRow = (row: RuntimeRowId): RuntimeSettingKey[] => RUNTIME_SETTING_IDS.filter((key) => runtimeRowOf(key) === row);

/** What a row says now: the value of its one setting (or that it is the built-in default); Advanced counts what is changed among its own. */
export function rowText(rows: readonly Pick<RuntimeSettingRow, 'key' | 'value' | 'source'>[], row: RuntimeRowId): string {
  const mine = rows.filter((r) => runtimeRowOf(r.key) === row);
  if (row === 'advanced') return summary(mine);
  const one = mine[0];
  if (one === undefined) return 'unknown';
  return one.value === null ? SOURCE_TEXT.default : valueText(one);
}
