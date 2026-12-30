# Security

<GatesMock class="doc-mock" />

Found a vulnerability? Report it privately, never in a public issue: see the [security policy](https://github.com/ulm0/gonogo/security/policy).

## Network and tokens

- gonogo listens on `127.0.0.1` unless you pass `--host`. No TLS: to reach it from elsewhere, see [Reverse proxy](#reverse-proxy).
- Every `/api` call and the `/ws` WebSocket need a login: a session cookie, an API key, or the local unix socket (`<home>/run/api.sock`). Until you make a login, the browser token does it; **once you have one, that token is deleted and never comes back** ([Login](../features/login.md)).
- **The first start prints a setup link** with the setup token after the `#`. It makes your login: once, for one hour, and only from this computer or your own network. A browser never sends the part after `#` to a server, and the page takes it out of the address. The line stays in gonogo's output (with Docker, `docker logs`), so whoever reads that output within the hour, before you made the login, can make it. The first start does not print the browser token.
- The built client files need nothing; they hold no state. **A signed-in session can run anything on this machine.**
- A request whose `Host` is not a loopback name, an IP address of this computer or its network (loopback, private, link-local, CGNAT such as Tailscale: nothing to configure; a PUBLIC address must be listed like a name, and `0.0.0.0` is not accepted), the bind address or an `--allow-host` name gets 403 (its words say what to do), as does a browser request whose `Origin` is not its own `Host`. This blocks DNS rebinding and cross-site requests.
- Agents never see the browser token. Each agent start gets its own token in `GONOGO_TOKEN` (never on a command line), valid only for the hook and tool endpoints.
- Agents always call the server on `127.0.0.1`, whatever you bind. A sandbox container uses `host.docker.internal` instead, accepted as `Host` for the hook and tool endpoints only (agent token still needed, `Origin` still refused); every other route answers 403 `forbidden host` for that name.

## Agents run as you

::: danger Outside a sandbox
**An agent outside a [sandbox](../features/clean-room.md) (Clean Room) can type as you.** It runs as your OS user, so it can reach the room's local socket (`<home>/run/room.sock`, `<home>/run/api.sock`: the file permissions are their only credential), which believes the proxy's `x-gonogo-director` header, and it can edit gonogo's installed code, write `auth.json` and read `docking.json` and `keys.json`. gonogo then types "[Director via web] ..." (you, on the page) into FLIGHT's terminal, and an agent that reads it treats it as your own words. No header, secret on disk or in memory makes that stop: an agent that can read the file can read the secret, and one that can write gonogo's files does not need the header. This holds for everything that trusts those approvals, **linked servers included** (a server that accepts what you say on this one inherits it). **A forged message alone does not pass the question for your password**: the password is not on disk. An agent that rewrites `auth.json` (a password hash of its own: the tamper alarm makes that loud, but nothing prevents it) or gonogo's installed code (the question skipped after the next restart) can get past it too. **The sandbox is the boundary**: an agent in a sandbox cannot reach the sockets (`<home>/run` is not mounted; the tests pin it), cannot read your home, and over the network gets only the hook and tool endpoints with its own token. Use a sandbox for an agent you do not trust (the hire form says so).
:::

- An agent in `bypassPermissions` mode runs as your user: it can read the token files and everything else you can. Agent tokens stop mistakes and API misuse, not a hostile agent.
- Credentials in gonogo's environment (in the container: `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`) reach the agents (an API key as `GONOGO_API_KEY` in seed mode), so their shells can read them.
- **Secrets on disk are plain text** (mode 0600), readable by anyone who can read your home and by any `bypassPermissions` agent:
  - Webhook secrets and Slack/Linear signing secrets: `uplinks.json`.
  - Bot tokens of the chat integrations: `relay.json`. Never logged or sent to the browser.
  - Secrets of linked servers: `docking.json`.
  - Per-agent keys (for example `OPENAI_API_KEY`): `keys.json`. Write-only in the page, which gets the names and the time they were set. Never logged, never in a message, an inbox item, a chat post, an answer of the API or an error, and never in `agents.json`. Each agent's process gets only its own keys; in a sandbox they pass by name (`docker run -e NAME`), never on a command line. The agent itself can read its keys (`env`).
  - Env and header values of tools (tokens, API keys): `agents.json` and the agent's `mcp.json`; the page receives them so Edit can show them. To keep one out, write `${NAME}` and Claude Code expands it from the agent's environment (gonogo's minus the scrubbed variables; from Claude Code's docs, not tried).
- **What the agents say is on disk too**, in plain text (mode 0600): the messages in `messages.jsonl`, and in `answers.json` the last answers of each agent (at most 20, each cut at 20,000 characters). An agent that prints a secret at the end of its work leaves it there. Removing the agent removes its answers. Only a signed-in browser and an API key with the scope `full` can read answers over the API (`GET /api/agents/<name>/said`); keys with `read` or `act` are refused, as for the terminals.
- Room keys (`room-keys.json`, 0600, plain text) are environment variables for every agent of the room: values are never sent to the page or logged, a change asks for the password again and is in the audit log by name, and an agent in a sandbox gets only the keys marked for it, by name on the `docker run` line. An agent outside a sandbox runs as the same OS user as gonogo and can read the file, as it can read `keys.json`.
- A tool server (MCP) is code or a service you chose; its tools run with the agent's permission mode.
  - The room's tools and skills (`payload-defaults.json`, 0600, plain text) are servers started by every agent outside a sandbox, so changing them asks for the password again and the audit log notes the name. The page is never sent a value, an argument or a url's query, only names and counts. **An agent in a sandbox gets none of them** (their env and headers hold keys), so they cannot widen what it runs or can read. An agent outside a sandbox can read the file.
  - An agent that is not in a sandbox runs as the same OS user as gonogo, so it can edit `<home>/payload-defaults.json` directly, and the next start of every agent then runs the servers listed there. The same holds for `permissions.json` and the other room files. The sandbox is the boundary: an agent in one gets none of the room's tools and skills.

## Memory {#mass-budget}

Condense only reads and copies one agent's `memory.md` and never writes it. The agent name must match the name pattern and be an agent, so no path comes from the request. The file is opened without following a link and without waiting on a pipe, must be a regular file, and is read up to 1 MiB; `memory.md.bak` goes through a temporary file and a rename, so a link in its place is replaced, never written through. The route needs your login; the notes are never logged. An agent that runs as you can still put anything in its own folder.

## Webhooks {#uplink}

**`POST /uplink/<id>` needs no login.** It needs that webhook's secret (a body signature; the secret as a bearer token only when a room is called directly, because the supervisor does not forward `Authorization`). At most 256 KiB and 30 a minute per webhook. Unknown and disabled webhooks both answer 404. The Host check applies; a request with an `Origin` header is refused. An agent reads a delivery as a message from you.

## Hire requests {#relief}

`hire_agent` makes a request, never a hire: the agent is hired only after your GO, a call that takes your login (an agent's token, FLIGHT's too, gets 401). A request for `auto` or `bypassPermissions` waits for your GO unless a [rule](../features/relief.md) of yours allows it (pi, opencode, Gemini CLI and Codex have no Auto and are requested in `acceptEdits`). A request cannot hold a custom command, tools or a sandbox of its own; 3 may wait, 5 in 10 minutes, each 30 minutes. **The role text it carries is what the new agent obeys, and a FLIGHT that read untrusted text may write something you would not**: read the block before GO. A role with a character you could not see (zero width, a direction override, the Unicode tag block, a control code) is refused. A FLIGHT in a sandbox hires only agents in a sandbox, inside its own folder.

## Threads {#party-line}

No route or setting of its own: it groups messages the hub holds; an answer is `POST /api/messages` with your login, and you cannot write to a `name@station`. An agent picks the `in_reply_to` of its messages, so the page follows it only when the sender is one of the two ends of the message named (or you): an agent cannot write itself into others' conversations.

## Plan and audit log {#plot-board-and-black-box}

- **Plan:** `PUT /api/board` takes your login; `board_write` takes FLIGHT's agent token and the server checks at each call who FLIGHT is, so any other agent is refused. Every agent reads the plan, and `board.md` is plain text (mode 0600): keep secrets out.
- **Audit log:** records names, ids and counts, never a body, title or secret. git runs without a shell, 10 s limit, no `GIT_*` variables or git config of yours, hooks, signing and fsmonitor off; a link in place of the folder or a day file is refused. It shows an edit, it cannot prevent one: an agent in `bypassPermissions` runs as you and can change the files or history.

## Linked servers {#docking}

::: warning Trusted people only
**Link a server only with people you trust: their agents can reach yours.**
:::

- A linked server can message every agent of yours as `name@station`; your agent may act on it with the permissions you gave it. It can also create tasks assigned to your agents, and see your agents' names, roles and states. Agents are told to share only what a task needs; a prompt cannot enforce that.
- `/dock/*` needs no login: each call is signed with the secret of the link. A wrong signature, a timestamp more than 5 minutes off or a repeated nonce gets 401; at most 60 calls a minute per linked server.
- gonogo encrypts nothing: use HTTPS or a private network, or messages and the list of agents cross as plain text.
- A link code works once, for 15 minutes. It holds an address your server posts to when you pair, so pair only with a code you got from the person. Unlink at once if a server you do not know appears.

## Files and Git {#hangar-and-recorder}

- Only your login opens them. Files resolves paths with `realpath` and refuses `..`, absolute paths, links that leave, `.git` and gonogo's folder; it writes only a text file you saved (1 MiB, refused if it changed on disk) or a new one, and never deletes. An agent outside a sandbox runs as you and can write these files itself: the checks guard the browser's requests, not the agent.
- Git runs `git` with an argument list, no prompt, hooks off, a time limit and an output cap, and commits as your own git author. The agent can write the repository's `.git/config`: hooks, fsmonitor, external diff and text conversion are off, but a `filter` driver and the `gpg.program` of a signing repository are not. Read the status before you commit.

## Files you send (inbox-files) {#files-the-director-sends-inbox-files}

- A long text (the box of the room, a reply box) and a Telegram photo or document are saved in the agent's own `inbox-files/` folder, a file per message id, mode 0600, never over a file that is there. The agent can write in its folder, so the folder may be a link it made or swapped in while gonogo writes: the file is made with `O_EXCL | O_NOFOLLOW` in a folder that is a real folder inside the agent's own, and checked again once it exists (it must be in that folder, the same file); if not, it is removed and the write refused. Node has no handle-relative open, so this is a check after the create, not a lock.
- **The auto-allowed read follows links the agent plants.** The agent's settings allow `Read(<agent folder>/inbox-files/**)` without a GO, so that it can read what you sent. Claude Code resolves that path like any other: a link the agent puts inside `inbox-files/` to a file it can already read (it runs as you outside a sandbox) is read without a prompt. It gains nothing it could not read with a prompt you answered GO to, but the GO is not asked. In a sandbox the container's mounts bound it.

## Sandbox and Docker {#clean-room-and-docker}

::: danger Root on the host
**A Docker socket mounted into gonogo's container is root on the host** (`compose.yaml` does this for the sandbox). Every agent in that container can use it; see [the sandbox in the container](../guide/docker.md#clean-room-in-the-container).
:::

- **A sandbox limits what an agent can reach, not what it can spend.** The container sees the worktree, the agent's own folder (settings, token, notes), the network and, once its engine was updated from the page, the engines folder (read-only), not your home, other projects or `~/.claude`. It holds your Claude credential, and in `bypassPermissions` it uses the network freely. If you bind `--host 0.0.0.0` so containers can connect, anyone who reaches the port can try the browser and agent endpoints; the tokens are then the only gate. Not tested with real Docker.
- **Seed mode trusts the folders you hire agents into**, so a repository's own `.claude/settings.json` hooks and permission rules run with your credential before any model turn. Add only repositories you trust.
  - Trust covers subfolders that are not git repositories (per Claude Code's docs), so gonogo refuses to record trust for `/` and for any folder that is or holds your home, gonogo's home or Claude Code's configuration folder: `cannot record folder trust for <folder>: ...` (FLIGHT too).
  - Entries stay after an agent is removed. They are the `hasTrustDialogAccepted` keys under `projects` in `<CLAUDE_CONFIG_DIR>/.claude.json` (`~/.claude.json` if unset, `/state/claude/.claude.json` in the image); delete one to revoke it.

## Engine checks and the update check

- **Live reload** (`--pty-host`) puts the terminals in a separate process behind a unix socket in `<home>/run` (0700; socket and key 0600). It is **on by default for a service** (`gonogo service install`, so that a reload, an Update and installing again keep the agents running), and off for a gonogo you start yourself. **Any agent outside a sandbox runs as your user, so it can read the key, connect, and type into the other agents.** An agent in a sandbox cannot: `<home>/run` is not mounted into its container. To turn it off for a service, install with `gonogo service install --no-pty-host`; the agents then stop and start again on a reload or an Update. A hold or trip is saved in `run/hub-state.json`; a reload is refused when it cannot be saved ([Live reload](../features/live-reload.md)).
- **Rooms** (one process per room): the write routes `/api/rooms` take your login only, a body of at most 4 KB and an own-address Origin. Rooms share no memory, tokens or tools, but run as one OS user, so **an agent outside a sandbox can read the files of every room**. The proxy at `/r/<id>/` asks the login who is calling, reaches the room over its unix socket, drops cookies and `X-Forwarded-*`, and refuses `/hook/` and `/mcp` ([Rooms](../features/rooms.md)). On a fresh install the browser token is `<home>/token` in main's home: an agent of main outside a sandbox can read it and open every room; with an account it can still write `auth.json`, which the tamper alarm only makes loud ([Login](../features/login.md)).
- **Push to the installed app** ([phone app](../features/mobile.md)): the server posts to an address a login supplies, checked when stored and at every send: `https`, standard port, no credentials, a host on the browser vendors' list (`PUSH_HOSTS`, `src/server/push.ts`); no redirect, the answer is not shown, so a session cannot make gonogo post to `127.0.0.1` or the LAN. A device goes when its session ends. The supervisor keeps the VAPID key and devices in `push.json` (0600) next to `auth.json`, so **an agent outside a sandbox can read the private key and send a push of any text to your phones** (a fake "an agent needs you"); it cannot read what gonogo sends (encrypted). The default payload is generic; sender and first words are each device's opt-in.
- **The check of the engines** (`gonogo doctor`, `GET /api/engines`, the hire form) runs `<program> --version` for each engine found (the copy updated from the page, where there is one): no shell, 5 s, an environment of `PATH`, `HOME`, `LANG`, `NO_COLOR`. It never runs an installer; the install commands are text from each vendor's page.
- **The safety net of pi agents** ([pi extras](../features/pi-extras.md)) is code of another project, cc-safety-net, that ships inside gonogo and runs inside each pi with the agent's rights; so are the todo list and `/context`, from pi-code. The safety net is a seat belt against mistakes, not a wall: it does not see what a script does, and an agent outside a sandbox can edit its policy file until the next start. To check that a pi can load them, gonogo runs `pi --list-models` with these extensions once for each pi version: no shell, 20 s, an empty temporary home, an environment of `PATH`, `HOME`, `LANG`, `NO_COLOR` and `PI_OFFLINE`.
- **Your own pi extensions** ([pi extras](../features/pi-extras.md#your-own-extensions)) do not load in gonogo's pi agents, nor do the project's: an extension runs with your rights and past the tool rules, and an agent could write one for its next start. The switch **pi: load your own extensions** loads both. An agent outside a sandbox can still write to `~/.pi`, which the pi you start yourself reads.
- **Model lists** (`GET /api/engines/<engine>/models`, the model fields) run `pi --list-models` and `opencode models --standalone` only: no shell, 20 s, their own process group killed at the end, an environment of `PATH`, `HOME`, `LANG`, `NO_COLOR` and the `XDG_*` folders, and the AWS settings an agent of the room gets (profile, region and config files as they are; a key pair, session token or Bedrock API key only as a placeholder value, so the Bedrock models show without the secret), and every name checked against the model field's pattern before it reaches the page.
- **Update from the page** (`POST /api/update`) is one of two places gonogo runs an installer (the other is Engine updates below): `npm install -g @ulm0/gonogo@x.y.z` or `pnpm add -g ...`, only for the version the registry check found, after your click, no shell, small environment ([Update](../features/update.md)). In a container with the Docker socket, Update starts a helper that recreates gonogo from the new image, whose code then runs with the socket (root on the host): **trusting an update is trusting the image's publisher**. The pull is refused unless the image's version label is the version you clicked; the helper touches only its own container. `GONOGO_UPDATE_HOOK` and `GONOGO_UPDATE_HOOK_TOKEN` are removed from agents' environments, but an agent outside a sandbox in `bypassPermissions` can still read them from `/proc/<pid>/environ`: set the hook only if you accept that.
- **The update check** makes one GET a day to `registry.npmjs.org` for the `latest` version: no data about you, at most 256 KiB read, only a stable `x.y.z`, installs nothing. Off with `GONOGO_UPDATE_CHECK=0` or `--no-update-check` ([Update notice](../features/rollout.md)).

- **Engine updates** (Docker install, [Engine updates](../features/engine-updates.md)) ask `registry.npmjs.org` once a day for the releases of three fixed packages (off with `GONOGO_UPDATE_CHECK=0` or `--no-update-check`) and run `npm install --global` for one of them, at an exact version at least a day old (`--before` holds its dependencies to that too), on your click (with the password again when you sign in with an account; a full-scope API key and the local socket need none); no shell, small environment. **Update these engines by itself** (off by default; turning it on asks the password) does the same with no click, for engines in use and never a new major version: the publisher's next release then runs on this machine without anyone looking at it. Install scripts run outside the signed image: the engine's, and its dependencies' too (pi pulls in `protobufjs`, which has one). **The engines folder `<GONOGO_HOME>/engines` is writable by the user gonogo and its agents run as**, so an agent outside a sandbox can change a downloaded engine that other agents then run (the image's own copies are root's). The folder is on no `PATH`: gonogo takes only `claude`, `pi` and `opencode` from it, so a `node` or `git` planted there does not stand in for gonogo's own. Agents in a sandbox mount it read-only. Clicks, going back and the switch are recorded in the audit log; an install by itself is a line in the log. **Use the image's version** drops the link to a copy you no longer trust.

## Dependencies

The Docker image installs from the repository's `pnpm-lock.yaml` (the tested versions and checksums). The npm tarball has no lock file: `pnpm dlx` and `pnpm add -g` get the exact versions `package.json` pins for gonogo's own dependencies and resolve theirs at install time.

## Reverse proxy

[Exposing gonogo safely](../https.md) has the full guide: Caddy, nginx, which paths may be public (`/uplink/*` and `/dock/*` only), the token, and Tailscale. In short: serve gonogo at the root of a name, start it with `--allow-host gonogo.example.com`, and for nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:7777;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
}
```

- Without `Host $http_host` nginx sends the upstream address and every request fails the `Origin` check. Caddy's `reverse_proxy 127.0.0.1:7777` needs nothing else.
- The long timeout is for agent stops (up to 8 seconds) and terminal sockets (open for hours).
- To take webhooks from the internet without exposing the page, use a separate name that forwards `/uplink/` only ([Webhooks](../features/uplink.md)).
- Do not log the `Sec-WebSocket-Protocol` header: it carries the browser token.

## The Docker image

- **Who runs as whom.** The container starts as root; the server and agents run as uid 1000 (`node`; `bypassPermissions` refuses root). At start the entrypoint gives uid 1000 the top (never recursively, never through a symlink) of `$HOME`, the folder above `$GONOGO_HOME`, `$CLAUDE_CONFIG_DIR` and the working directory, but only those that are root-owned mount points (a folder Docker created as `root:root`), and logs it. Root-owned regular files and folders in `/home/node` go to uid 1000 too. PID 1 (`tini`) stays root. `--user 1000:1000` (or compose `user:`) skips all of it: nothing is chowned, and an unwritable home gets a warning with the `chown` to run. A self-update from an older image makes the copy start as root too; its helper runs as uid 1000.
- **`docker exec` starts as root.** `gonogo` drops to uid 1000 itself; for `gh auth login`, `opencode models`, `pi` or anything writing in the home or in `XDG_CONFIG_HOME` use `docker exec -u node ...`, or the files are root's. The next start gives uid 1000 back the root-owned files and folders inside the home and inside `XDG_CONFIG_HOME` (regular files with one link and directories, never across a mount, never through a symlink).
- **Seed mode** (on) answers Claude Code's five first-run dialogs (theme, login method, folder trust, bypass warning, API key) so a fresh container does not stop. It records folder trust for every folder an agent is hired into, except `/`, your home and folders holding either or the state: **add only repositories you trust**. It sets `IS_DEMO=1` for each `claude` (hides account name and organisation) and moves `ANTHROPIC_API_KEY` out of the agent's environment into an `apiKeyHelper`.

- **A forced pointer is a message of yours on a screen gonogo can read.** After 60 s with no input box on screen gonogo types the pointer plus Enter, but only for your own messages, only when the screen shows no dialog or permission prompt and the hooks say idle, and the audit log says it did. Another agent's message waits for you instead: a typed Enter could answer a dialog, and any process an agent runs can write what it likes to its terminal, so what a terminal reports about itself is not enough to type blind.

- **What the terminal reports about itself is a hint, never a permission.** Claude Code tells its terminal its state over OSC 7501 (working, idle, done, blocked, error), and gonogo answers its probe and reads it. Any process an agent runs can write the same text to the same terminal, so a report can make gonogo more careful (hold a message, never force a pointer past a `blocked`, tell you) and never less: it never types, clears a dialog or `needs_you`, clears a sign-in problem, or fires, restarts or hires an agent. A sign-in problem comes from the hook (`StopFailure` with `authentication_failed` and its kin) and is cleared only by a good turn. Each hold on a guess says so ("guessed: its terminal reports blocked") and writes a line in the audit log.

- **A public name is not answered until its login and second factor stand.** On a first install with `--allow-host <public name>` (or a `--host` other machines can reach) gonogo starts, so the account can be made, and serves requests of the `public` class a fixed `503` on every door until the account and the second factor are on. Who is `public` is the login's own rule (the more public of Host and address; a forwarded address only from a trusted proxy), so a request cannot talk its way out of it, and the local socket is never gated. A proxy on this machine that rewrites the Host to a local name and drops its forwarding headers looks local, here as for the login's classes (docs/features/login.md, "Not seen"): the public name arriving with its own Host is gated. So a hand-made front proxy must keep the `Host` it was asked for or set `X-Forwarded-For` (the configs of `gonogo expose` do both); one that does neither hides the internet from this gate and from the login's classes alike.

## The banner

The page shows a banner when the setup it runs in is not safe, with what to do about it: no login while gonogo can be reached beyond this machine; plain http on a network address (the password and the token travel in the clear); a public IP address in the allow-list; a public name with no second factor; a trusted proxy that is a public address or a range; agents that work without asking outside a sandbox (by name); a project folder that is or holds gonogo's own folder; a remote full-scope API key older than 90 days or that never expires (by name); update checks off or a newer release out; the Docker socket mounted. `GET /api/exposure/findings` lists them for your login (a key or a terminal login gets 403: the list is a map of the weak spots). A finding carries names, hosts and counts, never a secret. Dismiss one and it stays hidden for good (`<home>/exposure-dismissed.json`, at most 50, the oldest go first); its id is a hash of its kind and its subject, so a new host, key or agent shows the banner again. Only your own login can dismiss.
