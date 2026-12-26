/** What the rows of the group Agents of Settings say now, and Start again after a restart: the state, from the answers of the server. Skills registry and Hire requests keep skillsText and hireText of settingsRows.ts. */
import type { AutoReviewView, GlobalMcpView, ModelDefaults, PermissionMode, PermissionRules, RoomKeysView, StartupPolicy, StartupSettings } from '../shared/protocol.js';
import { providerInfo } from '../shared/protocol.js';

const count = (n: number, one: string, none = `no ${one}s`): string => (n === 0 ? none : `${n} ${n === 1 ? one : `${one}s`}`);

/** Engine and model: the engine a hire gets when it names none, the model of that engine and the effort, when set. */
export function modelText(m: Pick<ModelDefaults, 'models' | 'engine' | 'effort'>): string {
  const engine = m.engine ?? 'claude';
  return [providerInfo(engine).label, m.models[engine], m.effort === undefined ? undefined : `effort ${m.effort}`].filter((part) => part !== undefined && part !== '').join(', ');
}

/** The permission modes as the selects say them. */
export const MODE_TEXT: Readonly<Record<PermissionMode, string>> = { default: 'Ask', acceptEdits: 'Accept edits', auto: 'Auto', bypassPermissions: 'Bypass' };

export const permissionsText = (rules: PermissionRules): string => count(Object.values(rules).flat().length, 'rule');

/** Tools and skills: the MCP servers every agent gets (the skills are the row Skills registry). */
export const serversText = (n: number): string => count(n, 'server');

export function globalMcpText(g: Pick<GlobalMcpView, 'host' | 'cleanRoom' | 'servers'>): string {
  const on = g.host ? (g.cleanRoom ? 'on, in a sandbox too' : 'on') : g.cleanRoom ? 'on in a sandbox only' : 'off';
  return `${on}, ${g.servers.length === 0 ? 'none' : g.servers.length} found`;
}

export const variablesText = (v: RoomKeysView): string => count(v.keys.length, 'variable', 'none set');

export function autoReviewText(v: Pick<AutoReviewView, 'settings' | 'jobs'>): string {
  if (!v.settings.enabled) return 'off';
  const drafts = v.jobs.filter((j) => j.status === 'done').length;
  return `on, ${count(v.settings.repos.length, 'repo')}${drafts === 0 ? '' : `, ${count(drafts, 'draft')} to read`}`;
}

/** Hold all agents: how many agents are on hold now. */
export const holdText = (held: number): string => (held === 0 ? 'none held' : `${held} held`);

/** Who starts again after a restart, in words: the choices of the select, and the line of its row. */
export const STARTUP_TEXT: Readonly<Record<StartupPolicy, string>> = { boss: 'FLIGHT only', running: 'Every agent that was running', off: 'Nobody' };
export const startupText = (s: Pick<StartupSettings, 'policy'>): string => STARTUP_TEXT[s.policy];
