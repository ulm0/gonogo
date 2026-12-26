/** What a closed row of the settings says now: a value, never "see Edit". The five rows of the account are in account-model.test.ts. */
import { describe, expect, it } from 'vitest';
import { RELIEF_RULES_DEFAULT } from '../src/shared/protocol.js';
import { cutMiddle, hireText, semanticText, skillsText, VALUE_MAX } from '../src/client/settingsRows.js';

describe('the value of a settings row', () => {
  it('counts the skills', () => {
    expect([0, 1, 2].map(skillsText)).toEqual(['no skills', '1 skill', '2 skills']);
  });

  it('says the mode and the model of the search by meaning, or that it is not set up', () => {
    expect(semanticText({ configured: true, mode: 'managed', model: 'bge-m3' })).toBe('managed, bge-m3');
    expect(semanticText({ configured: false, mode: 'managed', model: '' })).toBe('not set up');
  });

  it('says whether FLIGHT may hire by rule', () => {
    expect(hireText(undefined)).toBe('asks you each time');
    expect(hireText(RELIEF_RULES_DEFAULT)).toBe('asks you each time');
    expect(hireText({ ...RELIEF_RULES_DEFAULT, autoApprove: true, maxCrew: 3 })).toBe('by rule, at most 3');
  });

  it('a long value (a path, an image, a command) is cut in the middle, so that the row keeps to two lines and both ends are read', () => {
    expect(cutMiddle('/home/user/gonogo (default)')).toBe('/home/user/gonogo (default)');
    const path = `/Users/director/projects/clients/${'very-long-folder-name/'.repeat(4)}the-repository (default)`;
    const cut = cutMiddle(path);
    expect(cut).toHaveLength(VALUE_MAX);
    expect(cut.startsWith('/Users/director/projects/')).toBe(true);
    expect(cut.endsWith('the-repository (default)')).toBe(true);
    expect(cut).toContain('…');
    // exactly at the limit: nothing is cut
    expect(cutMiddle('x'.repeat(VALUE_MAX))).toBe('x'.repeat(VALUE_MAX));
  });
});
