import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replaceFile, safeWriteHooks, writeNewFile } from '../src/server/safewrite.js';

let root: string;
let home: string;
let outside: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gonogo-safewrite-'));
  home = join(root, 'agents', 'ana');
  outside = join(root, 'outside');
  mkdirSync(home, { recursive: true });
  mkdirSync(outside);
});
afterEach(() => {
  safeWriteHooks.afterCheck = () => undefined;
  rmSync(root, { recursive: true, force: true });
});

describe('replacing a file', () => {
  it('swaps in a new file (0600), and a failed write leaves no temp file behind', async () => {
    const path = join(root, 'state.json');
    writeFileSync(path, 'old');
    const before = statSync(path).ino;
    await replaceFile(path, 'new', 0o600);
    expect(readFileSync(path, 'utf8')).toBe('new');
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(path).ino).not.toBe(before);
    mkdirSync(join(root, 'folder'));
    await expect(replaceFile(join(root, 'folder'), 'x', 0o600)).rejects.toThrow();
    expect(readdirSync(root).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });
});

describe('a new file in the inbox-files of an agent', () => {
  it('makes the folder (0700) and the file (0600), writes text and bytes, and never over a file that is there', () => {
    const path = writeNewFile(home, 'inbox-files', '7-text.txt', 'hello', 0o600);
    expect(path).toBe(join(home, 'inbox-files', '7-text.txt'));
    expect(readFileSync(path, 'utf8')).toBe('hello');
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(join(home, 'inbox-files')).mode & 0o777).toBe(0o700);
    expect(readFileSync(writeNewFile(home, 'inbox-files', '8-b.png', new Uint8Array([1, 2, 3])))).toEqual(Buffer.from([1, 2, 3]));
    expect(() => writeNewFile(home, 'inbox-files', '7-text.txt', 'again')).toThrowError(expect.objectContaining({ code: 'EEXIST' }));
    expect(readFileSync(path, 'utf8')).toBe('hello');
  });

  it('refuses a folder that is a link, a file, or a link to a folder outside the agent\'s: nothing is written where it points', () => {
    symlinkSync(outside, join(home, 'inbox-files'));
    expect(() => writeNewFile(home, 'inbox-files', '1-x.txt', 'x')).toThrow(/is not a folder/);
    expect(readdirSync(outside)).toEqual([]);
    rmSync(join(home, 'inbox-files'));
    writeFileSync(join(home, 'inbox-files'), 'a file');
    expect(() => writeNewFile(home, 'inbox-files', '1-x.txt', 'x')).toThrow(/is not a folder/);
  });

  it('refuses a link planted at the name of the file: it is not followed, and its target is untouched', () => {
    mkdirSync(join(home, 'inbox-files'));
    const target = join(outside, 'precious');
    writeFileSync(target, 'precious');
    symlinkSync(target, join(home, 'inbox-files', '3-x.txt'));
    expect(() => writeNewFile(home, 'inbox-files', '3-x.txt', 'overwrite')).toThrowError(expect.objectContaining({ code: 'EEXIST' }));
    expect(readFileSync(target, 'utf8')).toBe('precious');
    // a dangling link too
    symlinkSync(join(outside, 'not-there'), join(home, 'inbox-files', '4-x.txt'));
    expect(() => writeNewFile(home, 'inbox-files', '4-x.txt', 'x')).toThrow();
    expect(existsSync(join(outside, 'not-there'))).toBe(false);
  });

  it('refuses a folder swapped for a link to the outside between the check and the creation: nothing is left outside, and nothing was written', () => {
    mkdirSync(join(home, 'inbox-files'));
    safeWriteHooks.afterCheck = () => {
      rmSync(join(home, 'inbox-files'), { recursive: true });
      symlinkSync(outside, join(home, 'inbox-files'));
    };
    expect(() => writeNewFile(home, 'inbox-files', '5-x.txt', 'secret text')).toThrow(/changed while the file was written/);
    expect(readdirSync(outside)).toEqual([]);
    expect(lstatSync(join(home, 'inbox-files')).isSymbolicLink()).toBe(true);
  });

  it('refuses a swap for a real folder elsewhere in the agent\'s own folder as well, and removes only what it made', () => {
    mkdirSync(join(home, 'inbox-files'));
    mkdirSync(join(home, 'other'));
    writeFileSync(join(home, 'other', '6-x.txt'), 'not mine');
    safeWriteHooks.afterCheck = () => {
      rmSync(join(home, 'inbox-files'), { recursive: true });
      symlinkSync(join(home, 'other'), join(home, 'inbox-files'));
    };
    // 6-x.txt exists in `other`: the create fails with EEXIST and that file is not touched
    expect(() => writeNewFile(home, 'inbox-files', '6-x.txt', 'new')).toThrowError(expect.objectContaining({ code: 'EEXIST' }));
    expect(readFileSync(join(home, 'other', '6-x.txt'), 'utf8')).toBe('not mine');
    // a new name: made through the link, found by its inode and removed again (the folder is put back, and swapped again)
    safeWriteHooks.afterCheck = () => undefined;
    rmSync(join(home, 'inbox-files'));
    mkdirSync(join(home, 'inbox-files'));
    safeWriteHooks.afterCheck = () => {
      rmSync(join(home, 'inbox-files'), { recursive: true });
      symlinkSync(join(home, 'other'), join(home, 'inbox-files'));
    };
    expect(() => writeNewFile(home, 'inbox-files', '9-y.txt', 'new')).toThrow(/changed while the file was written/);
    expect(readdirSync(join(home, 'other'))).toEqual(['6-x.txt']);
  });
});
