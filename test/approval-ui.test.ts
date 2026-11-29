/** The Director approval of a docked station, on this side (docs/director-approval-spec.md, PR 2): the trust toggle's words and the verified go chip. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ActivityItem, ReceivedApproval } from '../src/shared/protocol.js';
import { ConsoleTraffic, Loop } from '../src/client/Activity.js';
import { TRUST_LABEL, TRUST_TEXT } from '../src/client/dockRules.js';
import { approvalText } from '../src/client/loop.js';

const approval: ReceivedApproval = {
  id: 'm4271',
  room: 'main',
  via: 'web',
  at: 1,
  expires: 2,
  words: 'go, merge it',
  answering: { from: 'flight', subject: 'Merge #12 at lab?', body: 'Shall cara@lab merge #12?' },
  station: 'home',
} as ReceivedApproval;
const item = (id: string, extra: Partial<ActivityItem> = {}): ActivityItem =>
  ({ id, from: 'flight@home', to: 'cara', subject: 'Merge #12', body: 'merge it', inReplyTo: null, hops: 1, at: 1, status: 'delivered', note: null, updatedAt: 1, truncated: false, ...extra }) as ActivityItem;
const chips = (html: string): number => (html.match(/>verified go</g) ?? []).length;

describe('the trust toggle', () => {
  it("says what the spec says, word for word", () => {
    const spec = readFileSync('docs/director-approval-spec.md', 'utf8').replace(/\s+/g, ' ');
    expect(spec).toContain(`"${TRUST_LABEL}"`);
    expect(spec).toContain(`"${TRUST_TEXT}"`);
  });

  it('is in the rules of a dock, as a switch', () => {
    const block = readFileSync('src/client/DockRulesBlock.tsx', 'utf8');
    expect(block).toMatch(/<Switch[^>]*role="switch"[^>]*checked=\{rules\.trustApprovals === true\}/s);
    expect(block).toContain('save({ trustApprovals: e.target.checked })');
  });
});

describe('the verified go chip', () => {
  it('names the station, the words and the message he answered, verbatim', () => {
    expect(approvalText(approval)).toBe('Verified go: the Director of home said "go, merge it", answering flight: Merge #12 at lab?');
  });

  it('is on a message that carries an approval, in the comm loop and under a console, and on no other', () => {
    const items = [item('m1', { approval }), item('m2')];
    const loop = renderToString(createElement(Loop, { items, agents: {}, boss: null, onSelect: () => undefined, onClose: () => undefined }));
    expect(chips(loop)).toBe(1);
    expect(loop).toContain(`aria-label="${approvalText(approval).replace(/"/g, '&quot;')}"`);
    const strip = renderToString(createElement(ConsoleTraffic, { items: [item('m1', { approval, to: 'cara' }), item('m2', { to: 'cara' })], name: 'cara', onOpenLoop: () => undefined }));
    expect(chips(strip)).toBe(1);
  });
});
