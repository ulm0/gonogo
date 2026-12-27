/**
 * Step-up (docs/login-spec.md, "Step-up, widened"): which changes need the password (and the second factor) again when the session's last check is
 * more than five minutes old. It is a speed bump for the quick routes, not a wall: typing into a console, a message to an agent, a GO on a
 * permission dialog and starting or restarting an existing agent are NOT behind it, and are shell-equivalent anyway (the page says so).
 *
 * Only a change is asked about (POST, PUT, PATCH, DELETE); a read never is. The reason is a short phrase for the dialog.
 */
import { UNATTENDED_MODES } from '../shared/protocol.js';

const CHANGES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/**
 * The fields of an edit that change nothing an agent may DO. An ALLOW-list on purpose: any other field (mode, command, role, permissions, payload,
 * dir, cleanRoom, confirmBypass, worktree, remoteControl, keys, and one a later version adds) asks for the password again.
 */
const PLAIN_EDIT_FIELDS = new Set(['name', 'position', 'autostart', 'coauthor', 'model', 'effort', 'protected']);

/** A field that carries something: not missing, null, empty text, an empty object or an empty list. */
const given = (value: unknown): boolean => value !== undefined && value !== null && value !== '' && value !== false && !(typeof value === 'object' && Object.keys(value as object).length === 0);

/** The body decides these two (hire; edit of an agent), so the proxy reads it first. */
/** The hire is where the room's default sandbox matters: the proxy asks the room for it before it decides. */
export const needsRoomSandbox = (method: string, path: string, body: Record<string, unknown> | null): boolean =>
  method === 'POST' && path === '/api/agents' && typeof body?.cleanRoom === 'object' && body.cleanRoom !== null && (typeof (body.cleanRoom as Record<string, unknown>).flavor === 'string' || typeof (body.cleanRoom as Record<string, unknown>).engine === 'string');

/** The GO on a hire request of the boss: the mode of the request decides, and only the room knows it (the proxy asks it for the request by id). */
const RELIEF_GO = /^\/api\/relief\/(h[1-9]\d{0,9})\/go$/;
export const reliefGoId = (method: string, path: string): string | null => (method === 'POST' ? (RELIEF_GO.exec(path)?.[1] ?? null) : null);

export function bodyMatters(method: string, path: string): boolean {
  if (reliefGoId(method, path) !== null) return true;
  if (method === 'PUT' && (path === '/api/autoupdate' || path === '/api/engines/auto')) return true;
  if (method === 'POST' && path === '/api/rooms/main/migrate') return true;
  if (method === 'POST' && /^\/api\/knowledge\/[^/]+\/move$/.test(path)) return true;
  if (method === 'POST' && path === '/api/agents') return true;
  if (method === 'POST' && /^\/api\/handoff-requests\/ha\d+\/answer$/.test(path)) return true;
  if (method === 'PUT' && path === '/api/models/mode') return true;
  if (method === 'PUT' && (path === '/api/global-mcp' || path === '/api/auto-review')) return true;
  if (method === 'POST' && path === '/api/semantic/managed') return true;
  if (method === 'PUT' && path === '/api/relief/rules') return true;
  // trustApprovals: false alone is the one rule change that needs no step-up
  if (method === 'PATCH' && /^\/api\/docking\/[0-9a-f]{32}\/rules$/.test(path)) return true;
  return (method === 'PATCH' || method === 'PUT') && /^\/api\/agents\/[^/]+$/.test(path);
}

/**
 * The routes where an API key must not turn egress off, or leave it to the room: the room setting, a hire, an edit of an agent (an edit REPLACES the Clean Room
 * setting, so one that does not say egress:true can end an agent's own). Only a browser session (with its step-up) or the terminal may weaken it.
 */
export const egressChange = (method: string, path: string): boolean =>
  (method === 'PUT' && (path === '/api/egress' || path === '/api/global-mcp' || path === '/api/semantic' || path === '/api/auto-review')) || (method === 'POST' && path === '/api/agents') || ((method === 'PATCH' || method === 'PUT') && /^\/api\/agents\/[^/]+$/.test(path));
/** A body that only turns auto-review or its auto-post off. */
const onlyOff = (body: Record<string, unknown>): boolean => Object.keys(body).length > 0 && Object.entries(body).every(([k, v]) => (k === 'enabled' || k === 'autoPost') && v === false);
export function weakensEgress(method: string, path: string, body: Record<string, unknown> | null): boolean {
  if (body === null) return true;
  if (path === '/api/egress') return body.anthropic !== true;
  // an API key never carries a step-up, so it may not add the user's MCP servers (and their tokens) to a Clean Room either
  if (path === '/api/global-mcp') return body.cleanRoom === true || body.host === true;
  // Search by meaning: choosing the managed Ollama, or accepting that a Clean Room can reach it, is a decision for a session with its step-up, not for a key
  if (path === '/api/semantic') return body.acknowledge === true || body.mode === 'managed';
  // auto-review posts under the Director's login and reads other people's text: an API key may only switch it OFF
  if (path === '/api/auto-review') return !onlyOff(body);
  const room = body.cleanRoom;
  if (typeof room !== 'object' || room === null) return false;
  const egress = (room as Record<string, unknown>).egress;
  return method === 'POST' ? egress === false : egress !== true;
}

/** The walls of the Clean Room, weakest first: a hire below the room's own sandbox is a weaker one than the Director set. */
const FLAVOR_RANK = ['docker', 'gvisor', 'microvm'];

/** What the proxy knows of the room for the rule: its default sandbox flavor and engine (`docker` when none). */
export interface StepUpContext {
  roomSandbox?: string;
  roomEngine?: string;
  /** The mode of the pending hire request a GO answers (the room says; unknown is read as `auto`). */
  reliefMode?: string;
}

/**
 * THE judge of a hire: why it needs more than a plain click (null: nothing more). The hire form's step-up asks it, and Relief asks the very same function before the
 * boss's hire is staffed by rule (docs/hire-fire-spec.md, F3): a hire that this function names is never approved by a rule, so the two cannot drift.
 * `unattendedOk` leaves the mode out of the question (Relief judges the mode against its own rules: maxMode, Clean Room, autoOnHost).
 */
export function hireStepUpReason(body: Record<string, unknown> | null, context: StepUpContext = {}, unattendedOk = false): string | null {
  if (body === null) return 'hiring an agent';
  if (body.command !== undefined && body.command !== null) return 'hiring an agent with a command of your own';
  if (!unattendedOk && typeof body.mode === 'string' && UNATTENDED_MODES.has(body.mode)) return 'hiring an agent that works without asking';
  // a Clean Room with a wall below the room's own default: a session that has not stepped up cannot undercut what the Director stepped up to set
  // the walls compared are the effective ones: Docker Sandboxes (sbx) are a microVM whatever flavor is set
  const asked = typeof body.cleanRoom === 'object' && body.cleanRoom !== null ? (body.cleanRoom as Record<string, unknown>) : {};
  const wall = (engine: string, flavor: string): number => FLAVOR_RANK.indexOf(engine === 'sbx' ? 'microvm' : flavor);
  const room = { engine: context.roomEngine ?? 'docker', flavor: context.roomSandbox ?? 'docker' };
  if ((typeof asked.flavor === 'string' || typeof asked.engine === 'string') && wall(typeof asked.engine === 'string' ? asked.engine : room.engine, typeof asked.flavor === 'string' ? asked.flavor : room.flavor) < wall(room.engine, room.flavor)) return "hiring below the room's sandbox";
  // outside a Clean Room, with a remote control or with keys of its own: more than a plain hire
  if (body.cleanRoom === false) return 'hiring an agent outside a sandbox';
  // a Clean Room that keeps its API key inside its container, against the room's setting
  if (typeof body.cleanRoom === 'object' && body.cleanRoom !== null && (body.cleanRoom as Record<string, unknown>).egress === false) return 'hiring an agent in a sandbox that holds its own API key';
  if (given(body.remoteControl)) return 'hiring an agent with remote control';
  if (given(body.keys)) return 'hiring an agent with keys of its own';
  if (given(body.payload) || given(body.permissions) || given(body.payloadOff)) return 'hiring an agent with tools, skills or permissions of its own';
  return null;
}

/** Why this change needs a fresh check, or null when it does not. `body` is the parsed JSON object, or null when there is none or it is not one. */
export function stepUpReason(method: string, path: string, body: Record<string, unknown> | null, context: StepUpContext = {}): string | null {
  if (!CHANGES.has(method)) return null;
  // a GO on a hire request in a mode that works without asking is the hire form's step-up too (the form asks it for the same mode)
  if (reliefGoId(method, path) !== null) return context.reliefMode !== undefined && UNATTENDED_MODES.has(context.reliefMode) ? 'hiring an agent that works without asking' : null;
  if (method === 'POST' && path === '/api/agents') return hireStepUpReason(body, context);
  if ((method === 'PATCH' || method === 'PUT') && /^\/api\/agents\/[^/]+$/.test(path)) {
    if (body === null) return 'editing an agent';
    // protecting an agent from the boss's fire_agent only removes power; clearing the mark gives it back
    if (body.protected === false) return 'letting FLIGHT stop an agent';
    return Object.keys(body).some((field) => body[field] !== undefined && !PLAIN_EDIT_FIELDS.has(field)) ? 'changing what an agent may do' : null;
  }
  // the room's default mode: auto or bypass makes every hire from the form start without asking; clearing it or a milder mode stays free
  if (method === 'PUT' && path === '/api/models/mode') return body !== null && typeof body.mode === 'string' && UNATTENDED_MODES.has(body.mode) ? 'setting the room to work without asking' : body === null ? 'setting the room to work without asking' : null;
  // the rules of the boss's hires (docs/hire-fire-spec.md): turning them up asks; the two changes that only take power away (autoApprove off, autoOnHost off) never do, and STOP CREW is not a change of rules
  if (method === 'PUT' && path === '/api/relief/rules') return body !== null && Object.keys(body).length > 0 && Object.entries(body).every(([k, v]) => (k === 'autoApprove' || k === 'autoOnHost') && v === false) ? null : 'changing what FLIGHT may hire without asking';
  // marking a note or a claim shareable is publishing it to a docked station
  if (method === 'PUT' && path === '/api/dock-shares') return 'sharing with a linked server';
  // the room's default sandbox: a weaker wall for the Clean Room agents of the room (toward docker), or a stronger one the Director may not have asked for; the password again either way
  if (method === 'PUT' && path === '/api/models/sandbox') return 'changing the sandbox type or engine of the room';
  // Hangar writes and Recorder commits, per agent
  if (/^\/api\/agents\/[^/]+\/file$/.test(path)) return 'writing a file in an agent\'s folder';
  if (/^\/api\/agents\/[^/]+\/git\/commit$/.test(path)) return 'making a commit';
  // the permissions editor, Features, Uplink, Relay, Docking and Clearance (the keys of an engine)
  if (/^\/api\/permissions(\/|$)/.test(path)) return 'the permissions of the room';
  // a key every agent of the room gets (a cloud login, say)
  if (/^\/api\/room-keys(\/|$)/.test(path)) return 'the keys of the room';
  // a default server is a program every agent of the room starts, with the keys in its env
  if (/^\/api\/payload-defaults(\/|$)/.test(path)) return 'the default tools and skills of the room';
  if (/^\/api\/features(\/|$)/.test(path)) return 'turning a feature on or off';
  // the user-scope MCP servers become tools of every agent (a program started with its rights, with its keys): turning them on asks, turning them off does not
  if (method === 'PUT' && path === '/api/global-mcp') return body === null || body.host === true || body.cleanRoom === true ? 'adding the global MCP servers to the agents' : null;
  // auto-review: reads pull requests of the linked repos and (with a click, or autoPost) comments on them as the Director; only turning it off asks for nothing
  if (method === 'PUT' && path === '/api/auto-review') return body === null || !onlyOff(body) ? 'turning on auto-review, or changing what it watches' : null;
  // where a Clean Room's API key is held: turning it off puts the key back in the container
  if (/^\/api\/egress(\/|$)/.test(path)) return 'where a sandbox keeps its API key';
  // the rules of the room reach every agent at the authority of a system prompt
  if (/^\/api\/rules(\/|$)/.test(path)) return 'the rules of the room';
  // trust in a station's Director approvals can be cut at once (docs/director-approval-spec.md): a PATCH of only trustApprovals: false asks for nothing; anything else with it asks
  if (method === 'PATCH' && /^\/api\/docking\/[0-9a-f]{32}\/rules$/.test(path) && body !== null && Object.keys(body).length > 0 && Object.entries(body).every(([k, v]) => k === 'trustApprovals' && v === false)) return null;
  if (/^\/api\/(uplinks|relay|docking)(\/|$)/.test(path)) return 'a secret of a webhook, a chat integration or a linked server';
  // an engine from npm, which the agents run from their next start; going back to the image's copy, or turning updates by themselves off, only does less
  if (path === '/api/engines/auto') return body !== null && body.enabled === false ? null : 'turning on automatic engine updates';
  if (/^\/api\/engines\/[^/]+\/update$/.test(path)) return 'updating an engine';
  if (/^\/api\/engines\/[^/]+\/image$/.test(path)) return null;
  if (/^\/api\/engines?(\/|$)/.test(path)) return 'the keys of an engine';
  // auto-update runs code of the publisher unattended: turning it on or moving its window asks; turning it off and SKIP THIS VERSION never do (they only make it do less)
  if (method === 'PUT' && path === '/api/autoupdate') return body === null || body.enabled === true || body.windows !== undefined ? 'turning on auto-update, or changing when it runs' : null;
  // a room made with a project folder starts its agents there; one made with the settings of another room gets its rules, permissions and hire rules (and, asked, its keys) at once
  if (method === 'POST' && path === '/api/rooms') return body !== null && body.dir !== undefined && body.dir !== null ? 'adding a room with a project folder' : body !== null && given(body.from) ? 'adding a room with the settings of another room' : null;
  // what a docked station may do: FLIGHT sending without asking is the new way out for text
  if (method === 'PATCH' && /^\/api\/docking\/[0-9a-f]{32}\/rules$/.test(path)) return 'changing what a linked server may do';
  if (method === 'POST' && /^\/api\/handoff-requests\/ha\d+\/answer$/.test(path) && body !== null && body.always === true) return 'letting FLIGHT send tasks to a linked server without asking';
  // the project folder: every agent that starts afterwards starts there
  if (method === 'PUT' && path === '/api/project-folder') return 'changing the project folder of the room';
  // the runtime settings (hops, Max Q, the agent command, what is scrubbed, ...): every write asks again, like the keys of the room
  if (method === 'PUT' && /^\/api\/settings\/[A-Za-z]+$/.test(path)) return 'changing a setting of gonogo';
  // stopping rooms kills the agents in them at once (and stop-all every room), and removing a room takes it off the list: the password again. Starting one room is not asked (the server does it at boot anyway); starting all of them is.
  if (method === 'POST' && (/^\/api\/rooms\/(?:stop-all|start-all)$/.test(path) || /^\/api\/rooms\/[a-z][a-z0-9-]{0,23}\/stop$/.test(path))) return path.endsWith('start-all') ? 'starting every room' : path.endsWith('stop-all') ? 'stopping every room' : 'stopping a room and its agents';
  if (method === 'DELETE' && /^\/api\/rooms\/[a-z][a-z0-9-]{0,23}$/.test(path)) return 'removing a room';
  // moving where room main keeps its files (MIGRATE NOW, UNDO) is done at the next start; cancelling that or dismissing the note only does less
  if (method === 'POST' && path === '/api/rooms/main/migrate') return body !== null && (body.action === 'cancel' || body.action === 'dismiss') ? null : 'moving where room main keeps its files';
  // Knowledge: taking the claims of one repository to another is one rename of a folder the Director's decisions live in (keeping two apart changes nothing)
  if (method === 'POST' && /^\/api\/knowledge\/[^/]+\/move$/.test(path)) return body !== null && body.action === 'keep' ? null : 'moving the claims of a repository';
  // Search by meaning sends the notes of the room to the endpoint that is named here
  if (method === 'PUT' && path === '/api/semantic') return 'the endpoint of Search by meaning';
  // starting the managed Ollama downloads a program and runs it; stopping it only does less
  if (method === 'POST' && path === '/api/semantic/managed') return body !== null && body.action === 'stop' ? null : 'starting the Ollama that gonogo runs';
  // the template of the closing checklist: its lines are copied into every new mission and shown in the Director's name
  if (method === 'PUT' && path === '/api/ritual-template') return 'the closing checklist template';
  // a Docker self-update
  if (/^\/api\/update(\/|$)/.test(path)) return 'updating gonogo';
  // the account itself
  if (path === '/api/auth/password') return 'changing the password';
  if (path === '/api/auth/keys' && method === 'POST') return 'making an API key';
  if (path === '/api/auth/logout-all' || /^\/api\/auth\/sessions\//.test(path)) return 'ending sessions';
  if (path === '/api/auth/mfa/begin' || path === '/api/auth/mfa/enable') return 'turning on a second factor';
  if (path === '/api/auth/passkeys/begin' || path === '/api/auth/passkeys/finish' || /^\/api\/auth\/passkeys\//.test(path)) return 'adding or removing a passkey';
  return null;
}
