// Copy settings from another room (src/server/roomcopy.ts): the allowlist, the copy itself and the one way a room is added with it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addRoomWith, copyRoomSettings, ROOM_COPY } from '../src/server/roomcopy.js';
import { addRoom, loadRooms, ROOM_STATE_FILES, roomHome, RoomsError } from '../src/server/rooms.js';
import { stepUpReason } from '../src/server/stepup.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gng-copy-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A source room with a settings file of each kind, state, keys and a link. */
function source(): string {
  const from = join(root, 'src');
  mkdirSync(join(from, 'liveries'), { recursive: true });
  mkdirSync(join(from, 'agents', 'ana'), { recursive: true });
  writeFileSync(join(from, 'rules.md'), 'be kind\n', { mode: 0o640 });
  writeFileSync(join(from, 'models.json'), '{"version":1,"models":{"claude":"opus"}}', { mode: 0o600 });
  writeFileSync(join(from, 'liveries', 'dusk.json'), '{}', { mode: 0o600 });
  writeFileSync(join(from, 'agents.json'), '{"agents":[]}');
  writeFileSync(join(from, 'messages.jsonl'), '{}\n');
  writeFileSync(join(from, 'schedules.json'), '{}');
  writeFileSync(join(from, 'room-keys.json'), '{"version":1,"keys":{"TOKEN":{"value":"s3cret","at":1}}}', { mode: 0o600 });
  writeFileSync(join(from, 'payload-defaults.json'), '{"version":1,"payload":{}}', { mode: 0o600 });
  writeFileSync(join(from, 'propellant.json'), JSON.stringify({ version: 1, room: { day: 100 }, agents: { ana: { day: 5 } }, budget: { room: { day: 3 }, agents: { ana: { day: 1 } }, missions: { m1: 9 }, links: {}, groups: { 'engine:codex': { day: 2 } } }, cursors: { '/x.jsonl': 40 }, confirmed: ['m'] }));
  writeFileSync(join(root, 'outside.md'), 'not mine');
  symlinkSync(join(root, 'outside.md'), join(from, 'ritual.md'));
  return from;
}

describe('the allowlist', () => {
  it('names every file a room can hold, each with a reason: a file a later version adds must be put in it', () => {
    expect(Object.keys(ROOM_COPY).sort()).toEqual([...ROOM_STATE_FILES].sort());
    for (const [name, [rule, why]] of Object.entries(ROOM_COPY)) {
      expect(['copy', 'part', 'keys', 'never'], name).toContain(rule);
      expect(why.length, name).toBeGreaterThan(3);
    }
  });

  it('never copies the roster, the history, the identity or a secret that is not a key the Director asked for', () => {
    for (const name of ['agents.json', 'agents', 'messages.jsonl', 'tasks.json', 'missions.json', 'schedules.json', 'uplinks.json', 'relay.json', 'station.json', 'docking.json', 'tabname.json', 'room.json', 'project-folder.json', 'gh', 'semantic', 'keys.json', 'auto-review.json']) {
      expect(ROOM_COPY[name]?.[0], name).toBe('never');
    }
    expect(ROOM_COPY['room-keys.json']?.[0]).toBe('keys');
    expect(ROOM_COPY['payload-defaults.json']?.[0]).toBe('keys');
  });
});

describe('copyRoomSettings', () => {
  it('copies the settings with their bytes and modes, leaves state and keys, and skips a link', () => {
    const to = join(root, 'rooms', 'new');
    const result = copyRoomSettings(source(), to, false);
    expect(readFileSync(join(to, 'rules.md'), 'utf8')).toBe('be kind\n');
    expect(statSync(join(to, 'rules.md')).mode & 0o777).toBe(0o640);
    expect(statSync(join(to, 'models.json')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(to, 'liveries', 'dusk.json'), 'utf8')).toBe('{}');
    for (const name of ['agents.json', 'agents', 'messages.jsonl', 'schedules.json', 'room-keys.json', 'payload-defaults.json', 'ritual.md']) expect(existsSync(join(to, name)), name).toBe(false);
    expect(result.skipped).toEqual(['ritual.md']);
    expect(result.copied).toContain('rules.md');
    // the staging folder is gone
    expect(readdirSync(join(root, 'rooms'))).toEqual(['new']);
  });

  it('copies only the room-wide part of propellant.json', () => {
    const to = join(root, 'new');
    copyRoomSettings(source(), to, false);
    expect(JSON.parse(readFileSync(join(to, 'propellant.json'), 'utf8'))).toEqual({ version: 1, room: { day: 100 }, budget: { room: { day: 3 }, groups: { 'engine:codex': { day: 2 } } }, confirmed: ['m'] });
  });

  it('copies the runtime settings without the station name, which is the source room\'s identity for docking', () => {
    const from = source();
    writeFileSync(join(from, 'runtime-settings.json'), JSON.stringify({ version: 1, values: { maxHops: '6', agentCmd: 'claude', station: 'Team A' } }), { mode: 0o600 });
    const to = join(root, 'new');
    copyRoomSettings(from, to, false);
    expect(JSON.parse(readFileSync(join(to, 'runtime-settings.json'), 'utf8'))).toEqual({ version: 1, values: { maxHops: '6', agentCmd: 'claude' } });
  });

  it('skips a FIFO and a file over 32 MiB under a settings name instead of hanging or reading it', () => {
    const from = source();
    rmSync(join(from, 'models.json'));
    execFileSync('mkfifo', [join(from, 'models.json')]);
    truncateSync(join(from, 'rules.md'), 33 * 1024 * 1024); // sparse: no disk used
    const to = join(root, 'new');
    const result = copyRoomSettings(from, to, false);
    expect(result.skipped).toEqual(expect.arrayContaining(['models.json', 'rules.md']));
    expect(existsSync(join(to, 'models.json'))).toBe(false);
    expect(existsSync(join(to, 'rules.md'))).toBe(false);
  });

  it('copies the room keys and the payload defaults only when asked', () => {
    const to = join(root, 'new');
    copyRoomSettings(source(), to, true);
    expect(readFileSync(join(to, 'room-keys.json'), 'utf8')).toContain('s3cret');
    expect(statSync(join(to, 'room-keys.json')).mode & 0o777).toBe(0o600);
    expect(existsSync(join(to, 'payload-defaults.json'))).toBe(true);
  });

  it('a source with no settings yet copies nothing, and is fine', () => {
    const empty = join(root, 'empty');
    mkdirSync(empty);
    expect(copyRoomSettings(empty, join(root, 'new'), true)).toEqual({ copied: [], skipped: [] });
    expect(readdirSync(join(root, 'new'))).toEqual([]);
  });

  it('refuses a new home that already holds files, and touches nothing', () => {
    const to = join(root, 'new');
    mkdirSync(to);
    writeFileSync(join(to, 'agents.json'), 'old');
    expect(() => copyRoomSettings(source(), to, false)).toThrow(RoomsError);
    expect(readdirSync(to)).toEqual(['agents.json']);
    expect(readdirSync(root).filter((n) => n.includes('.copy-'))).toEqual([]);
  });
});

describe('addRoomWith', () => {
  it('copies from a listed room into the new room\'s home and lists the room to start', () => {
    addRoom(root, 'team');
    mkdirSync(roomHome(root, 'team'), { recursive: true });
    writeFileSync(join(roomHome(root, 'team'), 'rules.md'), 'team rules');
    const { room, copy } = addRoomWith(root, 'copy', 'Copy', { folder: null, from: 'team' });
    expect(room.id).toBe('copy');
    expect(copy?.copied).toEqual(['rules.md']);
    expect(readFileSync(join(roomHome(root, 'copy'), 'rules.md'), 'utf8')).toBe('team rules');
    expect(loadRooms(root).find((r) => r.id === 'copy')?.autostart).toBe(true);
  });

  it('refuses an unknown source and keys without a source, and adds nothing', () => {
    expect(() => addRoomWith(root, 'copy', undefined, { folder: null, from: 'nope' })).toThrow(/there is no room "nope"/);
    expect(() => addRoomWith(root, 'copy', undefined, { folder: null, withKeys: true })).toThrow(/give from/);
    expect(() => addRoomWith(root, 'copy', undefined, { folder: null, from: 'main', withKeys: 'yes' })).toThrow(/true or false/);
    expect(loadRooms(root).map((r) => r.id)).toEqual(['main']);
  });

  it('a copy that fails takes the room off the list again', () => {
    addRoom(root, 'team');
    mkdirSync(roomHome(root, 'copy'), { recursive: true });
    writeFileSync(join(roomHome(root, 'copy'), 'agents.json'), 'left by an earlier room');
    expect(() => addRoomWith(root, 'copy', undefined, { folder: null, from: 'team' })).toThrow(/already holds files/);
    expect(loadRooms(root).map((r) => r.id)).toEqual(['main', 'team']);
    expect(readFileSync(join(roomHome(root, 'copy'), 'agents.json'), 'utf8')).toBe('left by an earlier room');
  });

  it('a copy asks for the password like a folder does', () => {
    expect(stepUpReason('POST', '/api/rooms', { id: 'x', from: 'main' })).toMatch(/settings of another room/);
    expect(stepUpReason('POST', '/api/rooms', { id: 'x', from: '' })).toBeNull();
  });
});
