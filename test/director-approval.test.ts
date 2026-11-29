/**
 * A Director's go across a dock is words typed to an agent, nothing more (docs/director-approval-spec.md): no step-up, gate, poll,
 * hire or /api route looks at it. This pins where the code that knows an approval lives, so that a check of "is this the Director"
 * elsewhere cannot start reading one without this test being changed on purpose.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('a Director go from a docked station grants no authority', () => {
  it('only the hub, docking, the message log, the protocol types, the step-up off-switch and the page that shows it know an approval', () => {
    const root = new URL('../src', import.meta.url).pathname;
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && /\bReceivedApproval\b|\bDirectorApproval\b|\bapprovalUsed\b|\btrustApprovals\b|\.approval\??\.(words|via|answering|station|room)\b/.test(readFileSync(path, 'utf8'))) files.push(relative(root, path));
      }
    };
    walk(root);
    // stepup.ts names trustApprovals only to let it be turned off without a step-up: it takes power away, never grants it
    // the page shows an approval and its switch (PR 2: the verified go chip, the trust switch of a dock): words on a screen; it decides nothing
    expect(files.sort()).toEqual(['client/Activity.tsx', 'client/DockRulesBlock.tsx', 'client/loop.ts', 'server/docking.ts', 'server/home.ts', 'server/hub.ts', 'server/stepup.ts', 'shared/protocol.ts']);
  });
});
