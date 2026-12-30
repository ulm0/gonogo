/** The tool gate (src/server/toolgate.ts): Claude Code's permission mode and rules, decided by gonogo for pi and opencode. */
import { describe, expect, it } from 'vitest';
import { GATE_SOURCE, gateDecision } from '../src/server/toolgate.js';
import type { GateCall, GatePolicy } from '../src/server/toolgate.js';
import { gateDecision as gateBefore } from './fixtures/toolgate-0.31.1.js';

const policy = (over: Partial<GatePolicy> = {}): GatePolicy => ({ mode: 'default', rules: {}, allowed: ['mcp__gonogo__send_message'], cwd: '/work/app', home: '/home/me', ...over });
const p = (pol: GatePolicy, call: Parameters<typeof gateDecision>[1]): string => gateDecision(pol, call).permission;

describe('the modes', () => {
  it('default: reads run, commands, edits, the web and other MCP tools ask, gonogo\'s own run', () => {
    const pol = policy();
    for (const tool of ['Read', 'Glob', 'Grep', 'LS', 'TodoWrite', 'Task']) expect(p(pol, { tool }), tool).toBe('allow');
    expect(p(pol, { tool: 'Bash', command: 'ls' })).toBe('ask');
    expect(p(pol, { tool: 'Edit', path: '/work/app/a.ts' })).toBe('ask');
    expect(p(pol, { tool: 'WebFetch', url: 'https://x.example' })).toBe('ask');
    expect(p(pol, { tool: 'mcp__files__read' })).toBe('ask');
    expect(p(pol, { tool: 'mcp__gonogo__send_message' })).toBe('allow');
    // a feature that is off leaves its tool out of the allowed ones: it asks, as in Claude Code
    expect(p(pol, { tool: 'mcp__gonogo__hire_agent' })).toBe('ask');
  });

  it('acceptEdits and auto accept edits inside the working folder only; bypass runs everything but a deny', () => {
    for (const mode of ['acceptEdits', 'auto'] as const) {
      expect(p(policy({ mode }), { tool: 'Write', path: '/work/app/src/a.ts' }), mode).toBe('allow');
      expect(p(policy({ mode }), { tool: 'Edit', path: 'src/a.ts' }), mode).toBe('allow');
      expect(p(policy({ mode }), { tool: 'Edit', path: '/etc/passwd' }), mode).toBe('ask');
      expect(p(policy({ mode }), { tool: 'Bash', command: 'ls' }), mode).toBe('ask');
    }
    expect(p(policy({ mode: 'bypassPermissions' }), { tool: 'Bash', command: 'rm -rf x' })).toBe('allow');
    expect(p(policy({ mode: 'bypassPermissions', rules: { deny: ['Bash(rm:*)'] } }), { tool: 'Bash', command: 'rm -rf x' })).toBe('deny');
  });
});

describe('the rules', () => {
  it('deny beats ask beats allow, and the first list with a match decides', () => {
    const pol = policy({ rules: { allow: ['Bash'], ask: ['Bash(git push:*)'], deny: ['Bash(git push --force:*)'] } });
    expect(p(pol, { tool: 'Bash', command: 'ls' })).toBe('allow');
    expect(p(pol, { tool: 'Bash', command: 'git push origin main' })).toBe('ask');
    expect(gateDecision(pol, { tool: 'Bash', command: 'git push --force origin' })).toStrictEqual({ permission: 'deny', reason: 'denied by the rule Bash(git push --force:*)' });
  });

  it('a Bash rule is exact, a prefix with :*, or a wildcard', () => {
    const pol = policy({ rules: { allow: ['Bash(npm test)', 'Bash(git:*)', 'Bash(npm run * --silent)'] } });
    expect(p(pol, { tool: 'Bash', command: 'npm test' })).toBe('allow');
    expect(p(pol, { tool: 'Bash', command: 'npm test --watch' })).toBe('ask');
    expect(p(pol, { tool: 'Bash', command: 'git status' })).toBe('allow');
    expect(p(pol, { tool: 'Bash', command: 'npm run build --silent' })).toBe('allow');
  });

  it('path rules: relative to the working folder, //absolute, ~/home, a bare name at any depth; Read covers the reading tools, Edit the editing ones', () => {
    const pol = policy({ rules: { deny: ['Read(./.env)', 'Read(//etc/**)', 'Edit(~/notes/*.md)', 'Read(secret.txt)'], allow: ['Edit(./src/**)'] } });
    expect(p(pol, { tool: 'Read', path: '/work/app/.env' })).toBe('deny');
    expect(p(pol, { tool: 'Grep', path: '/etc/ssh' })).toBe('deny');
    expect(p(pol, { tool: 'Read', path: '/etc/hosts' })).toBe('deny');
    expect(p(pol, { tool: 'Write', path: '/home/me/notes/a.md' })).toBe('deny');
    expect(p(pol, { tool: 'Read', path: '/work/app/deep/down/secret.txt' })).toBe('deny');
    expect(p(pol, { tool: 'Write', path: '/work/app/src/x/y.ts' })).toBe('allow');
    expect(p(pol, { tool: 'Write', path: '/work/app/test/y.ts' })).toBe('ask');
    expect(p(pol, { tool: 'Read', path: '/work/app/README.md' })).toBe('allow');
  });

  it('WebFetch by domain, MCP by server or tool, a plain name matches every call of that tool', () => {
    const pol = policy({ rules: { allow: ['WebFetch(domain:docs.example.com)', 'mcp__files', 'mcp__db__query'], deny: ['WebFetch(domain:*.bad.example)'] } });
    expect(p(pol, { tool: 'WebFetch', url: 'https://docs.example.com/a' })).toBe('allow');
    expect(p(pol, { tool: 'WebFetch', url: 'https://x.bad.example/a' })).toBe('deny');
    expect(p(pol, { tool: 'WebFetch', url: 'https://other.example' })).toBe('ask');
    expect(p(pol, { tool: 'mcp__files__read_file' })).toBe('allow');
    expect(p(pol, { tool: 'mcp__db__query' })).toBe('allow');
    expect(p(pol, { tool: 'mcp__db__drop' })).toBe('ask');
    expect(p(policy({ rules: { deny: ['Task'] } }), { tool: 'Task' })).toBe('deny');
  });
});

describe('the copy that runs in another process', () => {
  it('is self-contained: evaluated alone, it answers as the original', () => {
    const copy = new Function(`${GATE_SOURCE}\nreturn gateDecision;`)() as typeof gateDecision;
    const pol = policy({ rules: { deny: ['Read(./.env)'], allow: ['Bash(git:*)'] } });
    for (const call of [{ tool: 'Read', path: '.env' }, { tool: 'Bash', command: 'git log' }, { tool: 'Bash', command: 'ls' }, { tool: 'Bash', command: 'git log "$(rm x)" <<E\nE' }, { tool: 'Edit', path: 'a' }, { tool: 'Edit', path: 'file:///etc/x' }]) {
      expect(copy(pol, call)).toStrictEqual(gateDecision(pol, call));
    }
  });
});

describe('an edit whose path is not known', () => {
  it('is asked under acceptEdits and auto (opencode\'s patch names its files in its text), and still allowed in bypass', () => {
    for (const mode of ['acceptEdits', 'auto'] as const) expect(gateDecision(policy({ mode }), { tool: 'Edit' }).permission, mode).toBe('ask');
    expect(gateDecision(policy({ mode: 'bypassPermissions' }), { tool: 'Edit' }).permission).toBe('allow');
  });
});

describe('a path is judged where it leads', () => {
  const OUT = ['../x', '~/.bashrc', '/work/app/../../etc/x', 'file:///etc/x', 'file:///work/app/%2e%2e/x', '/work/app/..', '~'];
  it('acceptEdits and auto ask for an edit that leaves the working folder, however it is written', () => {
    for (const mode of ['acceptEdits', 'auto'] as const) {
      for (const path of OUT) expect(p(policy({ mode }), { tool: 'Edit', path }), path).toBe('ask');
      for (const path of ['src/../a.ts', './a.ts', 'file:///work/app/a%20b.ts', '/work/other/../app/a.ts', '..a/b']) expect(p(policy({ mode }), { tool: 'Edit', path }), path).toBe('allow');
    }
  });

  it('the rule is resolved as the path is', () => {
    const pol = policy({ mode: 'bypassPermissions', rules: { deny: ['Read(../secret/**)', 'Read(./.env)', 'Read(~/.ssh/**)', 'Edit(file:///etc/**)'] } });
    for (const path of ['../secret/x', '/work/secret/x', 'src/../../secret/x', 'src/../.env', 'file:///work/app/.env', '~/.ssh/id', '/home/me/.ssh/id', '../../home/me/.ssh/id']) expect(p(pol, { tool: 'Read', path }), path).toBe('deny');
    expect(p(pol, { tool: 'Write', path: '/etc/x' })).toBe('deny');
    expect(p(pol, { tool: 'Read', path: '/work/secrets' })).toBe('allow');
  });

  it('a rule for what is in a folder refuses the folder itself, however it is written', () => {
    const pol = policy({ rules: { deny: ['Read(~/.ssh/**)', 'Read(./keys/*)'], allow: ['Edit(./src/**)'] } });
    for (const tool of ['Grep', 'LS']) {
      for (const path of ['~/.ssh', '~/.ssh/', '/home/me/.ssh', '/home/me/.ssh/', 'keys', './keys/']) expect(p(pol, { tool, path }), path).toBe('deny');
      for (const path of ['~', '~/.sshx', 'keyring', '.']) expect(p(pol, { tool, path }), path).toBe('allow');
    }
  });

  it('a refusing rule sees the spellings pi tries for a name, an allow rule only the written one', () => {
    const pol = policy({ rules: { deny: ['Read(./my dir/**)', "Read(./it's)", 'Read(./caf\u00e9)', 'Read(./e?)'], allow: ['Edit(./my dir/**)'] } });
    for (const path of ['my dir/x', 'my\u00a0dir/x', 'my\u202fdir/x', 'file:///work/app/my%C2%A0dir/x', 'it\u2019s', 'cafe\u0301', 'e\u0301']) expect(p(pol, { tool: 'Read', path }), path).toBe('deny');
    expect(p(pol, { tool: 'Edit', path: 'my\u00a0dir/x' })).toBe('ask');
  });

  it('a file URL rule is decoded as the path is', () => {
    const pol = policy({ mode: 'bypassPermissions', rules: { deny: ['Read(file:///work/my%20app/**)', 'Read(file://localhost/srv/**)', 'Read(file:///a/%zz/**)'] } });
    for (const path of ['file:///work/my%20app/x', '/work/my app/x', 'file://localhost/srv/x', '/srv/x', 'file:///a/%zz/x']) expect(p(pol, { tool: 'Read', path }), path).toBe('deny');
  });

  it('an allow rule does not reach out of its folder, and a file URL that cannot be read does not throw', () => {
    const pol = policy({ rules: { allow: ['Edit(./src/**)'] } });
    expect(p(pol, { tool: 'Edit', path: 'src/../../x' })).toBe('ask');
    expect(p(pol, { tool: 'Edit', path: 'src/a/../b' })).toBe('allow');
    expect(p(pol, { tool: 'Edit', path: 'file:///%zz' })).toBe('ask');
  });
});

describe('a line with several commands', () => {
  const git = policy({ rules: { allow: ['Bash(git:*)'] } });
  const noRm = policy({ mode: 'bypassPermissions', rules: { deny: ['Bash(rm:*)'] } });
  const sh = (pol: GatePolicy, command: string): string => p(pol, { tool: 'Bash', command });

  it('every command is judged: one denied is denied, one that nothing allows is asked', () => {
    for (const line of ['git status && X', 'git status; X', 'git status | X', 'git status & X', 'git status\nX', 'git log $(X)', 'git log "$(X)"', 'git log `X`', 'git log "`X`"', '(X)', '{ X; }', 'if git diff; then X; fi',
      'git log "$(git show "$(X)")"', 'git diff <(X)', 'git a 2>&1; X', 'git a \\\n && X', "git a # don't\nX\n# won't", "git a <<'E'\n it's\nE\nX", 'git a <<E\n$(X)\nE']) {
      const line2 = line.replace('X', () => 'rm -rf x');
      expect(sh(git, line2), line2).toBe('ask');
      expect(sh(noRm, line2), line2).toBe('deny');
    }
    expect(sh(git, 'git add . && git commit -m x | git log')).toBe('allow');
    expect(sh(noRm, 'cd y && ls')).toBe('allow');
  });

  it('a separator that separates nothing does not ask: quotes, comments, redirections, a here-document', () => {
    for (const line of ['git commit -m "a; b && c | d (e)"', "git commit -m 'a; rm b'", 'git commit -m "a\nb"', 'git log 2>&1', 'git log &>/dev/null', 'git log --format=\\;', 'git log # a; b', 'git log \\\n  --oneline', 'git show ${x##*/}',
      'git log -n $((n + 1))', "git commit -m \"$(git stripspace <<'EOF'\nDon't; rm (this)\nEOF\n)\""]) {
      expect(sh(git, line), line).toBe('allow');
      expect(sh(noRm, line), line).toBe('allow');
    }
  });

  it('deny beats an ask in an earlier part, and ask beats an allow', () => {
    const pol = policy({ rules: { allow: ['Bash'], ask: ['Bash(git push:*)'], deny: ['Bash(rm:*)'] } });
    expect(sh(pol, 'git push && rm x')).toBe('deny');
    expect(sh(pol, 'ls && git push')).toBe('ask');
    expect(sh(pol, 'ls && cat x')).toBe('allow');
  });

  it('a line that cannot be read for certain is asked when a rule could be missed', () => {
    for (const line of ['git log "a', 'git log $(git show', 'git log ${x:-a b}', 'git log <<E\nx', 'git log $((1<<E))\ngit show\nE', "git log $'\\''", 'git log "$(case x in a) git show;; esac)"', 'git lo\\\ng',
      // text for bash, and a comment or a here-document to a reader that does not know where it is
      'git log $((git <<E\n)); git show\nE\n))', 'git log $((git # )); git show\n))', 'git log "$((git <<E\n))"; git show\nE\n))"', '(\\\n(git <<E\n)); git show\nE\n))', `git log ${'$('.repeat(60)}git show${')'.repeat(60)}`]) {
      expect(sh(git, line), line).toBe('ask');
      expect(sh(noRm, line), line).toBe('ask');
      // no rule about a command, so there is nothing to miss
      expect(sh(policy({ mode: 'bypassPermissions' }), line), line).toBe('allow');
      expect(sh(policy({ rules: { allow: ['Bash'] } }), line), line).toBe('allow');
    }
  });

  it('a pattern of [[ ]] or @( ) does not hide the command after it', () => {
    for (const line of ['[[ x == @(git # ) ]]; rm b\n)', '[[ x =~ (git # ) ]]; rm b\n)', '[[(x == @(git # )) ]]; rm b\n))', 'shopt -s extglob\necho @(git # ); rm b\n)', 'git a || git $((git # )); rm b\n))']) expect(sh(noRm, line), line).toBe('ask');
    expect(sh(noRm, '[[ x == @(git <<E\n) ]]; rm b\nE\n)')).toBe('deny');
  });

  it('a denied command is seen after every word of the shell that can stand before it, and with any blanks between its words', () => {
    for (const line of ['coproc rm b', 'coproc X { rm b; }', 'coproc X while rm b; do :; done', 'coproc rm {} b', 'function f { rm b; }; f', 'function f if rm b; then :; fi', 'f() { rm b; }', 'time -p rm b', 'time -p -- rm b', '! time rm b', 'for i do rm b; done']) expect(sh(noRm, line), line).toBe('deny');
    const push = policy({ mode: 'bypassPermissions', rules: { deny: ['Bash(git push:*)'] } });
    for (const line of ['git  push', 'git\tpush x', 'ls && git \t push']) expect(sh(push, line), line).toBe('deny');
    // a function may take the name of an allowed command
    expect(sh(git, 'function git { git log; }')).toBe('ask');
    expect(sh(git, 'time -p git log')).toBe('allow');
  });

  it('ordinary lines still run in bypass with a deny rule', () => {
    for (const line of ['npm test\\\n  --run', 'grep x[0-9] a # find', 'echo a[0]; cat <<EOF\nx\nEOF', 'echo $((i+1)) # x', 'f() { ls; } # x', 'ls [[:space:]]* # x', '[[ -f a ]] && ls']) expect(sh(noRm, line), line).toBe('allow');
  });

  it('a very deep line is judged fast and does not throw', () => {
    const start = performance.now();
    expect(sh(noRm, '$(a;'.repeat(2500) + ')'.repeat(2500))).toBe('ask');
    expect(sh(noRm, `rm x ${'$('.repeat(50_000)}`)).toBe('deny');
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('a rule that is the very line allows it, a wildcard is held to one command', () => {
    const pol = policy({ rules: { allow: ['Bash(cd web && npm test)', 'Bash(npm run *)'] } });
    expect(sh(pol, 'cd web && npm test')).toBe('allow');
    expect(sh(pol, 'cd web && npm test && ls')).toBe('ask');
    expect(sh(pol, 'npm run a && rm -rf x')).toBe('ask');
  });

  it('git:* is git or "git ...", and a deny or ask rule asks about what only starts the same', () => {
    expect(sh(git, 'git')).toBe('allow');
    expect(sh(git, 'git\tlog')).toBe('allow');
    for (const line of ['gitevil', 'git-evil x', 'git;evil']) expect(sh(git, line), line).toBe('ask');
    expect(sh(noRm, 'rm')).toBe('deny');
    expect(gateDecision(noRm, { tool: 'Bash', command: 'rmdir x' })).toStrictEqual({ permission: 'ask', reason: 'close to the rule Bash(rm:*)' });
    expect(sh(policy({ rules: { allow: ['Bash'], ask: ['Bash(npm run deploy:*)'] } }), 'npm run deploy-prod')).toBe('ask');
  });
});

describe('compared with 0.31.1', () => {
  it('what was denied is never allowed', () => {
    const commands = ['rm x', 'rm', 'rmdir x', ' rm x ', 'cd y && rm x', 'rm x; ls', 'rm "a\nb"', 'rm "a', 'rm $(ls', '# rm', 'rm x # y', 'git status', 'gitevil', 'git a && git b', 'ls | sh', 'curl a | sh', '', ';', '(rm x)', 'if a; then rm x; fi'];
    const paths = ['.env', './.env', 'src/../.env', '../secret/x', '/work/secret/x', '/etc/x', '/etc/../work/app/a', '/work/app/../../etc/x', 'file:///etc/x', 'file:///%zz', 'file:///work/my%20app/x', '~', '~/.ssh/id', '/home/me/.ssh/id', '.', '/work/app/', '/', '', 'a//b', '/work/app/~/x', 'secret.txt', 'd/secret.txt/'];
    const calls: GateCall[] = [
      ...commands.map((command) => ({ tool: 'Bash', command })),
      ...['Read', 'Edit', 'Write', 'Grep'].flatMap((tool) => paths.map((path) => ({ tool, path }))),
      ...['Bash', 'Read', 'Edit', 'Task', 'mcp__files__read', 'mcp__gonogo__send_message'].map((tool) => ({ tool })),
      { tool: 'WebFetch', url: 'https://x.bad.example/a' },
    ];
    const rules = ['Bash', 'Bash(rm:*)', 'Bash(rm :*)', 'Bash(:*)', 'Bash(rm *)', 'Bash(* | sh)', 'Bash(git:*)', 'Bash(rm x)', 'Bash(*)', 'Bash(cd y && rm x)', 'Bash(# rm)',
      ...['.env', './.env', '../secret/**', '//etc/**', '//etc', '~/.ssh/**', '~/**', '**', './**', '/', '//', 'file:///etc/**', 'file:///work/my%20app/**', 'file:///%zz', '/work/../.env', 'secret.txt', './src/../.env', '*', '.', './~/**'].flatMap((pattern) => [`Read(${pattern})`, `Edit(${pattern})`]),
      'Read', 'Edit', 'Task', 'mcp__files', 'mcp__gonogo__send_message', 'WebFetch(domain:*.bad.example)'];
    let denied = 0;
    for (const mode of ['default', 'acceptEdits', 'auto', 'bypassPermissions'] as const) {
      for (const rule of rules) {
        const pol = policy({ mode, rules: { deny: [rule], allow: ['Bash', 'Edit', 'Read'] } });
        for (const call of calls) {
          if (gateBefore(pol, call).permission !== 'deny') continue;
          denied += 1;
          expect(p(pol, call), JSON.stringify({ mode, rule, call })).not.toBe('allow');
        }
      }
    }
    expect(denied).toBeGreaterThan(500);
  });
});
