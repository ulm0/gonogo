# Configuration

<PrecedenceMock class="doc-mock" />

## Options

A flag beats its environment variable, which beats the default. `--port=7777` and `--port 7777` are the same.

| Flag | Environment variable | Meaning |
|---|---|---|
| `--port <n>` | `GONOGO_PORT` | Listen port. Default `7777`; `0` picks a free port. |
| `--host <addr>` | `GONOGO_HOST` | Bind address. Default `127.0.0.1`; `localhost` means `127.0.0.1`. A non-loopback address (LAN, Tailscale `100.x`) is also served on `127.0.0.1`, where agents connect. |
| `--home <dir>` | `GONOGO_HOME` | State directory. Default `~/.gonogo`. |
| `--seed-claude` | `GONOGO_SEED_CLAUDE` (`1` or `true`) | Seed mode (see [Docker](../guide/docker.md)). Off by default. |
| `--allow-host <name>`, repeatable | `GONOGO_ALLOWED_HOSTS`, comma separated | Extra `Host` names to accept (reverse proxy, webhooks, chat integrations, linked servers). Any `--allow-host` replaces the variable. |
| (none) | `GONOGO_AUTO_UPDATE` (`1`/`on`/`true`/`yes` on; `0`/`off`/`false`/`no` off; unset: the switch in Settings, off) | Docker auto-update, patch versions only, in a window ([Update](../features/update.md#auto-update-docker-off-unless-you-turn-it-on)). Wins over the page. |
| (none) | `GONOGO_AUTO_UPDATE_WINDOW` (`HH:MM-HH:MM`, up to four, comma-separated; default `02:00-05:00` container time: set `TZ`) | Windows auto-update may start in. Wins over the page. |
| `--no-update-check` | `GONOGO_UPDATE_CHECK` (`0`, `off`, `false` or `no` turns it off) | Skip the daily npm registry check for a newer gonogo ([Update notice](../features/rollout.md)). Default on. |
| `-h`, `--help` | | Print usage, exit 0. |
| `-v`, `--version` | | Print `gonogo <version>`, exit 0; a second line when the last check saw a newer one (from `rollout.json`, no network). |
| `doctor` (a command, no options) | | Agent CLIs on the `PATH` with versions, and the vendor's install command for each missing one ([Engine](../features/engine-bay.md#pad-check)). Exit 1 only when `claude` is missing and `GONOGO_AGENT_CMD` is unset. |
| `update` (a command, no options) | | Print the update command for this install, exit 0. Runs nothing ([Update notice](../features/rollout.md)). |
| | `GONOGO_MAX_HOPS` | Hop cap for messages between agents. Default `8`; whole number 1 to 100, else ignored with a warning. |
| | `GONOGO_REDLINE` | `off` turns off the detectors of [Auto-stop](../features/redline.md) (loop, error storm, ping-pong). Budget limits still stop agents. Default on. |
| | `GONOGO_MAX_WORKING` | Agents at once, at start: how many agents with hooks (Claude Code, Gemini CLI, opencode, pi) may work at once. Whole number 1 to 24, else ignored with a warning. Default no limit; changeable in Settings, Spending and limits, Agents at once. |
| | `GONOGO_AGENT_CMD` | Replaces `claude`: a JSON array of strings, or words split on spaces; gets `claude`'s arguments. When set, `claude` is not looked up on the `PATH`. |
| | `GONOGO_CLEANROOM_IMAGE` | Image for agents in a [sandbox](../features/clean-room.md). Default `ghcr.io/ulm0/gonogo` (build it locally with `docker build -t ghcr.io/ulm0/gonogo .` if not published yet). An agent's own image (API) wins. |
| | `GONOGO_CLEANROOM_NETWORK` | Only in a container ([Docker](../guide/docker.md#clean-room-in-the-container)): `container:self` or `container:<name>`. Anything else is refused. `compose.yaml` sets it. |
| | `TZ` | Time zone for schedules (machine's zone if unset). |
| | `GONOGO_STATION` | Name of this server for [linked servers](../features/docking.md) (`name@station`): lowercase letters, digits, `-`, at most 31. Default: first part of the host name in room main, `<host>-<room>` in another room (a room that is linked already keeps the host name). |
| | `GONOGO_LOG_LEVEL` | `debug`, `info`, `warn` or `error`. Default `info`. |
| | `GONOGO_SCRUB_ENV` | Extra variables removed from every agent (Claude Code session variables always are). Comma separated; a trailing `_` is a prefix (`HERDR_,TMUX_PANE`). Not `HOME`, `PATH` or credentials. Acts on gonogo's own environment only: per-agent [keys](../features/engine-bay.md#keys-clearance) are kept and win over a variable of the same name. |

Exit codes: unknown flag, or `doctor`/`update` with an argument: usage, 2. Failed start (port in use, another gonogo on the home, damaged `agents.json`, no `claude`): `gonogo: <message>`, 1. Ctrl-C, SIGTERM and SIGHUP stop every agent and exit.

## State on disk

Everything lives under the home (`~/.gonogo`). Files are 0600, folders 0700. An unreadable `schedules`, `uplinks`, `tasks`, `docking`, `relay` or `downlink` store is renamed `<file>.bad` and the server starts without it.

| Path | What |
|---|---|
| `agents.json` | The roster: name, role, directory, permission mode, session id, desk, position, provider, custom command, tools (MCP servers) and skill folders, `cleanRoom` setting (the sandbox), `model`, and the names of an agent's keys with the time each was set (never a value). Plain text, including the env and header values of the tools (keep secrets out or write `${NAME}`). A damaged file stops the start and names the path. |
| `keys.json` | The values of the keys set per agent, `{ "version": 1, "agents": { "<name>": { "<NAME>": "<value>" } } }`, **in plain text**. Written whole through a temporary file and a rename; an agent's entry goes with the agent. A damaged file is renamed `keys.json.bad` and agents start without keys. |
| `rollout.json` | Update notice: `{ "version": 1, "checkedAt": <ms>, "latest": "<x.y.z>" }`, the last check for a newer gonogo. Nothing secret. Absent or unreadable means the next start asks. |
| `page-mode.json` | Which room view shows, [Simple or Full](../features/simple-room.md), for every browser: `{ "version": 1, "mode": "simple" }` or `"full"`. A new install starts with `simple`. No file means Full. A damaged file is renamed `page-mode.json.bad` and the view is Full. Nothing secret. |
| `answers.json` | What each agent said at the end of its last turns: at most 20 answers per agent, each cut at 20,000 characters, **in plain text**. An agent's answers go when you remove the agent. Damaged means the room starts without the earlier answers. |
| `messages.jsonl` | Every message, one JSON line per change. Over 32 MiB it is renamed `messages.jsonl.1` at the next start. |
| `fuel.jsonl` | What the budget counts: one line per agent and minute. Lines older than 31 days are dropped at start. |
| `telemetry.jsonl` | Tool calls: one line per finished tool call (agent, start, duration, tool, summary, failed). Newest 200 per agent kept, cut at start and every 2000 new lines. |
| `propellant.json` | Budget limits (room and per agent) and how far each transcript was read. |
| `schedules.json` | Schedules, with their message text and last result, in plain text. |
| `uplinks.json` | Webhooks: name, recipient, kind, **secret in plain text**, last 20 deliveries (no bodies). |
| `tasks.json` | Tasks with history, in plain text. |
| `station.json` | This server's id: `{ "version": 1, "id": "<32 hex characters>" }`. Delete it and linked servers no longer know this one. |
| `docking.json` | Linked servers: id, name, address, **shared secret in plain text**. |
| `relay.json` | Chat integrations: Slack and Telegram **bot token in plain text**, channel or chat id, forwarded kinds. |
| `downlink.json` | Inbox events and read/archived flags. If unreadable, the inbox starts empty with the logged messages counted as read. |
| `livery.json` | Chosen theme: `{ "version": 1, "current": "<slug>" }`. Unknown or unreadable means Instrument. |
| `liveries/<slug>.json` | Custom themes (name, description, author, 28 tokens). One that is incomplete or fails the contrast rule is skipped with a warning and kept. |
| `mission-log/<id>.md` | Shared notes: front matter (`version`, id, title, tags, author, times) and body. Unreadable or newer-version entries are skipped with a warning and kept. `mission-log/.seq` holds the highest id so ids are never reused. |
| `board.md` | The plan: front matter (`version`, `revision`, `author`, `updatedAt`, each value JSON on one line), `---`, the plan as plain text (at most 10000 characters). A file without that front matter is read as the plan. Read at start. |
| `black-box/` | Audit log: a git repository the server makes at start (folder 0700). One `<YYYY-MM-DD>.jsonl` for each UTC day, a line for each event (`at`, `kind`, `text`: names and ids only), files 0600. The server commits in batches (30 seconds after the first event, and at shutdown) as `gonogo <gonogo@localhost>`; git is needed only for the commits. |
| `agents/<name>/memory.md.bak` | The one copy of `memory.md` that gonogo makes when you press Condense (mode 0600). Replaced by the next request. gonogo only looks at its size and time, and never restores or removes it. |
| `<file>.bak-v<n>` | Copy made before upgrading a file from version `n` (e.g. `agents.json.bak-v1`). Never read or removed by gonogo. Copies of `uplinks.json`, `relay.json`, `docking.json` or `keys.json` keep their old secrets. |
| `server.lock` | The running gonogo's pid. A second gonogo on the same home refuses to start. Delete it if you are told one is running and none is. |
| `token` | The browser token. Gone once you made a login. A script that needs it reads this file: the first start does not print it. |
| `setup-token` | The token that makes the login: once, for one hour. The setup link of the first start has it ([Login](../features/login.md)). |
| `cleanroom/<name>/` | The git worktree of an agent in a sandbox, on branch `gonogo/<name>` of your repository. Never removed by gonogo. |
| `agents/<name>/` | `memory.md` (the agent's notes, never overwritten), `settings.json` and `mcp.json` (rewritten every start), `token` (while running), `cleanroom-home/` (sandbox only: the container's HOME and Claude config), `payload-plugin/` (skills only). Other engines: `gemini-settings.json`, `opencode.json`, `kimi-mcp.json` or `copilot-mcp.json`, rewritten every start (Kimi and Copilot files hold the agent token). Removing an agent keeps this folder: a new agent with the same name gets the old `memory.md`, and renaming another agent to that name is refused until you delete it. |

### Versions of the saved state

Every JSON file above, each shared note and `board.md` holds `"version": <n>` (all 1 today; [design](https://github.com/ulm0/gonogo/blob/main/docs/release-readiness-spec.md)).

- **Older file**: upgraded at start one version at a time, after a copy to `<file>.bak-v<old>`. If a step fails the file is untouched and the start stops, naming file and copy.
- **Newer file** stops the start: `<path> was saved by a newer gonogo (format version 2; this one reads up to 1). Start the gonogo that saved it, or move the file away to start without it.` To go back, restore the `.bak-v<n>` copy (later changes are lost).
- **Optional fields** `model` and `keys` (names) in `agents.json`: an older gonogo drops them at its next save; the values in `keys.json` stay, but the page does not list them until you set them again.
- `propellant.json` without a version counts as version 1.
- `page-mode.json` and `answers.json` never stop the start: a newer one is treated as damaged.
- Shared notes are not upgraded (a newer one is skipped and kept); a newer `board.md` stops the start.
- **Not versioned**: `messages.jsonl`, `fuel.jsonl`, `telemetry.jsonl` and the day files of `black-box/` (an unreadable line is skipped), `mission-log/.seq`, `token`, `server.lock`, and files under `agents/<name>/` rewritten every start.

## In the Docker image

In a container, the entrypoint also sets `GONOGO_ENGINES_DIR=$GONOGO_HOME/engines`: where [engine updates](../features/engine-updates.md) go. It is not put on `PATH`.

Environment: `GONOGO_INSTALL=docker`, `HOME=/home/node`, `CLAUDE_CONFIG_DIR=/state/claude`, `GONOGO_HOME=/state/gonogo`, `GONOGO_SEED_CLAUDE=1`, `DISABLE_AUTOUPDATER=1`, `LANG=C.UTF-8`. Command: `gonogo --host 0.0.0.0 --port 7777`. Every option above works as an `-e` variable (`-e GONOGO_ALLOWED_HOSTS=...`) or as arguments after the image name, which replace the whole command: repeat `--host 0.0.0.0 --port 7777`. Health check: every 30 s `GET /rooms/health` on port 7777 (503 until room main was ready once, then 200): with another port give a matching `--health-cmd` or the container is `unhealthy` and every self-update rolls back. Stop with `docker stop -t 15` or more (agents stop within 8 s, gonogo gives up at 12). Base image `node:24-bookworm-slim` floats: pin with `--build-arg NODE_IMAGE=...@sha256:<digest>`; `--build-arg CLAUDE_CODE_VERSION=<x.y.z>` and `DOCKER_CLI_IMAGE=...` change the other pieces.
