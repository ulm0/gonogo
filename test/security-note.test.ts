/** The security note of the first screens: what applies now, in plain words, and first whether you must do anything. */
import { describe, expect, it } from 'vitest';
import { pageHost, securityNote, unaskedAgents } from '../src/client/securityNote.js';
import type { NoteFacts } from '../src/client/securityNote.js';
import type { AgentView } from '../src/shared/protocol.js';

const facts = (over: Partial<NoteFacts> = {}): NoteFacts => ({ login: 'account', host: 'loopback', https: false, unasked: [], linked: false, ...over });
const all = (note: ReturnType<typeof securityNote>): string => [note.todo, ...note.lines].join(' ');

describe('the security note', () => {
  it('with a login, on this computer: nothing to do, and no word on tokens, shells or modes', () => {
    const note = securityNote(facts());
    expect(note.todo).toBe('You do not have to do anything.');
    expect(note.lines).toEqual(['Your agents run as you: they can read every file you can, and the keys gonogo keeps.', 'To open this page from another device, use HTTPS or a private network.']);
    expect(all(note)).not.toMatch(/token|shell|bypass|127\.0\.0\.1/);
  });

  it('with no login yet: the one thing to do', () => {
    expect(securityNote(facts({ login: 'fresh' })).todo).toBe('To do: set up your login. Until then, anyone who has the address gonogo printed can use this room.');
  });

  it('over plain http on the network: says who can read along, and what helps', () => {
    expect(securityNote(facts({ host: 'private' })).todo).toBe('To do: put HTTPS in front of gonogo, or use this address only on a network you trust. Others on it can read your password.');
    expect(securityNote(facts({ host: 'private', https: true })).todo).toBe('You do not have to do anything.');
    expect(securityNote(facts({ host: 'public', https: true })).lines).toHaveLength(1);
  });

  it('names the agents that work without asking, and speaks of links only when there are any', () => {
    expect(securityNote(facts({ unasked: ['ana', 'ben'] })).todo).toBe('To check: ana and ben run commands and change files without asking you. If you do not want that, edit them.');
    expect(securityNote(facts({ unasked: ['ana'] })).todo).toBe('To check: ana runs commands and changes files without asking you. If you do not want that, edit it.');
    expect(all(securityNote(facts({ linked: true })))).toContain('Agents of a linked server can write to yours: link only with people you trust.');
    expect(all(securityNote(facts()))).not.toContain('linked');
  });

  it('names them beside a To do too: one does not hide the other', () => {
    const note = securityNote(facts({ host: 'private', unasked: ['ana'] }));
    expect(note.todo).toMatch(/^To do: put HTTPS/);
    expect(note.lines).toContain('To check: ana runs commands and changes files without asking you. If you do not want that, edit it.');
    expect(securityNote(facts({ unasked: ['ana'] })).lines.join(' ')).not.toContain('To check');
  });

  it('counts both modes that work without asking, outside a sandbox', () => {
    const agent = (name: string, mode: string, cleanRoom: object | null = null): AgentView => ({ name, mode, cleanRoom }) as AgentView;
    expect(unaskedAgents([agent('a', 'default'), agent('b', 'acceptEdits'), agent('c', 'auto'), agent('d', 'bypassPermissions'), agent('e', 'auto', {})])).toEqual(['c', 'd']);
  });

  it('a page open on this computer is on this computer, also when the server sees the gateway of a container', () => {
    for (const name of ['localhost', '127.0.0.1', '[::1]']) expect(pageHost(name, 'private'), name).toBe('loopback');
    for (const name of ['192.168.1.4', '127.example.com', 'localhost.example.com', 'gonogo.example.com']) expect(pageHost(name, 'private'), name).toBe('private');
  });

  it('says nothing about what to do before the server has answered', () => {
    expect(securityNote(facts({ login: null })).todo).toBeNull();
  });
});
