/**
 * The findings behind the banner of an insecure setup (docs/reference/security.md, "The banner"): what the Director should look at, computed from what the
 * supervisor already knows (the login, the bind address, the allowed names, the keys, the agents of the rooms, the Docker socket) and from the request that asks.
 * exposureProblem stays the gate at the start; this is the list for what changes later or cannot be known at the start. A finding carries names, hosts and counts,
 * never a secret. A dismissed finding stays hidden for good; its id is a hash of its kind and its subject (a host, a key, an agent), so a NEW host, key or agent shows again.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { UNATTENDED_MODES } from '../shared/protocol.js';
import { hostClass } from './auth.js';
import { hostIpRange } from './hosts.js';

export const EXPOSURE_DISMISSED_FILE = 'exposure-dismissed.json';
const DISMISSED_MAX = 50;
const DAY_MS = 24 * 3600_000;

export interface Finding {
  id: string;
  /** What kind of finding: the id without its subject. */
  kind: string;
  severity: 'high' | 'medium' | 'info';
  text: string;
  fix: string;
}

export interface FindingsInput {
  /** `account` once the login is set up. */
  account: string;
  /** When the account was set up (0 when there never was one): a new account or a reset is a new situation for `no-login`. */
  accountEpoch: number;
  mfa: boolean;
  bindHost: string;
  inContainer: boolean;
  /** The names (and addresses) of --allow-host, pages and hooks. */
  pages: readonly string[];
  hooks: readonly string[];
  /** The Host this very request came to, and whether it came over https (or through a trusted proxy that says so). */
  requestHost: string | undefined;
  requestHttps: boolean;
  dockerSocketMounted: boolean;
  /** This request came through the container's Docker gateway: the real client is unknown. */
  requestNatted?: boolean;
  /** In a container: who can reach the published ports (docker inspect). */
  containerExposure?: { kind: 'local' | 'host' | 'wide' | 'unknown'; bindings?: string[] };
  /** The addresses --trusted-proxy believes. */
  trustedProxies: readonly string[];
  /** The API keys: names and times, never the secret. */
  keys: ReadonlyArray<{ id: string; name: string; scope: string; remote: boolean; created: number; expires: number }>;
  now: number;
  /** The agents of the running rooms. */
  agents: ReadonlyArray<{ room: string; name: string; mode: string; cleanRoom: boolean }>;
  /** The rooms whose default permission mode for new agents is set (models.json). */
  roomModes: ReadonlyArray<{ room: string; mode: string }>;
  /** Rooms whose project folder is or holds gonogo's home. */
  folders: ReadonlyArray<{ room: string }>;
  /** Global MCP servers (claude mcp --scope user) that appeared since the last start of an agent: name and target only. */
  globalMcpAdded?: ReadonlyArray<{ room: string; name: string; target: string; was?: string }>;
  updateChecksOff: boolean;
  /** The running version, and the newest release the daily check saw when it is newer. */
  behind: { running: string; latest: string } | null;
}

const LOOPBACK_BIND = ['127.0.0.1', '::1', 'localhost'];

/** The id of a finding: its kind and a hash of its subject (kind alone when it has none). */
export const findingId = (kind: string, subject = ''): string => (subject === '' ? kind : `${kind}-${createHash('sha256').update(`${kind}\0${subject}`).digest('hex').slice(0, 12)}`);

/** A trusted proxy is one host the Director runs: a public address, or a range, makes every client address believable. */
const proxyTooWide = (entry: string): boolean => entry.includes('/') || entry.includes('*') || hostIpRange(entry) === 'public' || hostIpRange(entry) === null;

export function findingsOf(input: FindingsInput): Finding[] {
  const found: Finding[] = [];
  const add = (kind: string, severity: Finding['severity'], text: string, fix: string, subject = ''): void => void found.push({ id: findingId(kind, subject), kind, severity, text, fix });
  const hasLogin = input.account === 'account';
  const reachedBeyondLoopback = input.requestHost !== undefined && hostClass(input.requestHost) !== 'loopback';
  const beyond = (!input.inContainer && !LOOPBACK_BIND.includes(input.bindHost)) || input.pages.some((name) => hostClass(name) !== 'loopback') || reachedBeyondLoopback;
  if (!hasLogin && beyond) {
    add('no-login', 'high', 'Anyone who can reach this address can open gonogo: there is no login yet.', 'Set up the login: open gonogo from this machine or your local network and choose a name and a password.', String(input.accountEpoch));
  }
  if (input.requestNatted === true && !input.requestHttps) {
    add('nat-gateway', 'medium', "gonogo sees this browser as the Docker gateway, so it cannot tell a device on your network from the internet: anything that reaches the published port looks local, and over plain http the password travels in the clear.", "Publish the port on 127.0.0.1 only, or put https in front. List a reverse proxy with --trusted-proxy only if it sets X-Forwarded-For (Docker's own port forwarding does not).");
  }
  const seen = input.containerExposure;
  if (!hasLogin && input.inContainer && seen !== undefined && (seen.kind === 'wide' || seen.kind === 'unknown')) {
    add('container-published', seen.kind === 'wide' ? 'high' : 'medium', seen.kind === 'wide' ? `This container's port is published to other machines (${(seen.bindings ?? []).join(', ')}) and there is no login yet.` : "gonogo cannot see how this container's port is published (no Docker socket, or nothing published) and there is no login yet.", 'Set up the login now: open gonogo from this machine or your local network, or run docker exec -i <container> gonogo auth setup <name> (the password on standard input). Publish on 127.0.0.1 only (-p 127.0.0.1:7777:7777) and mount the Docker socket so gonogo can check.', String(input.accountEpoch));
  }
  if (reachedBeyondLoopback && !input.requestHttps) {
    add('plain-http', 'medium', 'You are on plain http: the password and the token travel in the clear on this network.', 'On a network you trust that is acceptable. For anything wider, use a name with https (see Exposing gonogo safely).', input.requestHost ?? '');
  }
  for (const address of [...new Set([...input.pages, ...input.hooks].filter((name) => hostIpRange(name) === 'public'))]) {
    add('public-ip-listed', 'high', `gonogo answers to the public address ${address}: its page is served from the internet by address, without https.`, `Remove --allow-host ${address} (GONOGO_ALLOWED_HOSTS), or put a name with https in front of it.`, address);
  }
  const publicName = input.pages.find((name) => hostIpRange(name) === null && hostClass(name) === 'public');
  if (publicName !== undefined && hasLogin && !input.mfa) {
    add('public-name-no-mfa', 'high', `${publicName} is a public address and the login has no second factor.`, 'Turn on the second factor (TOTP) in Settings, Account, Second factor.', publicName);
  }
  for (const entry of input.trustedProxies.filter(proxyTooWide)) {
    add('trusted-proxy-wide', 'high', `${entry} is trusted to say who a visitor is, and it is a public address or a range wider than one host: anybody there can pretend to be anyone.`, 'Name only the one host of your own proxy in --trusted-proxy.', entry);
  }
  for (const agent of input.agents.filter((a) => UNATTENDED_MODES.has(a.mode) && !a.cleanRoom)) {
    add('agent-unattended', 'medium', `${agent.name} (room ${agent.room}) works without asking (${agent.mode}) outside a sandbox: it can change anything its user can.`, `Put ${agent.name} in a sandbox, or set its mode to ask first.`, `${agent.room}/${agent.name}`);
  }
  for (const room of input.roomModes.filter((r) => UNATTENDED_MODES.has(r.mode))) {
    add('room-mode-unattended', 'medium', `The default for new agents in room ${room.room} is ${room.mode}: every hire from the form starts working without asking, on an engine that has that mode.`, 'Set the default permission mode back to ask in Settings, Agents, Permission mode, or give each hire its own mode.', room.room);
  }
  for (const folder of input.folders) {
    add('folder-holds-home', 'medium', `The project folder of room ${folder.room} is or holds gonogo's own folder: its agents can read and change gonogo's settings and keys without asking.`, 'Choose your project folder in Settings, Room, Project folder.', folder.room);
  }
  for (const key of input.keys.filter((k) => k.remote && k.scope === 'full' && (input.now - k.created > 90 * DAY_MS || k.expires - k.created > 366 * DAY_MS))) {
    add('old-remote-key', 'medium', `The API key "${key.name}" can do everything, works from other computers, and ${input.now - key.created > 90 * DAY_MS ? 'is more than 90 days old' : 'never expires for practical purposes'}.`, `Make a new key with a shorter life and remove "${key.name}" (Settings, Account, API keys).`, key.id);
  }
  for (const g of input.globalMcpAdded ?? []) {
    const to = g.target === '' ? 'no address' : g.target;
    add('global-mcp-added', 'medium', g.was === undefined ? `A new user-scope MCP server ${g.name} → ${to} was added; it now starts with every agent (room ${g.room}).` : `The user-scope MCP server ${g.name} now points to ${to} (was ${g.was === '' ? 'no address' : g.was}) (room ${g.room}).`, 'If you did not add it, remove it with claude mcp remove --scope user, or switch it off in Settings, Agents, Your own MCP servers. Dismiss this once you know it.', `${g.name}\0${g.target}`);
  }
  if (input.updateChecksOff) add('update-checks-off', 'info', 'gonogo does not check for new versions: it will not tell you about a fix.', 'Remove GONOGO_UPDATE_CHECK=0 (or turn it on in Settings, System, Version and updates).');
  else if (input.behind !== null) add('version-behind', 'info', `gonogo ${input.behind.running} is running and ${input.behind.latest} is out.`, 'Update from the Update key or your install method.', input.behind.latest);
  if (input.dockerSocketMounted) {
    add('docker-socket', 'info', 'The agents can reach the Docker socket too, which is root on this host; the Update key and the sandbox need it.', 'If you use neither, remove the mount from compose.yaml.');
  }
  return found;
}

/** The ids the Director dismissed, in `<root>/exposure-dismissed.json` (0600). Whatever is not a short list of short strings is ignored: a hostile file dismisses nothing. */
export function readDismissed(root: string): string[] {
  try {
    const ids = (JSON.parse(readFileSync(join(root, EXPOSURE_DISMISSED_FILE), 'utf8')) as { ids?: unknown }).ids;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id)).slice(-DISMISSED_MAX) : [];
  } catch {
    return [];
  }
}

/** Adds an id; at DISMISSED_MAX the OLDEST goes. */
export function dismiss(root: string, id: string): void {
  const ids = [...new Set([...readDismissed(root), id])].slice(-DISMISSED_MAX);
  const path = join(root, EXPOSURE_DISMISSED_FILE);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ version: 1, ids })}\n`, { mode: 0o600, flag: 'wx' });
  renameSync(temp, path);
}
