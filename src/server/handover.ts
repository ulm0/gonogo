/**
 * A reinstall that keeps the agents (t188). `gonogo service install` over a running install restarts it through the manager (launchctl bootout,
 * systemctl restart, rc-service restart), which sends SIGTERM: an ordinary stop, which ends the agents. Before that, the installer leaves this marker;
 * the supervisor it names reads it on SIGTERM and hands its agents to the pty host instead, as a reload does, and the new supervisor takes them over.
 * The marker names one pid and carries a nonce and an expiry, and it is deleted when it is read, so an old or stray one cannot turn a later
 * `service stop` into a handover.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const HANDOVER_FILE = join('run', 'handover.json');
/** How long a marker is good for: the manager's SIGTERM comes within seconds of the install writing it. */
export const HANDOVER_TTL_MS = 60_000;

interface Marker {
  pid: number;
  nonce: string;
  expires: number;
}

/** The installer's side: a marker for the supervisor `pid` of this home. Returns its nonce. */
export function writeHandover(home: string, pid: number, now: number = Date.now()): string {
  const nonce = randomBytes(16).toString('hex');
  mkdirSync(join(home, 'run'), { recursive: true, mode: 0o700 });
  const path = join(home, HANDOVER_FILE);
  // a new file, never through what is there (a leftover, or a link put in its place)
  rmSync(path, { force: true });
  writeFileSync(path, JSON.stringify({ pid, nonce, expires: now + HANDOVER_TTL_MS } satisfies Marker), { mode: 0o600, flag: 'wx' });
  return nonce;
}

/** The supervisor's side, on SIGTERM: true when a marker for this pid is there and has not expired. The marker is deleted whatever it says. */
export function takeHandover(home: string, pid: number, now: number = Date.now()): boolean {
  const path = join(home, HANDOVER_FILE);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return false;
  }
  rmSync(path, { force: true });
  try {
    const marker = JSON.parse(text) as Partial<Marker>;
    return marker.pid === pid && typeof marker.nonce === 'string' && marker.nonce.length === 32 && typeof marker.expires === 'number' && now < marker.expires;
  } catch {
    return false;
  }
}

/** The installer's side, after the restart: removes the marker when it is still its own (nobody read it). True when it was still there. */
export function clearHandover(home: string, nonce: string): boolean {
  const path = join(home, HANDOVER_FILE);
  try {
    if ((JSON.parse(readFileSync(path, 'utf8')) as Partial<Marker>).nonce !== nonce) return false;
  } catch {
    return false;
  }
  rmSync(path, { force: true });
  return true;
}
