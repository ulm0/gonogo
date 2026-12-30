/**
 * Relief on the page (docs/relief-spec.md): the words of a hire request that waits for the Director. No JSX, so that the
 * tests can reach it.
 */
import { positionById } from '../shared/positions.js';
import { flavorText } from './models.js';
import { CLAUDE_CODE_PREFIX, CLEAN_ROOM_ENGINE_LABELS, providerInfo } from '../shared/protocol.js';
import type { ReliefRequest } from '../shared/protocol.js';

export interface ReliefRow {
  label: string;
  value: string;
}

/** `FLIGHT ASKS TO HIRE guido-1`: the legend is the call sign of the boss that asked. */
export const reliefTitle = (request: Pick<ReliefRequest, 'name'>, legend: string): string => `${legend} ASKS TO HIRE ${request.name}`;

/** The label over the role text: its length says how much there is to read, since the box scrolls. */
export const roleLabel = (request: Pick<ReliefRequest, 'role'>): string => `Role text (${request.role.length} ${request.role.length === 1 ? 'character' : 'characters'})`;

/** What the Director reads when his answer failed: the hire of a GO that the form would refuse (the request is gone by then, the block with it). */
export const reliefFailure = (name: string, go: boolean, error: unknown): string => `${go ? 'GO' : 'NO-GO'} on ${name} failed: ${error instanceof Error ? error.message : String(error)}`;

/** How long the request still waits, in whole minutes rounded up. */
export function expiresText(request: Pick<ReliefRequest, 'expiresAt'>, now: number): string {
  const left = request.expiresAt - now;
  if (left <= 0) return 'expiring now';
  if (left < 60_000) return 'under a minute left';
  const minutes = Math.ceil(left / 60_000);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
}

/** Every parameter of the request except the role text, in the order the Director reads them. */
export function reliefRows(request: ReliefRequest, now: number): ReliefRow[] {
  const position = positionById(request.position);
  const mode = providerInfo(request.provider).modes?.[request.mode];
  const rows: ReliefRow[] = [
    { label: 'Name', value: request.name },
    { label: 'Position', value: position === null ? 'none: a role of its own' : `${position.callSign} · ${position.title}` },
    { label: 'Engine', value: providerInfo(request.provider).label },
    // an engine without permission modes runs on its own rules whatever the hub passes: 'ASK' would promise what it does not do
    { label: 'Mode', value: mode ? `${mode.label}: ${mode.hint}${request.modeFromRoom === true ? " (the room's default)" : ''}` : 'none: this engine has no permission modes in gonogo, its own rules apply' },
    { label: 'Folder', value: request.dir },
  ];
  // the name of a model can put the agent on the Director's own Claude plan
  if (request.model !== undefined) rows.splice(3, 0, { label: 'Model', value: `${request.model}${request.provider === 'pi' && request.model.startsWith(CLAUDE_CODE_PREFIX) ? ': uses your Claude subscription' : ''}` });
  if (request.cleanRoom !== null) rows.push({ label: 'Sandbox', value: `${request.cleanRoom.image === undefined ? 'yes: its own container and branch' : `yes: its own container and branch, image ${request.cleanRoom.image}`}${request.flavor === undefined ? '' : `, type ${flavorText(request.flavor, request.engine)}${request.flavorBelowRoom === true ? " (below the room's default)" : ''}`}${request.engine === undefined ? '' : `, engine ${CLEAN_ROOM_ENGINE_LABELS[request.engine]}`}` });
  if (request.worktree !== undefined && request.worktree !== null) rows.push({ label: 'Worktree', value: 'yes: its own git worktree and branch of the repository of the folder' });
  rows.push({ label: 'Waits', value: expiresText(request, now) });
  return rows;
}

/** The line for the live region when the number of requests that wait grows. */
export const reliefAnnouncement = (waiting: number): string => `${waiting} hire ${waiting === 1 ? 'request waits' : 'requests wait'} for your go`;
