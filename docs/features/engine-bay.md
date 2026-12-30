# Engine: which AI program an agent runs

<EngineBayMock class="doc-mock" />

An **engine** (this page was called Engine Bay before 0.29) is the command line program (CLI) an agent runs. The list **Engine** of the hire form shows the CLIs that are on gonogo's `PATH`; **Other engines…** shows all of them and marks the others `not installed`. Sign in to each CLI yourself. To move an agent to another engine later, see [Engine switch](./engine-switch.md). Design and limits: [`docs/engine-bay-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/engine-bay-spec.md).

| Engine | Program | State from | Messages and votes | Role | Permission modes | Tested |
|---|---|---|---|---|---|---|
| Claude Code | `claude` | hooks, title, screen | yes | system prompt | yes | <Badge type="tip" text="tested" /> real runs; the whole room runs on Claude Code (2.1.325) |
| Gemini CLI (legacy) | `gemini` | hooks | yes | first prompt | Ask, Accept edits (`auto_edit`), Bypass (`yolo`) | <Badge type="info" text="not run" /> `gemini --help` and source (0.59.0); not run with a model |
| Antigravity CLI | `agy` | output | no | first prompt | agy default (no flag), Accept edits, Auto, Bypass | <Badge type="info" text="not run" /> `agy --help` (1.5.11); not run signed in |
| Codex | `codex` | output | yes | first prompt | Codex default (no flag), Workspace, Bypass | <Badge type="info" text="not run" /> vendor docs only |
| opencode | `opencode` | hooks (gonogo's plugin) | yes | instructions file | Ask, Accept edits, Bypass (gonogo's tool gate) | <Badge type="info" text="partly" /> opencode 2.4.1, real room, 2026-11-24 (gonogo 0.19.0): see below |
| Kimi CLI | `kimi` | output | yes | no | no | <Badge type="info" text="not run" /> vendor docs only |
| Copilot CLI | `copilot` | output | yes | no | no | <Badge type="info" text="not run" /> vendor docs only |
| pi | `pi` | hooks (gonogo's extension) | yes | system prompt | yes (gonogo's tool gate) | <Badge type="info" text="partly" /> pi 1.6.0, real room, 2026-11-24 (gonogo 0.19.0): see below |
| Qwen Code, Grok CLI, Crush, Cursor Agent | `qwen`, `grok`, `crush`, `cursor-agent` | output | no | no | no | <Badge type="info" text="not run" /> vendor docs only |

**Tested:** <Badge type="tip" text="tested" /> in a real room and works; <Badge type="info" text="partly" /> (what is said); <Badge type="info" text="not run" /> with a model (its `--help` or the vendor docs only). Nothing is marked <Badge type="tip" text="tested" /> without a run in the room that builds gonogo.

- <Badge type="info" text="partly" /> **pi 1.6.0 and opencode 2.4.1** ran as agents on 2026-11-24 (gonogo 0.19.0; pi on `claude-opus-5-5`, opencode on `big-pickle`). **Worked:** the gonogo tools, messages (read within the turn), editing the memory file, a poll vote counted, an engine switch that kept the context (Claude Code to pi; opencode to pi and back), opencode's own subagent (`task` tool) returning output, text from the Brief box reaching pi, and a model change made inside opencode's own UI to `anthropic/claude-opus-5-5` (not a hire with a model: see the bug below, fixed in 0.20.0). **Not seen:** messages handed over at the end of a turn (the pointer), the GO / NO-GO permission gate (the room allows Bash), sandbox, pi's plan quota, Remote Control. **Bug fixed in 0.20.0:** opencode 2.4.1 has no `--model` flag, so on 0.19.0 an opencode agent hired *with a model* exited at start; 0.20.0 writes the model into the agent's opencode config instead (run for real with `opencode/beam-free` and effort `high`; an `anthropic/...` model needs a key or a sandbox with the [API key kept out](./egress.md), see [What was not verified](../reference/not-verified.md)).
- Cost by engine, provider and model: <Badge type="tip" text="tested" /> for opencode (a real run), <Badge type="info" text="tests only" /> for pi and Claude Code.

<AgyMock class="doc-mock" />

- **State from hooks:** as for Claude Code. Gemini hooks are `node -e` scripts that post to gonogo with the agent's token file. Messages arrive at the end of a turn. A tool confirmation shows as needs you with GO and NO-GO (Enter and Escape; NO-GO sets idle). Not checked with a signed-in Gemini. Escape or Ctrl-C typed in its terminal leaves `working` or `needs you` until the next prompt.
- **State from output:** `working` while it prints, `idle` after 2 seconds of quiet. It does not count in "Agents at once", and [Auto-stop](./redline.md) never stops it.
- **The answer on the page:** the room shows what an agent answered when its engine reports it through hooks: Claude Code, pi and Gemini CLI. For opencode and the engines whose state comes from output, the room says "This engine does not report its answer here. Read it in the terminal."
- **Messages:** only engines with the gonogo tools. Without hooks the pointer is typed when the agent is quiet and counts as delivered at once. Others get no polls; a message to one comes back undelivered with `<name> runs <engine> without the gonogo tools and cannot receive messages`.
- **Config files** live under `agents/<name>/`, never in your project or the CLI's home; your own CLI settings still apply. Gemini: `gemini-settings.json` via `GEMINI_CLI_SYSTEM_SETTINGS_PATH`. Codex: `-c mcp_servers.gonogo.*`. opencode: `OPENCODE_CONFIG=agents/<name>/opencode.json`. Kimi: `--mcp-config-file agents/<name>/kimi-mcp.json`. Copilot: `--additional-mcp-config @agents/<name>/copilot-mcp.json`. pi: `--extension agents/<name>/gonogo-pi.ts`, which reads `gonogo-pi.json` and registers the gonogo server, those of [Tools and skills](./payload.md) and the [global MCP servers](./global-mcp.md) for that session only.
- **Sessions:** Claude Code, pi and opencode resume their session at a restart; the other engines start a new one every time, and the role prompt costs a model turn.

## Permission modes of each engine

The hire form shows only the modes the chosen engine has, and under them who enforces the mode and the flags gonogo passes. **Only Claude Code and Antigravity have Auto.** Auto asked for on another engine with modes (as the room default, in a hire request, over the API, or saved by an older gonogo) runs as **Accept edits**.

| Engine | `default` | `acceptEdits` | `auto` | `bypassPermissions` | Who enforces it |
|---|---|---|---|---|---|
| Claude Code | Ask | Accept edits, also `mkdir`, `mv`, `cp` and the like in its folder | Auto: Claude judges each call | Bypass | Claude Code, `--permission-mode` |
| pi | Ask: reads any file without asking, `.env` files too; asks before commands, edits, the web and other tools | Accept edits: edits in its working folder run, every command asks | no | Bypass: all runs unless a deny or ask rule matches or the [safety net](./pi-extras.md) blocks it | gonogo, through its extension: pi has no permission modes |
| opencode | as pi, but it also asks about other folders | as pi, but it also asks about other folders | no | as pi, but it still asks about folders outside its own, language server calls and a call it keeps repeating | gonogo, through its plugin |
| Gemini CLI | Ask, `--approval-mode default` | Accept edits, `auto_edit` | no | Bypass, `yolo` | Gemini CLI |
| Codex | **Codex default**: your own codex settings, no flag | **Workspace**: edits and commands run in its sandbox, and it asks you to leave it (`--sandbox workspace-write --ask-for-approval on-request -c approvals_reviewer="user"`) | no | Bypass, `--dangerously-bypass-approvals-and-sandbox` | Codex |
| Antigravity | **agy default**: the mode saved in agy, else its Auto where that is available; no flag | Accept edits, `--mode accept-edits` | Auto, `--mode auto` | Bypass, `--dangerously-skip-permissions` | agy; a `toolPermission` in its own settings can change it |
| the others | gonogo sets no permission mode: the engine's own settings apply | | | | the engine |

What the modes of Gemini CLI, Codex and Antigravity do comes from their help and documents: <Badge type="info" text="not run" /> signed in.

## pi and opencode: everything Claude Code has

pi (1.6) and opencode (2.4, the package `@opencode/cli`; 1.x is not supported) work like Claude Code. **Marks in the table:** <Badge type="tip" text="tested" /> in a real room (2026-11-24, gonogo 0.19.0), <Badge type="info" text="tests only" /> (tests or the stand-in agent), <Badge type="info" text="not run" />. Each starts with a piece of gonogo of its own, written into `agents/<name>/` at every start (never into your project, `~/.pi` or `~/.config/opencode`): pi an **extension** (`--extension gonogo-pi.ts`, settings in `gonogo-pi.json`), opencode a **plugin** (a folder `gonogo-opencode/`) named in the config gonogo passes with `OPENCODE_CONFIG` (`opencode.json`, `gonogo-opencode.json`); it runs `opencode --standalone`, with its database and sessions in `agents/<name>/opencode-data`.

| Feature | Claude Code | pi | opencode |
|---|---|---|---|
| Messages, votes, Telegram, the gonogo tools | MCP | MCP (registered by the extension) <Badge type="tip" text="tested" /> tools, messages, vote; <Badge type="info" text="not run" /> Telegram | MCP (in its config) <Badge type="tip" text="tested" /> tools, messages, vote; <Badge type="info" text="not run" /> Telegram |
| State, "Agents at once", Auto-stop, Hold, Tool calls | hooks | the extension posts the same hooks, and a call that never ran (no such tool, wrong arguments, blocked by another extension) as a failed one <Badge type="info" text="tests only" /> | the plugin posts the same hooks <Badge type="info" text="tests only" /> |
| Messages at the end of a turn | Stop block | a Stop block continues the run <Badge type="info" text="not run" /> pointer not seen | a Stop block is sent as the next prompt <Badge type="info" text="not run" /> pointer not seen |
| Permission modes and tool rules | its settings | gonogo's tool gate in the extension; pi's own confirmation for "ask" <Badge type="info" text="tests only" /> | gonogo's tool gate answers opencode's own questions ("ask" stays for you) <Badge type="info" text="tests only" /> |
| GO / NO-GO from the page and the phone | Enter / Escape | the [direct line](./pi-extras.md#gonogo-inside-pi), with a reason for a NO-GO; Enter / Escape when it is down <Badge type="info" text="tests only" /> (<Badge type="info" text="not run" /> in a real room) | Enter (allow once) / Escape (reject) <Badge type="info" text="tests only" /> (<Badge type="info" text="not run" /> in a real room) |
| MCP servers of Tools and skills, global servers | mcp.json | registered by the extension <Badge type="info" text="tests only" /> | its config <Badge type="info" text="tests only" /> |
| Skills | `--plugin-dir` | `--skill` <Badge type="info" text="tests only" /> | `skills.paths` <Badge type="info" text="tests only" /> |
| Session resumed at a restart | `--resume` | `--session-id` (in `agents/<name>/pi-sessions`) <Badge type="info" text="tests only" /> | `--session` (the id its plugin reported) <Badge type="info" text="tests only" /> |
| Effort | `--effort` | `--thinking` <Badge type="info" text="not run" /> | the variant of its agents <Badge type="info" text="tests only" /> |
| Model by engine and by position | yes | yes <Badge type="info" text="tests only" /> | yes: the model goes into the agent's opencode config as `provider/model`, effort as its variant (0.20.0; on 0.19.0 a hire with a model exited, as 2.4.1 has no `--model`) <Badge type="tip" text="tested" /> with `opencode/beam-free`; <Badge type="tip" text="tested" /> changing the model inside opencode's own UI to `anthropic/claude-opus-5-5`; by position <Badge type="info" text="tests only" /> |
| Subagents shown, counted, limited or off | yes | pi has no subagents | its `task` tool <Badge type="tip" text="tested" /> returns output; <Badge type="info" text="tests only" /> shown, counted, limited, off |
| Budget, cost | from its transcripts | each reply's usage, sent with the hooks <Badge type="info" text="tests only" /> | each reply's usage, sent with the hooks <Badge type="tip" text="tested" /> cost by provider and model |
| Plan quota | status line | Anthropic's subscription headers (not checked against a subscription) <Badge type="info" text="not run" /> | not available (the plugin does not see responses) |
| Sandbox, API key kept out | yes | yes (`models.json` in the container's home points at the proxy) <Badge type="info" text="not run" /> | yes (its Anthropic provider points at the proxy) <Badge type="info" text="not run" /> |
| Not signed in | read from its screen | the extension sees no usable model and asks you <Badge type="info" text="not run" /> | free models need no login <Badge type="info" text="not run" /> |
| Engine switch handoff | read and written | read and written <Badge type="tip" text="tested" /> Claude Code to pi | read (`opencode export`) and written <Badge type="tip" text="tested" /> opencode to pi and back |
| Remote Control | yes <Badge type="info" text="not run" /> not run | no: a Claude app feature | no: a Claude app feature |

- **The tool gate** (`src/server/toolgate.ts`) is Claude Code's rule: deny, then ask, then allow, then the mode (`default` asks for commands, edits, the web and other MCP tools; `acceptEdits` accepts edits inside the working folder; bypass runs everything a deny or ask rule does not stop). It has no Auto: nothing in it judges whether a call is safe. Rules use Claude Code's syntax (`Bash(git:*)`, `Read(./.env)`, `WebFetch(domain:x)`, `mcp__server__tool`). Every command of a line is judged, paths are resolved first, and in doubt it asks; it does not see through `sudo`, scripts, redirections or links ([how it reads a call, and its limits](./permissions.md#how-gonogo-s-gate-reads-a-call-pi-and-opencode)). gonogo's own tools are allowed, except those of a feature that is off.
- **opencode** asks about every tool (`"permission": { "*": "ask" }`) so that the gate answers each call whatever your own opencode config allows; a project's `opencode.json` can still change that. A `session.permissions: "autoaccept"` in your own `cli.json` is off for agents, or opencode would answer the gate's questions itself.
- **pi** also gets [cc-safety-net](./pi-extras.md), which blocks commands that destroy work, in every mode, and a [todo list and `/context`](./pi-extras.md#the-todo-list-and-context). With a model that starts with `claude-code/` it runs on [your Claude subscription](./pi-extras.md#your-claude-subscription). It does not load [the extensions of your own `~/.pi`](./pi-extras.md#your-own-extensions) until you switch them on for the room.
- **pi** in seed mode starts with `--approve` (it trusts the project's own pi files, as Claude Code's folder trust is recorded). That decides which files of the project pi loads; the project's extensions stay out all the same, unless your own extensions are switched on. It is not a permission mode and approves no tool call.

## Chips and defaults

Each agent shows chips for **engine**, **model it starts with** and **effort**: the panel of the agent (under its name on a phone), the row **Hired agents** of Settings, and the terminal client's room list. The model chip says where it comes from when it is not the agent's own (`sonnet · room default`, `opus · position default`, `effort high · room default`). With no model set there is no chip (gonogo never guesses the CLI's default). A `/model` typed in the terminal is not shown or kept.

**Effort** is Claude Code's `--effort` (`low`, `medium`, `high`, `xhigh`, `max`, as `claude --help` lists them). Set the field **Effort** of the hire or edit form; empty uses the room's default effort, then the CLI's own. Applies at next start (`dirty` until then). A request with another level, or for an engine without effort, gets 400 with the field. Antigravity lists `--effort` but its levels were not read, so it is not offered. `CLAUDE_EFFORT` is still scrubbed from agents.

**Room defaults** ([Settings](./flight-rules.md), **Agents**, **Engine and model**), kept in `<home>/models.json`:

| Default | Use | API (null clears) |
|---|---|---|
| Default engine | preselects the hire form; engine of a hire naming none (form or [hire request](./relief.md)); never a custom command; an engine in the request wins | `PUT /api/models/engine` `{ engine }` |
| Permission mode | preselects the mode of a new hire in the form; mode of a hire request naming none (never bypass: that falls back to ask); bypass as the default needs the confirmation box; an engine without Auto uses Accept edits, and one without modes ignores it; Edit never changes an agent's mode | `PUT /api/models/mode` `{ mode, confirmBypass }` |
| Claude Code effort | `--effort` of a Claude agent with none | `PUT /api/models/effort` `{ effort }` |
| Model by engine | model of an agent with none | `PUT /api/models/<engine>` `{ "model": "sonnet" }` |
| Model by position (16 positions) | Claude Code agents only | `PUT /api/models/positions/<id>` `{ "model": "sonnet" }` |

`GET /api/models` reads them. A custom command, an unknown engine or a bad level gets 400 with the field. Order for a model: the agent's own, its position's, the engine's room default. Models and effort apply at each agent's next start; a default engine at the next hire.

## Model

<ModelsMock class="doc-mock" />

The field **Model** of the hire and edit form is free text with a list to pick from; empty is the CLI's own default. pi and opencode give the list themselves (`pi --list-models`, `opencode models`, read by the server when the form opens and kept until the program changes, pi's without the models of [your own extensions](./pi-extras.md#your-own-extensions) while those are off, and with `claude-code/` ones when `claude` is signed in; **Refresh** asks again), as `provider/model` names; the other engines offer the names below. The line under the field says where the names came from, or that the engine is not installed or could not be asked. The same list is offered in Settings. opencode lists the models of every provider you are signed in to, but an opencode agent keeps its own opencode data: a model of another provider than opencode's own needs that provider's key for the agent (`ANTHROPIC_API_KEY` in its keys or the room's, or a sandbox with the API key kept out for Anthropic), or the agent stops and asks you (opencode's free models stay off unless you pick one). The list says so, and the form warns when the model it starts with has no such key among the agent's and the room's keys (a key in gonogo's own environment is not seen there). Passed as `--model <name>`, applies at next start. Names: letters, digits and `. _ : / @ + -`, starting with a letter or digit, at most 100; anything else, and a model for an engine without the field, is refused. The CLI judges the name.

| Engine | Suggestions | Flag checked in |
|---|---|---|
| Claude Code | `sonnet`, `opus`, `haiku`, `fable` (the aliases of its `--help`, 2.1.325; a full model name works too) | real runs (only `haiku`) |
| Gemini CLI (legacy) | `auto`, `pro`, `flash`, `flash-lite` | `--help` of 0.59.0 |
| Antigravity CLI | none | `--help` of 1.5.11 |
| pi | its own list (`pi --list-models`), `claude-code/...` for [your Claude subscription](./pi-extras.md#your-claude-subscription); else `sonnet`, `haiku` | real runs (1.6.0) |
| opencode | its own list (`opencode models`) | real runs (2.4.1) |
| Codex, Kimi CLI, Cursor Agent | none | their docs, not installed |

opencode takes its model as `provider/model` (as `opencode models` lists it, for example `anthropic/claude-opus-5-5`); gonogo writes it into the agent's `opencode.json`, since opencode 2 has no `--model`, and the effort becomes that model's variant (no model, no effort). An opencode agent keeps its own opencode data, so a provider it is not signed in to there (Anthropic through your own opencode login, say) is not available to it unless it gets that provider's key (an `ANTHROPIC_API_KEY` key of the agent or the room), and opencode then has no model: gonogo keeps opencode's free models off unless you pick one (`opencode/...`), so such an agent asks you (needs you: give it the key, or pick an `opencode/` model) instead of running on a free model you did not choose.

Copilot CLI, Qwen Code, Grok CLI, Crush and the custom command have no model field (no flag found); set the model in the CLI.

## Amazon Bedrock

<BedrockMock class="doc-mock" />

No Bedrock switch: an engine uses Bedrock when its own settings say so, and gonogo passes the environment on. Set variables as [room keys](room-keys.md), as keys for one agent, or in the shell that starts gonogo. Nothing was run against a real AWS account; sources in `docs/facts/bedrock.md`.

| Engine | Bedrock | What to set |
|---|---|---|
| Claude Code | expected to work with keys (not run against AWS) | `CLAUDE_CODE_USE_BEDROCK=1`, `AWS_REGION`, and `AWS_BEARER_TOKEN_BEDROCK` (Bedrock API key) or `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` (+ `AWS_SESSION_TOKEN`), or `AWS_PROFILE`. Model: the agent's model field with a Bedrock id, or key `ANTHROPIC_MODEL` |
| opencode | the AWS variables plus an `amazon-bedrock/<id>` model (not run against AWS) | `AWS_PROFILE` (host only), `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY`, or `AWS_BEARER_TOKEN_BEDROCK`, and `AWS_REGION`; pick an `amazon-bedrock/...` model from the list (it shows them once a room key or gonogo's environment has an AWS setting) |
| Codex | needs a config line | `model_provider = "amazon-bedrock"` in `~/.codex/config.toml`, plus `AWS_PROFILE` or keys |
| pi | the AWS variables plus an `amazon-bedrock/<id>` model (not run against AWS) | the same variables; the model must be `amazon-bedrock/<id>` (`pi --model amazon-bedrock/<id>` picks pi's Bedrock provider, checked with pi 1.6.0): with `anthropic/...` pi ignores the AWS settings and stops with "No API key found for anthropic" |
| Crush | needs setup in Crush | the AWS variables; gonogo starts it with no arguments |
| Gemini, Antigravity | unsupported | Google models only |
| Qwen, Grok, Kimi, Copilot, Cursor | not found | no Bedrock provider found |

- **pi and opencode:** both read the AWS settings only for their `amazon-bedrock` provider. The model list offers the `amazon-bedrock/...` models when the room keys (or gonogo's environment) hold an AWS setting, and the hire and Edit form warn when the keys set up Bedrock but the model is `anthropic/...`, when there is no model, when an `amazon-bedrock/...` model has no AWS credential among the keys (pi), and when an agent in a sandbox has only `AWS_PROFILE`.
- **Sandbox:** the container gets only the agent's keys by name; `~/.aws` is not mounted, so profiles and SSO do not work. Use keys, best a short-term Bedrock API key.
- **Models:** Bedrock ids (`us.anthropic.claude-sonnet-4-6`) and application-inference-profile ARNs fit the model field; a longer ARN goes in as key `ANTHROPIC_MODEL`.
- **Cost:** tokens count as usual; dollars show unpriced until you add a price row for the Bedrock id ([Budget](./propellant.md), fold PRICES).

## Keys {#keys-clearance}

The fold **Keys** (called Clearance before 0.29) of the hire and edit form sets environment variables for one agent (e.g. `OPENAI_API_KEY`, `GEMINI_API_KEY`), for every engine and custom commands.

- **Write only:** a saved key reads `SET`, never returned. A name typed again replaces it; **Remove** deletes. Applies at next start. Rename moves the keys with the agent; remove deletes them.
- **Stored** in `keys.json` in the home, mode 0600, plain text. `agents.json` and the page hold names and set times. A value is in no log, message, Inbox item, chat integration, answer or error.
- **Names:** capitals, digits, `_`, starting with a letter, at most 64; at most 16 per agent. Value: 1 to 4096 printable characters, no space.
- **Refused names:** `PATH`, `HOME`, `SHELL`, `TERM`, `NODE_OPTIONS`, `CLAUDE_CONFIG_DIR`, shell and interpreter start-up hooks (`BASH_ENV`, `ZDOTDIR`, `PYTHONPATH`), programs git or a tool opens (`GIT_SSH`, `GIT_PROXY_COMMAND`, `GIT_EDITOR`, `GIT_PAGER`, `EDITOR`, `VISUAL`, `PAGER`), and every `GONOGO_`, `LD_`, `DYLD_`, `DOCKER_`, `GIT_CONFIG_` name (full list in the spec).
- **Precedence**, later wins: gonogo's environment minus scrubbed variables (`GONOGO_SCRUB_ENV` and the built-in list); this agent's keys (not scrubbed); variables gonogo sets for all agents (`TERM`, `GONOGO_TOKEN`); the engine's own (`GEMINI_CLI_SYSTEM_SETTINGS_PATH`, `OPENCODE_CONFIG`). In seed mode `ANTHROPIC_API_KEY` goes through `apiKeyHelper` like the host's.
- **Sandbox:** only named variables; `docker run -e NAME` reads the value from its own environment, so no value is on a command line.
- Only that agent's process gets them. The agent sees them (`env`); an agent in `bypassPermissions` runs as you and can read `keys.json`.
- **`ENV` only warns:** only an interactive `sh` reads it. Set it to a path only for a file you control.
- **A CA override warns, not refused** (`NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `SSL_CERT_DIR`): whoever holds that CA can read the agent's TLS traffic, Anthropic tokens included. Use only a CA you control.
- **A stored key whose name is reserved later** is not passed at next start. The name (never the value) is logged and the Inbox says which (up to 300 characters, then "and N more"). The entry is **moved, not deleted** to `keys.refused.json` (0600, merged if present). Set it under another name to use it again. The agent is kept.

## Is it installed? {#pad-check}

Under the list **Engine** the form shows whether the program is on gonogo's `PATH`, with path and version, and when missing the vendor's install command (with **Copy**, and a link to the vendor's page). `gonogo doctor` prints the same for every engine:

```
ok  Claude Code (claude)  2.1.325 (Claude Code)  /usr/local/bin/claude
--  Codex (codex)  not found
    install: npm install -g @openai/codex
    docs: https://github.com/openai/codex
```

- Version: first line of `<program> --version`, no shell, 5 seconds at most, environment of `PATH`, `HOME`, `LANG`, `NO_COLOR` only. No answer: listed without a version.
- Exit 1 when Claude Code is missing and `GONOGO_AGENT_CMD` is unset; otherwise 0.
- **gonogo does not install an agent CLI you do not have.** Of agent CLIs and itself, it installs only two things, on your click or once you turned their auto-update on: its own update ([Update from the page](update.md)) and, in the Docker install, a newer Claude Code, pi or opencode ([Engine updates](engine-updates.md)). Commands were copied from vendor pages (listed in the spec), read not run. Kimi CLI has none (not checked); the form links its page.
- The hire form asks again each time it opens, so a CLI you installed a moment ago is in the list. The edit form uses what gonogo saw when it started.
