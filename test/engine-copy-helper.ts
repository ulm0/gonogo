import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What an update from the page leaves in the engines folder: the copy and the link that names it. Returns the copy's folder. */
export function downloadedCopy(engines: string, engine: 'claude' | 'pi' | 'opencode', version: string, script = `echo ${version}`): string {
  const copy = join(engines, engine, version);
  mkdirSync(join(copy, 'bin'), { recursive: true });
  writeFileSync(join(copy, 'bin', engine), `#!/bin/sh\n${script}\n`);
  chmodSync(join(copy, 'bin', engine), 0o755);
  mkdirSync(join(engines, 'bin'), { recursive: true });
  symlinkSync(`../${engine}/${version}/bin/${engine}`, join(engines, 'bin', engine));
  return copy;
}
