/**
 * The tool gate (docs/features/permissions.md, "Other engines"): what Claude Code does with its `--permission-mode` and the `permissions`
 * of its settings, done by gonogo for an engine whose own extension or plugin can stop a tool call (pi, opencode). The launcher writes a
 * policy into the agent's own folder; the extension asks `gateDecision` before every tool call, and the answer is Claude Code's: `allow`
 * runs it, `ask` opens the engine's dialog (the console, the page's GO / NO-GO and the phone answer it), `deny` refuses it with the reason.
 *
 * `gateDecision` runs inside pi and opencode as well as here: it is copied into their extension source with `Function.prototype.toString`,
 * so it uses nothing from outside its own body (no import, no closure, no TypeScript-only syntax at run time).
 *
 * It reads a command line and a path as text, so it is a guard against mistakes and not a wall (docs/features/permissions.md, "Limits").
 * shortcut: a deny or ask rule for a command sees the name as it is written: not `sudo rm`, `/bin/rm`, `X=1 rm`, `"rm"`, `>f rm`, `$X`,
 *   `bash -c "rm"` or a script, use a sandbox when a rule must hold.
 * shortcut: where a redirection writes is not judged (`git log > ~/.bashrc` passes under `allow Bash(git:*)`), read the targets when edits must be
 *   confined for commands too.
 * shortcut: links are not followed and a search is judged by its folder, not by the files in it, pass the real path from the extension when needed.
 * shortcut: the line is read as bash reads it, whatever shell the engine uses, add another reader when an engine starts fish or cmd.
 */
import type { PermissionMode, PermissionRules } from '../shared/protocol.js';

export interface GatePolicy {
  mode: PermissionMode;
  /** The agent's effective rules (its own, else the room's, the room's deny always), with gonogo's own rules added (memory file, subagents). */
  rules: PermissionRules;
  /** gonogo's own tools that run without a question (`mcp__gonogo__send_message`, ...): the ones of features that are on. */
  allowed: string[];
  /** The agent's working folder: a relative path pattern starts there, and acceptEdits accepts edits inside it. */
  cwd: string;
  home: string;
}

/** One tool call, in Claude Code's names: `Bash`, `Read`, `Edit`, `Write`, `Glob`, `Grep`, `LS`, `WebFetch`, `Task`, `mcp__<server>__<tool>`. */
export interface GateCall {
  tool: string;
  command?: string;
  path?: string;
  url?: string;
}

export interface GateAnswer {
  permission: 'allow' | 'ask' | 'deny';
  /** The rule that decided, or the mode. */
  reason: string;
}

export function gateDecision(policy: GatePolicy, call: GateCall): GateAnswer {
  const READS = ['Read', 'Glob', 'Grep', 'LS', 'NotebookRead'];
  const EDITS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
  // meta tools: pi's codemode and tool_search run other tools, and each of those is asked about on its own
  const QUIET = ['TodoWrite', 'TodoRead', 'Task', 'Agent', 'ExitPlanMode', 'Skill', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'codemode', 'tool_search'];
  const escape = (text: string): string => text.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  /** `*` is any text, `**` too across folders, for a command; a path's `*` stays inside one folder. */
  const globRe = (glob: string, path: boolean): RegExp => {
    let out = '';
    for (let i = 0; i < glob.length; i += 1) {
      const c = glob[i] as string;
      if (c === '*') {
        if (glob[i + 1] === '*') {
          i += 1;
          if (path && glob[i + 1] === '/') {
            i += 1;
            out += '(?:.*/)?';
          } else out += '.*';
        } else out += path ? '[^/]*' : '.*';
      } else if (c === '?') out += path ? '[^/]' : '.';
      else out += escape(c);
    }
    return new RegExp(`^${out}$`, 's');
  };
  const join = (dir: string, rest: string): string => `${dir.replace(/\/+$/, '')}/${rest.replace(/^\.?\//, '')}`;
  /** The file a path names: `~`, `file://`, `.` and `..` resolved. */
  const place = (path: string): string => {
    let at = path;
    if (at === '~' || at.startsWith('~/')) at = policy.home + at.slice(1);
    else if (at.startsWith('file://')) {
      try {
        at = decodeURIComponent(new URL(at).pathname);
      } catch {
        // not a file URL an engine can open either: read as it is written
      }
    }
    const parts: string[] = [];
    for (const part of (at.startsWith('/') ? at : `${policy.cwd}/${at}`).split('/')) {
      if (part === '..') parts.pop();
      else if (part !== '' && part !== '.') parts.push(part);
    }
    return `/${parts.join('/')}`;
  };
  /** One spelling for the ones pi tries when no file has the written name: Unicode spaces, composed and decomposed accents, the curly apostrophe. */
  const fold = (path: string): string => path.replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ').replace(/\u2019/g, "'").normalize('NFC');
  /** Claude Code's path rules: `//abs`, `~/home`, `/` and `./` and a bare pattern from the working folder; a pattern with no `/` matches a name at any depth. A rule that refuses (deny, ask) also matches the path as it is written, its other spellings, and the folder itself when it names what is inside (`~/.ssh/**`). */
  const pathMatches = (pattern: string, path: string, refusing: boolean): boolean => {
    let absolute: string;
    if (pattern.startsWith('//')) absolute = pattern.slice(1);
    else if (pattern.startsWith('file://')) {
      try {
        absolute = decodeURIComponent(pattern.replace(/^file:\/\/[^/]*/, ''));
      } catch {
        // as `place` leaves a path it cannot decode
        absolute = join(policy.cwd, pattern);
      }
    }
    else if (pattern.startsWith('~/')) absolute = join(policy.home, pattern.slice(2));
    else if (!pattern.includes('/')) absolute = join(policy.cwd, `**/${pattern}`);
    else absolute = join(policy.cwd, pattern);
    // a folder pattern covers what is inside it
    const covers = (rule: string, target: string): boolean => globRe(rule, true).test(target) || globRe(`${rule.replace(/\/+$/, '')}/**`, true).test(target);
    const rule = place(absolute);
    const target = place(path);
    if (!refusing) return covers(rule, target);
    return covers(rule, `${target}/`) || covers(fold(rule), fold(`${target}/`)) || covers(absolute, path.startsWith('/') ? path : join(policy.cwd, path));
  };
  /**
   * The commands of a line, as bash reads it: split on `; & |`, newlines and parentheses, those in `$( )` and backticks too, and not inside quotes,
   * comments or a here-document. `sure` is false where this reading may differ from the shell's: the caller then asks.
   */
  const commandsOf = (line: string): { parts: string[]; sure: boolean } => {
    const parts: string[] = [];
    let sure = true;
    // inside `(( ))`, `x[ ]`, `[[ ]]` and `@( )`, `<<` and `#` can be arithmetic or a pattern, not a here-document and a comment
    let math = false;
    // how many `$( )` and backticks are open: nobody nests this deep, and each level costs time and stack
    let level = 0;
    const blank = (c: string): boolean => c === ' ' || c === '\t' || c === '\n';
    /** From a `$` or a backtick to after what it opens. */
    const expansion = (text: string, at: number): number => {
      if (level > 50) {
        sure = false;
        return at + 1;
      }
      if (text[at] === '`') {
        let end = at + 1;
        while (end < text.length && text[end] !== '`') end += text[end] === '\\' ? 2 : 1;
        const inner = text.slice(at + 1, end);
        if (end >= text.length || inner.includes('\\')) sure = false;
        commands(inner.replace(/\\([`\\$"])/g, '$1'), 0, false);
        return end + 1;
      }
      const rest = text.slice(at);
      const plain = /^\$\(\(\s*\w+(?:\s*[-+*/%]\s*\w+)*\s*\)\)|^\$\{[^\s'"`\\$(){}<>;&|]*\}|^\$\$/.exec(rest);
      if (plain !== null) return at + plain[0].length;
      if (rest.startsWith('$((')) math = true;
      if (rest.startsWith('$(')) return commands(text, at + 2, true);
      if (rest.startsWith('${') || rest.startsWith('$\\\n')) sure = false;
      return at + 1;
    };
    /** Text where only `$` and backticks count: to after `end` (a double quote), or all of it (a here-document). */
    const quoted = (text: string, from: number, end: string): number => {
      let i = from;
      while (i < text.length) {
        const c = text[i] as string;
        if (c === end) return i + 1;
        if (c === '\\') i += 2;
        else i = c === '$' || c === '`' ? expansion(text, i) : i + 1;
      }
      if (end !== '') sure = false;
      return text.length;
    };
    /** Commands from `from` to the end, or to after the `)` that closes a `$(`. */
    const commands = (text: string, from: number, nested: boolean): number => {
      const mark = parts.length;
      level += 1;
      let heredocs: Array<{ at: number; tabs: boolean; literal: boolean; word: string }> = [];
      let part = '';
      let depth = 0;
      // the last character when it is a plain one: a blank, a separator (as a newline) or an operator; `x` after anything quoted
      let prev = '\n';
      let i = from;
      const cut = (next: number): void => {
        if (part.trim() !== '') parts.push(part.trim());
        part = '';
        prev = '\n';
        i = next;
      };
      while (i < text.length) {
        const c = text[i] as string;
        const next = text[i + 1];
        const start = i;
        if (c === '\\' && next === '\n') {
          // a line that goes on: next to a blank it is only a blank, in the middle of a word or an operator (`(` and `(` too) it joins two halves not seen here
          if ((!blank(prev) || text[i - 1] === '(') && !blank(text[i + 2] ?? '\n')) sure = false;
          i += 2;
          continue;
        }
        if (c === '#' && (blank(prev) || prev === '<' || prev === '>')) {
          if (math || !blank(prev)) sure = false;
          const end = text.indexOf('\n', i);
          i = end === -1 ? text.length : end;
          continue;
        }
        if (c === '\n') {
          cut(i + 1);
          for (const doc of heredocs) {
            if (text.slice(doc.at, start).includes('\n')) sure = false;
            const body = i;
            let end = -1;
            while (end === -1 && i < text.length) {
              const stop = text.indexOf('\n', i);
              const row = text.slice(i, stop === -1 ? text.length : stop).replace(doc.tabs ? /^\t+/ : '', '');
              if (row === doc.word) end = i;
              else if (row.startsWith(doc.word)) sure = false;
              i = stop === -1 ? text.length : stop + 1;
            }
            if (end === -1) sure = false;
            const written = text.slice(body, end === -1 ? text.length : end);
            if (!doc.literal) {
              if (written.includes('\\\n')) sure = false;
              quoted(written, 0, '');
            }
          }
          heredocs = [];
          continue;
        }
        if (c === ')' && nested && depth === 0) {
          cut(i + 1);
          // the `)` of a `case` pattern is not the one that closes the `$(`
          if (heredocs.length > 0 || parts.slice(mark).some((one) => /(?:^|\s)case\s/.test(one))) sure = false;
          level -= 1;
          return i;
        }
        if (c === '(' || c === ')') {
          if (c === '(' && (next === '(' || /[?*+@!]/.test(text[i - 1] ?? ''))) math = true;
          depth += c === '(' ? 1 : -1;
          cut(i + 1);
          continue;
        }
        // `>|`, `2>&1`, `<&3` and `&>` are redirections
        if (c === ';' || (c === '|' && prev !== '>') || (c === '&' && prev !== '>' && prev !== '<' && next !== '>')) {
          cut(i + (c === '&' && next === '&' ? 2 : 1));
          continue;
        }
        if (c === '\\') i += 2;
        else if (c === "'") {
          const end = text.indexOf("'", i + 1);
          if (end === -1) sure = false;
          i = end === -1 ? text.length : end + 1;
        } else if (c === '"') i = quoted(text, i + 1, '"');
        else if (c === '$' && next === "'") {
          i += 2;
          while (i < text.length && text[i] !== "'") {
            // bash goes on after `\'`, a plain sh does not
            if (text[i] === '\\' && text[i + 1] === "'") sure = false;
            i += text[i] === '\\' ? 2 : 1;
          }
          if (i >= text.length) sure = false;
          i += 1;
        } else if (c === '$' || c === '`') i = expansion(text, i);
        else if (text.startsWith('<<<', i)) i += 3;
        else if (text.startsWith('<<', i)) {
          const doc = /^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n\\$`]+)"|(\\?)([\w.-]+))(?=[\s;&|<>)]|$)/.exec(text.slice(i));
          if (doc === null || math) sure = false;
          else heredocs.push({ at: i, tabs: doc[1] === '-', literal: doc[5] === undefined || doc[4] !== '', word: (doc[2] ?? doc[3] ?? doc[5]) as string });
          i += doc === null ? 2 : doc[0].length;
        } else {
          // `x[0-9]` closes at once and holds nothing to misread
          if (c === '[' && (/[\w$]/.test(text[i - 1] ?? '') ? !/^\[[\w*@.,:^+-]*\]/.test(text.slice(i)) : /^\[\[[\s(]/.test(text.slice(i)))) math = true;
          i += 1;
        }
        prev = i === start + 1 && c !== '$' ? c : 'x';
        part += text.slice(start, i);
      }
      cut(text.length);
      if (nested || heredocs.length > 0) sure = false;
      level -= 1;
      return text.length;
    };
    commands(line, 0, false);
    return { parts, sure };
  };
  const mcpParts = (name: string): [string, string] | null => {
    const m = /^mcp__([^_]+(?:_[^_]+)*?)__(.+)$/.exec(name);
    return m === null ? null : [m[1] as string, m[2] as string];
  };
  /** `command` is the line of a Bash call, or one part of it. `refusing`: the rule is a deny or an ask. */
  const matches = (rule: string, refusing: boolean, command: string | undefined): boolean => {
    const open = rule.indexOf('(');
    const name = open === -1 ? rule : rule.slice(0, open);
    const pattern = open === -1 ? null : rule.slice(open + 1, rule.length - 1);
    if (name.startsWith('mcp__')) {
      if (pattern !== null || !call.tool.startsWith('mcp__')) return false;
      if (name === call.tool) return true;
      const ours = mcpParts(call.tool);
      const server = name.replace(/__\*$/, '').replace(/^mcp__/, '');
      return ours !== null && !server.includes('__') && ours[0] === server;
    }
    const family = READS.includes(name) ? READS : EDITS.includes(name) ? EDITS : [name];
    if (pattern === null) return name === call.tool;
    if (!family.includes(call.tool)) return false;
    if (name === 'Bash') {
      if (command === undefined) return false;
      // `git:*` is Claude Code's prefix rule: `git` alone or `git ...`, not `gitk`
      if (pattern.endsWith(':*')) {
        const prefix = pattern.slice(0, -2).trimEnd();
        return prefix === '' || (command.startsWith(prefix) && /^(?:$|[ \t\n])/.test(command.slice(prefix.length)));
      }
      return pattern.includes('*') ? globRe(pattern, false).test(command) : command === pattern;
    }
    if (name === 'WebFetch') {
      if (call.url === undefined || !pattern.startsWith('domain:')) return false;
      try {
        const host = new URL(call.url).hostname;
        const want = pattern.slice('domain:'.length);
        return want.startsWith('*.') ? host.endsWith(want.slice(1)) : host === want;
      } catch {
        return false;
      }
    }
    if (call.path === undefined) return false;
    return pathMatches(pattern, call.path, refusing);
  };
  const deny = policy.rules.deny ?? [];
  const ask = policy.rules.ask ?? [];
  const allow = policy.rules.allow ?? [];
  const line = call.tool === 'Bash' ? call.command?.trim() : undefined;
  const { parts, sure } = line === undefined ? { parts: [], sure: true } : commandsOf(line);
  // `then rm x`, `{ rm x`, `function f { rm x`: the command after the shell's own words
  const bare = (part: string): string =>
    part.replace(/^(?:(?:if|then|elif|else|while|until|do|time(?:[ \t]+(?:-p|--))*|!|\{|function[ \t]+\S+|(?:for|select)[ \t]+\w+|coproc(?:[ \t]+\w+(?=[ \t]+(?:\{|if|while|until|for|select)[ \t\n]))?)[ \t\n]+)+/, '');
  // a refusing rule is compared with the whole line and with every command in it
  // `git  push` is `git push`
  const every = [line, ...parts, ...parts.map(bare)].flatMap((command) => [command, command?.replace(/[ \t]+/g, ' ')]);
  const first = (list: readonly string[]): string | undefined => list.find((rule) => every.some((command) => matches(rule, true, command)));
  const denied = first(deny);
  if (denied !== undefined) return { permission: 'deny', reason: `denied by the rule ${denied}` };
  const asked = first(ask);
  if (asked !== undefined) return { permission: 'ask', reason: `the rule ${asked} asks` };
  if (line !== undefined) {
    // `deny Bash(npm run deploy:*)` does not cover `npm run deploy-prod`, but it is too close to run it without a question
    const near = [...deny, ...ask].find((rule) => rule.startsWith('Bash(') && rule.endsWith(':*)') && every.some((command) => command?.startsWith(rule.slice('Bash('.length, -':*)'.length))));
    if (near !== undefined) return { permission: 'ask', reason: `close to the rule ${near}` };
    if (!sure && [...deny, ...ask].some((rule) => rule.startsWith('Bash('))) return { permission: 'ask', reason: 'a command line gonogo cannot read for certain' };
  }
  if (policy.allowed.includes(call.tool)) return { permission: 'allow', reason: 'a gonogo tool' };
  // a line is allowed by a rule for every command, by a rule that is this very line, or when every command in it is allowed
  const allows = (command: string | undefined): string | undefined => allow.find((rule) => matches(rule, false, command));
  const whole = line === undefined ? allows(undefined) : allow.find((rule) => ['Bash', 'Bash(*)', 'Bash(:*)', `Bash(${line})`].includes(rule));
  // a function can take the name of an allowed command, so its definition is not allowed by what is in it
  const each = parts.map((part) => allows(part) ?? (/(?:^|[ \t\n])function[ \t]/.test(part) ? undefined : allows(bare(part))));
  const allowed = whole ?? (sure && !each.includes(undefined) ? each[0] : undefined);
  if (allowed !== undefined) return { permission: 'allow', reason: `allowed by the rule ${allowed}` };
  if (policy.mode === 'bypassPermissions') return { permission: 'allow', reason: 'bypass mode' };
  if (READS.includes(call.tool) || QUIET.includes(call.tool)) return { permission: 'allow', reason: 'reading' };
  if (EDITS.includes(call.tool) && (policy.mode === 'acceptEdits' || policy.mode === 'auto')) {
    // an edit whose path is not known (opencode's patch names its files in the patch text) is not known to be inside: it is asked
    const inside = call.path !== undefined && pathMatches('**', call.path, false);
    if (inside) return { permission: 'allow', reason: `${policy.mode} accepts edits in the working folder` };
  }
  return { permission: 'ask', reason: `${policy.mode} mode asks` };
}

/**
 * `const gateDecision = ...` for an extension that runs it in another process. A build that keeps function names wraps inner functions in
 * `__name(...)`: the wrapper gives the copy its own, so it needs nothing from the module it came from.
 */
export const GATE_SOURCE = `const gateDecision = ((__name) => (${gateDecision.toString()}))((f) => f);`;
