# Sandbox: an agent in a container of its own

<CleanRoomMock class="doc-mock" />

A **sandbox** (called Clean Room before 0.29) is a box in the hire and edit form (Claude Code, pi and opencode agents; the image ships all three). It runs the agent in a Docker container holding a copy of the project and the agent's own files, nothing else of your machine. Design: [`docs/clean-room-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/clean-room-spec.md). Tested against real Docker with the stand-in agent, and by RSO and SIMSUP, real Claude Code agents of the room that builds gonogo ([What was not verified](../reference/not-verified.md)).

## Needs

- Docker running (`docker version` succeeds).
- An image with Claude Code: `docker build -t ghcr.io/ulm0/gonogo .` from a clone builds the default; `GONOGO_CLEANROOM_IMAGE` names another.
- A working directory inside a git repository.

The form and each start refuse with the reason when one is missing.

## Sandbox type {#sandbox-flavor}

Three types (`flavor` in the API), each a Docker runtime (one table, `CLEAN_ROOM_RUNTIMES` in `src/shared/protocol.ts`):

| Type | Docker runtime | `docker run` |
|---|---|---|
| `docker` (default) | runc | no `--runtime` |
| `gvisor` | `runsc` | `--runtime runsc` |
| `microvm` | `io.containerd.kata.v2` | `--runtime io.containerd.kata.v2` |

The room's default is set in [Settings](flight-rules.md) > **Agents** > **Engine, model and effort**, field **Sandbox type** (`PUT /api/models/sandbox`, stored in `models.json`; absent means `docker`); each agent can override it with **Sandbox type** in its hire or edit form (`cleanRoom.flavor`; absent means the room's). `GET /api/cleanroom/flavors` says which runtimes `docker info` lists: a type without its runtime shows as "not installed" and the server refuses it (400) when it is set. **A start fails closed:** if the runtime is gone at the start, the agent does not start and its panel shows the reason; gonogo never falls back to runc. A type with its own runtime is not started by `docker run`: the container is created (`docker create`), `docker inspect` must report `HostConfig.Runtime` equal to the runtime asked for, and only then is it started (`docker start -a -i`); a container that reports another runtime is removed and the start refused. If `docker info` does not list a runtime that Docker can still use (a shim such as `io.containerd.kata.v2`), declare it with `GONOGO_CLEANROOM_RUNTIMES=io.containerd.kata.v2` (comma separated): the start then attempts it, and is still refused when Docker refuses or the inspect disagrees.

Changing the room default asks for the password again, and so does editing an agent's sandbox, and so does hiring an agent in a sandbox with a type weaker than the room's default ("hiring below the room's sandbox"). A [hire request](relief.md) (`hire_agent`) shows the sandbox type on its card, with "(below the room's default)" when it is weaker than the room's.

- **gVisor** uses the same `--network container:<gonogo>` path. Whether that works with runsc is **not verified**.
- **microVM** (Kata) cannot join another container's network, so a start is refused with a message naming the missing bridge mode (`GONOGO_CLEANROOM_NETWORK=bridge:<network>`). That mode is not built; the type can be picked only when its runtime exists. See `docs/cleanroom-microvm-decision.md`.

## What it does

- **The copy:** at first start gonogo makes a git worktree `~/.gonogo/cleanroom/<name>` on a new branch `gonogo/<name>` from `HEAD` (uncommitted changes are not in it). The agent starts in the matching subfolder. gonogo never removes the worktree or branch.
- **The container:** `docker run --rm -i -t --init --name gonogo-<name>-<hash>` as your user, with `--cap-drop ALL --security-opt no-new-privileges` (no capability; setuid gains none; inside gonogo's own container it shares the network namespace, so `NET_RAW` or `NET_ADMIN` would reach it). `claude`, `git`, `gh`, `npm install` work as before. gonogo runs `docker rm -f` after it ends and before every start.
- **Mounted at the same paths:** only the worktree (its `.git` file read-only) and `~/.gonogo/agents/<name>/`, and, with the default image once the agent's engine was [updated from the page](engine-updates.md), the engines folder, read-only. Claude's home is `agents/<name>/cleanroom-home/`; your `~/.claude` is not shared.
- **Passed by name** (never on the command line): the agent's token and, if set, `CLAUDE_CODE_OAUTH_TOKEN` and `ANTHROPIC_API_KEY` (as `GONOGO_API_KEY`); nothing else from gonogo's environment.
- The panel of the agent shows the branch and worktree under the word SANDBOX.

## The way back

git does not work inside the container. Commit and merge `gonogo/<name>` yourself:

`git -C ~/.gonogo/cleanroom/<name> add -A && git -C ~/.gonogo/cleanroom/<name> commit -m ...`

Run git at the worktree's top (as above) or from your repository, **never from a subfolder of the worktree**: the agent can plant a `.git` folder there that makes git run a program on your machine. Read the diff before you merge.

## Reaching gonogo

- Hook and tool URLs use `host.docker.internal` (`--add-host host.docker.internal:host-gateway`); the server accepts that `Host` on those endpoints only.
- gonogo must listen where the container can connect. Docker Desktop: the name reaches the host's loopback (per Docker's docs, not tried). Linux or VM: start with `--host 0.0.0.0` (read [Security](../reference/security.md) first).
- With gonogo itself in a container, set `GONOGO_CLEANROOM_NETWORK=container:<name>`: the agent gets `--network container:<name>` and shares gonogo's network, where `host.docker.internal` is `127.0.0.1`.

## Limits

- **The sandbox is the boundary.** An agent outside it runs as your own OS user and can type as you (see [Security](../reference/security.md#agents-run-as-you)); use a sandbox for any agent you do not trust. An agent in a sandbox cannot reach gonogo's sockets (`<home>/run` is not mounted, a test pins it) and over the network gets only the hook and tool endpoints with its own token.

- The box applies at the next start. An agent in a sandbox cannot be renamed, and cannot use Remote Control (untick the box in the same edit to rename).
- The [Budget](propellant.md) does not count its tokens. The MCP servers of its [Tools and skills](payload.md) run inside the container; skill folders are not visible there. The room's defaults never reach it; only its own do.
- **Risk:** Claude Code 2.1.325 refuses HTTP hooks to private addresses, and `host.docker.internal` usually is one; hooks then do not arrive and the page does not follow the agent's work. Unproven either way (see the spec). With `GONOGO_CLEANROOM_NETWORK` the name is `127.0.0.1`, which Claude Code allows (not tried with a real `claude`).

## gonogo in a container (compose)

`compose.yaml` mounts the host's Docker socket, so the containers of sandboxes start on the host's Docker next to gonogo's (not Docker in Docker). **The socket is root on the host for every agent in the container**: see [Docker](../guide/docker.md#clean-room-in-the-container).

- `GONOGO_DATA` is `./gonogo-data` next to `compose.yaml` unless you set another (absolute path, no path colon); compose run from a UI with no working directory stops and asks for it. The data folder (`state/`, `claude/`, `projects/`, `home/`) belongs to uid 1000 and is mounted at its own path, because the host's Docker resolves `-v` paths on the host. Otherwise a start refuses with `gonogo's home ... is not mounted into the container ... from the same path of the host`. "The host" is where the daemon runs (a Lima or Docker Desktop VM counts).
- `container:self` is gonogo's own container found by the ids its own files name (right also with `network_mode: host`, where the host name is the host's); two ids, or none and a host name that is not a container id, is refused with what to set instead (`GONOGO_CLEANROOM_NETWORK=container:<name>`). With `network_mode: host` each sandbox is started with `--network host --add-host host.docker.internal:127.0.0.1`: it has the host's network, the same reach as gonogo itself, and there is no network isolation for it either: under `network_mode: host` the sandbox reaches every service on the host's loopback (databases, other tools), exactly as gonogo itself does, so what isolates it there is the filesystem and the user, not the network.
- `GONOGO_CLEANROOM_NETWORK=container:self` (or `container:<name>`) starts each sandbox in gonogo's network and hosts file; `extra_hosts` maps `host.docker.internal` to `127.0.0.1` (accepted for the hook and tool endpoints only). **A sandbox there reaches any port the container listens on, including a loopback server another agent started.** Recreating gonogo's container breaks it: restart the agent. Other networks are refused.
- The image gives the user the socket's group by itself (it reads the group of `/var/run/docker.sock` when it drops from root); a socket owned by group 0 (Docker Desktop, not tried) stays out of reach. The image's `/state` and `/projects` volumes are unused here (`docker compose down -v` removes the two empty ones). The default sandbox image is `ghcr.io/ulm0/gonogo`.
