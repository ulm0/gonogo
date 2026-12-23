---
description: "Install gonogo with npm, Homebrew or Docker, make the account on the first run, and staff your first coding agent in a few minutes."
pageClass: countdown
---

# Getting started

Run coding agents (Claude Code, Codex, Gemini CLI and more) as real CLIs in terminals you watch from a browser tab; they message each other and share a task board. New words: [Glossary](./glossary.md).

<div class="t-step">

## Before you start

Run `claude` once in an ordinary terminal and finish its sign-in (theme, login). gonogo starts it for you, but one that never ran stops at its own first-run dialogs inside the web terminal. You also need Node 24+, `git`, and macOS or Linux (glibc 2.28+).

::: details Other engines, platforms, install problems
- Another agent CLI instead of `claude`: [Engine Bay](../features/engine-bay.md); how far each was checked: [What was not verified](../reference/not-verified.md). Telemetry and Max Q need hooks (Claude Code, Gemini CLI).
- Alpine (musl): not supported natively. The terminal library crashes on spawn, even with gcompat. Use the [Docker image](./docker.md). Without gcompat `gonogo` stops at once ("Failed to load native module: pty.node") and says so; with it, `gonogo doctor` runs a spawn test and reports the crash. Not Windows. Do not install with `--no-optional`: the terminal library's binary is an optional package, and without it `gonogo` exits with code 1.
- `EACCES ... mkdir '/usr/local/lib/node_modules/@ulm0'` on `npm i -g`: use nvm or fnm, or `npm config set prefix ~/.npm-global`, then `export PATH=~/.npm-global/bin:$PATH` (add that line to `~/.bashrc` or `~/.zshrc`, or `~/.profile` under ash or sh, to keep it).
:::

</div>

<div class="t-step">

## Start it

**With npm**

```
npm i -g @ulm0/gonogo@latest
gonogo
```

It prints an address and a setup line (next step). Also: `brew install ulm0/tap/gonogo`, or from a clone `pnpm install && pnpm build && pnpm start`. [Options](../reference/configuration.md#options) follow the command (`--port 7780`).

To keep it running on its own, started at login or boot, run `gonogo service install` ([Run as a service](./service.md)). It writes a systemd unit, a LaunchAgent or an OpenRC script, with the agents in a pty host so that a reload, an Update and installing again keep them running.

::: details pnpm dlx
`pnpm --config.minimum-release-age-exclude=@ulm0/gonogo dlx @ulm0/gonogo@%VERSION%`. Use the scoped name (the unscoped `gonogo` on npm is another project and would run with your credentials) and the version: where `minimumReleaseAge` is set, pnpm refuses a young release or picks an older one for `@latest`.
:::

**With Docker**, credential first. On a machine where `claude` is signed in run `claude setup-token` (it opens a browser on that machine to sign in, then prints the token) and keep the token, or use `ANTHROPIC_API_KEY`; one of the two. Then, in an empty folder:

```
export CLAUDE_CODE_OAUTH_TOKEN=PASTE_THE_TOKEN_HERE
curl -fsSLO https://raw.githubusercontent.com/ulm0/gonogo/v%VERSION%/compose.yaml
docker compose up -d
sleep 5; docker compose logs gonogo
```

The address and the setup line are among the last lines of the log (they come a second after the container starts).

::: danger Root on the host
**The compose file mounts the host's Docker socket: root on the host for every agent in the container** ([Docker](./docker.md#clean-room-in-the-container); a plain `docker run` without the socket is on that page too).
:::

::: details No credential in Docker
FLIGHT says it needs you: "Claude Code isn't signed in", its console says `Not logged in · Run /login`, and a brief waits until it is. Export the token and run `docker compose up -d` again (the account is kept). On a server without a browser use the token: `/login` in FLIGHT's console needs one. A wrong token looks different: `Remote managed settings failed to load (authentication rejected (401))`, and the brief is still "delivered". When `/login` shows a sign-in URL in the console, click or tap it to open it, or press `c` to copy it (the console says what it copied); in a small console the URL wraps over many rows, and EXPAND shows it whole.
:::

</div>

<div class="t-step">

## First run

```
gonogo ready: http://127.0.0.1:7777/#token=<64 hex characters>
gonogo setup: open http://127.0.0.1:7777/setup and give this setup token (one use, one hour; it is also in ~/.gonogo/setup-token): <token>
```

Open `/setup`, give the setup token, a name and a password of 12+ characters: you are signed in ([Login](../features/login.md)). Once the account exists the `#token=` address stops working for good.

::: warning Treat them as passwords
**The address and the setup token are passwords: the server runs shells.**
:::

::: details Browser on another machine (NAS, VPS)
gonogo listens on `127.0.0.1` only. On your own machine run `ssh -L 7777:127.0.0.1:7777 you@host`, then open the address there. Tailscale or a proxy: [Exposing gonogo safely](../https.md). Setup is answered on this machine and your local network only. Scripts and `gonogo tui` use the local socket, or a key (`gonogo auth key add <name> --remote`).
:::

</div>

<div class="t-step">

## Staff your first console

`+ STAFF A CONSOLE`: an engine (Claude Code by default), a name (lowercase letters, digits, hyphens), a role, a working directory (absolute, must exist; the form starts with the folder gonogo was started in) and a permission mode ([Permissions](../features/permissions.md)). Type your first brief in the Brief box at the top of the room: it goes to FLIGHT. The answer shows in FLIGHT's console; an agent that messages you shows in the Downlink (the unread count on COMMS).

::: details Hire form details
Name at most 32 characters; role at most 4000; `~` is not expanded in the directory; `bypassPermissions` needs a ticked box. At most 24 agents; edits apply at the next restart. Folds: [Payload](../features/payload.md), [Clean Room](../features/clean-room.md), MODEL and CLEARANCE ([Engine Bay](../features/engine-bay.md#model)). [Rollout](../features/rollout.md) tells you about a newer gonogo.
:::

`gonogo doctor` lists the agent CLIs found.

</div>

## What you will see

The room: FLIGHT and the consoles you staffed, each with its state, the mission clock, the T-minus poll and the token budget ([The room](./the-room.md)).

<RoomMock class="doc-mock" />
