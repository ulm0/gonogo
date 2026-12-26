/** The words of the runtime settings (src/client/runtimeSettingsModel.ts) and the row of Settings each one is in. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SETTINGS } from '../src/client/settingsIndex.js';
import type { RuntimeSettingKey, RuntimeSettingRow } from '../src/shared/protocol.js';
import { APPLIES_TEXT, canReset, FROM_TEXT, layerValue, refusalText, rowText, RUNTIME_ROWS, RUNTIME_SETTING_IDS, runtimeRowOf, SETTING_TEXT, settingsOfRow, SOURCE_TEXT, startScope, summary, valueText } from '../src/client/runtimeSettingsModel.js';

const row = (patch: Partial<RuntimeSettingRow> = {}): RuntimeSettingRow => ({ key: 'maxHops', env: 'GONOGO_MAX_HOPS', scope: 'both', applies: 'live', sensitive: false, value: null, source: 'default', envValue: null, room: null, global: null, ...patch });

describe('what a setting says', () => {
  it('has a name, a help and a way to type it for each of the eight keys, and a plain warning for the two that decide what runs', () => {
    const keys = ['maxHops', 'maxWorking', 'agentCmd', 'cleanRoomImage', 'scrubEnv', 'logLevel', 'station', 'updateCheck'] as const;
    expect(Object.keys(SETTING_TEXT).sort()).toEqual([...keys].sort());
    for (const k of keys) expect(SETTING_TEXT[k].label.length).toBeGreaterThan(2);
    expect(Object.entries(SETTING_TEXT).filter(([, t]) => t.warning !== undefined).map(([k]) => k).sort()).toEqual(['agentCmd', 'scrubEnv']);
    expect(SETTING_TEXT.agentCmd.warning).toMatch(/runs with the agents/);
    expect(SETTING_TEXT.scrubEnv.warning).toMatch(/left out of the scrub reaches every agent/);
  });

  it('says once the Max Q control is moved the room keeps its own value', () => {
    expect(SETTING_TEXT.maxWorking.help).toMatch(/once it is moved, this room keeps its own value and no longer follows the one for all rooms/);
  });

  it('says where a value comes from and when a change applies', () => {
    expect(SOURCE_TEXT).toEqual({ room: 'this room', global: 'all rooms', env: 'environment', default: 'built-in default' });
    expect(APPLIES_TEXT.live).toBe('applies at once');
    expect(APPLIES_TEXT['next-start']).toMatch(/next start of an agent/);
    expect(APPLIES_TEXT.restart).toMatch(/restart/);
  });

  it('says an empty Max Q is no limit, and nothing set anywhere is "not set" (the chip says built-in default: the two never say the same words)', () => {
    expect(valueText(row({ key: 'maxWorking', value: '' }))).toBe('no limit');
    expect(valueText(row({ key: 'scrubEnv', value: '' }))).toBe('empty');
    expect(valueText(row({ value: null }))).toBe('not set');
    expect(valueText(row({ value: null }))).not.toBe(SOURCE_TEXT.default);
    expect(valueText(row({ value: '12' }))).toBe('12');
  });
});

describe('the editor', () => {
  it('opens on the layer that has a value, this room first; a setting for all rooms only is always that', () => {
    expect(startScope(row({ room: '5', global: '6' }))).toBe('room');
    expect(startScope(row({ room: null, global: '6' }))).toBe('global');
    expect(startScope(row())).toBe('room');
    expect(startScope(row({ key: 'logLevel', scope: 'global' }))).toBe('global');
  });

  it('starts with what the layer holds, and offers Reset only when the layer holds something', () => {
    expect(layerValue(row({ room: '5', global: '6' }), 'room')).toBe('5');
    expect(layerValue(row({ global: '6' }), 'room')).toBe('');
    expect(canReset(row({ room: '5' }), 'room')).toBe(true);
    expect(canReset(row({ room: '5' }), 'global')).toBe(false);
    expect(canReset(row({ room: '' }), 'room')).toBe(true); // an empty Max Q was set on purpose
  });

  it('says a refusal in words: the parser\'s reason as it is, the owner-only 403, the 409 of a room started by hand', () => {
    expect(refusalText({ message: 'max hops: use a whole number from 1 to 100', status: 400 }, 'room')).toBe('max hops: use a whole number from 1 to 100');
    expect(refusalText({ message: 'agentCmd is changed from the Director\'s own login', status: 403 }, 'room')).toBe('Only the owner’s own signed-in session can change this.');
    // any other 403 keeps the server's words: a cancelled password prompt, a terminal told to use the browser
    expect(refusalText({ message: 'confirm with your password', status: 403, stepUp: true }, 'room')).toBe('confirm with your password');
    expect(refusalText({ message: 'do this in the browser', status: 403 }, 'room')).toBe('do this in the browser');
    expect(refusalText({ message: 'this server has no supervisor', status: 409 }, 'global')).toMatch(/started by hand/);
    expect(refusalText({ message: 'conflict', status: 409 }, 'room')).toBe('conflict');
  });
});

describe('the row of Flight Rules', () => {
  it('counts what is changed here', () => {
    expect(summary([row(), row({ source: 'env' })])).toBe('all as the environment has them');
    expect(summary([row({ source: 'room' }), row({ source: 'global' }), row()])).toBe('2 changed here');
  });
});

describe('the rows of Settings that hold the runtime settings', () => {
  it('lists every setting the words know, once', () => {
    expect([...RUNTIME_SETTING_IDS].sort()).toEqual(Object.keys(SETTING_TEXT).sort());
    expect(new Set(RUNTIME_SETTING_IDS).size).toBe(RUNTIME_SETTING_IDS.length);
  });

  it('puts each setting in exactly one row: none is lost and none is shown twice', () => {
    const shown = RUNTIME_ROWS.flatMap((r) => settingsOfRow(r));
    expect([...shown].sort()).toEqual([...RUNTIME_SETTING_IDS].sort());
    expect(new Set(shown).size).toBe(shown.length);
    for (const key of RUNTIME_SETTING_IDS) expect(RUNTIME_ROWS.filter((r) => settingsOfRow(r).includes(key)), key).toEqual([runtimeRowOf(key)]);
  });

  it('the image is in Sandbox image, the hops in Message hops, the limit of agents in Agents at once, the server name in Linked servers, the update check in Version and updates, the rest in Advanced', () => {
    expect(settingsOfRow('sandbox-image')).toEqual(['cleanRoomImage']);
    expect(settingsOfRow('hops')).toEqual(['maxHops']);
    // one home: the stepper of the row is this same setting for this room
    expect(settingsOfRow('maxq')).toEqual(['maxWorking']);
    // under the keys of this room it has a name of its own: the row is called Agents at once already
    const block = readFileSync('src/client/RuntimeSettings.tsx', 'utf8');
    expect(block).toContain("maxq: 'The limit for all rooms'");
    expect(block).toContain("const beside = row === 'docking' || row === 'version' || row === 'maxq';");
    expect(block).toContain('{!named && <span className="rt-name">{title ?? text.label}</span>}');
    expect(settingsOfRow('docking')).toEqual(['station']);
    expect(settingsOfRow('version')).toEqual(['updateCheck']);
    expect([...settingsOfRow('advanced')].sort()).toEqual(['agentCmd', 'logLevel', 'scrubEnv']);
  });

  it('says a setting in plain words first: where the value comes from and its GONOGO_ name are in the fold under it, and no chip stands beside the value', () => {
    const block = readFileSync('src/client/RuntimeSettings.tsx', 'utf8');
    expect(block).not.toContain('Badge');
    expect(block).toMatch(/<More about="where the value comes from">\s*\{FROM_TEXT\[row\.source\]\}[\s\S]*In the environment it is <code>\{row\.env\}<\/code>\.\s*<\/More>/);
    expect(block.match(/row\.env\b/g)).toHaveLength(1);
    expect(FROM_TEXT).toEqual({ room: 'It is set for this room.', global: 'It is set for all rooms.', env: 'It comes from the environment.', default: 'Nothing is set: this is the built-in default.' });
    // a row named after its one setting opens on the field: its key said Change already
    expect(block).toMatch(/\{named \? \([\s\S]{0,260}<Editor key=\{`\$\{row\.room\}\|\$\{row\.global\}`\} row=\{row\} onSaved=\{onSaved\} \/>/);
    for (const text of Object.values(SETTING_TEXT)) expect(text.help).not.toMatch(/GONOGO_/);
  });

  it('each of those rows is a row of the table of Settings, and Settings draws the settings of each once', () => {
    const rules = readFileSync('src/client/Rules.tsx', 'utf8');
    for (const id of RUNTIME_ROWS) {
      expect(SETTINGS.map((s) => s.id), id).toContain(id);
      expect(rules.split(`<RuntimeSettingsBlock row="${id}"`), id).toHaveLength(2);
    }
    expect(rules.match(/<RuntimeSettingsBlock\b/g)).toHaveLength(RUNTIME_ROWS.length);
  });

  it('a setting the words do not know yet (a newer server) goes to Advanced, not to nowhere', () => {
    expect(runtimeRowOf('somethingNew' as RuntimeSettingKey)).toBe('advanced');
  });

  it('a row of one setting says its value, or that it is the built-in default; Advanced counts what is changed among its own', () => {
    const all = [row({ key: 'maxHops', value: '12', source: 'room' }), row({ key: 'cleanRoomImage' }), row({ key: 'agentCmd', source: 'global', value: 'wrap' }), row({ key: 'logLevel' }), row({ key: 'updateCheck', value: 'off', source: 'env' })];
    expect(rowText(all, 'hops')).toBe('12');
    expect(rowText(all, 'sandbox-image')).toBe('built-in default');
    expect(rowText(all, 'version')).toBe('off');
    // the hops are changed here too, but they are not a setting of Advanced
    expect(rowText(all, 'advanced')).toBe('1 changed here');
    expect(rowText([row({ key: 'logLevel' })], 'advanced')).toBe('all as the environment has them');
    // an older server that does not send the setting
    expect(rowText(all, 'docking')).toBe('unknown');
  });
});
