/**
 * What each agent answered: the last ANSWERS_KEPT texts and when its last turn ended, in `<home>/answers.json`
 * `{ version: 1, agents: [{ name, answeredAt, said: [{ at, text, truncated }] }] }` (0600, written whole through a temporary file and a
 * rename), so a restart of the agent or of gonogo does not take the answers off the page. The hub holds the truth and gives the whole
 * set after every change. A file that cannot be read is no answers, never a failed start.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AnswerStore, LastSaid, Logger, SavedAnswers } from '../shared/protocol.js';
import { ANSWERS_FILE, ANSWERS_KEPT, BODY_MAX_CHARS, FILE_MODE } from './constants.js';
import { isRecord } from './hooks.js';

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** One answer as it is kept: at most BODY_MAX_CHARS of it. */
export const keptAnswer = (at: number, text: string, cut = false): LastSaid => ({ at, text: text.slice(0, BODY_MAX_CHARS), truncated: cut || text.length > BODY_MAX_CHARS });

function savedOf(entry: unknown): SavedAnswers[] {
  if (!isRecord(entry) || typeof entry.name !== 'string') return [];
  const said = (Array.isArray(entry.said) ? entry.said : []).flatMap((one: unknown) => (isRecord(one) && isTime(one.at) && typeof one.text === 'string' ? [keptAnswer(one.at, one.text, one.truncated === true)] : []));
  return [{ name: entry.name, answeredAt: isTime(entry.answeredAt) ? entry.answeredAt : null, said: said.slice(0, ANSWERS_KEPT) }];
}

export function createAnswers(options: { dir: string; log: Logger }): AnswerStore & { load(): Promise<void>; close(): Promise<void> } {
  const { log } = options;
  const path = join(options.dir, ANSWERS_FILE);
  let all: SavedAnswers[] = [];
  let writing = false;
  let dirty = false;
  let chain: Promise<void> = Promise.resolve();

  const write = async (): Promise<void> => {
    do {
      dirty = false;
      const temp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      try {
        await writeFile(temp, JSON.stringify({ version: 1, agents: all }), { flag: 'wx', mode: FILE_MODE });
        await rename(temp, path);
      } catch (error) {
        await rm(temp, { force: true }).catch(() => undefined);
        log.warn(`${ANSWERS_FILE} could not be written; the newest answers are gone after a restart`, error instanceof Error ? error.message : String(error));
      }
    } while (dirty);
    writing = false;
  };

  return {
    async load() {
      try {
        const saved: unknown = JSON.parse(await readFile(path, 'utf8'));
        if (!isRecord(saved) || saved.version !== 1 || !Array.isArray(saved.agents)) throw new Error('not a version 1 answers file');
        all = saved.agents.flatMap(savedOf);
      } catch (error) {
        // the message of a JSON error quotes the file, and the file is what people were told
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.warn(`${ANSWERS_FILE} could not be read; the earlier answers of the agents are not shown`, error instanceof SyntaxError ? 'not valid JSON' : error instanceof Error ? error.message : String(error));
      }
    },
    saved: () => all,
    save(next) {
      all = next;
      dirty = true;
      if (writing) return;
      writing = true;
      chain = write();
    },
    close: () => chain,
  };
}
