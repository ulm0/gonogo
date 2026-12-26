/** What the rows of the group Agents of Settings say now (src/client/agentRowText.ts): the state, never a list of what is inside. */
import { describe, expect, it } from 'vitest';
import type { AutoReviewView, GlobalMcpView, RoomKeysView } from '../src/shared/protocol.js';
import { autoReviewText, globalMcpText, holdText, modelText, permissionsText, serversText, startupText, STARTUP_TEXT, variablesText } from '../src/client/agentRowText.js';

const review = (enabled: boolean, repos: string[], done: number): Pick<AutoReviewView, 'settings' | 'jobs'> => ({ settings: { enabled, repos } as AutoReviewView['settings'], jobs: Array.from({ length: done }, () => ({ status: 'done' })) as AutoReviewView['jobs'] });
const globals = (host: boolean, cleanRoom: boolean, servers: number): Pick<GlobalMcpView, 'host' | 'cleanRoom' | 'servers'> => ({ host, cleanRoom, servers: Array.from({ length: servers }, (_, i) => ({ name: `s${i}`, type: 'stdio', target: 'x', overriddenBy: null })) });
const keys = (n: number): RoomKeysView => ({ keys: Array.from({ length: n }, (_, i) => ({ name: `K${i}`, at: 0, cleanRoom: false })) });

describe('the value of a row of the Agents group', () => {
  it('Engine and model: the engine by the name people read, its model and the effort when one is set', () => {
    expect(modelText({ models: {} })).toBe('Claude Code');
    expect(modelText({ models: { claude: 'opus', pi: 'x' }, effort: 'high' })).toBe('Claude Code, opus, effort high');
    expect(modelText({ models: { claude: 'opus' }, engine: 'opencode' })).toBe('opencode');
  });

  it('Tool permissions: how many rules, over the three lists', () => {
    expect(permissionsText({})).toBe('no rules');
    expect(permissionsText({ deny: ['Read(./.env)'] })).toBe('1 rule');
    expect(permissionsText({ allow: ['Bash(git:*)'], ask: ['WebFetch'], deny: ['Read(./.env)'] })).toBe('3 rules');
  });

  it('Tools and skills: how many MCP servers every agent gets', () => {
    expect([0, 1, 2].map(serversText)).toEqual(['no servers', '1 server', '2 servers']);
  });

  it('Your own MCP servers: off, on, and whether a sandbox gets them, then how many were found', () => {
    expect(globalMcpText(globals(false, false, 2))).toBe('off, 2 found');
    expect(globalMcpText(globals(true, false, 1))).toBe('on, 1 found');
    expect(globalMcpText(globals(true, true, 0))).toBe('on, in a sandbox too, none found');
    expect(globalMcpText(globals(false, true, 3))).toBe('on in a sandbox only, 3 found');
  });

  it('Environment variables for agents: how many are set, never a name or a value', () => {
    expect([0, 1, 3].map((n) => variablesText(keys(n)))).toEqual(['none set', '1 variable', '3 variables']);
  });

  it('Auto-review: off, or on with the repos it watches and the drafts that wait', () => {
    expect(autoReviewText(review(false, ['o/r'], 2))).toBe('off');
    expect(autoReviewText(review(true, [], 0))).toBe('on, no repos');
    expect(autoReviewText(review(true, ['o/r'], 0))).toBe('on, 1 repo');
    expect(autoReviewText(review(true, ['o/r', 'o/s'], 1))).toBe('on, 2 repos, 1 draft to read');
  });

  it('Hold all agents: how many are held now, not "one key"', () => {
    expect([0, 1, 4].map(holdText)).toEqual(['none held', '1 held', '4 held']);
  });

  it('Start again after a restart: who, in the words of the select', () => {
    expect(STARTUP_TEXT.boss).toBe('FLIGHT only');
    expect(startupText({ policy: 'running' })).toBe('Every agent that was running');
    expect(startupText({ policy: 'off' })).toBe('Nobody');
  });
});
