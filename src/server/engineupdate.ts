/**
 * Engine updates (docs/engine-updates-spec.md): in the Docker install, a newer Claude Code, pi or opencode from npm, installed on
 * the Director's click into the data folder, next to the image's own copy.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUNDLED_ENGINES, type BundledEngine } from '../shared/protocol.js';
import { AGENTS_FILE, ENGINE_MIN_AGE_MS } from './constants.js';
import { isRecord } from './hooks.js';
import { isNewer } from './rollout.js';

const STABLE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** The newest stable release of a full npm packument that is old enough, is not deprecated and is not above the `latest` tag. */
export function pickRelease(doc: unknown, now: number): string | null {
  if (!isRecord(doc)) return null;
  const { versions, time, 'dist-tags': tags } = doc;
  if (!isRecord(versions) || !isRecord(time) || !isRecord(tags) || typeof tags.latest !== 'string') return null;
  let best: string | null = null;
  for (const [version, meta] of Object.entries(versions)) {
    if (!STABLE.test(version) || isNewer(version, tags.latest) || (isRecord(meta) && meta.deprecated !== undefined)) continue;
    if (!(now - Date.parse(String(time[version])) >= ENGINE_MIN_AGE_MS)) continue;
    if (best === null || isNewer(version, best)) best = version;
  }
  return best;
}

/** Hired agents by engine, over these room homes; an agent with no provider runs claude. A roster that cannot be read counts nothing. */
export function usedEngines(homes: readonly string[]): Record<BundledEngine, number> {
  const used: Record<BundledEngine, number> = { claude: 0, pi: 0, opencode: 0 };
  for (const home of homes) {
    try {
      const roster: unknown = JSON.parse(readFileSync(join(home, AGENTS_FILE), 'utf8'));
      if (!isRecord(roster) || !Array.isArray(roster.agents)) continue;
      for (const agent of roster.agents) {
        const provider = isRecord(agent) ? (agent.provider ?? 'claude') : null;
        const engine = BUNDLED_ENGINES.find((name) => name === provider);
        if (engine !== undefined) used[engine] += 1;
      }
    } catch {
      // no roster yet, or a broken one: the room's own start says so
    }
  }
  return used;
}
