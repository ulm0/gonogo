// Which changes ask for the password again (docs/login-spec.md, step-up): an ALLOW-list for an edit, so a field added later is asked about by default.
import { describe, expect, it } from 'vitest';
import { bodyMatters, needsRoomSandbox, reliefGoId, stepUpReason } from '../src/server/stepup.js';

describe('auto-update (it runs code of the publisher unattended)', () => {
  const put = (body: Record<string, unknown> | null) => stepUpReason('PUT', '/api/autoupdate', body);
  it('asks to turn it on or to move its windows, and when the body cannot be read; never to turn it off or to skip a version', () => {
    expect(bodyMatters('PUT', '/api/autoupdate')).toBe(true);
    expect(put({ enabled: true })).not.toBeNull();
    expect(put({ windows: [{ from: '02:00', to: '05:00' }] })).not.toBeNull();
    expect(put({ enabled: true, windows: [] })).not.toBeNull();
    expect(put(null)).not.toBeNull();
    expect(put({ enabled: false })).toBeNull();
    expect(put({})).toBeNull();
    expect(stepUpReason('POST', '/api/autoupdate/skip', { version: '0.6.3' })).toBeNull();
    expect(stepUpReason('GET', '/api/autoupdate', null)).toBeNull();
  });
});

describe('Clean Room egress', () => {
  it('the room setting asks, a read does not; hiring a Clean Room that holds its own key asks, one that follows the room or turns egress on does not', () => {
    expect(stepUpReason('PUT', '/api/egress', { anthropic: false })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/egress', { anthropic: true })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/egress', null)).not.toBeNull();
    expect(stepUpReason('GET', '/api/egress', null)).toBeNull();
    expect(stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom: { egress: false } })).not.toBeNull();
    expect(stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom: { egress: true } })).toBeNull();
    expect(stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom: {} })).toBeNull();
    // an edit of the Clean Room setting is an edit of what an agent may do
    expect(stepUpReason('PATCH', '/api/agents/ana', { cleanRoom: { egress: false } })).not.toBeNull();
  });
});

describe('global MCP servers', () => {
  it('turning them on for the agents asks, turning them off or a read does not', () => {
    expect(stepUpReason('PUT', '/api/global-mcp', { host: true })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/global-mcp', { cleanRoom: true })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/global-mcp', null)).not.toBeNull();
    // auto-review: turning it on, auto-post or what it watches asks; turning it off does not
    expect(stepUpReason('PUT', '/api/auto-review', { enabled: true })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/auto-review', { autoPost: true })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/auto-review', { repos: ['a/b'] })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/auto-review', null)).not.toBeNull();
    expect(stepUpReason('PUT', '/api/auto-review', { enabled: false })).toBeNull();
    expect(stepUpReason('PUT', '/api/auto-review', { enabled: false, autoPost: false })).toBeNull();
    expect(stepUpReason('PUT', '/api/global-mcp', { host: false })).toBeNull();
    expect(stepUpReason('PUT', '/api/global-mcp', { cleanRoom: false })).toBeNull();
    expect(stepUpReason('GET', '/api/global-mcp', null)).toBeNull();
    expect(bodyMatters('PUT', '/api/global-mcp')).toBe(true);
  });
});

describe('an edit of an agent', () => {
  const edit = (body: Record<string, unknown> | null) => stepUpReason('PATCH', '/api/agents/ana', body);

  it('asks about every field that is not plainly harmless, including the ones RSO named', () => {
    for (const field of ['mode', 'command', 'role', 'permissions', 'payload', 'dir', 'cleanRoom', 'confirmBypass', 'worktree', 'remoteControl', 'keys', 'image', 'aFieldOfALaterVersion']) {
      expect(edit({ [field]: field === 'cleanRoom' ? false : 'x' }), field).not.toBeNull();
    }
    expect(edit({ cleanRoom: false })).not.toBeNull();
    expect(edit({ dir: '/' })).not.toBeNull();
  });

  it('lets name, position, autostart, coauthor, model and effort through, alone or together', () => {
    for (const field of ['name', 'position', 'autostart', 'coauthor', 'model', 'effort']) expect(edit({ [field]: 'x' }), field).toBeNull();
    expect(edit({ name: 'b', position: 'guido', autostart: false, coauthor: false, model: 'm', effort: 'high' })).toBeNull();
    // one field of the other kind among them is enough
    expect(edit({ model: 'm', dir: '/tmp' })).not.toBeNull();
    // a field that is undefined is no field
    expect(edit({ model: 'm', dir: undefined })).toBeNull();
  });

  it('asks when there is no body to read, and for PUT as for PATCH', () => {
    expect(edit(null)).not.toBeNull();
    expect(stepUpReason('PUT', '/api/agents/ana', { role: 'x' })).not.toBeNull();
    expect(stepUpReason('PUT', '/api/agents/ana', { model: 'x' })).toBeNull();
    expect(stepUpReason('GET', '/api/agents/ana', null)).toBeNull();
  });
});

describe('a hire', () => {
  const hire = (body: Record<string, unknown> | null) => stepUpReason('POST', '/api/agents', body);

  it('asks for a command of its own, an unattended mode, no Clean Room, remote control or keys', () => {
    expect(hire({ name: 'x', command: 'sh' })).not.toBeNull();
    expect(hire({ name: 'x', mode: 'auto' })).not.toBeNull();
    expect(hire({ name: 'x', mode: 'bypassPermissions' })).not.toBeNull();
    expect(hire({ name: 'x', cleanRoom: false })).not.toBeNull();
    expect(hire({ name: 'x', remoteControl: true })).not.toBeNull();
    expect(hire({ name: 'x', remoteControl: { enabled: true } })).not.toBeNull();
    expect(hire({ name: 'x', keys: { ANTHROPIC_API_KEY: 'k' } })).not.toBeNull();
    expect(hire(null)).not.toBeNull();
  });

  it('asks for a payload or permissions that carry something, not for empty ones', () => {
    expect(hire({ name: 'x', payload: { env: { A: 'b' } } })).not.toBeNull();
    expect(hire({ name: 'x', permissions: { allow: ['Bash'] } })).not.toBeNull();
    expect(hire({ name: 'x', permissions: { allow: ['Bash'], deny: [] } })).not.toBeNull();
    for (const empty of [{}, [], null, '']) {
      expect(hire({ name: 'x', payload: empty }), JSON.stringify(empty)).toBeNull();
      expect(hire({ name: 'x', permissions: empty }), JSON.stringify(empty)).toBeNull();
    }
  });

  it('lets a plain hire through', () => {
    expect(hire({ name: 'x', role: 'does a thing', mode: 'default', dir: '/work' })).toBeNull();
    expect(hire({ name: 'x', cleanRoom: true })).toBeNull();
    expect(hire({ name: 'x', remoteControl: false })).toBeNull();
    expect(hire({ name: 'x', command: null, keys: null })).toBeNull();
  });
});

describe('a hire below the room sandbox', () => {
  it('a Clean Room flavor weaker than the room default asks; equal, stronger or none does not; the room default is docker when unknown', () => {
    const hire = (flavor?: string) => stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom: flavor === undefined ? {} : { flavor } }, { roomSandbox: 'gvisor' });
    expect(hire('docker')).toBe("hiring below the room's sandbox");
    expect(hire('gvisor')).toBeNull();
    expect(hire('microvm')).toBeNull();
    expect(hire()).toBeNull();
    expect(stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom: { flavor: 'docker' } })).toBeNull();
    expect(needsRoomSandbox('POST', '/api/agents', { cleanRoom: { flavor: 'docker' } })).toBe(true);
    expect(needsRoomSandbox('POST', '/api/agents', { cleanRoom: {} })).toBe(false);
    expect(needsRoomSandbox('PATCH', '/api/agents/ana', { cleanRoom: { flavor: 'docker' } })).toBe(false);
  });

  it('compares the effective walls: sbx is a microVM whatever its flavor, and an engine alone takes the room\'s flavor', () => {
    const hire = (cleanRoom: Record<string, unknown>, room: { roomSandbox?: string; roomEngine?: string }) => stepUpReason('POST', '/api/agents', { name: 'x', cleanRoom }, room);
    expect(needsRoomSandbox('POST', '/api/agents', { cleanRoom: { engine: 'podman' } })).toBe(true);
    // the room runs sbx (a microVM): docker, podman or nerdctl with the room's docker flavor is below it; sbx is not
    expect(hire({ engine: 'docker' }, { roomSandbox: 'docker', roomEngine: 'sbx' })).toBe("hiring below the room's sandbox");
    expect(hire({ engine: 'nerdctl', flavor: 'gvisor' }, { roomSandbox: 'docker', roomEngine: 'sbx' })).toBe("hiring below the room's sandbox");
    expect(hire({ engine: 'sbx' }, { roomSandbox: 'docker', roomEngine: 'sbx' })).toBeNull();
    expect(hire({ flavor: 'docker' }, { roomSandbox: 'docker', roomEngine: 'sbx' })).toBeNull(); // still sbx: a microVM
    // the room is gvisor on docker: sbx is stronger, podman with the room's flavor is equal
    expect(hire({ engine: 'sbx' }, { roomSandbox: 'gvisor' })).toBeNull();
    expect(hire({ engine: 'podman' }, { roomSandbox: 'gvisor' })).toBeNull();
    expect(hire({ engine: 'podman', flavor: 'docker' }, { roomSandbox: 'gvisor' })).toBe("hiring below the room's sandbox");
  });
});

describe('the room default sandbox', () => {
  it('changing it asks for the password again, whatever the value (toward docker is a downgrade)', () => {
    for (const sandbox of ['docker', 'gvisor', 'microvm', null]) expect(stepUpReason('PUT', '/api/models/sandbox', { sandbox })).toBe('changing the sandbox type or engine of the room');
    for (const engine of ['docker', 'podman', 'nerdctl', 'sbx', null]) expect(stepUpReason('PUT', '/api/models/sandbox', { engine })).toBe('changing the sandbox type or engine of the room');
    expect(stepUpReason('GET', '/api/cleanroom/flavors', null)).toBeNull();
  });
});

describe('the room default permission mode', () => {
  it('auto and bypassPermissions ask for the password again; clearing it, ask or accept edits do not; the body decides', () => {
    expect(bodyMatters('PUT', '/api/models/mode')).toBe(true);
    expect(bodyMatters('PUT', '/api/models/effort')).toBe(false);
    for (const mode of ['auto', 'bypassPermissions']) expect(stepUpReason('PUT', '/api/models/mode', { mode, confirmBypass: true })).toBe('setting the room to work without asking');
    expect(stepUpReason('PUT', '/api/models/mode', null)).toBe('setting the room to work without asking');
    for (const mode of ['acceptEdits', 'default', null]) expect(stepUpReason('PUT', '/api/models/mode', { mode })).toBeNull();
    expect(stepUpReason('GET', '/api/models', null)).toBeNull();
  });
});

describe('the rest of the list, and what is not on it', () => {
  it('knows which requests have a body that decides', () => {
    expect(bodyMatters('POST', '/api/agents')).toBe(true);
    expect(bodyMatters('PATCH', '/api/agents/ana')).toBe(true);
    expect(bodyMatters('PUT', '/api/agents/ana')).toBe(true);
    expect(bodyMatters('POST', '/api/agents/ana/hold')).toBe(false);
    expect(bodyMatters('GET', '/api/agents')).toBe(false);
  });

  it('shell-equivalent routes are not behind it, and the listed ones are', () => {
    for (const [method, path] of [['POST', '/api/messages'], ['POST', '/api/agents/ana/answer'], ['POST', '/api/agents/ana/hold'], ['POST', '/api/agents/ana/resume'], ['POST', '/api/agents/ana/restart'], ['POST', '/api/agents/ana/start'], ['POST', '/api/relief/r1/go']] as const) expect(stepUpReason(method, path, {}), path).toBeNull();
    for (const [method, path] of [['PUT', '/api/permissions'], ['PUT', '/api/room-keys/AWS_REGION'], ['DELETE', '/api/room-keys/AWS_REGION'], ['PUT', '/api/payload-defaults/servers/x'], ['POST', '/api/payload-defaults/skills'], ['DELETE', '/api/payload-defaults/skills/x'], ['PUT', '/api/features/x'], ['PUT', '/api/rules'], ['POST', '/api/uplinks'], ['PUT', '/api/relay'], ['POST', '/api/docking/pair'], ['PUT', '/api/engines/claude'], ['PUT', '/api/agents/ana/file'], ['POST', '/api/agents/ana/git/commit'], ['POST', '/api/update'], ['POST', '/api/auth/keys'], ['POST', '/api/auth/password'], ['DELETE', '/api/auth/sessions/abcdef12'], ['POST', '/api/auth/logout-all'], ['POST', '/api/auth/mfa/begin']] as const) expect(stepUpReason(method, path, {}), path).not.toBeNull();
  });
});

describe('the closing checklist template', () => {
  it('asks for the password again to write it, not to read it', () => {
    expect(stepUpReason('PUT', '/api/ritual-template', { text: 'x' })).toMatch(/closing checklist template/);
    expect(stepUpReason('GET', '/api/ritual-template', null)).toBeNull();
    expect(stepUpReason('PATCH', '/api/missions/ms1/ritual/0', { done: true })).toBeNull(); // a checkbox is not behind it
  });
});

describe('moving room main (MIGRATE NOW, UNDO)', () => {
  it('asks for the password for a request to move main, and for undoing it; cancelling it and dismissing the note do less and do not', () => {
    const post = (body: Record<string, unknown> | null) => stepUpReason('POST', '/api/rooms/main/migrate', body);
    expect(bodyMatters('POST', '/api/rooms/main/migrate')).toBe(true);
    expect(post({ action: 'request' })).toMatch(/room main keeps its files/);
    expect(post({ action: 'undo' })).not.toBeNull();
    expect(post(null)).not.toBeNull();
    expect(post({ action: 'whatever' })).not.toBeNull();
    expect(post({ action: 'cancel' })).toBeNull();
    expect(post({ action: 'dismiss' })).toBeNull();
    expect(stepUpReason('GET', '/api/rooms/main/migrate', null)).toBeNull();
  });
});

describe('Knowledge', () => {
  it('asks again to move the claims of a repository, not to keep two apart, add a claim, bind or accept', () => {
    expect(bodyMatters('POST', '/api/knowledge/abcdef0123456789/move')).toBe(true);
    expect(stepUpReason('POST', '/api/knowledge/abcdef0123456789/move', { from: 'x', action: 'move' })).toMatch(/moving the claims of a repository/);
    expect(stepUpReason('POST', '/api/knowledge/abcdef0123456789/move', null)).toMatch(/moving the claims/);
    expect(stepUpReason('POST', '/api/knowledge/abcdef0123456789/move', { from: 'x', action: 'keep' })).toBeNull();
    for (const path of ['/api/knowledge/abcdef0123456789/claims', '/api/knowledge/bind', '/api/knowledge/abcdef0123456789/proposals/p1/accept', '/api/knowledge/abcdef0123456789/recheck']) expect(stepUpReason('POST', path, {}), path).toBeNull();
    expect(stepUpReason('GET', '/api/knowledge', null)).toBeNull();
  });
});

describe('Search by meaning', () => {
  it('asks again to name the endpoint your notes go to, not to read the status or to test it', () => {
    expect(stepUpReason('PUT', '/api/semantic', { endpoint: 'http://127.0.0.1:11434' })).toMatch(/endpoint of Search by meaning/);
    expect(stepUpReason('PUT', '/api/semantic', null)).toMatch(/endpoint of Search by meaning/);
    expect(stepUpReason('GET', '/api/semantic', null)).toBeNull();
    expect(stepUpReason('POST', '/api/semantic/test', null)).toBeNull();
  });
});

describe('stopping and starting rooms', () => {
  it('asks for the password to stop a room, stop all, start all and remove a room; starting one room does not', () => {
    expect(stepUpReason('POST', '/api/rooms/docs/stop', null)).toMatch(/stopping a room/);
    expect(stepUpReason('POST', '/api/rooms/stop-all', null)).toMatch(/every room/);
    expect(stepUpReason('POST', '/api/rooms/start-all', null)).toMatch(/every room/);
    expect(stepUpReason('DELETE', '/api/rooms/docs', null)).toMatch(/removing a room/);
    expect(stepUpReason('POST', '/api/rooms/docs/start', null)).toBeNull();
    expect(stepUpReason('PATCH', '/api/rooms/docs', { autostart: false })).toBeNull();
  });
});

describe('protecting an agent from the boss', () => {
  it('protecting is free; clearing the mark asks for the password', () => {
    expect(stepUpReason('PATCH', '/api/agents/rt1', { protected: true })).toBeNull();
    expect(stepUpReason('PATCH', '/api/agents/rt1', { protected: false })).toBe('letting FLIGHT stop an agent');
    expect(stepUpReason('PATCH', '/api/agents/rt1', { protected: true, mode: 'auto' })).toBe('changing what an agent may do');
  });
});

describe('the rules of a dock: trust in its Director approvals is cut without a step-up (docs/director-approval-spec.md)', () => {
  const path = `/api/docking/${'a'.repeat(32)}/rules`;
  it('only a body of trustApprovals: false and nothing else asks for nothing', () => {
    expect(bodyMatters('PATCH', path)).toBe(true);
    expect(stepUpReason('PATCH', path, { trustApprovals: false })).toBeNull();
    for (const body of [{ trustApprovals: true }, { trustApprovals: false, handoff: 'allow' }, { trustApprovals: false, serve: false }, { trustApprovals: false, ask: true }, { trustApprovals: 'false' }, { trustApprovals: 0 }, {}]) {
      expect(stepUpReason('PATCH', path, body), JSON.stringify(body)).not.toBeNull();
    }
    expect(stepUpReason('PATCH', path, null)).not.toBeNull();
    expect(stepUpReason('PUT', path, { trustApprovals: false })).not.toBeNull();
  });
});

describe('the rules of the boss\'s hires (docs/hire-fire-spec.md)', () => {
  it('turning them up asks; only autoApprove off and autoOnHost off, and STOP CREW, never do', () => {
    for (const body of [{ autoApprove: true }, { maxCrew: 5 }, { maxMode: 'auto' }, { positions: ['guido'] }, { autoApprove: false, maxCrew: 1 }, {}, { autoOnHost: true }]) {
      expect(stepUpReason('PUT', '/api/relief/rules', body), JSON.stringify(body)).toBe('changing what FLIGHT may hire without asking');
    }
    expect(stepUpReason('PUT', '/api/relief/rules', null)).not.toBeNull();
    expect(stepUpReason('PUT', '/api/relief/rules', { autoApprove: false })).toBeNull();
    expect(stepUpReason('PUT', '/api/relief/rules', { autoApprove: false, autoOnHost: false })).toBeNull();
    expect(stepUpReason('POST', '/api/relief/stop-crew', null)).toBeNull();
    expect(bodyMatters('PUT', '/api/relief/rules')).toBe(true);
  });
});

describe('the GO on a hire request (RSO M1)', () => {
  it('asks for the password when the request is in a mode that works without asking, like the hire form', () => {
    expect(reliefGoId('POST', '/api/relief/h12/go')).toBe('h12');
    expect(reliefGoId('POST', '/api/relief/h12/no-go')).toBeNull();
    expect(reliefGoId('GET', '/api/relief/h12/go')).toBeNull();
    expect(bodyMatters('POST', '/api/relief/h1/go')).toBe(true);
    expect(stepUpReason('POST', '/api/relief/h1/go', null, { reliefMode: 'auto' })).toBe('hiring an agent that works without asking');
    expect(stepUpReason('POST', '/api/relief/h1/go', null, { reliefMode: 'bypassPermissions' })).toBe('hiring an agent that works without asking');
    expect(stepUpReason('POST', '/api/relief/h1/go', null, { reliefMode: 'acceptEdits' })).toBeNull();
    expect(stepUpReason('POST', '/api/relief/h1/go', null, { reliefMode: 'default' })).toBeNull();
    expect(stepUpReason('POST', '/api/relief/h1/no-go', null, { reliefMode: 'auto' })).toBeNull();
  });
});

describe('engine updates (an install runs code of the publisher)', () => {
  it('asks the password to update an engine, not to go back to the image copy', () => {
    expect(stepUpReason('POST', '/api/engines/claude/update', { version: '2.1.356' })).toBe('updating an engine');
    expect(stepUpReason('POST', '/api/engines/claude/image', null)).toBeNull();
  });

  it('asks to turn updates by themselves on, not off', () => {
    expect(bodyMatters('PUT', '/api/engines/auto')).toBe(true);
    for (const body of [{ enabled: true }, {}, null]) expect(stepUpReason('PUT', '/api/engines/auto', body), JSON.stringify(body)).toBe('turning on automatic engine updates');
    expect(stepUpReason('PUT', '/api/engines/auto', { enabled: false })).toBeNull();
  });
});
