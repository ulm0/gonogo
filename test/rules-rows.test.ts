/** Settings in groups and rows: every row of the table (src/client/settingsIndex.ts) is drawn once, under its own group, and a row whose feature is off stays in its place. */
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { startupText } from '../src/client/agentRowText.js';
import { BreakdownFold } from '../src/client/Propellant.js';
import { FlightRules } from '../src/client/Rules.js';
import { GROUPS, SETTINGS, settingById } from '../src/client/settingsIndex.js';
import type { GroupId } from '../src/client/settingsIndex.js';
import { emptyState, store } from '../src/client/store.js';

const source = readFileSync('src/client/Rules.tsx', 'utf8');
const rowSource = readFileSync('src/client/Row.tsx', 'utf8');

/** The page as the server of a test draws it, on one group. */
const page = (group: GroupId, features: string[] = []): string => {
  store.setState({ ...emptyState(), view: 'rules', rulesGroup: group, features });
  return renderToString(createElement(FlightRules));
};
/** One row of that page: from its opening tag to the next row. */
const rowOf = (html: string, id: string): string => html.slice(html.indexOf(`data-row="${id}"`)).split('data-row="')[1] ?? '';
const rowsOf = (html: string): string[] => [...html.matchAll(/data-row="([a-z-]+)"/g)].map((m) => m[1] ?? '');

afterEach(() => store.setState(emptyState()));

describe('the groups of Settings', () => {
  it('every row of the table is drawn exactly once, under its own group, in the order of the table', () => {
    const drawn: string[] = [];
    for (const group of GROUPS) {
      const rows = rowsOf(page(group.id));
      expect(rows, group.id).toEqual(SETTINGS.filter((s) => s.group === group.id).map((s) => s.id));
      drawn.push(...rows);
    }
    expect(drawn).toEqual(SETTINGS.map((s) => s.id));
  });

  it('a group that was not opened yet asks for nothing: its rows are not there until it is shown', () => {
    const html = page('system');
    expect(html).not.toContain('data-row="project-folder"');
    // every group has its place and its title all the same, hidden
    for (const group of GROUPS) expect(html, group.id).toContain(`id="set-g-${group.id}"`);
    expect(html.match(/<section[^>]*class="lay-group"[^>]*hidden=""/g)).toHaveLength(GROUPS.length - 1);
  });

  it('Group is one component for good, not one made again at every render (that would rebuild every block each time a value arrives)', () => {
    expect(source).toMatch(/^function Group\(/m);
    expect(source).not.toMatch(/const Group = /);
  });

  it('says under its title what the group applies to', () => {
    expect(page('room')).toMatch(/<h2[^>]*>Room<\/h2><p class="hint[^"]*">This room\.<\/p>/);
    expect(page('account')).toMatch(/<h2[^>]*>Account<\/h2><p class="hint[^"]*">Every room of this install\.<\/p>/);
    expect(page('notifications')).toMatch(/<h2[^>]*>Notifications<\/h2><p class="hint[^"]*">This browser only\.<\/p>/);
  });

  it('puts each block in one place only (the runtime settings are one block for each row that holds some, see runtime-settings-ui.test.ts)', () => {
    const blocks = [...source.matchAll(/<([A-Z][A-Za-z]+Block|[A-Z][A-Za-z]+Panel|PermissionModeSelect|SandboxTypeSelect|SandboxEngineSelect|SubagentsForm|CoauthorForm|HoldKeys|EgressSwitch|RoomViewKeys|Account[A-Z][A-Za-z]+|MaxQ|Propellant)\b/g)].map((m) => m[1]).filter((b) => b !== 'RuntimeSettingsBlock');
    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it('keeps the blocks the old page had, and the five the account became', () => {
    for (const block of ['ProjectFolderBlock', 'TabNameBlock', 'ModelDefaultsBlock', 'RoomRulesBlock', 'RitualTemplateBlock', 'KnowledgeBlock', 'SemanticBlock', 'PermissionDefaultsBlock', 'PayloadDefaultsBlock', 'GlobalMcpBlock', 'SkillsBlock', 'RoomKeysBlock', 'AutoReviewBlock', 'ReliefRulesBlock', 'StartupBlock', 'VersionCheckBlock', 'AutoUpdateBlock', 'EnginesBlock', 'SubagentsForm', 'CoauthorForm', 'HoldKeys', 'EgressSwitch', 'PermissionModeSelect', 'SandboxTypeSelect', 'SandboxEngineSelect', 'FeaturesBlock', 'PhoneApprovalsBlock', 'NotifyBlock', 'PushBlock', 'ThemeBlock', 'GetStartedBlock', 'AgentsBlock', 'ReloadBlock', 'RoomViewKeys', 'MaxQ', 'Propellant', 'AccountPassword', 'AccountSecondFactor', 'AccountPasskeys', 'AccountSessions', 'AccountApiKeys']) {
      expect(source, block).toContain(`<${block}`);
    }
  });
});

describe('a row', () => {
  it('reads its name, its line and the word of its key from the table, by its id', () => {
    const html = page('room');
    const folder = rowOf(html, 'project-folder');
    expect(folder).toContain('<span class="lay-row-name">Project folder</span>');
    expect(folder).toContain('The folder on this machine that FLIGHT works in. Asks for your password.');
    // the word of the key is in a span of its own: a phone draws the arrow alone, so the line under the name keeps to two lines
    expect(folder).toMatch(/aria-hidden="true"[^>]*><span class="lay-row-verb">Change</);
    expect(rowOf(page('agents'), 'agents')).toMatch(/aria-hidden="true"[^>]*><span class="lay-row-verb">Open</);
    expect(readFileSync('src/client/layout.css', 'utf8')).toMatch(/@media \(max-width: 699px\) \{[\s\S]*\.lay-row-verb \{ display: none; \}/);
    // under 900 px the column is too narrow for three things in a line (at 768 the value had 0 px and broke at every letter): the value goes under the name
    expect(readFileSync('src/client/layout.css', 'utf8')).toMatch(/@media \(max-width: 899px\) \{\s*\.lay-row-line \{ grid-template-columns: minmax\(0, 1fr\) auto; \}\s*\.lay-row-line > \.lay-row-now \{ grid-column: 1; \}/);
    // nothing but the id names the row where it is drawn
    expect(source).not.toMatch(/<Row name=/);
    expect(rowSource).toContain('settingById(id)');
  });

  it('that folds is details.lay-row and draws its block only once it was opened; one that does not fold has its control in the row', () => {
    const html = page('room');
    expect(html).toMatch(/<details class="lay-row" data-row="project-folder"/);
    expect(rowOf(html, 'project-folder')).not.toContain('lay-row-body');
    expect(html).toMatch(/<div class="lay-row" data-row="room-view"/);
    expect(rowOf(html, 'room-view')).toMatch(/role="group" aria-label="Room view"/);
    expect(rowOf(html, 'theme')).toContain('Choose a theme');
  });

  it('says a state while it is closed, never "see Edit" and never what is inside it', () => {
    expect(source).not.toMatch(/see edit/i);
    expect(rowOf(page('connections'), 'chat')).not.toContain('Slack, Telegram, GitHub, Linear<');
    expect(rowOf(page('room'), 'features')).toContain('<span class="lay-row-now">all on</span>');
    expect(rowOf(page('spending'), 'budget')).toContain('<span class="lay-row-now">no limit</span>');
    expect(rowOf(page('agents'), 'hold')).toContain('<span class="lay-row-now">none held</span>');
  });

  it('with no control of its own can still take the keyboard, when the search or a key elsewhere asks for it', () => {
    expect(page('room')).toMatch(/<div class="lay-row" data-row="room-view" tabindex="-1">/);
    // a control that cannot be pressed is not where the keyboard goes
    expect(rowSource).toContain("(row.querySelector<HTMLElement>(':is(summary, button, select, input, a[href]):not(:disabled)') ?? row).focus();");
    expect(source).toContain('focusRow(row);');
  });

  it('that the search opened is kept in view while its block is drawn and filled, so that its fields are seen, not only its head', () => {
    expect(source).toMatch(/const grows = new ResizeObserver\(\(\) => row\.scrollIntoView\(\{ block: 'nearest' \}\)\);\s*grows\.observe\(row\);/);
    expect(source).toMatch(/delete row\.dataset\.asked;\s*grows\.disconnect\(\);/);
  });

  it('asks for its value again when it closes and after a save, through the one helper', () => {
    expect(rowSource).toMatch(/export function useValue</);
    expect(rowSource).toContain('onClose?.()');
    // a block that reports a change through a callback gives it the same function
    for (const block of ['ProjectFolderBlock onChanged', 'PermissionDefaultsBlock onSaved', 'PayloadDefaultsBlock onSaved', 'SkillsBlock onSaved', 'GlobalMcpBlock onSaved', 'RoomKeysBlock onSaved', 'AutoReviewBlock onSaved', 'ReliefRulesBlock onSaved', 'StartupBlock onSaved']) expect(source, block).toMatch(new RegExp(`<${block}=\\{ask[A-Z]`));
  });
});

describe('a row whose feature is switched off', () => {
  const gated = SETTINGS.filter((s) => s.feature !== null);

  it('stays in its place, says Off and has the switch that turns the feature on', () => {
    for (const s of gated) {
      const row = rowOf(page(s.group, [s.feature ?? '']), s.id);
      expect(row, s.id).toContain('<span class="lay-row-now">Off</span>');
      expect(row, s.id).toMatch(new RegExp(`role="switch"[^>]*aria-label="Turn on ${s.name}"`));
      expect(row, s.id).toContain('Asks for your password.');
      expect(row, s.id).not.toContain('<summary');
    }
  });

  it('is not asked for its value (its route answers 404), and sends nobody to another place of the page', () => {
    expect(source).toMatch(/useValue\(.*, useFeature\('knowledge-anchors'\)\);/);
    expect(source).toMatch(/useValue\(.*, useFeature\('semantic-search'\)\);/);
    expect(source).toMatch(/useValue\(.*, useFeature\('relief'\)\);/);
    expect(source).toMatch(/useValue\(.*, useFeature\('missions'\)\);/);
    // the targets of the chat integrations, which the row Chat integrations counts
    expect(source).toMatch(/useValue\(.*, useFeature\('relay'\)\);/);
    for (const file of ['Rules.tsx', 'Row.tsx', 'Knowledge.tsx', 'Semantic.tsx', 'settingsBlocks.tsx']) expect(readFileSync(`src/client/${file}`, 'utf8'), file).not.toMatch(/(?:in|of) the Features block|Features block of this page/);
  });

  it('Approve from the phone is no such row: the Claude app choice does not need Chat integrations, so its select stays', () => {
    const row = rowOf(page('notifications', ['relay']), 'phone-approvals');
    expect(row).not.toContain('Turn on');
    expect(row).toMatch(/<select[^>]*aria-label="Where a request to approve is sent"/);
    expect(row).not.toMatch(/<select[^>]*disabled=""/);
  });

  it('comes back closed when its feature comes on, with the keyboard on it and a line that says so when its own switch did it', () => {
    expect(rowSource).toMatch(/if \(!on\) \{\s*setOpen\(false\);\s*setOpened\(false\);\s*\}/);
    expect(rowSource).toMatch(/if \(here && row !== null && document\.activeElement === document\.body\) focusRow\(row\);/);
    expect(rowSource).toMatch(/<p className="sr-only" role="status">\s*\{setting\.name\} is on\.\s*<\/p>/);
    // a switch that is `disabled` while the server answers cannot keep the keyboard
    expect(rowSource).not.toMatch(/<Switch[^>]* disabled=/);
  });

  it('a password question that is closed gives the keyboard back to the key that asked: the dialog has no trigger of its own for Radix to go back to', () => {
    const dialog = readFileSync('src/client/StepUpDialog.tsx', 'utf8');
    // a second question while one is open must not take a field of the dialog for the key that asked
    expect(dialog).toContain("if (document.activeElement?.closest('.stepup') == null) opener.current = document.activeElement as HTMLElement | null;");
    expect(dialog).toMatch(/onCloseAutoFocus=\{\(e\) => \{\s*e\.preventDefault\(\);\s*opener\.current\?\.focus\(\);\s*\}\}/);
  });

  it('turns it on by the plan and the confirmation of the Features block, not by a way of its own', () => {
    expect(rowSource).toContain('useFeatureChange()');
    expect(rowSource).not.toMatch(/api\.(planFeatures|applyFeatures)/);
    expect(readFileSync('src/client/Features.tsx', 'utf8').match(/api\s*\.applyFeatures\(/g)).toHaveLength(1);
  });
});

describe('System', () => {
  const system = (engineUpdates: unknown): string => {
    store.setState({ ...emptyState(), view: 'rules', rulesGroup: 'system', engineUpdates: engineUpdates as never });
    return rowOf(renderToString(createElement(FlightRules)), 'auto-update');
  };

  it('Update gonogo by itself is the kind of row it will be while it is asked for: with no key where the install has no updates of its own', () => {
    // no engine updates: not the Docker install, or not room main, and the same goes for this row
    const none = system(null);
    expect(none).toContain('Only for the Docker install, in the main room.');
    expect(none).not.toContain('<summary');
    expect(system({ engines: [] })).toContain('<summary');
  });

  it('a route that is not there (a room other than main answers 404) is said as not available here, not as dots for ever; any other failure stays unknown', () => {
    expect(source).toContain('api.autoUpdate().catch((e: api.ApiFailure) => (e.status === 404 ? false : Promise.reject(e)))');
    expect(source).toContain("now={auto === false ? 'not available here' : said(auto, autoUpdateNow)}");
    // the reason names Docker and the main room only for that answer
    expect(source).toContain("auto === 'unknown' || (auto === null && engines !== null) ? null :");
  });

  it('Advanced holds the setting of a row whose feature is off: the name of this server, and the limit of agents at once for all rooms', () => {
    expect(source).toContain('{!dockingOn && <RuntimeSettingsBlock row="docking" />}');
    expect(source).toContain('{!maxqOn && <RuntimeSettingsBlock row="maxq" />}');
  });

  it('the limit for all rooms under the keys of Agents at once stays as it is when the keys change the limit of this room: an open editor keeps what was typed', () => {
    expect(source).toContain('<RuntimeSettingsBlock row="maxq" />\n      </Row>');
    expect(source).not.toContain('key={limit}');
  });
});

describe('the keys of the settings have names of their own', () => {
  it('the windows of the breakdown say what they are the windows of, with the word that is drawn', () => {
    const html = renderToString(createElement(BreakdownFold, { breakdown: undefined }));
    for (const word of ['5 H', 'DAY', 'WEEK', 'MONTH']) expect(html).toContain(`aria-label="By engine and model: ${word}"`);
  });
});

describe('Settings says nothing twice', () => {
  const css = readFileSync('src/client/layout.css', 'utf8');

  it('the key back to the room is not named like a group (the list and the group titles are one pair, see rules-nav.test.ts)', () => {
    // the shared key of every screen says "Room" with an arrow and is read as "Back to the room"; in Settings, where a group and its title are "Room" too, it says so in full
    expect(source).toContain('<BackToRoom text="Back to the room" />');
    const key = readFileSync('src/client/BackToRoom.tsx', 'utf8');
    expect(key).toMatch(/text = 'Room'[\s\S]*aria-label="Back to the room"[\s\S]*<HugeiconsIcon icon=\{ArrowLeft01Icon\}[^>]*\/>\s*\{text\}\s*<\/Button>/);
    expect(page('room')).toMatch(/<button[^>]*aria-label="Back to the room"[^>]*>(<svg[\s\S]*?<\/svg>)?Back to the room<\/button>/);
  });

  it('draws a block\'s own title only for a screen reader when the block is in a row, and no block draws a value line of its own any more', () => {
    expect(css).toMatch(/\.lay-row-body :is\(\.rules-block, \.wall-block\) > h2\.label:first-child[^{]*\{[^}]*clip: rect\(0 0 0 0\)/);
    for (const file of readdirSync('src/client').filter((name) => name.endsWith('.tsx'))) expect(readFileSync(`src/client/${file}`, 'utf8'), file).not.toContain('rules-value');
  });
});

describe('a column of rows, not a window of them', () => {
  const css = readFileSync('src/client/layout.css', 'utf8');

  it('the head has the columns of the body: the title over the list, the key back and the field over the rows, from their left edge to their right one', () => {
    expect(css).toMatch(/\.lay-rules-head, \.lay-cols \{[^}]*grid-template-columns: 200px minmax\(0, 760px\); gap: 0 24px;/);
    expect(css).toMatch(/\.lay-find-setting \{ flex: 1 1 auto;/);
    expect(css).toMatch(/\.lay-rules-tools > \.loop-room \{ flex: none; white-space: nowrap; \}/);
    // the title, the key back, the field: the order of the keyboard is the order they are drawn in, on a phone too (the key is on the first line there)
    expect(page('room')).toMatch(/<h1[^>]*>Settings<\/h1><div class="lay-rules-tools"><button[^>]*aria-label="Back to the room"[^>]*>[\s\S]*?<\/button><input[^>]*aria-label="Find a setting"/);
  });

  it('a row opens on its fields: the opening lines of a block are drawn after its controls', () => {
    expect(css).toMatch(/\.lay-row-body \.rules-block > h2:first-child \+ p\.hint\.set-text[^{]*\{ order: 1; \}/);
  });

  it('the rows keep to 760 px beside the list of groups, and the two wall modules to 420 px inside a row', () => {
    expect(css).toMatch(/\.lay-cols \{[^}]*grid-template-columns: 200px minmax\(0, 760px\)/);
    // Budget: the meter and the forms keep to that width, a table takes what its columns need
    expect(css).toMatch(/\.lay-row-body \.wall-fuel \{ max-width: none; \}/);
    expect(css).toMatch(/\.lay-row-body \.fuel-table \{ width: auto;/);
    expect(css).toMatch(/\.lay-row-body \.wall-block \{[^}]*max-width: 420px/);
  });

  it('ticks that follow each other step by 44 px in every block; words that wrap keep a gap to the next tick, and a grid of ticks stays level', () => {
    const tick = ':is\\(\\.staff-check, \\.set-switch, \\.win-check\\)';
    expect(css).toMatch(new RegExp(`\\.lay-row-body ${tick} \\+ ${tick} \\{ margin-top: -12px; \\}`));
    // on the label, which fills the line: the whole line stays the target
    expect(css).toMatch(new RegExp(`\\.lay-row-body label${tick}, \\.lay-row-body ${tick} > label \\{ padding-block: 6px; \\}`));
    expect(css).toMatch(/\.lay-row-body \.rules-checks > \.staff-check \{ margin-top: 0; \}/);
  });

  it('nothing typed in the field widens the page, a window lower than the list of groups lets it scroll, and a line for a screen reader between two rows takes no border away', () => {
    expect(css).toMatch(/\.lay-found :is\(\.hint, p\) \{[^}]*overflow-wrap: anywhere;/);
    expect(css).toMatch(/@media \(max-height: 440px\) \{ \.lay-group-nav \{ position: static; \} \}/);
    expect(css).toMatch(/\.lay-row ~ \.lay-row, \.lay-found li \+ li \{ border-top:/);
  });

  it('a tool of the permissions grid has room for its name and its select', () => {
    expect(readFileSync('src/client/forms.css', 'utf8')).toMatch(/\.perm-tools \{[^}]*minmax\(190px, 1fr\)/);
  });
});

describe('Connections holds the real controls', () => {
  it('has the schedules, the webhooks, the chat integrations and the linked servers in rows, each the component of its own, and no key that only opens another view', () => {
    expect(['chat', 'webhooks', 'docking', 'schedules'].map((id) => settingById(id as 'chat').group)).toEqual(['connections', 'connections', 'connections', 'connections']);
    for (const block of ['<Row id="schedules"', '<SchedulesBlock />', '<Row id="webhooks"', '<UplinkPanel />', '<Row id="chat"', '<RelayPanel />', '<Row id="docking"', '<DockingPanel ']) expect(source, block).toContain(block);
    expect(source).not.toContain('Open Schedules');
    expect(source).not.toMatch(/onClick=\{showWindow\}/);
  });

  it('says who starts after a restart in the words of its choices, not by the id', () => {
    expect(source).toContain('api.startupSettings().then(startupText)');
    expect(startupText({ policy: 'boss' })).toBe('FLIGHT only');
  });
});
