/** The hire and edit forms each show the worktree box and the tool rules fold exactly once. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { HireForm } from '../src/client/HireForm.js';
import { openEdit, openHire, store } from '../src/client/store.js';
import type { AgentView } from '../src/shared/protocol.js';

const count = (html: string, text: string): number => html.split(text).length - 1;
const agent = { name: 'ana', role: 'r', dir: '/w', mode: 'default', provider: 'claude', boss: false, state: 'idle' } as unknown as AgentView;

/** The page as text parts next to each other: React puts a comment between them. */
const render = (): string => renderToString(createElement(HireForm)).replaceAll('<!-- -->', '');

afterEach(() => store.setState((s) => ({ ...s, form: null, agents: {}, info: null }) as never));

describe('the staffing forms', () => {
  it('hire shows Own git worktree and Tool permissions once', () => {
    openHire();
    const html = renderToString(createElement(HireForm));
    expect(count(html, 'Own git worktree')).toBe(1);
    expect(count(html, 'Tool permissions')).toBe(1);
  });

  it('edit shows them once, not twice', () => {
    store.setState((s) => ({ ...s, agents: { ana: agent } }) as never);
    openEdit('ana');
    const html = renderToString(createElement(HireForm));
    expect(count(html, 'Own git worktree')).toBe(1);
    expect(count(html, 'Tool permissions')).toBe(1);
  });
});

describe('More settings of the staffing forms', () => {
  const more = (html: string): string => /<details class="staff-fold staff-more"[^>]*>/.exec(html)?.[0] ?? '';
  const at = (html: string, text: string): number => html.indexOf(text);

  it('a new console shows engine, name, folder up front, and the optional rest folded', () => {
    openHire();
    const html = renderToString(createElement(HireForm));
    expect(more(html)).not.toBe('');
    expect(more(html)).not.toContain('open');
    expect(at(html, 'Working directory')).toBeLessThan(at(html, 'More settings'));
    expect(at(html, 'More settings')).toBeLessThan(at(html, 'Own git worktree'));
    // no position: the role is not filled in, so it stays up front
    expect(at(html, '>Role<')).toBeLessThan(at(html, 'More settings'));
  });

  it('a seeded position carries its role, which goes under More settings', () => {
    openHire('fao');
    const html = renderToString(createElement(HireForm));
    expect(at(html, '>Role<')).toBeGreaterThan(at(html, 'More settings'));
  });

  it('editing an agent with the defaults keeps the fold closed; one with a model set opens it', () => {
    store.setState((s) => ({ ...s, agents: { ana: agent } }) as never);
    openEdit('ana');
    expect(more(renderToString(createElement(HireForm)))).not.toContain('open');
    store.setState((s) => ({ ...s, agents: { ana: { ...agent, model: 'opus' } } }) as never);
    openEdit('ana');
    expect(more(renderToString(createElement(HireForm)))).toContain('open');
  });
});

describe('the permission modes of the engine', () => {
  const tiles = (html: string): string[] => [...(/<div class="staff-mode-tiles">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(/class="tile-legend">([^<]*)</g)].map((m) => m[1] as string);
  const edit = (over: Partial<AgentView>): string => {
    store.setState((s) => ({ ...s, agents: { ana: { ...agent, ...over } } }) as never);
    openEdit('ana');
    return render();
  };

  it('Claude Code has four; pi has three, no auto, and says gonogo is the one that asks', () => {
    openHire();
    const claude = render();
    expect(tiles(claude)).toEqual(['ASK', 'ACCEPT EDITS', 'AUTO', 'BYPASS']);
    expect(claude).toContain('<code>--permission-mode default</code>');
    const pi = edit({ provider: 'pi', mode: 'acceptEdits' });
    expect(tiles(pi)).toEqual(['ASK', 'ACCEPT EDITS', 'BYPASS']);
    expect(pi).not.toContain('Claude decides');
    expect(pi).toContain('gonogo asks and refuses, through its extension');
    expect(pi).not.toContain('gonogo passes');
  });

  it('codex names its own modes and the flags; an engine without modes has no tiles and says so', () => {
    const codex = edit({ provider: 'codex' });
    expect(tiles(codex)).toEqual(['CODEX DEFAULT', 'WORKSPACE', 'BYPASS']);
    expect(codex).toContain('gonogo passes no flag.');
    const kimi = edit({ provider: 'kimi' });
    expect(tiles(kimi)).toEqual([]);
    expect(kimi).toContain('gonogo sets no permission mode for this engine: its own settings apply.');
    expect(edit({ provider: 'custom', command: 'htop' })).not.toContain('gonogo sets no permission mode');
  });
});

describe('the positions of a new hire', () => {
  it('NO POSITION comes first and is pressed; FLIGHT, which cannot be hired, is not offered', () => {
    openHire();
    const html = render();
    const plain = /<button[^>]*>(?:(?!<\/button>).)*NO POSITION/.exec(html);
    expect(plain?.[0]).toContain('aria-pressed="true"');
    expect(plain?.index).toBeLessThan(html.indexOf('Or start from a template'));
    expect(html.indexOf('Or start from a template')).toBeLessThan(html.indexOf('aria-label="Planner, FAO, Flight activities officer"'));
    expect(count(html, 'class="tile staff-pos"')).toBe(15);
    expect(html).not.toContain('aria-label="Lead,');
    // the job is the word on the tile, the call sign under it
    expect(html).toMatch(/tile-legend">Planner<\/span><\/span><span class="tile-sub staff-pos-sign">FAO</);
    expect(html).not.toMatch(/>OPEN<|[A-D] · /);
  });
});

describe('the engine select', () => {
  const engines = (html: string): string[] => [...(/<select[^>]*staff-engine[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? '').matchAll(/<option value="([^"]*)"/g)].map((m) => m[1] ?? '');

  it('lists what is installed, with a key for the other engines', () => {
    store.setState((s) => ({ ...s, info: { installed: ['claude', 'gemini', 'custom'], cwd: '/w' } }) as never);
    openHire();
    const html = render();
    expect(engines(html)).toEqual(['claude', 'gemini']);
    expect(html).toContain('Other engines…');
  });

  it('keeps the engine of an edited agent when its program is missing', () => {
    store.setState((s) => ({ ...s, info: { installed: ['claude', 'custom'], cwd: '/w' }, agents: { ana: { ...agent, provider: 'codex' } } }) as never);
    openEdit('ana');
    expect(engines(render())).toEqual(['claude', 'codex']);
  });
});

describe('the branch in the worktree hint', () => {
  const hint = (name: string): string => {
    store.setState((s) => ({ ...s, agents: { [name]: { ...agent, name, state: 'stopped' } } }) as never);
    openEdit(name);
    return /id="[^"]*-worktree-hint">([^<]*)</.exec(render())?.[1] ?? '';
  };

  it('shows the name only when it can be used', () => {
    expect(hint('ana')).toContain('on the branch gonogo/ana,');
    expect(hint('My Agent!')).toContain('on the branch gonogo/name,');
  });
});

describe('required fields', () => {
  const tag = (html: string, field: string): string => new RegExp(`<(?:input|textarea)[^>]* id="[^"]*-${field}"[^>]*>`).exec(html)?.[0] ?? '';
  const required = (html: string, field: string): boolean => {
    expect(tag(html, field), field).not.toBe('');
    return / required=""/.test(tag(html, field));
  };

  it('name, role and folder say so to the eye and to a screen reader; the model does not', () => {
    openHire();
    const html = render();
    for (const field of ['name', 'role', 'dir']) expect(required(html, field), field).toBe(true);
    expect(required(html, 'model')).toBe(false);
    expect(count(html, '<span aria-hidden="true"> · required</span>')).toBe(3);
  });

  it('a custom command is required, and the locked name of a running agent is not', () => {
    store.setState((s) => ({ ...s, form: { mode: 'hire', custom: true } }));
    expect(required(render(), 'command')).toBe(true);
    store.setState((s) => ({ ...s, agents: { ana: agent } }) as never);
    openEdit('ana');
    expect(required(render(), 'name')).toBe(false);
  });
});

describe('differsFromDefault and the role', () => {
  it('a seated agent with the text of its position does not differ; one with a rewritten role does', async () => {
    const { differsFromDefault, initialValues } = await import('../src/client/form.js');
    const base = initialValues({ mode: 'hire', position: 'fao' }, null, {}, '/w');
    expect(differsFromDefault(base, 0)).toBe(false);
    expect(differsFromDefault({ ...base, role: `${base.role} Also review.` }, 0)).toBe(true);
    // no position: the role is up front, not in the fold
    expect(differsFromDefault({ ...base, position: '', role: 'mine' }, 0)).toBe(false);
  });
});
