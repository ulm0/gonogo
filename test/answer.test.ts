/** The last answer on the page: which messages make the conversation, whether a brief's turn has ended, and the line that says so. */
import { describe, expect, it } from 'vitest';
import { askedText, briefState, conversation, changesText, finishedText, lastPart, panelState, reportsAnswer, waitText, workOf } from '../src/client/answer.js';
import type { ActivityItem, AgentView, RecorderCommit, RecorderStatus } from '../src/shared/protocol.js';

const agent = (patch: Partial<AgentView> = {}): AgentView => ({ name: 'flight', boss: true, provider: 'claude', state: 'idle', stateSince: 0, answeredAt: null, history: [], ...patch }) as AgentView;
const item = (id: string, from: string, to: string, at: number, patch: Partial<ActivityItem> = {}): ActivityItem =>
  ({ id, from, to, subject: 'Brief', body: id, at, updatedAt: at, status: to === 'user' ? 'to_user' : 'read', note: null, truncated: false, ...patch }) as ActivityItem;
const brief = (patch: Partial<ActivityItem> = {}): ActivityItem => item('m1', 'user', 'flight', 100, { updatedAt: 200, ...patch });
const said = (at: number, text = 'The page is ready.') => ({ at, text, truncated: false });

/** idle at `at` after a turn that worked. */
const ended = (at: number, patch: Partial<AgentView> = {}): AgentView => agent({ stateSince: at, history: [{ state: 'working', at: 150 }, { state: 'idle', at }], ...patch });

describe('whether the turn of a brief has ended', () => {
  it('is finished when the agent took it, ended its turn after that and is idle', () => {
    expect(briefState(brief(), ended(300, { answeredAt: 300 }))).toBe('finished');
    expect(briefState(brief({ status: 'delivered' }), ended(300, { answeredAt: 300 }))).toBe('finished');
  });

  it('is working while the agent works, and when mail was handed over at the end of the turn', () => {
    expect(briefState(brief(), agent({ state: 'working', answeredAt: null }))).toBe('working');
    expect(briefState(brief(), agent({ state: 'working', answeredAt: 300 }))).toBe('working');
  });

  it('is waiting while it is queued or held, whatever the agent does, and when the message is not known to be taken', () => {
    expect(briefState(brief({ status: 'queued' }), agent({ state: 'working', answeredAt: 300 }))).toBe('waiting');
    expect(briefState(brief({ status: 'held' }), ended(300, { answeredAt: 300 }))).toBe('waiting');
    expect(briefState(brief(), agent({ state: 'needs_you' }))).toBe('waiting');
  });

  it('stopped short when the turn ended with no answer after the brief (an API error, or Esc): an older answer does not count', () => {
    expect(briefState(brief(), ended(300))).toBe('stopped_short');
    expect(briefState(brief(), ended(300, { answeredAt: 90 }))).toBe('stopped_short');
    // handed over at the very moment of the last Stop, then an API error
    expect(briefState(brief(), ended(300, { answeredAt: 200 }))).toBe('stopped_short');
  });

  it('claims nothing after a restart of the agent or of gonogo: idle, but no turn was seen', () => {
    expect(briefState(brief(), agent({ stateSince: 300, history: [{ state: 'starting', at: 250 }, { state: 'idle', at: 300 }] }))).toBe('waiting');
    expect(briefState(brief(), agent({ stateSince: 300 }))).toBe('waiting');
  });

  it('is finished when the agent answered without reading its messages: the "not read" note is set at that same end', () => {
    const note = 'not read: flight did not read it after two pointers';
    expect(briefState(brief({ status: 'delivered', note, updatedAt: 301 }), ended(300, { answeredAt: 300 }))).toBe('finished');
    expect(briefState(brief({ status: 'delivered', note, updatedAt: 5000 }), ended(5000, { answeredAt: 300 }))).toBe('stopped_short');
  });

  it('is never an end for an engine without hooks, nor from an older server', () => {
    expect(briefState(brief(), ended(300, { provider: 'codex' }))).toBe('waiting');
    expect(briefState(brief(), ended(300, { answeredAt: undefined }))).toBe('waiting');
  });
});

describe('the conversation', () => {
  const thread = (activity: ActivityItem[], ...saids: ReturnType<typeof said>[]) => conversation(activity, agent(), saids)[0];

  it('is the newest brief, the messages to you after it, then what the agent said last', () => {
    const activity = [item('m4', 'flight', 'user', 260), item('m3', 'ana', 'user', 250), item('m2', 'flight', 'user', 240), brief(), item('m0', 'flight', 'user', 50), item('old', 'user', 'flight', 40)];
    const now = thread(activity, said(300));
    expect(now?.brief?.id).toBe('m1');
    expect(now?.answers.map((a) => a.id)).toEqual(['m2', 'm4', 'said']);
    expect(now?.answers.at(-1)).toMatchObject({ at: 300, text: 'The page is ready.' });
  });

  it('leaves out a text that was already sent as a message', () => {
    const activity = [item('m2', 'flight', 'user', 240, { body: 'The page is ready.\n' }), brief()];
    expect(thread(activity, said(300))?.answers.map((a) => a.id)).toEqual(['m2']);
  });

  it('is about your own brief, not about what gonogo tells FLIGHT in your name after a hire', () => {
    const told = item('m2', 'user', 'flight', 250, { subject: 'Relief: cara is hired' });
    expect(thread([told, brief()], said(300))?.brief?.id).toBe('m1');
  });

  it('does not show an older answer under a newer brief: it is in the older part', () => {
    expect(conversation([brief()], agent(), [said(90)])).toEqual([{ brief: brief(), answers: [] }, { brief: null, answers: [{ id: 'said', ...said(90) }] }]);
    // sent while the agent worked on something else: that turn's answer is not the answer to it
    expect(thread([brief({ status: 'queued' })], said(300))?.answers).toEqual([]);
  });

  it('passes over a brief that was not delivered', () => {
    const activity = [item('m5', 'user', 'flight', 400, { status: 'undelivered' }), brief()];
    expect(conversation(activity, agent(), [said(300)])).toMatchObject([{ brief: { id: 'm1' }, answers: [{ id: 'said' }] }]);
  });

  it('gives each older answer to the brief it came after, newest first', () => {
    const activity = [brief(), item('m0b', 'flight', 'user', 60), item('m0', 'user', 'flight', 40, { updatedAt: 45 }), item('mX', 'user', 'ana', 30), item('m00', 'user', 'flight', 10, { updatedAt: 12 })];
    const all = conversation(activity, agent(), [said(300, 'three'), said(250, 'two and a half'), said(70, 'two'), said(20, 'one'), said(5, 'before')]);
    expect(all.map((t) => [t.brief?.id ?? null, t.answers.map((a) => a.text)])).toEqual([
      ['m1', ['two and a half', 'three']],
      ['m0', ['m0b', 'two']],
      ['m00', ['one']],
      [null, ['before']],
    ]);
  });

  it('starts with the last text of the last turn; the texts before it wait behind Show earlier', () => {
    const activity = [item('m3', 'flight', 'user', 260), item('m2', 'flight', 'user', 240), brief()];
    const [now] = conversation(activity, agent(), [said(300, 'three'), said(250, 'two')]);
    expect(now && lastPart(now).answers.map((a) => a.text)).toEqual(['m2', 'm3', 'three']);
    const [free] = conversation(activity.slice(0, 2), agent(), [said(300, 'three'), said(250, 'two')]);
    expect(free && lastPart(free).answers.map((a) => a.text)).toEqual(['m3', 'three']);
  });

  it('without a brief is everything said, and nothing when nothing was', () => {
    const activity = [item('m3', 'flight', 'user', 60), item('m2', 'flight', 'user', 50)];
    expect(thread(activity, said(300))?.answers.map((a) => a.id)).toEqual(['m2', 'm3', 'said']);
    expect(conversation([], agent(), [])).toEqual([]);
  });

  it('gives a message to the brief it says it answers, also when a newer one was sent meanwhile', () => {
    const activity = [item('m3', 'flight', 'user', 260, { inReplyTo: 'm0' }), brief(), item('m0', 'user', 'flight', 40, { updatedAt: 45 })];
    const parts = (all: ActivityItem[]) => conversation(all, agent(), []).map((t) => [t.brief?.id ?? null, t.answers.map((a) => a.id)]);
    expect(parts(activity)).toEqual([['m1', []], ['m0', ['m3']]]);
    // an answer to something that is no brief here (mail of another agent) goes by its time
    expect(parts([item('m3', 'flight', 'user', 260, { inReplyTo: 'mX' }), ...activity.slice(1)])).toEqual([['m1', ['m3']], ['m0', []]]);
  });

  it('leaves out what was said with a removed agent of the same name', () => {
    expect(conversation([item('m2', 'flight', 'user', 150), brief()], agent({ createdAt: 151 }), [])).toEqual([]);
    expect(conversation([brief()], agent({ createdAt: 100 }), [])).toHaveLength(1);
  });

  it('marks a cut text, so that the rest can be asked for', () => {
    expect(thread([item('m2', 'flight', 'user', 240, { truncated: true }), brief()])?.answers[0]).toMatchObject({ id: 'm2', truncated: true });
  });
});

describe('your own words in the conversation', () => {
  it('are the text of the message', () => {
    expect(askedText('Brief', 'Build a page\n\nAssigned by me.')).toBe('Build a page\n\nAssigned by me.');
  });

  it('for a task are its title and what you wrote about it, not what gonogo tells the agent', () => {
    const subject = 'Flight Plan: t3 assigned to you: Write the notes: all';
    expect(askedText(subject, '(no detail)\n\nAssigned by the Director. Set its status with task_update.')).toBe('Task: Write the notes: all');
    expect(askedText(subject, 'One page.\n\nWith a list.\n\nAssigned by the Director. Set its status with task_update.')).toBe('Task: Write the notes: all\n\nOne page.\n\nWith a list.');
    // the wire has the first part of a long one
    expect(askedText(subject, 'One page')).toBe('Task: Write the notes: all\n\nOne page');
  });
});

describe('the state beside the heading', () => {
  it('says working, finished or no answer, and else the state of the agent', () => {
    expect(panelState(brief(), agent({ state: 'working' }))).toEqual({ text: 'working', tone: 'lit' });
    expect(panelState(brief(), ended(300, { answeredAt: 300 }))).toEqual({ text: 'finished', tone: 'go' });
    expect(panelState(null, ended(300, { answeredAt: 300 }))).toEqual({ text: 'finished', tone: 'go' });
    expect(panelState(brief(), ended(300))).toEqual({ text: 'no answer', tone: 'amber' });
    expect(panelState(brief(), agent({ state: 'needs_you' }))).toEqual({ text: 'needs you', tone: 'amber' });
    expect(panelState(null, agent())).toEqual({ text: 'idle', tone: 'quiet' });
  });
});

describe('the line in place of an answer', () => {
  const line = (a: AgentView, b: ActivityItem | null = null, answers = 0): string | null => waitText(b, answers, a, 'FLIGHT');

  it('says what the agent is doing now, also under an answer', () => {
    expect(line(agent({ state: 'working' }), brief(), 1)).toBe('FLIGHT is working…');
    expect(line(agent({ state: 'starting' }))).toBe('FLIGHT is starting…');
    expect(line(agent({ state: 'needs_you' }), brief(), 1)).toBe('FLIGHT needs you first.');
    expect(line(agent({ state: 'stopped' }), brief(), 1)).toBe('FLIGHT is not running.');
    expect(line(ended(300, { answeredAt: 300 }), brief(), 1)).toBeNull();
  });

  it('says why there is no answer', () => {
    expect(line(agent())).toBe('Nothing said yet. What FLIGHT answers shows here.');
    expect(line(agent({ state: 'stopped' }))).toBe('FLIGHT is not running.');
    expect(line(agent(), brief({ status: 'queued', note: 'waiting: about to type the pointer' }))).toBe('Sent. FLIGHT will see it in a moment.');
    expect(line(agent(), brief())).toBe('No answer from FLIGHT yet.');
    expect(line(ended(300), brief())).toBe('FLIGHT stopped without an answer. Look in its terminal.');
    expect(line(ended(300, { answeredAt: 300 }), brief())).toBe('FLIGHT ended its turn without a text. Look in its terminal.');
  });

  it('says it when the engine cannot answer here', () => {
    expect(line(agent({ provider: 'opencode', answeredAt: 300 }), brief())).toBe('This engine does not report its answer here. Read it in the terminal.');
    expect(line(agent({ provider: 'codex' }), brief())).toBe('This engine does not report its answer here. Read it in the terminal.');
    expect(line(agent({ provider: 'crush' }))).toBe('This engine shows its answers only in the terminal.');
    expect(reportsAnswer('claude')).toBe(true);
    expect(reportsAnswer('pi')).toBe(true);
    for (const p of ['opencode', 'codex', 'crush', 'custom'] as const) expect(reportsAnswer(p)).toBe(false);
  });
});

describe('what was made', () => {
  const file = (path: string) => ({ path, index: ' ', tree: 'M' });
  const status = (paths: string[], more = 0): RecorderStatus => ({ repo: true, branch: 'main', files: paths.map(file), more, author: null });
  const commit = (at: number): RecorderCommit => ({ hash: 'a', author: 'a', at, subject: 's' });
  const end = (work: ReturnType<typeof workOf>, others = 0): string => finishedText('FLIGHT', work, others);

  it('counts the files that differ and the commits since the brief', () => {
    // git keeps whole seconds: a commit in the second of the brief counts
    const work = workOf(status(['a', 'b', 'c', 'd', 'e']), [commit(9_000), commit(5_000), commit(4_000)], 5_400);
    expect(end(work)).toBe('Sent. FLIGHT finished. 5 files changed since the last commit, 2 new commits.');
    expect(work === null ? '' : changesText(work)).toBe('5 files changed, 2 new commits');
  });

  it('leaves out what is zero, and says when there is nothing', () => {
    expect(end(workOf(status(['a']), [], 0))).toBe('Sent. FLIGHT finished. 1 file changed since the last commit.');
    expect(end(workOf(status([]), [commit(9)], 0))).toBe('Sent. FLIGHT finished. 1 new commit.');
    expect(end(workOf(status([]), [], 0))).toBe('Sent. FLIGHT finished. No file changes.');
    expect(changesText({ files: 0, atLeast: false, commits: 0 })).toBe('No file changes');
  });

  it('counts no commit when it is not known since when', () => {
    expect(workOf(status(['a']), [commit(9)], null)).toEqual({ files: 1, atLeast: false, commits: 0 });
  });

  it('says at least when a new folder stands for its files, and counts the files the list left out', () => {
    expect(end(workOf(status(['a', 'src/']), [], 0))).toBe('Sent. FLIGHT finished. At least 2 files changed since the last commit.');
    expect(end(workOf(status(['a'], 9), [], 0))).toBe('Sent. FLIGHT finished. 10 files changed since the last commit.');
  });

  it('says only that it finished when the folder is not a repository', () => {
    expect(workOf({ repo: false, reason: 'this folder is not in a git repository' }, [], 0)).toBeNull();
    expect(end(null)).toBe('Sent. FLIGHT finished.');
  });

  it('says who still works', () => {
    expect(end(null, 1)).toBe('Sent. FLIGHT finished. 1 other agent is still working.');
    expect(end(null, 2)).toBe('Sent. FLIGHT finished. 2 other agents are still working.');
  });
});
