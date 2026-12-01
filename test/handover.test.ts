import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearHandover, HANDOVER_FILE, HANDOVER_TTL_MS, takeHandover, writeHandover } from '../src/server/handover.js';

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'gng-handover-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('the reinstall handover marker', () => {
  it('is taken once by the pid it names, before it expires; private on disk', () => {
    writeHandover(home, 4242, 1000);
    expect(statSync(join(home, HANDOVER_FILE)).mode & 0o777).toBe(0o600);
    expect(takeHandover(home, 4242, 1000 + HANDOVER_TTL_MS - 1)).toBe(true);
    // read once: a later SIGTERM (a service stop) is an ordinary stop again
    expect(existsSync(join(home, HANDOVER_FILE))).toBe(false);
    expect(takeHandover(home, 4242, 1001)).toBe(false);
  });

  it('another pid, an expired one or a file that is not a marker is no handover, and is deleted all the same', () => {
    for (const [write, pid, now] of [
      [() => writeHandover(home, 4242, 1000), 4243, 1001],
      [() => writeHandover(home, 4242, 1000), 4242, 1000 + HANDOVER_TTL_MS],
      [() => (mkdirSync(join(home, 'run'), { recursive: true }), writeFileSync(join(home, HANDOVER_FILE), 'not json')), 4242, 1001],
      [() => (mkdirSync(join(home, 'run'), { recursive: true }), writeFileSync(join(home, HANDOVER_FILE), JSON.stringify({ pid: 4242, nonce: 'short', expires: 9e15 }))), 4242, 1001],
    ] as const) {
      write();
      expect(takeHandover(home, pid, now)).toBe(false);
      expect(existsSync(join(home, HANDOVER_FILE))).toBe(false);
    }
    expect(takeHandover(home, 4242)).toBe(false);
  });

  it('the installer clears only its own marker when nobody read it', () => {
    const mine = writeHandover(home, 4242);
    expect(clearHandover(home, 'f'.repeat(32))).toBe(false);
    expect(existsSync(join(home, HANDOVER_FILE))).toBe(true);
    expect(clearHandover(home, mine)).toBe(true);
    expect(existsSync(join(home, HANDOVER_FILE))).toBe(false);
    expect(clearHandover(home, mine)).toBe(false);
  });

  it('a link in its place is replaced, never written through', () => {
    mkdirSync(join(home, 'run'));
    const victim = join(home, 'victim');
    writeFileSync(victim, 'keep');
    symlinkSync(victim, join(home, HANDOVER_FILE));
    writeHandover(home, 4242);
    expect(readFileSync(victim, 'utf8')).toBe('keep');
    expect(JSON.parse(readFileSync(join(home, HANDOVER_FILE), 'utf8'))).toMatchObject({ pid: 4242 });
  });
});
