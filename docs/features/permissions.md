# Tool permissions: what an agent may do

<PermissionsMock class="doc-mock" />

Set which tools a Claude Code, pi or opencode agent may use without asking (`allow`), must ask about (`ask`) or never use (`deny`). They are written as Claude Code's own `permissions` rules (`Bash`, `Read`, `Edit`, `Bash(git:*)`, `WebFetch(domain:example.com)`, `Read(./.env)`, `mcp__files__read`). Set them in the fold **Tool permissions** of the hire and edit forms, or for the whole room in [Settings](./flight-rules.md), **Agents**, **Tool permissions**.

- **The form.** A select per common tool (Bash, Read, Write, Edit, Glob, Grep, WebFetch, WebSearch): Default, Allow, Ask, Deny. Below, one rule per line for the rest, e.g. `allow Bash(git:*)`. A bad line is named under the field; the server checks again.
- **Room rules** apply to every Claude Code, pi and opencode agent with none of its own. An agent with its own rules (any list) uses its own `allow` and `ask` and none of the room's, even if it only wrote a `deny`. **The room's `deny` always applies too**; the form shows inherited denies read only. Both apply at the agent's next start (marked as needing a restart).
- **Where**: room rules in `~/.gonogo/permissions.json` (`GET`, `PUT /api/permissions`); an agent's own in its record (`permissions` on hire and edit; `null` returns to the room's).
- **How applied.** For Claude Code (pi and opencode: see [Other engines](#other-engines)), written into `~/.gonogo/agents/<name>/settings.json` (passed with `--settings`) after gonogo's own rules. Your `~/.claude` and the repo's `.claude` are never read or written; Claude Code merges them, so rules there still count.
- **Fixed by gonogo**: `SendMessage` and `ListAgents` stay denied. An agent may read and edit its own `memory.md`; that is an `allow`, so a `deny` or `ask` of `Read`, `Edit` or `Write` takes it away or makes it ask. Scope such rules (`Edit(./src/**)`) if the agent must keep its notes. gonogo's own tools (`mcp__gonogo__...`) are refused in every list (an agent that cannot use them cannot be reached).
- **A rule** is a tool name, optionally a pattern in parentheses, on one line: letters, digits, `_`, `.`, `-`; name at most 100 characters, pattern 200, at most 50 rules per list.

## With the mode

The mode (default, acceptEdits, auto, bypass) is set apart, and [not every engine has all four](./engine-bay.md#permission-modes-of-each-engine). Claude Code checks `deny`, then `ask`, then `allow`; the first list with a match decides: **deny beats ask, ask beats allow**. No match: the mode decides (`default` asks via a permission dialog in the terminal, page or phone; `acceptEdits` accepts file edits too; `auto` and others as the CLI defines). So `allow Bash` in `default` means no more asking; `deny Bash` means never.

## Other engines

Claude Code takes the rules in its settings; pi and opencode through gonogo's tool gate, in the extension and the plugin gonogo starts them with ([Engine](./engine-bay.md), "pi and opencode"): the same rules in the same order. They have three of the modes: Ask, Accept edits and Bypass. A pi agent also has the [safety net](./pi-extras.md): what it blocks stays blocked, whatever a rule, the mode or your GO says. Neither has Auto, because nothing there judges whether a call is safe; an agent given Auto runs in Accept edits. For Gemini CLI, Antigravity, Codex, Qwen Code, Grok, Kimi, Crush, Copilot, Cursor and a custom command the form says "Not supported" and the server refuses `permissions` (400, field `permissions`). Some have an allow flag of their own; none was checked against a real run, so none is mapped.

### How gonogo's gate reads a call (pi and opencode)

- **Command lines.** A line with several commands (`;`, `&&`, `||`, `|`, `&`, a new line, `$( )`, backticks) is judged command by command: one denied and the line is denied, one asked and it asks, and it runs without a question only when every command is allowed. With `allow Bash(git:*)`, `git log | head` asks unless `head` is allowed too. Quoted text, comments and here-documents are not commands. On pi, to allow one exact line, write it as the rule: `allow Bash(cd web && npm test)`. opencode hands over each command on its own and not the line, so there every command needs a rule (`allow Bash(npm test)`).
- **`Bash(git:*)`** is `git` alone or `git ...`, not `gitk`. A `deny` or `ask` rule asks about a command that only starts with the same letters (`deny Bash(rm:*)` and `rmdir x`), in bypass too.
- **In doubt it asks.** A line gonogo cannot read for certain (an open quote, `${x:-a b}`, a `case` inside `$( )`, a comment or here-document after `(( ))` or `[[ ]]`) asks, in bypass too when a `deny` or `ask` rule names a command.
- **Paths.** `~`, `file://`, `.` and `..` are resolved in the call and in the rule, so `src/../../x` is outside the working folder and `deny Read(./.env)` holds for `src/../.env`. A `deny` or `ask` for what is in a folder (`Read(~/.ssh/**)`) also covers a search or listing of the folder itself, and other spellings of a name that pi tries (a no-break space, a curly apostrophe, split accents).

### Limits

The gate reads text. It stops mistakes, not an agent that wants around it: use a [sandbox](./clean-room.md) when a rule must hold.

- A `deny` or `ask` rule sees a command's name as written. `deny Bash(rm:*)` does not see `sudo rm`, `/bin/rm`, `X=1 rm`, `"rm"`, `>f rm`, `$X`, `bash -c "rm x"`, `xargs rm`, or a script that runs `rm`. In a mode that asks, these still ask.
- Where a command writes is not judged: `git log > ~/.bashrc` runs under `allow Bash(git:*)`. `Read` and `Edit` rules do not apply to commands.
- Links are not followed: a link inside the working folder that leads out of it counts as inside.
- A search is judged by the folder it names: `deny Read(./.env)` does not stop a `Grep` of the whole folder, nor `deny Read(~/.ssh/**)` a `Grep` of `~`.
- A line is read as bash reads it. Another shell can read it differently.

## Not verified

- gonogo's gate on command lines, paths and opencode's shell calls was not seen in a live pi or opencode session. Its reading of command lines was compared with real bash on random lines, with stand-in commands.

- No agent was started with a real model to see a call allowed, asked or denied; the settings file is checked and the syntax is Claude Code's documented one.
- Whether `deny` rules hold in `bypassPermissions` mode is unknown. Do not rely on a deny list to confine an agent in bypass; use a [sandbox](./clean-room.md).
