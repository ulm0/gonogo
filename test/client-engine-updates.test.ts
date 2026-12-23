/** Engine updates on the page (docs/engine-updates-spec.md): what each state says and which engines the notice names. */
import { describe, expect, it } from 'vitest';
import { parseFrame } from '../src/client/api.js';
import { checkedText, engineSummary, noticeKey, noticeRows, rowText } from '../src/client/EngineUpdates.js';
import type { EngineUpdateRow, EngineUpdatesView } from '../src/shared/protocol.js';

const row = (over: Partial<EngineUpdateRow> = {}): EngineUpdateRow =>
  ({ engine: 'claude', current: '2.1.325', image: '2.1.325', updated: false, latest: '2.1.356', usedBy: 3, state: 'idle', ...over });
const view = (...engines: EngineUpdateRow[]): EngineUpdatesView => ({ checking: true, checkedAt: 1, auto: false, engines });

describe('the engine notice', () => {
  it('says each state in the words of the spec', () => {
    expect(rowText(row())).toBe('Claude Code 2.1.356 is out (this is 2.1.325). 3 agents use it.');
    expect(rowText(row({ usedBy: 1 }))).toContain('1 agent uses it.');
    expect(rowText(row({ state: 'installing', target: '2.1.356' }))).toBe('Installing Claude Code 2.1.356...');
    expect(rowText(row({ state: 'done', target: '2.1.356', previous: '2.1.325' }))).toBe('Claude Code 2.1.356 installed. Running consoles keep 2.1.325 until relaunched.');
    expect(rowText(row({ state: 'failed', target: '2.1.356', previous: '2.1.325', reason: 'no space left' }))).toBe('Claude Code 2.1.356 did not install: no space left. 2.1.325 stays.');
  });

  it('shows only used engines with something to say', () => {
    const engines = view(row(), row({ engine: 'pi', usedBy: 0 }), row({ engine: 'opencode', latest: null }));
    expect(noticeRows(engines).map((r) => r.engine)).toEqual(['claude']);
    expect(noticeRows(null)).toEqual([]);
  });

  it('keeps a dismissed release hidden, and shows the result of an update and the next release', () => {
    const gone = noticeKey(row());
    expect(noticeRows(view(row()), gone)).toEqual([]);
    expect(noticeRows(view(row({ state: 'done', target: '2.1.356', previous: '2.1.325', latest: null })), gone)).toHaveLength(1);
    expect(noticeRows(view(row({ latest: '2.1.357' })), gone)).toHaveLength(1);
  });

  it('does not call an engine up to date when the registry never answered for it', () => {
    const silent = view(row({ latest: null }), row({ engine: 'pi', latest: null, unanswered: true }));
    expect(engineSummary(silent)).toBe('could not check');
    expect(engineSummary(view(row(), row({ engine: 'pi', latest: null, unanswered: true })))).toBe('1 newer');
    expect(checkedText(silent)).toMatch(/^Checked .+\. No answer from the registry for pi\.$/);
    expect(checkedText(view(row()))).not.toContain('No answer');
    expect(checkedText({ ...silent, checkedAt: null, engines: [] })).toBe('Not checked yet.');
    expect(checkedText({ ...silent, checking: false })).toBe('The update check is off here.');
  });

  it('sums up the Flight Rules row', () => {
    expect(engineSummary(view(row(), row({ engine: 'pi' })))).toBe('2 newer');
    expect(engineSummary(view(row({ latest: null })))).toBe('up to date');
    expect(engineSummary({ checking: true, checkedAt: null, auto: false, engines: [row({ latest: null })] })).toBe('not checked yet');
    expect(engineSummary({ checking: false, checkedAt: null, auto: false, engines: [] })).toBe('check off');
    expect(engineSummary({ ...view(row()), auto: true })).toBe('1 newer · by itself');
  });
});

describe('the engine-updates frame', () => {
  it('is kept by the page, or the notice never moves after the click', () => {
    const engineUpdates = view(row({ state: 'installing', target: '2.1.356' }));
    expect(parseFrame(JSON.stringify({ t: 'engine-updates', engineUpdates }))).toEqual({ t: 'engine-updates', engineUpdates });
    expect(parseFrame(JSON.stringify({ t: 'engine-updates', engineUpdates: {} }))).toBeNull();
  });
});
