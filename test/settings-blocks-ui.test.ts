// The blocks of Settings as the body of a row that is already named (docs/shell-spec.md): no second title, never an empty box, one control where one is enough.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AutoUpdateBlock } from '../src/client/AutoUpdateRules.js';
import { VersionCheckBlock } from '../src/client/CheckNow.js';
import { DockingPanel } from '../src/client/DockingPanel.js';
import { FeaturesBlock } from '../src/client/Features.js';
import { PushBlock } from '../src/client/PushBlock.js';
import { RelayPanel } from '../src/client/RelayPanel.js';
import { SemanticBlock } from '../src/client/Semantic.js';
import { AgentsBlock, GetStartedBlock, NotifyBlock, PhoneApprovalsBlock, ReloadBlock, ThemeBlock } from '../src/client/settingsBlocks.js';
import { emptyState, store } from '../src/client/store.js';
import { UplinkPanel } from '../src/client/UplinkPanel.js';
import { FEATURES } from '../src/shared/features.js';

const draw = <P extends object>(block: (props: P) => ReactElement | null, props?: P): string => renderToString(createElement(block as never, props)).replace(/<!-- -->/g, '');
afterEach(() => store.setState(emptyState()));

/** A heading that can be seen: every block here is the body of a row that already has the name. */
const seenTitle = /<h2(?![^>]*class="sr-only")/;

describe('a block of Settings is the body of a row that has the name', () => {
  it('draws no title a person sees a second time', () => {
    for (const block of [VersionCheckBlock, DockingPanel, FeaturesBlock, RelayPanel, SemanticBlock, UplinkPanel]) expect(draw(block), block.name).not.toMatch(seenTitle);
  });

  it('draws nothing while its feature is off, and never a line that sends a person to the Features block', () => {
    store.setState({ ...emptyState(), features: ['semantic-search'] });
    expect(draw(SemanticBlock)).toBe('');
    for (const file of ['Knowledge', 'Semantic', 'RelayPanel', 'UplinkPanel', 'DockingPanel', 'PushBlock', 'settingsBlocks']) expect(readFileSync(`src/client/${file}.tsx`, 'utf8'), file).not.toContain('Features block');
  });
});

describe('the small blocks', () => {
  it('Theme and Get started are one key each', () => {
    expect(draw(ThemeBlock)).toMatch(/^<button[^>]*>Choose a theme<\/button>$/);
    expect(draw(GetStartedBlock, { marks: new Set(['away']), onShowAgain: () => undefined })).toMatch(/^<button[^>]*>Show it again<\/button>$/);
    // nothing was put away: the key says it cannot be pressed
    expect(draw(GetStartedBlock, { marks: new Set<string>(), onShowAgain: () => undefined })).toContain('aria-disabled="true"');
  });

  it('notifications are one switch for this browser, with its name', () => {
    const html = draw(NotifyBlock);
    expect(html.match(/role="switch"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Notifications in this browser"');
    expect(html).not.toContain('<button');
  });

  it('approvals from the phone are one select, with a name of its own', () => {
    const html = draw(PhoneApprovalsBlock);
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Where a request to approve is sent"');
    for (const word of ['Off', 'Telegram buttons', 'Claude app', 'Telegram buttons and Claude app']) expect(html).toContain(`>${word}</option>`);
    // the choice is read with Chat integrations: until the answer is there the select waits
    expect(html).toMatch(/<select[^>]*disabled=""/);
    expect(html).toContain('Reading the choice…');
  });

  it('approvals from the phone can be chosen while Chat integrations is off: the choice is not read (that route answers 404), and can be saved all the same', () => {
    store.setState({ ...emptyState(), features: ['relay'] });
    const html = draw(PhoneApprovalsBlock);
    expect(html).not.toMatch(/<select[^>]*disabled=""/);
    expect(html).toMatch(/<option[^>]*disabled=""[^>]*>Choose<\/option>/);
    expect(html).toContain('Chat integrations is off, so the present choice is not shown here. The Telegram buttons need it on; the Claude app does not.');
    expect(readFileSync('src/client/settingsBlocks.tsx', 'utf8')).toMatch(/if \(!relayOn\) return;\s*let live = true;\s*api\.getRelay\(\)/);
  });

  it('the restart is one key, and the hired agents say so when there are none', () => {
    expect(draw(ReloadBlock)).toMatch(/<button[^>]*>Reload gonogo<\/button>/);
    expect(draw(AgentsBlock)).toContain('Nobody is hired yet.');
  });

  it('push says its state first, then the choice and the key', () => {
    const html = draw(PushBlock);
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('<button'));
    expect(html).toContain('Show who it is from and the first words on the lock screen');
  });

  it('the word beside the tick of push fills the 44 px line: a tap above or below the text counts', () => {
    expect(readFileSync('src/client/settings-blocks.css', 'utf8')).toMatch(/\.set-switch > label \{\s*align-self: stretch;\s*display: flex;\s*align-items: center;\s*\}/);
  });
});

describe('Chat integrations', () => {
  it('offers the four services one at a time, the first of them chosen', () => {
    const html = draw(RelayPanel);
    expect([...html.matchAll(/aria-pressed="(true|false)"[^>]*>(Slack|Telegram|GitHub|Linear)/g)].map((m) => `${m[2]} ${m[1]}`)).toEqual(['Slack true', 'Telegram false', 'GitHub false', 'Linear false']);
  });

  it('keeps the service it opened on, and keeps the four mounted: a target removed does not move the form, a change of service drops no typed text', () => {
    const source = readFileSync('src/client/RelayPanel.tsx', 'utf8');
    const panel = source.slice(source.indexOf('export function RelayPanel('));
    expect(panel).toMatch(/useEffect\(\(\) => \{\s*if \(view !== null \|\| problem !== null\) setPicked\(\(p\) => p \?\? chatConnected\(view, uplinks\)\[0\] \?\? CHAT_SERVICES\[0\]\);\s*\}, \[view, problem\]\);/);
    expect(panel).toContain('SERVICES.map((info) => <Service key={info.kind} hidden={info.kind !== kind} info={info} connected={connected.includes(info.kind)} {...shared} />)');
    expect(panel).not.toContain('key={kind}');
    expect(source).toContain('<div className="set-block" hidden={hidden}>');
    // the block is a flex box: the attribute alone would not hide it
    expect(readFileSync('src/client/settings-blocks.css', 'utf8')).toMatch(/\.set-block\[hidden\] \{\s*display: none;\s*\}/);
  });

  it('names the two halves before the form, and puts the steps first', () => {
    const source = readFileSync('src/client/RelayPanel.tsx', 'utf8');
    const service = source.slice(source.indexOf('function Service('), source.indexOf('export function RelayPanel('));
    expect(service.indexOf('Steps to connect')).toBeLessThan(service.indexOf('Outgoing: gonogo posts to'));
    expect(service.indexOf('Outgoing: gonogo posts to')).toBeLessThan(service.indexOf('<Target '));
    expect(service.indexOf('<Target ')).toBeLessThan(service.indexOf('Incoming: {info.label} sends to gonogo'));
    // the steps name the halves, not a place on the page that moved
    expect(readFileSync('src/client/relay.ts', 'utf8')).not.toMatch(/target above|webhook below|under the steps/);
  });
});

describe('System', () => {
  it('Version and updates is never an empty box: with no answer of the server it still says how to update', () => {
    expect(draw(VersionCheckBlock)).toContain('gonogo update');
    store.setState({ ...emptyState(), rollout: { enabled: false, current: '0.29.0', latest: null, checkedAt: null, newer: false, command: 'brew upgrade gonogo', install: 'brew' } });
    const off = draw(VersionCheckBlock, { children: 'THE SETTING' });
    expect(off).toContain('brew upgrade gonogo');
    expect(off).toContain('the daily check is off');
    // the place for the setting that turns the check on
    expect(off).toContain('THE SETTING');
  });

  it('Update gonogo by itself never opens on an empty box either', () => {
    expect(draw(AutoUpdateBlock)).not.toBe('');
    const source = readFileSync('src/client/AutoUpdateRules.tsx', 'utf8');
    expect(source).toContain('const row = autoUpdateRow(view);');
    expect(source).toMatch(/if \(view === null \|\| !row\.show\) return <p[^>]*>\{row\.why\}<\/p>;/);
  });
});

describe('Linked servers', () => {
  it('has a place for the setting that names this server, under the line that says the name', () => {
    store.setState({ ...emptyState(), docking: { ...emptyState().docking, station: 'lab' } });
    const html = draw(DockingPanel, { serverName: 'THE NAME SETTING' });
    expect(html.indexOf('This server is')).toBeGreaterThan(-1);
    expect(html.indexOf('This server is')).toBeLessThan(html.indexOf('THE NAME SETTING'));
    expect(html.indexOf('THE NAME SETTING')).toBeLessThan(html.indexOf('Make a code'));
  });
});

describe('Features', () => {
  it('heads its list with the names of the groups of Settings, and folds what has no switch', () => {
    const html = draw(FeaturesBlock);
    // a group is headed only when it has a switch (today Spending and limits has none: its two parts cannot be switched off yet)
    expect(html).toContain('<h3 class="label">Connections</h3>');
    for (const old of ['Spend', 'Outside']) expect(html).not.toContain(`<h3 class="label">${old}</h3>`);
    const fixed = FEATURES.filter((f) => f.core !== undefined || !f.wired);
    expect(fixed.length).toBeGreaterThan(0);
    expect(html.match(/role="switch"/g)).toHaveLength(FEATURES.length - fixed.length);
    expect(html).toContain(`${fixed.length} parts have no switch`);
    // plain words first: never "Core:"
    expect(html).not.toContain('Core:');
    expect(html).toContain('Always on: ');
    // the feature has the name of its row
    expect(html).toContain('>Knowledge</label>');
    expect(html).not.toContain('Knowledge anchors');
  });
});
