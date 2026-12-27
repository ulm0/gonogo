/**
 * Copy settings from another room (docs/features/rooms.md, "Copy settings from another room"): a ONE-TIME copy of the settings files of one room
 * into the home of a room that is being made, before it first starts. Nothing links the two afterwards.
 *
 * What goes is one allowlist, ROOM_COPY: every name a room's home can hold (ROOM_STATE_FILES) is in it with what happens to it and why, so a file a
 * later version adds must be put in it (test/roomcopy.test.ts fails otherwise). Files are copied as they are on disk: the same bytes and mode
 * (except a 'part' file, of which only its settings are written), each read once, a symbolic link, a FIFO or a file over 32 MiB never read (it is
 * skipped and said). The copy is made in a folder of its own next to the new home and
 * renamed into place at the end, so a failure leaves no half-written home.
 */
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { writeFolder } from './projectfolder.js';
import { addRoom, loadRooms, removeRoom, roomHome, RoomsError, updateRoom, type RoomEntry } from './rooms.js';

/** `copy`: copied as it is. `part`: only its settings are copied (see settingsPart). `keys`: copied only when the keys are asked for. `never`: not copied. */
export type CopyRule = 'copy' | 'part' | 'keys' | 'never';

export const ROOM_COPY: Readonly<Record<string, readonly [CopyRule, string]>> = {
  'coauthor.json': ['copy', 'the co-author trailer switch'],
  'egress.json': ['copy', 'whether a Clean Room agent holds no Anthropic key'],
  'features.json': ['copy', 'the features switched off or on'],
  'global-mcp.json': ['copy', 'whether the user-scope MCP servers are added (switches only; the servers stay in the user config)'],
  'livery.json': ['copy', 'the chosen look'],
  liveries: ['copy', 'the custom looks (the regular files of the folder)'],
  'models.json': ['copy', 'the default model of each engine and position'],
  'page-mode.json': ['copy', 'Simple or Full'],
  'permissions.json': ['copy', 'the tool rules of the room'],
  'prices.json': ['copy', 'the model prices'],
  'relief.json': ['copy', 'what FLIGHT may hire without asking'],
  'ritual.md': ['copy', 'the closing checklist template'],
  'rules.md': ['copy', 'the rules of the room'],
  'runtime-settings.json': ['part', 'the room\'s runtime settings (hops, Max Q, agent command, scrubbed names); its station name stays, it is the room\'s identity for docking'],
  'startup.json': ['copy', 'what starts again after a restart'],
  'subagents.json': ['copy', 'what an agent may do with its own helpers'],
  'propellant.json': ['part', 'the room\'s token limits and budgets only; per-agent and per-mission limits and the transcript cursors stay'],
  'room-keys.json': ['keys', 'the values of the room\'s keys'],
  'payload-defaults.json': ['keys', 'MCP servers and skills every agent gets: env and header values are in it'],
  'agents.json': ['never', 'the roster'],
  agents: ['never', 'the agents\' own folders'],
  'keys.json': ['never', 'keys of agents that are not copied'],
  'keys.refused.json': ['never', 'keys kept aside by a load'],
  'room-keys.refused.json': ['never', 'keys kept aside by a load'],
  'answers.json': ['never', 'what agents answered'],
  'approvals-seen.json': ['never', 'Director approvals a station took'],
  'autoupdate.json': ['never', 'the record of the install\'s self-update'],
  'auto-review.json': ['never', 'it acts on outside pull requests: two rooms with it on would review and post on the same ones twice'],
  'auto-review-jobs.json': ['never', 'review jobs'],
  'black-box': ['never', 'the room\'s history'],
  'board.md': ['never', 'the plan of this room'],
  cleanroom: ['never', 'Clean Room working files'],
  'cleanroom-home': ['never', 'Clean Room working files'],
  worktrees: ['never', 'the agents\' git worktrees'],
  'payload-plugin': ['never', 'an agent\'s generated skills plugin'],
  'crew-ledger.json': ['never', 'state of this room\'s crew'],
  'dock-outbox.json': ['never', 'docking: the room\'s own links'],
  'docking.json': ['never', 'docking: the room\'s own links'],
  'links.json': ['never', 'docking: the room\'s own links'],
  'shares.json': ['never', 'docking: what was shared with a station'],
  'station.json': ['never', 'the room\'s identity for docking'],
  'downlink.json': ['never', 'notifications of this room'],
  'relay.json': ['never', 'the chat integration: one bot is one webhook'],
  'telegram-poll.json': ['never', 'the chat integration\'s state'],
  'uplinks.json': ['never', 'webhooks and their secrets'],
  'engines.json': ['never', 'a cache of the last engine check'],
  'rollout.json': ['never', 'a cache of the last version check'],
  'fuel.jsonl': ['never', 'the token ledger'],
  gh: ['never', 'the room\'s GitHub login'],
  'hub-state.json': ['never', 'run state'],
  'run-state.json': ['never', 'run state'],
  'server.lock': ['never', 'run state'],
  'knowledge-proposals': ['never', 'what this room\'s agents proposed'],
  semantic: ['never', 'the search index and its endpoint key'],
  'messages.jsonl': ['never', 'messages'],
  'messages.jsonl.1': ['never', 'messages'],
  'mission-log': ['never', 'the room\'s notes'],
  'missions.json': ['never', 'missions'],
  'tasks.json': ['never', 'tasks'],
  'schedules.json': ['never', 'it would fire for agents that do not exist'],
  'project-folder.json': ['never', 'the new room\'s folder is chosen in the form'],
  'quota.json': ['never', 'the last plan use reported'],
  'relief.json.bad': ['never', 'a damaged file kept aside'],
  'reported.jsonl': ['never', 'history'],
  'reviews.json': ['never', 'history'],
  'telemetry.jsonl': ['never', 'history'],
  'triggers.jsonl': ['never', 'history'],
  'triggers.1.jsonl': ['never', 'history'],
  'room.json': ['never', 'where the desks of this room\'s agents stand'],
  'tabname.json': ['never', 'the room\'s name'],
};

/**
 * The settings part of a 'part' file. Of propellant.json, the room's own limits: its token limits, its budget, the engine and provider budgets and
 * the unpriced models it counts. Of runtime-settings.json, every value but `station`. Null for a file that does not parse.
 */
function settingsPart(name: string, text: string): string | null {
  try {
    const saved = JSON.parse(text) as Record<string, unknown>;
    if (name === 'runtime-settings.json') {
      const { station: _station, ...values } = (typeof saved.values === 'object' && saved.values !== null ? saved.values : {}) as Record<string, unknown>;
      return `${JSON.stringify({ version: 1, values })}\n`;
    }
    const budget = (typeof saved.budget === 'object' && saved.budget !== null ? saved.budget : {}) as Record<string, unknown>;
    return JSON.stringify({ version: 1, room: saved.room ?? {}, budget: { room: budget.room ?? {}, groups: budget.groups ?? {} }, confirmed: saved.confirmed ?? [] }, null, 2);
  } catch {
    return null;
  }
}

/** A settings file larger than this is skipped, not read: the copy runs inside the supervisor, and the source room's agents can write in its home. */
const COPY_FILE_MAX_BYTES = 32 * 1024 * 1024;

/**
 * One regular file, read once without following a link: its bytes and mode, or null for a link, anything that is not a regular file, or a file over
 * COPY_FILE_MAX_BYTES. O_NONBLOCK so a FIFO put under a settings name does not hang the supervisor on open.
 */
function readOne(path: string): { data: Buffer; mode: number } | null {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ELOOP') return null;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    return stat.isFile() && stat.size <= COPY_FILE_MAX_BYTES ? { data: readFileSync(fd), mode: stat.mode & 0o777 } : null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Copies the settings of the room at `from` into `to`, which must be missing or empty. Room keys and the payload defaults go only `withKeys`.
 * Returns what was copied and what was skipped (a link, or a file that is not a regular one). Throws RoomsError (conflict) for a `to` that holds files.
 */
export function copyRoomSettings(from: string, to: string, withKeys: boolean): { copied: string[]; skipped: string[] } {
  let existing: string[] = [];
  try {
    existing = readdirSync(to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (existing.length > 0) throw new RoomsError(`${to} already holds files (of an earlier room with this id?): pick another id, or move that folder away`, 'conflict');
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  const stage = `${to}.copy-${randomBytes(6).toString('hex')}`;
  mkdirSync(stage, { mode: 0o700 });
  const copied: string[] = [];
  const skipped: string[] = [];
  const put = (source: string, target: string, name: string, part: boolean): void => {
    const file = readOne(source);
    if (file === null) return void skipped.push(name);
    const data = part ? settingsPart(name, file.data.toString('utf8')) : file.data;
    if (data === null) return void skipped.push(name);
    writeFileSync(target, data, { mode: file.mode, flag: 'wx' });
    copied.push(name);
  };
  try {
    for (const [name, [rule]] of Object.entries(ROOM_COPY)) {
      if (rule === 'never' || (rule === 'keys' && !withKeys)) continue;
      const source = join(from, name);
      let stat;
      try {
        stat = lstatSync(source);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      if (!stat.isDirectory()) {
        put(source, join(stage, name), name, rule === 'part');
        continue;
      }
      // a folder (liveries): its regular files, one level; a link or a folder inside it is skipped
      mkdirSync(join(stage, name), { mode: stat.mode & 0o777 });
      for (const entry of readdirSync(source)) put(join(source, entry), join(stage, name, entry), join(name, entry), false);
    }
    try {
      rmdirSync(to); // an empty folder left by hand: the copy takes its place
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    renameSync(stage, to);
  } catch (error) {
    rmSync(stage, { recursive: true, force: true });
    throw error;
  }
  return { copied, skipped };
}

/**
 * Adds a room with, if asked, a project folder and the settings of another room: the page's and `gonogo rooms add`'s one way. With either, the room is
 * listed as not starting, gets its files, and only then starts with gonogo, so the 2 s poll of a running supervisor cannot launch it without them.
 * A failure takes it off the list again (and removes the home it copied), so nothing is left half made. Throws RoomsError with the reason.
 */
export function addRoomWith(root: string, id: unknown, name: string | undefined, options: { folder: string | null; from?: unknown; withKeys?: unknown }): { room: RoomEntry; copy: { copied: string[]; skipped: string[] } | null } {
  const { folder, from, withKeys } = options;
  const copying = from !== undefined && from !== null && from !== '';
  if (withKeys !== undefined && typeof withKeys !== 'boolean') throw new RoomsError('withKeys is true or false');
  if (withKeys === true && !copying) throw new RoomsError('the keys are copied only with the settings of a room: give from');
  if (copying && !loadRooms(root).some((r) => r.id === from)) throw new RoomsError(`there is no room "${String(from)}" to copy settings from`);
  const room = addRoom(root, id, name, folder === null && !copying);
  if (folder === null && !copying) return { room, copy: null };
  const home = roomHome(root, room.id);
  let copy: { copied: string[]; skipped: string[] } | null = null;
  try {
    if (copying) copy = copyRoomSettings(roomHome(root, from as string), home, withKeys === true);
    if (folder !== null) writeFolder(home, folder);
    updateRoom(root, room.id, { autostart: true });
  } catch (error) {
    removeRoom(root, room.id);
    if (copy !== null) rmSync(home, { recursive: true, force: true }); // the home was missing or empty before the copy made it
    throw error;
  }
  return { room, copy };
}
