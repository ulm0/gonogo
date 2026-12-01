import { describe, expect, it } from 'vitest';
import { GCOMPAT_HINT, isMusl, ptyLoadHint } from '../src/server/libc.js';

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
    expect(ptyLoadHint(alpine, true)).toBe(GCOMPAT_HINT);
    expect(GCOMPAT_HINT).toContain('apk add gcompat');
    expect(GCOMPAT_HINT).toContain('Docker is the supported way');
    expect(ptyLoadHint(alpine, false)).toBeNull();
    expect(ptyLoadHint('The @lydell/node-pty package could not find the platform-specific package', true)).toBe(GCOMPAT_HINT);
    expect(ptyLoadHint('EADDRINUSE 127.0.0.1:7777', true)).toBeNull();
  });
});
