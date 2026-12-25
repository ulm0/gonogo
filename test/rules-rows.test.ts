/** Flight Rules in groups: every block of the page is in exactly one group, so nothing was lost in the move to rows. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KnowledgeBlock } from '../src/client/Knowledge.js';
import { BreakdownFold } from '../src/client/Propellant.js';
import { BUDGET_ROW, LOGIN_ROW } from '../src/client/rulesTarget.js';
import { SemanticBlock } from '../src/client/Semantic.js';
import { STARTUP_TEXT } from '../src/client/StartupRules.js';
import { emptyState, store } from '../src/client/store.js';

const source = readFileSync('src/client/Rules.tsx', 'utf8');
const grouped = source.slice(source.indexOf('<Group id="room"'), source.indexOf('</section>', source.indexOf('<Group id="system"')));

describe('Flight Rules groups', () => {
  it('has the seven groups', () => {
    expect([...grouped.matchAll(/<Group id="([a-z]+)" title="([^"]+)"/g)].map((m) => m[1])).toEqual(['room', 'agents', 'budget', 'auto', 'knowledge', 'security', 'system']);
  });

  it('Group is one component for good, not one made again at every render (that would rebuild every block each time a value arrives)', () => {
    expect(source).toMatch(/^function Group\(/m);
    expect(source).not.toMatch(/const Group = /);
  });

  it('puts each block in one place only', () => {
    const blocks = [...grouped.matchAll(/<([A-Z][A-Za-z]+Block|PhoneApprovals|MaxQ|Propellant)\b/g)].map((m) => m[1]);
    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it('keeps the blocks the old page had', () => {
    for (const block of ['TabNameBlock', 'ModelDefaultsBlock', 'RoomRulesBlock', 'RitualTemplateBlock', 'KnowledgeBlock', 'SemanticBlock', 'PermissionDefaultsBlock', 'PayloadDefaultsBlock', 'SkillsBlock', 'RoomKeysBlock', 'StartupBlock', 'VersionCheckBlock', 'AutoUpdateBlock', 'SubagentsBlock', 'CoauthorBlock', 'AccountBlock', 'AllStopBlock', 'FeaturesBlock', 'PhoneApprovals', 'ReloadBlock', 'MaxQ', 'Propellant']) {
      expect(grouped, block).toContain(`<${block}`);
    }
  });
});

describe('a key elsewhere that opens one row', () => {
  it('and the row itself take the name from one constant, in the group it says', () => {
    for (const [name, target] of [['LOGIN_ROW', LOGIN_ROW], ['BUDGET_ROW', BUDGET_ROW]] as const) {
      const group = grouped.slice(grouped.indexOf(`<Group id="${target.group}"`));
      expect(group.slice(0, group.indexOf('</Group>'))).toContain(`<Row name={${name}.row}`);
    }
  });
});

describe('a closed row says a value', () => {
  it('never "see Edit"', () => expect(source).not.toMatch(/see edit/i));

  it('does not ask for a feature that is off (its route answers 404), and says that it is off', () => {
    expect(readFileSync('src/client/Row.tsx', 'utf8')).toContain("return on ? value : 'off';");
    expect(source).toMatch(/const know = useValue\(.*, useFeature\('knowledge-anchors'\)\);/);
    expect(source).toMatch(/const semantic = useValue\(.*, useFeature\('semantic-search'\)\);/);
    expect(source).toMatch(/const phoneNow = useValue\(.*, relayOn\);/);
    expect(source).toMatch(/const hires = useValue\(.*, reliefOn\);/);
  });

  it('opens to a line that says how to turn the feature on, not to an error or an empty row', () => {
    store.setState({ ...emptyState(), features: ['knowledge-anchors', 'semantic-search'] });
    expect(renderToString(createElement(KnowledgeBlock))).toContain('Off. Turn on “Knowledge anchors” in the Features block of this page');
    expect(renderToString(createElement(SemanticBlock))).toContain('Off. Turn on “Search by meaning” in the Features block of this page');
    store.setState(emptyState());
  });
});

describe('the keys of the settings have names of their own', () => {
  it('a session is revoked by its number, its address and when it was used', () => {
    expect(readFileSync('src/client/AccountBlock.tsx', 'utf8')).toContain('aria-label={`Revoke session ${i + 1} from ${s.address}, last used ${when(s.last)}`}');
  });

  it('the windows of the breakdown say what they are the windows of, with the word that is drawn', () => {
    const html = renderToString(createElement(BreakdownFold, { breakdown: undefined }));
    for (const word of ['5 H', 'DAY', 'WEEK', 'MONTH']) expect(html).toContain(`aria-label="By engine and model: ${word}"`);
  });
});

describe('Flight Rules says nothing twice', () => {
  const css = readFileSync('src/client/layout.css', 'utf8');

  it('the key back to the room is not named like a group (the index and the group headings are one pair, see rules-nav.test.ts)', () => {
    // the shared key of every screen: "Room" with an arrow, read as "Back to the room"
    expect(source).toContain('<BackToRoom />');
    const key = readFileSync('src/client/BackToRoom.tsx', 'utf8');
    expect(key).toMatch(/aria-label="Back to the room"[\s\S]*<HugeiconsIcon icon=\{ArrowLeft01Icon\}[^>]*\/>\s*Room\s*<\/Button>/);
  });

  it('draws a block\'s own title and value line only for a screen reader when the block is in a row', () => {
    expect(css).toMatch(/\.lay-row-body :is\(\.rules-block, \.wall-block\) > h2\.label:first-child[^{]*\{[^}]*clip: rect\(0 0 0 0\)/);
    expect(css).toMatch(/\.lay-row-body \.rules-value \{\s*position: absolute;[^}]*clip: rect\(0 0 0 0\)/);
  });
});

describe('long placeholders and selects are not cut', () => {
  it('the password fields stack on a phone and say the 12 characters in the hint, not in a placeholder that is cut', () => {
    const account = readFileSync('src/client/AccountBlock.tsx', 'utf8');
    expect(account).toContain('rules-row rules-row-stack');
    expect(account).not.toContain('placeholder="New password (12 or more)"');
    expect(readFileSync('src/client/rules.css', 'utf8')).toMatch(/\.rules-row-stack :is\(\[data-slot=input\], \[data-slot=native-select\]\) \{\s*flex-basis: 100%;/);
  });

  it('a tool of the permissions grid has room for its name and its select', () => {
    expect(readFileSync('src/client/forms.css', 'utf8')).toMatch(/\.perm-tools \{[^}]*minmax\(190px, 1fr\)/);
  });
});

describe('Automation and connections holds the real controls', () => {
  it('has the schedules, the webhooks, the chat integrations and the linked servers in rows, each the component of its own, and no key that only opens another view', () => {
    for (const row of ['Schedules', 'Webhooks', 'Chat integrations']) expect(source, row).toContain(`<Row name="${row}"`);
    // the row of the linked servers takes its name from the constant the chip also opens it by
    expect(source).toContain('<Row name={DOCKING_ROW.row}');
    expect(readFileSync('src/client/rulesTarget.ts', 'utf8')).toContain("row: 'Linked servers'");
    for (const block of ['<SchedulesBlock />', '<UplinkPanel />', '<RelayPanel />', '<DockingPanel />']) expect(source, block).toContain(block);
    expect(source).not.toContain('Open Schedules');
    expect(source).not.toMatch(/onClick=\{showWindow\}/);
  });

  it('says who starts after a restart in the words of its choices, not by the id', () => {
    expect(source).toContain('`after a restart: ${STARTUP_TEXT[x.policy]}`');
    expect(STARTUP_TEXT.boss).toBe('FLIGHT only');
  });

  it('a row of a feature that is switched off is not drawn', () => {
    for (const feature of ['launch-window', 'uplink', 'relay', 'docking']) expect(source).toContain(`!off.includes('${feature}')`);
  });
});
