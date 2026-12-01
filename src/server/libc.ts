/**
 * Which C library this Linux runs on, and the hint for the one failure that comes from it. The terminal library's linux
 * binary (@lydell/node-pty-linux-*) is built against glibc: on musl (Alpine) its pty.node does not load, and `apk add gcompat`
 * (glibc's compatibility layer) makes it load. bin/gonogo.js imports this file when cli.js fails to load, so it imports nothing.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

/** musl: Node's report has no glibc version, or the musl loader is in /lib. Only Linux has either. */
export function isMusl(platform: NodeJS.Platform = process.platform, glibc: () => unknown = glibcRuntime, libFiles: () => string[] = () => readdirSync('/lib')): boolean {
  if (platform !== 'linux') return false;
  const version = glibc();
  if (typeof version !== 'string' || version === '') return true;
  try {
    return libFiles().some((name) => name.startsWith('ld-musl-'));
  } catch {
    return false;
  }
}

function glibcRuntime(): unknown {
  const report = process.report?.getReport() as { header?: { glibcVersionRuntime?: unknown } } | undefined;
  return report?.header?.glibcVersionRuntime;
}

/** What gonogo says about musl, everywhere (startup, doctor, docs): seen on Alpine arm64 with gcompat (2026-12-01), node-pty's spawn segfaults. */
export const MUSL_TEXT = 'musl (Alpine): not supported natively. The terminal library crashes on spawn, even with gcompat. Use the Docker image: https://gonogo.ulm0.com/guide/docker';

/** The hint to add to an error when it is the terminal library failing to load on musl, else null. */
export function ptyLoadHint(message: string, musl: boolean): string | null {
  return musl && /pty\.node|node-pty/.test(message) ? MUSL_TEXT : null;
}

/** doctor's line on musl (it got this far, so the terminal library loaded, through gcompat): the text, then what the spawn test saw. */
export const MUSL_DOCTOR_LINE = `libc: ${MUSL_TEXT}`;

export type SpawnRun = (file: string, args: string[], options: { timeout: number; encoding: 'utf8' }) => { status: number | null; signal: NodeJS.Signals | null; stderr: string; error?: Error };

/**
 * doctor's spawn test: /bin/true in a pty, in a child process, so a crash of the terminal library (a segfault on musl) ends the child and not doctor.
 * PASS when the child saw the pty end, FAIL with the signal, the exit code or the first line of its error otherwise.
 */
export function ptySpawnTest(run: SpawnRun = spawnSync as unknown as SpawnRun, resolvePty: () => string = () => createRequire(import.meta.url).resolve('@lydell/node-pty')): { ok: boolean; text: string } {
  let ptyPath: string;
  try {
    ptyPath = resolvePty();
  } catch {
    return { ok: false, text: 'FAIL (the terminal library is not installed)' };
  }
  const script = `const p = require(${JSON.stringify(ptyPath)}).spawn('/bin/true', [], {}); p.onExit(() => process.exit(0)); setTimeout(() => process.exit(3), 8000);`;
  const r = run(process.execPath, ['-e', script], { timeout: 10_000, encoding: 'utf8' });
  if (r.signal !== null) return { ok: false, text: `FAIL (the child was killed by ${r.signal})` };
  if (r.status === 0) return { ok: true, text: 'PASS' };
  const why = r.error?.message ?? r.stderr.split('\n').find((line) => line.trim() !== '')?.trim() ?? '';
  return { ok: false, text: `FAIL (exit ${String(r.status)}${why === '' ? '' : `: ${why.slice(0, 160)}`})` };
}
