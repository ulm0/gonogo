import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAnswers } from '../src/server/answers.js';
import { ANSWERS_KEPT, BODY_MAX_CHARS } from '../src/server/constants.js';
import type { Logger, SavedAnswers } from '../src/shared/protocol.js';

let dir: string;
let warnings: string[];
const log = { debug() {}, info() {}, error() {}, warn: (text: string) => void warnings.push(text), child: () => log } as unknown as Logger;
const file = (): string => join(dir, 'answers.json');
const said = (at: number, text = `answer ${at}`): SavedAnswers['said'][number] => ({ at, text, truncated: false });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gonogo-answers-'));
  warnings = [];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('the answers of the agents, kept in the home', () => {
  it('starts with none and writes nothing; what is saved is there for the next start, in a file only its owner reads', async () => {
    const store = createAnswers({ dir, log });
    await store.load();
    expect(store.saved()).toEqual([]);
    expect(await readdir(dir)).toEqual([]);
    store.save([{ name: 'ana', answeredAt: 7, said: [said(7), said(3)] }]);
    store.save([{ name: 'ana', answeredAt: 9, said: [said(7), said(3)] }]);
    await store.close();
    expect(await readdir(dir)).toEqual(['answers.json']);
    expect((await stat(file())).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(file(), 'utf8'))).toMatchObject({ version: 1 });
    const next = createAnswers({ dir, log });
    await next.load();
    expect(next.saved()).toEqual([{ name: 'ana', answeredAt: 9, said: [said(7), said(3)] }]);
    expect(warnings).toEqual([]);
  });

  it.each([['not json {'], ['[]'], ['{"version":2,"agents":[]}'], ['{"version":1,"agents":{}}'], ['null']])('a damaged file (%s) is no answers and a warning, never a failed start', async (text) => {
    await writeFile(file(), text);
    const store = createAnswers({ dir, log });
    await store.load();
    expect(store.saved()).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it('leaves out what is not an answer, and keeps no more and nothing longer than it would have saved', async () => {
    const many = Array.from({ length: ANSWERS_KEPT + 5 }, (_, i) => said(100 - i));
    await writeFile(
      file(),
      JSON.stringify({ version: 1, agents: [null, { name: 7 }, { name: 'ana', answeredAt: 'x', said: [null, { at: 1 }, { at: 2, text: 'y'.repeat(BODY_MAX_CHARS + 1) }] }, { name: 'ben', answeredAt: 100, said: many }, { name: 'cy', answeredAt: 5 }] }),
    );
    const store = createAnswers({ dir, log });
    await store.load();
    expect(store.saved()).toEqual([
      { name: 'ana', answeredAt: null, said: [{ at: 2, text: 'y'.repeat(BODY_MAX_CHARS), truncated: true }] },
      { name: 'ben', answeredAt: 100, said: many.slice(0, ANSWERS_KEPT) },
      { name: 'cy', answeredAt: 5, said: [] },
    ]);
  });

  it('a write that fails is a warning', async () => {
    const store = createAnswers({ dir: join(dir, 'gone'), log });
    await store.load();
    store.save([{ name: 'ana', answeredAt: 7, said: [] }]);
    await store.close();
    expect(warnings).toHaveLength(1);
  });
});
