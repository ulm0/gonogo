/** The words of the Project folder row of Flight Rules (src/client/projectFolderModel.ts) and its place in the Room group. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bossNeedsRestart, rowText, sourceText } from '../src/client/projectFolderModel.js';
import { SETTINGS } from '../src/client/settingsIndex.js';

describe('the project folder row', () => {
  it('says where the folder comes from, and marks the default in the line of the row', () => {
    expect(sourceText('default')).toBe('default: the folder gonogo started in');
    expect(sourceText('set')).toBe('set');
    expect(rowText({ dir: '/work/gonogo', source: 'default' })).toBe('/work/gonogo (default)');
    expect(rowText({ dir: '/home/me/project', source: 'set' })).toBe('/home/me/project');
  });

  it('offers to restart the boss only when it runs in another folder than the one in force', () => {
    expect(bossNeedsRestart({ dir: '/a', boss: { name: 'flight', dir: '/b' } })).toBe(true);
    expect(bossNeedsRestart({ dir: '/a', boss: { name: 'flight', dir: '/a' } })).toBe(false);
    expect(bossNeedsRestart({ dir: '/a', boss: null })).toBe(false);
  });

  it('is the first row of the Room group, and Reset only comes when a folder is set', () => {
    const rules = readFileSync('src/client/Rules.tsx', 'utf8');
    // the first row of the group Room (the table), and the line of the row is asked for again after a change made in the block
    expect(SETTINGS[0]).toMatchObject({ id: 'project-folder', group: 'room', name: 'Project folder' });
    expect(rules).toContain('<Row id="project-folder" now={folder} onClose={askFolder}><ProjectFolderBlock onChanged={askFolder} /></Row>');
    expect(rules).toContain('const [folder, askFolder] = useValue(() => api.projectFolder().then(folderRowText));');
    const block = readFileSync('src/client/ProjectFolder.tsx', 'utf8');
    expect(block).toMatch(/!oneKey && view\.source === 'set' && \(\s*<Button[^>]*onClick=\{\(\) => send\(null\)\}/);
    // the keys have names of their own (the Tab name block above has a Set too)
    expect(block).toContain("aria-label={oneKey ? undefined : 'Set the project folder'}");
    expect(block).toContain('aria-label="Reset the project folder"');
    expect(block).toContain('Restart FLIGHT now');
    expect(block).toContain('onChanged?.(next);');
    // the server's warning about the folder (gonogo's own, or a broad one) is shown in the warning tone, next to the value, and never blocks the Set key
    expect(block).toMatch(/view\.warning === 'string' && view\.warning !== ''/);
    expect(block).toMatch(/className="flood pf-warning" data-tone="amber" role="note"/);
  });
});

describe('the warning before the save', () => {
  it('asks the server a moment after the last key while a folder is typed, and shows its reason (red) or its warning (amber) under the field', () => {
    const block = readFileSync('src/client/ProjectFolder.tsx', 'utf8');
    expect(block).toContain('api.checkProjectFolder(text.trim())');
    expect(block).toContain('}, 400);');
    // one sentence, also when the save was refused with the same one
    expect(block).toContain('const wrong = error ?? (check?.ok === false ? (check.reason ?? null) : null);');
    const form = block.slice(block.indexOf('className="pf-editor"'), block.indexOf('</form>'));
    expect(form.match(/className="error"/g)).toHaveLength(1);
    expect(form).toMatch(/\{wrong !== null && \(\s*<p className="error" id=\{`\$\{id\}-wrong`\} role="alert">/);
    expect(block).toMatch(/check\.ok && typeof check\.warning === 'string'[\s\S]*className="flood pf-warning"/);
  });

  it('a server without the check (404) says nothing and the warning comes after the save', () => {
    const api = readFileSync('src/client/api.ts', 'utf8');
    expect(api).toMatch(/\.status === 404\) return null;/);
  });
});
