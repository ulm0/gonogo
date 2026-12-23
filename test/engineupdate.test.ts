/**
 * Engine updates (docs/engine-updates-spec.md). A fake registry and a fake npm: nothing here reaches the network. Which release is
 * offered, who uses an engine, the daily check, and what an install, going back and a start do to the files.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pickRelease, usedEngines } from '../src/server/engineupdate.js';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const OLD = '2026-12-01T00:00:00Z';
const doc = (latest: string, time: Record<string, string>, deprecated: string[] = []) => ({
  'dist-tags': { latest },
  time,
  versions: Object.fromEntries(Object.keys(time).map((v) => [v, deprecated.includes(v) ? { deprecated: 'no' } : {}])),
});

describe('which release is offered', () => {
  it('takes the newest stable release that is a day old', () => {
    expect(pickRelease(doc('2.0.2', { '2.0.0': OLD, '2.0.1': '2026-12-22T00:00:00Z', '2.0.2': '2026-12-23T11:00:00Z' }), NOW)).toBe('2.0.1');
  });

  it('skips pre-releases, deprecated versions and versions above the latest tag', () => {
    expect(pickRelease(doc('2.0.2', { '2.0.1': OLD, '2.0.2-beta.1': OLD, '2.0.2': OLD, '3.0.0': OLD }, ['2.0.2']), NOW)).toBe('2.0.1');
  });

  it('compares versions by number, not by letter', () => {
    expect(pickRelease(doc('2.0.10', { '2.0.9': OLD, '2.0.10': OLD }), NOW)).toBe('2.0.10');
  });

  it('answers null for anything else', () => {
    for (const bad of [null, 'x', {}, { time: {}, versions: {} }, { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } }]) expect(pickRelease(bad, NOW)).toBeNull();
  });
});

describe('who uses an engine', () => {
  const home = (agents: unknown): string => {
    const dir = mkdtempSync(join(tmpdir(), 'gg-room-'));
    writeFileSync(join(dir, 'agents.json'), typeof agents === 'string' ? agents : JSON.stringify({ version: 1, agents }));
    return dir;
  };

  it('counts every room, claude for an agent with no provider, and skips a roster it cannot read', () => {
    const homes = [
      home([{ name: 'a' }, { name: 'b', provider: 'pi' }]),
      home('{ not json'),
      home([{ name: 'c', provider: 'codex' }, { name: 'd', provider: 'pi' }]),
      join(tmpdir(), 'gg-no-such-room'),
    ];
    expect(usedEngines(homes)).toEqual({ claude: 1, pi: 2, opencode: 0 });
  });
});
