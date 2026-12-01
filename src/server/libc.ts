/**
 * Which C library this Linux runs on, and the hint for the one failure that comes from it. The terminal library's linux
 * binary (@lydell/node-pty-linux-*) is built against glibc: on musl (Alpine) its pty.node does not load. gcompat (glibc's compatibility
 * layer) makes it load, but a real Alpine arm64 install with it still went down after it started (2026-12-01), so musl is not supported natively:
 * the Docker image is the way. bin/gonogo.js imports this file when cli.js fails to load, so it imports nothing.
 */
import { readdirSync } from 'node:fs';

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

export const MUSL_HINT = 'this is a musl system (Alpine), which gonogo does not support natively yet (its terminal library is built for glibc): use the Docker image, https://gonogo.ulm0.com/guide/docker';

/** The hint to add to an error when it is the terminal library failing to load on musl, else null. */
export function ptyLoadHint(message: string, musl: boolean): string | null {
  return musl && /pty\.node|node-pty/.test(message) ? MUSL_HINT : null;
}

/** doctor's line on musl: it got this far, so the terminal library loaded (through gcompat), which was not enough on a real install. */
export const MUSL_DOCTOR_LINE = 'libc: musl (Alpine): not supported natively yet (the terminal library is built for glibc, and gcompat was not enough on a real install): use the Docker image, https://gonogo.ulm0.com/guide/docker';
