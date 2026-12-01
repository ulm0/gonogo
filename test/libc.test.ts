import { describe, expect, it } from 'vitest';
import { isMusl, MUSL_TEXT, ptyLoadHint, ptySpawnTest } from '../src/server/libc.js';
import type { SpawnRun } from '../src/server/libc.js';

describe('libc: musl and the gcompat hint', () => {
  it('Linux with no glibc version in the report is musl; with one and no musl loader it is not', () => {
    expect(isMusl('linux', () => undefined, () => [])).toBe(true);
    expect(isMusl('linux', () => '', () => [])).toBe(true);
    expect(isMusl('linux', () => '2.39', () => ['ld-linux-aarch64.so.1', 'libc.so.6'])).toBe(false);
    expect(isMusl('linux', () => '2.39', () => ['ld-musl-aarch64.so.1'])).toBe(true);
    // an unreadable /lib with glibc in the report: glibc
    expect(isMusl('linux', () => '2.39', () => { throw new Error('EACCES'); })).toBe(false);
  });

  it('only Linux can be musl', () => {
    expect(isMusl('darwin', () => undefined, () => ['ld-musl-x86_64.so.1'])).toBe(false);
    expect(isMusl('win32', () => undefined, () => [])).toBe(false);
  });

  it('the hint goes with the terminal library failing on musl, and nothing else', () => {
    const alpine = 'Failed to load native module: pty.node, checked: build/Release, prebuilds/linux-arm64: Error: Cannot find module';
    expect(ptyLoadHint(alpine, true)).toBe(MUSL_TEXT);
    expect(MUSL_TEXT).toBe('musl (Alpine): not supported natively. The terminal library crashes on spawn, even with gcompat. Use the Docker image: https://gonogo.ulm0.com/guide/docker');
    expect(ptyLoadHint(alpine, false)).toBeNull();
    expect(ptyLoadHint('The @lydell/node-pty package could not find the platform-specific package', true)).toBe(MUSL_TEXT);
    expect(ptyLoadHint('EADDRINUSE 127.0.0.1:7777', true)).toBeNull();
  });
});

describe('doctor\'s spawn test (a pty in a child process)', () => {
  const fake = (r: Partial<ReturnType<SpawnRun>>): { run: SpawnRun; calls: string[][] } => {
    const calls: string[][] = [];
    return { calls, run: (file, args) => (calls.push([file, ...args]), { status: null, signal: null, stderr: '', ...r }) };
  };

  it('a child killed by a signal (the segfault on musl) is FAIL with the signal; exit 0 is PASS', () => {
    expect(ptySpawnTest(fake({ signal: 'SIGSEGV' }).run, () => '/x/node-pty/index.js')).toEqual({ ok: false, text: 'FAIL (the child was killed by SIGSEGV)' });
    const pass = fake({ status: 0 });
    expect(ptySpawnTest(pass.run, () => '/x/node-pty/index.js')).toEqual({ ok: true, text: 'PASS' });
    // the child is node itself, running /bin/true in a pty through the library this gonogo resolved
    expect(pass.calls[0]?.[0]).toBe(process.execPath);
    expect(pass.calls[0]?.[2]).toContain('require("/x/node-pty/index.js").spawn(\'/bin/true\'');
  });

  it('another exit is FAIL with the code and the first line of its error; a library that is not there is FAIL too', () => {
    expect(ptySpawnTest(fake({ status: 1, stderr: '\nError: posix_spawnp failed.\n    at x\n' }).run, () => '/p')).toEqual({ ok: false, text: 'FAIL (exit 1: Error: posix_spawnp failed.)' });
    expect(ptySpawnTest(fake({ status: 3 }).run, () => '/p').text).toBe('FAIL (exit 3)');
    expect(ptySpawnTest(fake({ status: 0 }).run, () => { throw new Error('Cannot find module'); })).toEqual({ ok: false, text: 'FAIL (the terminal library is not installed)' });
  });

  it.runIf(process.platform !== 'win32')('passes for real here, with the library this checkout has', () => {
    expect(ptySpawnTest()).toEqual({ ok: true, text: 'PASS' });
  });
});
