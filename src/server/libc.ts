/**
 * Which C library this Linux runs on, and the hint for the one failure that comes from it. The terminal library's linux
 * binary (@lydell/node-pty-linux-*) is built against glibc: on musl (Alpine) its pty.node does not load, and `apk add gcompat`
 * (glibc's compatibility layer) makes it load. bin/gonogo.js imports this file when cli.js fails to load, so it imports nothing.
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

export const GCOMPAT_HINT = 'the terminal library is built for glibc, and this is musl. musl (Alpine) is not verified natively. gcompat (apk add gcompat) lets it start, but agents were never seen running. Docker is the supported way: https://gonogo.ulm0.com/guide/docker';

/** The hint to add to an error when it is the terminal library failing to load on musl, else null. */
export function ptyLoadHint(message: string, musl: boolean): string | null {
  return musl && /pty\.node|node-pty/.test(message) ? GCOMPAT_HINT : null;
}

/** doctor's line on musl: it got this far, so the terminal library loaded, through gcompat. */
export const MUSL_DOCTOR_LINE = 'libc: musl (Alpine) is not verified natively. gcompat (apk add gcompat) lets it start, but agents were never seen running. Docker is the supported way: https://gonogo.ulm0.com/guide/docker';
