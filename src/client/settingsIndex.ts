/**
 * The one table of Settings (docs/shell-spec.md): every group and every row, with its name, the line that says what it is, the words that
 * find it, what it applies to, whether it asks for the password again and the feature that gates it. The page (Row), "Find a setting" and
 * Jump to read it; nothing else names a row. Pure data and pure functions.
 */

/** What a setting applies to. */
export type Scope = 'room' | 'install' | 'browser' | 'device';

/** The line under a group's title, and the words after the description of a row that differs from its group. */
export const SCOPE_TEXT: Readonly<Record<Scope, string>> = {
  room: 'This room.',
  install: 'Every room of this install.',
  browser: 'This browser only.',
  device: 'This device only.',
};

const GROUP_ROWS = [
  { id: 'room', name: 'Room', scope: 'room', holds: 'Project folder, view, theme, instructions, features.' },
  { id: 'agents', name: 'Agents', scope: 'room', holds: 'Engine and model, permissions, tools, skills, hold.' },
  { id: 'sandbox', name: 'Sandbox', scope: 'room', holds: 'The type, the engine, the image and the API key of a sandbox.' },
  { id: 'spending', name: 'Spending and limits', scope: 'room', holds: 'Budget, agents at once, message hops.' },
  { id: 'notifications', name: 'Notifications', scope: 'browser', holds: 'This browser, push, approvals from the phone.' },
  { id: 'connections', name: 'Connections', scope: 'room', holds: 'Chat, webhooks, linked servers, schedules.' },
  { id: 'knowledge', name: 'Knowledge', scope: 'room', holds: 'Checks of the shared notes, search by meaning.' },
  { id: 'account', name: 'Account', scope: 'install', holds: 'Password, second factor, passkeys, sessions, API keys.' },
  { id: 'system', name: 'System', scope: 'install', holds: 'Version, updates, restart, advanced settings.' },
] as const satisfies readonly { id: string; name: string; scope: Scope; holds: string }[];

export type GroupId = (typeof GROUP_ROWS)[number]['id'];

export interface SettingsGroup {
  id: GroupId;
  name: string;
  /** What its rows apply to, unless a row says otherwise. */
  scope: Scope;
  /** One line on what is in it, for the list of groups on a phone. */
  holds: string;
}

export const GROUPS: readonly SettingsGroup[] = GROUP_ROWS;

interface Extra {
  /** Only when it is not the scope of the group. */
  scope?: Scope;
  /** shortcut: a hand-kept flag, read it from stepup.ts when the two drift */
  asks?: true;
  /** The id of the feature (src/shared/features.ts) that gates the row. */
  feature?: string;
  /** The row holds a list or actions, no value to change. */
  open?: true;
}

const scopeOf = (group: GroupId): Scope => (GROUP_ROWS.find((g) => g.id === group) as SettingsGroup).scope;

const row = <const I extends string>(group: GroupId, id: I, name: string, about: string, keywords: string, extra: Extra = {}) => ({
  id,
  group,
  name,
  about,
  keywords,
  scope: extra.scope ?? scopeOf(group),
  asksPassword: extra.asks === true,
  feature: extra.feature ?? null,
  verb: extra.open === true ? ('Open' as const) : ('Change' as const),
});

const ASKS = { asks: true } as const;

// `keywords`: the names before this table, what is inside the row and what a new user would type; lower case, never drawn.
const ROWS = [
  row('room', 'project-folder', 'Project folder', 'The folder on this machine that FLIGHT works in.', 'directory dir path workspace repository repo cwd', ASKS),
  row('room', 'room-view', 'Room view', 'Simple shows what needs you, Full every panel. Nothing is switched off.', 'simple full layout panels less'),
  row('room', 'theme', 'Theme', 'The colours and the look of this room, on every device.', 'dark light colors appearance livery', { feature: 'livery' }),
  row('room', 'tab-name', 'Name in the tab', 'What the tab of the browser calls this room.', 'tab name title room name'),
  row('room', 'room-rules', 'Instructions for agents', 'Text that every agent of this room reads when it starts.', 'room rules flight rules system prompt agents.md claude.md', ASKS),
  row('room', 'ritual-template', 'Closing checklist template', 'The lines a new mission gets in its closing checklist.', 'ritual missions close done', { ...ASKS, feature: 'missions' }),
  row('room', 'startup', 'Start again after a restart', 'Which agents start again by themselves after gonogo restarts.', 'autostart boot reboot resume startup'),
  row('room', 'get-started', 'Get started', 'The first steps above the room. Show them again here.', 'commissioning first run onboarding welcome checklist', { scope: 'browser' }),
  row('room', 'features', 'Features', 'Switch off the parts of gonogo this room does not use.', 'feature switches toggles turn on turn off hide pi: safety net block destructive commands cc-safety-net todo list and /context tasks and plan in its console claude subscription load your own extensions', ASKS),

  // the Edit form of an agent asks for the password for some fields; the row itself changes nothing
  row('agents', 'agents', 'Hired agents', 'Every agent of this room, with a key to its Edit form.', 'edit agent list call sign position auto-stop', { open: true }),
  row('agents', 'model', 'Engine and model', 'The engine, model and effort of an agent that has none of its own.', 'default defaults effort claude opencode by position'),
  row('agents', 'permission-mode', 'Permission mode', 'What new agents do without asking, where their engine has that mode.', 'bypass auto accept edits ask bypasspermissions unattended', ASKS),
  row('agents', 'tool-permissions', 'Tool permissions', 'Allow, ask or deny, tool by tool, for the agents of this room.', 'rules bash read write edit glob grep webfetch websearch', ASKS),
  row('agents', 'payload', 'Tools and skills', 'The MCP servers that every agent of this room gets.', 'payload mcp servers json registry defaults', ASKS),
  row('agents', 'global-mcp', 'Your own MCP servers', 'Let agents use the MCP servers of your own Claude setup.', 'global mcp user scope claude config', ASKS),
  row('agents', 'skills', 'Skills registry', 'The skill folders the agents of this room can use.', 'skill folder claude code', ASKS),
  row('agents', 'subagents', 'Subagents', 'Whether an agent may start helpers of its own, and how many.', 'helpers agent tool task limit'),
  row('agents', 'coauthor', 'Commit and pull request credit', 'The credit lines agents add to commits and pull requests.', 'co-author coauthor co-authored-by pr footer attribution git'),
  row('agents', 'room-keys', 'Environment variables for agents', 'Names and values every agent gets, such as a cloud login.', 'room keys env secrets aws bedrock vertex api key token clearance', ASKS),
  row('agents', 'auto-review', 'Auto-review', 'Reviews of the pull requests of the repositories you list.', 'review pr github repos drafts post', ASKS),
  row('agents', 'relief', 'Hire requests', 'What FLIGHT may hire by rule, without asking you each time.', 'relief autoscale hires by rule positions', { ...ASKS, feature: 'relief' }),
  row('agents', 'hold', 'Hold all agents', 'Hold every agent now, or let the held ones go on.', 'redline all stop all resume pause freeze interrupt emergency'),

  row('sandbox', 'sandbox-type', 'Sandbox type', 'The kind of container an agent in a sandbox runs in.', 'clean room docker gvisor microvm isolation', ASKS),
  row('sandbox', 'sandbox-engine', 'Sandbox engine', 'The program that runs the sandboxes: Docker, Podman, containerd or sbx.', 'podman containerd nerdctl docker sandboxes sbx microvm engine runtime', ASKS),
  row('sandbox', 'sandbox-image', 'Sandbox image', 'The Docker image an agent in a sandbox starts from.', 'clean room container gonogo_cleanroom_image', ASKS),
  row('sandbox', 'sandbox-key', 'API key in the sandbox', 'Keep the Anthropic API key out of the containers of agents.', 'clean room egress proxy placeholder secret', ASKS),

  row('spending', 'budget', 'Budget', 'Limits in tokens and dollars per window, and the prices.', 'propellant cost spend quota money usd 5 h day week month'),
  row('spending', 'maxq', 'Agents at once', 'At most this many agents work at the same time.', 'max q concurrency parallel load limit gonogo_max_working all rooms', { ...ASKS, feature: 'maxq' }),
  row('spending', 'hops', 'Message hops', 'How often agents may pass one message on before it stops.', 'loop limit gonogo_max_hops', ASKS),

  row('notifications', 'notify', 'Browser notifications', 'A notification from this browser when something needs you.', 'notify alerts desktop blocked'),
  row('notifications', 'push', 'Push to this device', 'Notifications on this phone or computer while the page is closed.', 'mobile lock screen web push ios android', { scope: 'device' }),
  row('notifications', 'phone-approvals', 'Approve from the phone', 'Answer a permission or a hire request from your phone.', 'phone approvals buttons claude app remote control mobile', { ...ASKS, scope: 'room' }),

  row('connections', 'chat', 'Chat integrations', 'Slack, Telegram, GitHub and Linear: messages in and out.', 'relay slack telegram github linear bot token forward', { ...ASKS, feature: 'relay' }),
  row('connections', 'webhooks', 'Webhooks', 'Addresses that other services call to start work here.', 'uplink webhook signing secret deliveries http url', { ...ASKS, feature: 'uplink' }),
  row('connections', 'docking', 'Linked servers', 'A link to another gonogo server, to hand tasks over.', 'docking station pair code hand off server name gonogo_station', { ...ASKS, feature: 'docking' }),
  row('connections', 'schedules', 'Schedules', 'Messages sent by themselves at the times you set.', 'launch window cron timer recurring daily', { feature: 'launch-window' }),

  row('knowledge', 'knowledge', 'Knowledge', 'Checks that what the shared notes claim is still in the code.', 'anchors claims repositories checkouts proposals', { ...ASKS, feature: 'knowledge-anchors' }),
  row('knowledge', 'semantic', 'Search by meaning', 'Search the shared notes by what they mean, not only by word.', 'semantic embeddings ollama endpoint vector', { ...ASKS, feature: 'semantic-search' }),

  row('account', 'password', 'Password', 'Change the password you sign in with.', 'login sign in credentials', ASKS),
  row('account', 'second-factor', 'Second factor', 'A code from an authenticator app, asked when you sign in.', 'login 2fa totp mfa two-factor two factor otp', ASKS),
  row('account', 'passkeys', 'Passkeys', 'Sign in with a fingerprint, a face or a security key.', 'login passkey webauthn touch id face id yubikey', ASKS),
  row('account', 'sessions', 'Sessions', 'The browsers that are signed in. Log out here.', 'login logout sign out devices revoke everywhere', { ...ASKS, open: true }),
  row('account', 'api-keys', 'API keys', 'Keys for the scripts and tools that call gonogo.', 'login token bearer revoke read act full', ASKS),

  row('system', 'version', 'Version and updates', 'The version that runs, the check for a newer one, how to update.', 'upgrade release npm update check gonogo_update_check', ASKS),
  row('system', 'auto-update', 'Update gonogo by itself', 'New versions of gonogo, installed in the hours you set.', 'auto-update automatic window self-update skip this version', ASKS),
  row('system', 'engines', 'Engine updates', 'Newer versions of the programs that run the agents.', 'engines claude code opencode cli npm automatic', ASKS),
  row('system', 'reload', 'Restart after an update', 'Start the new version of gonogo after you updated it.', 'reload hand over pty-host'),
  row('system', 'advanced', 'Advanced', 'The agent command, the scrubbed variables and the log level.', 'runtime settings gonogo_agent_cmd gonogo_scrub_env gonogo_log_level env debug', ASKS),
] as const;

export type SettingId = (typeof ROWS)[number]['id'];

export interface Setting {
  id: SettingId;
  group: GroupId;
  name: string;
  /** One line that says what the setting does. */
  about: string;
  keywords: string;
  scope: Scope;
  /** The row holds a control that asks for the password again; the row says so before anything is pressed. */
  asksPassword: boolean;
  /** While this feature is off the row draws no block and offers Turn on. */
  feature: string | null;
  /** What the key of a closed fold says. */
  verb: 'Change' | 'Open';
}

export const SETTINGS: readonly Setting[] = ROWS;

const BY_ID = new Map<string, Setting>(SETTINGS.map((s) => [s.id, s]));
const GROUP_BY_ID = new Map<string, SettingsGroup>(GROUPS.map((g) => [g.id, g]));

export const settingById = (id: SettingId): Setting => BY_ID.get(id) as Setting;
export const groupById = (id: GroupId): SettingsGroup => GROUP_BY_ID.get(id) as SettingsGroup;

/** The scope of a row in words, when it is not the one its group says; else null. */
export const scopeNote = (setting: Setting): string | null => (setting.scope === groupById(setting.group).scope ? null : SCOPE_TEXT[setting.scope]);

/**
 * The line under the name of a row: what it is, its scope when that is not the one of its group, then that it asks for the password. `why`: the row has
 * nothing to change in this install, and says that instead. `off`: its feature is off, and turning a feature on always asks.
 */
export function rowAbout(setting: Setting, why: string | null = null, off = false): string {
  const last = why ?? (setting.asksPassword || off ? 'Asks for your password.' : null);
  return [setting.about, scopeNote(setting), last].filter((part) => part !== null).join(' ');
}

/** The ids of the groups before this table, which an address or a bookmark may still hold. */
const OLD_GROUPS: Readonly<Record<string, GroupId>> = { budget: 'spending', auto: 'connections', security: 'account' };

/** The group an id from an address means: itself, the new id of an old one, or Room. */
export function groupAlias(id: string): GroupId {
  if (GROUP_BY_ID.has(id)) return id as GroupId;
  return Object.hasOwn(OLD_GROUPS, id) ? (OLD_GROUPS[id] as GroupId) : 'room';
}

/** Lower case, no accents. */
const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const HAY: ReadonlyMap<SettingId, readonly string[]> = new Map(SETTINGS.map((s) => [s.id, [s.name, s.keywords, s.about, groupById(s.group).name].map(plain)]));

/**
 * "Find a setting": the rows that hold every typed word, in the name (best), the keywords, the description or the name of the group
 * (last). A row is as good as its worst word; equal rows keep the order of the page. Nothing typed finds nothing.
 */
export function searchSettings(text: string): Setting[] {
  const words = plain(text).split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return [];
  const found: { s: Setting; rank: number }[] = [];
  for (const s of SETTINGS) {
    const hay = HAY.get(s.id) as readonly string[];
    const ranks = words.map((w) => hay.findIndex((h) => h.includes(w)));
    if (!ranks.includes(-1)) found.push({ s, rank: Math.max(...ranks) });
  }
  // Array.sort is stable: equal ranks stay in the order of the table
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.s);
}

/** The group Settings opens on: the one a key names; else the last one used on a desktop, and the list of groups (none) on a phone. */
export const groupOnOpen = (asked: GroupId | undefined, last: GroupId | '', phone: boolean): GroupId | '' => asked ?? (phone ? '' : last);

/** The group Settings draws: the one in the address; with none, Room on a desktop and no group (the list of groups alone) on a phone. */
export const shownGroup = (asked: GroupId | '', phone: boolean): GroupId | null => (asked !== '' ? asked : phone ? null : 'room');

/**
 * Whether a change of group is a step for the browser's Back. On a desktop the groups are beside their list: never. On a phone the list
 * (no group) and a group are two screens, so that Back returns from one to the other.
 */
export const groupStep = (from: string, to: string, phone: boolean): boolean => phone && (from === '') !== (to === '');
