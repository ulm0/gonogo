/** The blocks of the groups Agents and Sandbox of Settings: what each draws as the body of a row that is already named, and the forms that sit in a row itself. */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { providerInfo } from '../src/shared/protocol.js';
import type { EngineModels, Provider } from '../src/shared/protocol.js';
import { EgressSwitch } from '../src/client/EgressRules.js';
import { ModelDefaultsBlock, PermissionModeSelect, SandboxEngineSelect, SandboxTypeSelect } from '../src/client/ModelDefaults.js';
import { MODEL_PROVIDERS, publishEngineModels, publishModelDefaults, resetEngineModels, resetModelDefaults } from '../src/client/models.js';
import { RuntimeSettingsBlock } from '../src/client/RuntimeSettings.js';
import { CoauthorForm, HoldKeys, StartupBlock, SubagentsForm } from '../src/client/StartupRules.js';

const draw = (node: ReturnType<typeof createElement>): string => renderToString(node).replace(/<!-- -->/g, '');
const read = (file: string): string => readFileSync(`src/client/${file}`, 'utf8');
const list = (provider: Provider, source: EngineModels['source'], models: string[] = []): EngineModels => ({ provider, source, models, command: source === 'cli' ? `${provider} models` : null, version: null, at: 0 });
const MINE = ['ModelDefaults.tsx', 'PermissionDefaults.tsx', 'PayloadDefaults.tsx', 'GlobalMcp.tsx', 'SkillsBlock.tsx', 'StartupRules.tsx', 'RoomKeys.tsx', 'AutoReview.tsx', 'ReliefRules.tsx', 'EgressRules.tsx', 'RuntimeSettings.tsx', 'runtimeSettingsModel.ts'];

afterEach(() => {
  resetModelDefaults();
  resetEngineModels();
});

describe('Engine and model', () => {
  const html = (): string => {
    publishModelDefaults({ models: { claude: 'opus' }, mode: 'auto', sandbox: 'gvisor' });
    for (const provider of MODEL_PROVIDERS) publishEngineModels(provider, list(provider, provider === 'claude' ? 'cli' : 'missing', provider === 'claude' ? ['opus', 'sonnet'] : []));
    return draw(createElement(ModelDefaultsBlock));
  };

  it('no longer holds the permission mode and the sandbox type: they are rows of their own', () => {
    expect(html()).not.toMatch(/Permission mode|Sandbox type|Confirm bypass/);
  });

  it('puts what the list of an engine says under the field of that engine, not in the column of the label', () => {
    const field = html().match(/<li class="set-field">[\s\S]*?<\/li>/)?.[0] ?? '';
    expect(field).toMatch(/<label[^>]*>Claude Code<\/label>[\s\S]*<input[\s\S]*class="model-list-status"/);
    expect(field).toContain('2 models from claude models');
  });

  it('says the engines that are not installed here in one short line that opens to their fields, and keeps one with a model set in sight', () => {
    const away = MODEL_PROVIDERS.filter((p) => p !== 'claude');
    const fold = html().match(/<details class="rules-fold"><summary class="hint">Not installed here: ([^<]*)<\/summary>([\s\S]*?)<\/details>/);
    expect(fold?.[1]).toBe(away.map((p) => providerInfo(p).label).join(', '));
    expect(fold?.[1]).toContain('Gemini CLI');
    expect((fold?.[2].match(/<li class="set-field">/g) ?? []).length).toBe(away.length);
    // a model saved for an engine that is not installed is still drawn with the others
    publishModelDefaults({ models: { gemini: 'pro' } });
    expect(draw(createElement(ModelDefaultsBlock)).match(/Not installed here: ([^<]*)</)?.[1]).not.toContain('Gemini CLI');
  });

  it('folds the models by position', () => {
    const fold = html().match(/<details class="rules-fold"><summary class="label">Model by position[\s\S]*?<\/details>/)?.[0] ?? '';
    for (const sign of ['FIDO', 'GUIDO', 'RETRO']) expect(fold).toContain(`>${sign}</label>`);
    expect(html().split('Model by position')[0]).not.toContain('>FIDO</label>');
  });
});

describe('a form that sits in the row itself', () => {
  it('Permission mode and Sandbox type are one select each, named for a screen reader, with no heading and no paragraph', () => {
    publishModelDefaults({ models: {}, mode: 'auto', sandbox: 'gvisor' });
    const mode = draw(createElement(PermissionModeSelect));
    expect(mode).toMatch(/<select[^>]*aria-label="Permission mode"/);
    expect(mode).toMatch(/<option value="auto" selected="">Auto<\/option>/);
    const sandbox = draw(createElement(SandboxTypeSelect));
    expect(sandbox).toMatch(/<select[^>]*aria-label="Sandbox type"/);
    // what is not sure about a type is said in its own line of the select, not in the label
    expect(sandbox).toContain('gVisor (runsc), not verified on gonogo&#x27;s network');
    expect(sandbox).toContain('microVM (Kata), cannot start yet');
    for (const html of [mode, sandbox]) expect(html).not.toMatch(/<h[1-6]|<p[ >]/);
  });

  it('Sandbox engine is one select; Docker Sandboxes say under it that they are not tested, and make the type a microVM that cannot be changed', () => {
    publishModelDefaults({ models: {}, sandboxEngine: 'podman' });
    const podman = draw(createElement(SandboxEngineSelect));
    expect(podman).toMatch(/<select[^>]*aria-label="Sandbox engine"/);
    expect(podman).toMatch(/<option value="podman" selected="">Podman<\/option>/);
    expect(podman).toContain('containerd (nerdctl)');
    expect(podman).not.toMatch(/<p[ >]/);
    publishModelDefaults({ models: {}, sandbox: 'gvisor', sandboxEngine: 'sbx' });
    expect(draw(createElement(SandboxEngineSelect))).toContain('Docker Sandboxes: a microVM per agent; not tested yet.');
    const type = draw(createElement(SandboxTypeSelect));
    expect(type).toMatch(/<select[^>]*disabled=""/);
    expect(type).toMatch(/<option value="microvm" selected="">microVM \(sbx\)<\/option>/);
  });

  it('Hold all agents is its two keys with a gap between them; Subagents, the credit switches and the API key switch draw no heading and no paragraph', () => {
    const hold = draw(createElement(HoldKeys));
    expect(hold).toMatch(/<div class="set-keys"><button[^>]*>ALL STOP<\/button><button[^>]*>ALL RESUME<\/button><\/div>/);
    expect(readFileSync('src/client/settings-form.css', 'utf8')).toMatch(/\.set-keys \{[^}]*gap: 8px;/);
    for (const form of [HoldKeys, SubagentsForm, CoauthorForm, EgressSwitch]) expect(draw(createElement(form)), form.name).not.toMatch(/<h[1-6]|<p[ >]/);
    // the row says how many are held: the count after a press is read out, not drawn a second time; an agent left alone, or an error, is drawn
    expect(read('StartupRules.tsx')).toContain("className={note.seen ? 'hint' : 'sr-only'} role=\"status\"");
    expect(read('StartupRules.tsx')).toMatch(/r\.skipped\.length > 0 \? \{ text: `Left alone: [^`]*`, seen: true \} : \{ text: `\$\{r\.held\.length\} held\.`, seen: false \}/);
    expect(read('StartupRules.tsx')).not.toContain('rules-buttons');
  });

  it('Start again after a restart is a select and two ticks, so it stays a block with a form', () => {
    expect(draw(createElement(StartupBlock))).toContain('Start again after a restart');
    expect(read('StartupRules.tsx')).toMatch(/<label className="label" htmlFor=\{`\$\{id\}-policy`\}>\s*Agents that start\s*<\/label>/);
  });
});

describe('the forms of the blocks', () => {
  it('no block uses the three-column grid of one label, one field and one key: fields are label over field', () => {
    for (const file of MINE) expect(read(file), file).not.toMatch(/rules-model\b|rules-model-list|rules-grid/);
    expect(read('rules.css')).not.toMatch(/\.rules-model\b|\.rules-grid/);
    for (const file of ['RoomKeys.tsx', 'PayloadDefaults.tsx', 'SkillsBlock.tsx', 'ReliefRules.tsx', 'AutoReview.tsx']) {
      expect(read(file), file).toContain('className="set-form');
      expect(read(file), file).toContain('className="set-field"');
    }
  });

  it('Tool permissions: each name is directly beside its own select, in a capped width', () => {
    expect(read('PermissionDefaults.tsx')).toContain('rules-perms');
    const css = read('forms.css');
    expect(css).toMatch(/\.rules-perms \.perm-editor \{[^}]*max-width: 560px;/);
    expect(css).toMatch(/\.rules-perms \.perm-tools li \{\s*justify-content: flex-start;/);
  });

  it('Hire requests: the positions and the engines are ticks in columns, and Autoscale is a fold', () => {
    const source = read('ReliefRules.tsx');
    expect(source.match(/<div className="rules-checks">/g)).toHaveLength(2);
    expect(read('rules.css')).toMatch(/\.rules-checks \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(160px, 1fr\)\);/);
    expect(source).toMatch(/<details className="rules-fold">\s*<summary className="label">Autoscale: /);
    // one width for every field: no number field inside a sentence
    expect(source).not.toMatch(/<label>[^<]*<(Input|NativeSelect)/);
  });

  it('a block opens with at most one short paragraph, and the rest is folded under More', () => {
    for (const file of ['PermissionDefaults.tsx', 'PayloadDefaults.tsx', 'GlobalMcp.tsx', 'SkillsBlock.tsx', 'RoomKeys.tsx', 'AutoReview.tsx']) {
      const lead = read(file).match(/<p className="hint set-text">([\s\S]*?)<\/p>/)?.[1].replace(/<[^>]+>|&apos;/g, "'").trim() ?? '';
      expect(lead.length, file).toBeGreaterThan(20);
      expect(lead.length, `${file}: ${lead}`).toBeLessThanOrEqual(175);
      expect(read(file), file).toContain('<More about="');
    }
  });
});

describe('the words that name a place', () => {
  it('use one name for each place, never an old or a vague one', () => {
    for (const file of MINE) {
      expect(read(file), file).not.toMatch(/\bits Edit form|their Edit form|its Keys fold|TOOLS AND SKILLS|egress switch|Skills block|Features block|in its (own )?form|Tools and skills fold|Global MCP/);
    }
  });

  it('names the form of an agent "the agent\'s Edit form"', () => {
    expect(read('RoomKeys.tsx')).toContain('Keys in the agent&apos;s Edit form');
    expect(read('SkillsBlock.tsx')).toContain('Tools and skills in the agent&apos;s Edit form');
  });
});

describe('the runtime settings of one row', () => {
  it('draws the heading of the row for a screen reader, and no opening paragraph: a row opens on its settings', () => {
    expect(draw(createElement(RuntimeSettingsBlock, { row: 'hops' }))).toMatch(/<h2[^>]*>Message hops<\/h2>/);
    expect(draw(createElement(RuntimeSettingsBlock, { row: 'hops' }))).not.toContain('<p');
    expect(draw(createElement(RuntimeSettingsBlock, { row: 'advanced' }))).toMatch(/<h2[^>]*>Advanced<\/h2><\/section>$/);
    // beside the block of another row (Linked servers, Version and updates) it has no heading of its own: the setting says its name
    expect(draw(createElement(RuntimeSettingsBlock, { row: 'docking' }))).toMatch(/^<section[^>]*aria-label="Server name"[^>]*><\/section>$/);
  });

  it('shows the settings of its row only, through the one function that places them', () => {
    expect(read('RuntimeSettings.tsx')).toContain('row === undefined || runtimeRowOf(r.key) === row');
  });
});
