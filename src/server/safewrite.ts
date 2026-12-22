/**
 * A new file in a folder of an agent's own (`inbox-files/`: a long text, a Telegram file). The agent can write in its folder (a Clean Room one too), so the
 * folder may be a link it made, or become one between the check and the write (RSO on #326). The checks: the folder is a real folder inside the agent's
 * folder; the file is created with O_EXCL | O_NOFOLLOW (never over one that is there, never through a link at its own name); and right after the file exists the
 * folder must still be the one that was checked and the file must be IN it (same device and inode as `<real folder>/<name>`). When not, what was made is removed
 * (found by its inode, so nothing else is) and the write is refused before a byte of the content goes into it. Not a handle-relative open (Node has no `openat`): the
 * window between the check and the create is closed by the check after it, not by the kernel. Left over: an attacker that swaps the link back to the real folder before the
 * cleanup finds nothing to remove, and an empty 0600 file with our name (never over an existing one: O_EXCL) stays where the link led.
 */
import { randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, realpathSync, unlinkSync, writeSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

/** Only for the tests: runs between the check of the folder and the creation of the file. */
export const safeWriteHooks = { afterCheck: (): void => undefined };

/** Creates `<home>/<dirName>/<file>` (the folder if need be, 0700) and writes `content` in it; the path. EEXIST when the file is there already. */
export function writeNewFile(home: string, dirName: string, file: string, content: string | Uint8Array, mode = 0o600): string {
  const dir = join(home, dirName);
  let there: ReturnType<typeof lstatSync> | null = null;
  try {
    there = lstatSync(dir);
  } catch {
    there = null;
  }
  if (there !== null && !there.isDirectory()) throw new Error(`${dirName} is not a folder`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const realDir = realpathSync(dir);
  if (!realDir.startsWith(`${realpathSync(home)}${sep}`)) throw new Error(`${dirName} is not inside the agent's folder`);
  safeWriteHooks.afterCheck();
  const path = join(dir, file);
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, mode);
  const made = fstatSync(fd);
  let ok = false;
  try {
    const inDir = lstatSync(join(realDir, file));
    if (realpathSync(dir) !== realDir || inDir.ino !== made.ino || inDir.dev !== made.dev) throw new Error(`${dirName} changed while the file was written: refused`);
    const bytes = typeof content === 'string' ? Buffer.from(content) : content;
    for (let at = 0; at < bytes.length; ) at += writeSync(fd, bytes, at);
    ok = true;
  } finally {
    if (!ok) {
      try {
        // what this call made, wherever the path leads now; never another file (the fd is still open: its inode cannot be reused for another one meanwhile)
        const now = lstatSync(path);
        if (now.ino === made.ino && now.dev === made.dev) unlinkSync(path);
      } catch {
        // gone already
      }
    }
    closeSync(fd);
  }
  return path;
}

/** Replaces `path` through a temp file and a rename: a crash or a full disk leaves the old file or the new one, never a cut one. */
export async function replaceFile(path: string, content: string | Uint8Array, mode: number): Promise<void> {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, content, { mode, flag: 'wx' });
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}
