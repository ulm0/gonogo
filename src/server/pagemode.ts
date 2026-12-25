/**
 * Room view, Simple or Full: how much of the Room view the page shows. It only hides on the page: no feature, route or agent
 * tool is switched off. Kept in <home>/page-mode.json for every browser, because a browser cannot tell a new installation from an
 * old one it opens for the first time, and a phone and a desk must agree. Only a home that starts new begins in Simple; every
 * other home (an upgrade, a restored backup, a second room) keeps today's page, and nothing is written there until someone chooses.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isPageMode } from '../shared/protocol.js';
import type { Logger, PageMode, PageModeView } from '../shared/protocol.js';
import { FILE_MODE, PAGE_MODE_FILE } from './constants.js';
import { isRecord } from './hooks.js';
import { HubError } from './hub.js';

export interface PageModeStore {
  /** `fresh`: this is the main room of a new installation, so it starts in Simple when there is no file. */
  load(start: { fresh: boolean }): Promise<void>;
  view(): PageModeView;
  /** 'simple' or 'full'; anything else is a HubError (bad_request, field `mode`). */
  set(mode: unknown): Promise<PageModeView>;
  close(): Promise<void>;
}

export function createPageMode(options: { dir: string; emit(view: PageModeView): void; log: Logger }): PageModeStore {
  const path = join(options.dir, PAGE_MODE_FILE);
  let mode: PageMode = 'full';
  let chain: Promise<unknown> = Promise.resolve();
  const view = (): PageModeView => ({ mode });
  const save = async (next: PageMode): Promise<void> => {
    const temp = join(options.dir, `.${PAGE_MODE_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
    await writeFile(temp, JSON.stringify({ version: 1, mode: next }, null, 2), { mode: FILE_MODE, flag: 'wx' });
    await rename(temp, path);
  };

  return {
    async load({ fresh }) {
      try {
        const saved: unknown = JSON.parse(await readFile(path, 'utf8'));
        if (!isRecord(saved) || saved.version !== 1 || !isPageMode(saved.mode)) throw new Error('not a version 1 page mode file');
        mode = saved.mode;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') {
          if (!fresh) return;
          mode = 'simple';
          return await save(mode).catch((e: unknown) => options.log.error(`${PAGE_MODE_FILE} could not be written; the Room view is Full after a restart`, e));
        }
        if (typeof code === 'string') return void options.log.error(`${PAGE_MODE_FILE} could not be opened (${code}); the Room view is Full`);
        options.log.error(`${PAGE_MODE_FILE} could not be read; the Room view is Full and the file is kept as ${PAGE_MODE_FILE}.bad`, error instanceof SyntaxError ? 'not valid JSON' : error);
        await rename(path, `${path}.bad`).catch(() => undefined);
      }
    },

    view,

    set(input) {
      if (!isPageMode(input)) return Promise.reject(new HubError('bad_request', 'mode must be simple or full', 'mode'));
      const run = chain.then(async () => {
        if (input === mode) return view();
        try {
          await save(input);
        } catch (error) {
          throw new HubError('internal', `could not save the Room view: ${error instanceof Error ? error.message : String(error)}`);
        }
        mode = input;
        options.emit(view());
        return view();
      });
      chain = run.catch(() => undefined);
      return run;
    },

    close: () => chain.then(() => undefined),
  };
}
