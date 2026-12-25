/** The security note of the first screens: what applies now, in plain words, and first whether you must do anything. */
import { describe, expect, it } from 'vitest';
import { securityNote } from '../src/client/securityNote.js';
import type { NoteFacts } from '../src/client/securityNote.js';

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

  it('says nothing about what to do before the server has answered', () => {
    expect(securityNote(facts({ login: null })).todo).toBeNull();
  });
});
