---
description: "From install to the first finished piece of work: start gonogo, make your login, say what you want built, answer what it asks, and see what changed."
pageClass: countdown
---

# Getting started

gonogo is a web page for coding agents. You run it on your own computer, say what you want built, and an agent such as Claude Code does the work in a folder you choose. This page goes from nothing to your first finished piece of work, one step after the other.

You start with one agent, called **FLIGHT**, and one box to type in. This is the screen you will see:

<SimpleRoomMock class="doc-mock" />

Every part of this screen: [The Simple room](../features/simple-room.md). New words: [Glossary](./glossary.md).

<div class="t-step">

## Before you start

You need three things:

- **An agent that is signed in.** Run `claude` once in an ordinary terminal and finish its sign-in (theme, login). gonogo starts it for you, but one that never ran stops at its own first questions.
- **Node 24 or newer, and `git`.** Or Docker.
- **macOS or Linux** (glibc 2.28 or newer).

gonogo is free. The agent uses your own plan or API key, as it does in your terminal.

::: details Other engines, platforms, install problems
- Another agent CLI instead of `claude`: [Engines](../features/engine-bay.md); how far each was checked: [What was not verified](../reference/not-verified.md). The list of tool calls and the limit on agents at once need hooks (Claude Code, Gemini CLI, opencode, pi).
- Alpine (musl): not supported natively. The terminal library crashes on spawn, even with gcompat. Use the [Docker image](./docker.md). Without gcompat `gonogo` stops at once ("Failed to load native module: pty.node") and says so; with it, `gonogo doctor` runs a spawn test and reports the crash. Not Windows. Do not install with `--no-optional`: the terminal library's binary is an optional package, and without it `gonogo` exits with code 1.
- `EACCES ... mkdir '/usr/local/lib/node_modules/@ulm0'` on `npm i -g`: use nvm or fnm, or `npm config set prefix ~/.npm-global`, then `export PATH=~/.npm-global/bin:$PATH` (add that line to `~/.bashrc` or `~/.zshrc`, or `~/.profile` under ash or sh, to keep it).
:::

</div>

<div class="t-step">

## Install and start it

Go to the folder of your project first, or make a new one: FLIGHT builds in the folder you start gonogo in. You can change it later on the page. `git init` is for a new folder: with git, the page can show you what changed.

**With npm**

```
npm i -g @ulm0/gonogo@latest
mkdir -p ~/projects/shop && cd ~/projects/shop
git init
gonogo
```

Leave that terminal open: gonogo runs until you stop it. To keep it running on its own, started at login or boot, use `gonogo service install` ([Run it as a service](./service.md)).

Other ways: `brew install ulm0/tap/gonogo`, or from a clone `pnpm install && pnpm build && pnpm start`. [Options](../reference/configuration.md#options) follow the command (`--port 7780`).

::: details pnpm dlx
`pnpm --config.minimum-release-age-exclude=@ulm0/gonogo dlx @ulm0/gonogo@%VERSION%`. Use the scoped name (the unscoped `gonogo` on npm is another project and would run with your credentials) and the version: where `minimumReleaseAge` is set, pnpm refuses a young release or picks an older one for `@latest`.
:::

**With Docker**, get the credential first. On a computer where `claude` is signed in run `claude setup-token`: it opens a browser to sign in, then prints the token. Keep the token. An `ANTHROPIC_API_KEY` works too; use one of the two. Then, in an empty folder:

```
export CLAUDE_CODE_OAUTH_TOKEN=PASTE_THE_TOKEN_HERE
curl -fsSLO https://raw.githubusercontent.com/ulm0/gonogo/v%VERSION%/compose.yaml
docker compose up -d
sleep 5; docker compose logs gonogo
```

The setup link of the next step is among the last lines of the log.

::: danger Root on the host
**The compose file mounts the host's Docker socket: root on the host for every agent in the container** ([Docker](./docker.md#clean-room-in-the-container); a plain `docker run` without the socket is on that page too).
:::

::: details No credential in Docker
The card of FLIGHT says NEEDS YOU: "Claude Code isn't signed in", its terminal says `Not logged in · Run /login`, and your message waits until it is. Export the token and run `docker compose up -d` again (the account is kept). On a server without a browser use the token: `/login` in FLIGHT's terminal needs one. A wrong token looks different: `Remote managed settings failed to load (authentication rejected (401))`, and your message is still "delivered". When `/login` shows a sign-in URL in the terminal, click or tap it to open it, or press `c` to copy it (the terminal says what it copied). A long URL wraps over many rows; a wider window shows more of it.
:::

</div>

<div class="t-step">

## Open the setup link {#first-run}

The first start prints two lines:

```
gonogo ready: http://127.0.0.1:7777/
gonogo setup: open this link first, it makes your login (it works once, for one hour): http://127.0.0.1:7777/setup#token=<setup token>
```

The link at the end of the second line is the **setup link**. Open it in your browser. The page says **Set up the login**. The setup token is already filled in. Choose a name and a password of 12 characters or more, and press **CREATE ACCOUNT**. You are signed in, and the room opens. From now on the first address, `http://127.0.0.1:7777/`, asks for that name and password ([Login](../features/login.md)).

::: warning Treat the setup link as a password
Who opens it first owns this gonogo, and gonogo runs programs on your computer.
:::

::: details The link is gone, or it no longer works
The setup token is also in the file `~/.gonogo/setup-token` (in Docker `/state/gonogo/setup-token`): open `http://127.0.0.1:7777/setup` and paste it. After one hour it no longer works: stop gonogo and start it again, and it prints a new link.
:::

::: details Your browser is on another computer (NAS, VPS)
gonogo listens on `127.0.0.1` only. On your own computer run `ssh -L 7777:127.0.0.1:7777 you@host`, then open the setup link there. Tailscale or a proxy: [Exposing gonogo safely](../https.md). The setup page answers only on the computer itself and your local network. Scripts and `gonogo tui` use the local socket, or a key (`gonogo auth key add <name> --remote`).
:::

</div>

<div class="t-step">

## Say what you want built

The first screen asks one question: **What do you want built?** Under the box it says where FLIGHT builds (**Builds in**, with **Change**) and what it may spend (**Spending: no limit**, with **Set a limit**).

Look at the card of FLIGHT once before you type. At its first start the agent can ask a question of its own, such as "do you trust this folder". Then the card says NEEDS YOU and shows its terminal: answer there, as you would in your own terminal.

Then say what you want, in your own words, and press **SEND** or Enter:

```
Make a page for my shop with a contact form. Use plain HTML.
```

The line under the box says "Sent. FLIGHT is working on it." The card shows your message, and the answer when it is there.

</div>

<div class="t-step">

## Say go or no-go

FLIGHT asks you before it changes a file or runs a command. The card then says **ASKS FOR A GO**, names what it wants to do, and has two keys:

- **GO**: yes, do it.
- **NO-GO**: no, do not.

Its terminal is open under the keys, so you can read the whole question first. FLIGHT waits until you answer. To be asked less often, go to **Settings**, **Agents**, **Tool permissions** ([Permissions](../features/permissions.md)).

</div>

<div class="t-step">

## See what it built

When FLIGHT is done, the card says FINISHED, with its answer and, in a git repository, how many files changed.

- **See changes** opens the changes, file by file. A new file says UNTRACKED: git does not know it yet.
- **Open files** stands there instead when nothing changed, or when the folder has no git. It opens the files of the folder.
- **Open terminal** shows the agent at work, as in your own terminal.

The files are in the folder that **Builds in** names, on the computer that runs gonogo. For a web page: open the file in Files, press **Copy path**, and paste the path in the address bar of a browser on that computer.

Is something not right? Say it in the same box. FLIGHT still knows what you said before.

</div>

<div class="t-step">

## Set a limit

Press **Set a limit** under the box, type the dollars for one day, and press **Set limit**. The line then says, for example, "Spending: at most $5 a day". At the limit gonogo stops the agents.

The amount is an estimate at list prices, not a bill. On a plan it is not what you pay; there the limit is only a brake. Limits per week or in tokens: [Budget](../features/propellant.md).

</div>

## What next

- **A bigger job, more agents.** Press **Show the full room** at the foot of the page. There you hire more agents, each with its own job, and see all of them at once ([The room](./the-room.md)). **Simple view** brings this first screen back.
- **On your phone.** gonogo works there too, once the phone can reach it ([Exposing gonogo safely](../https.md)).
- **Help.** The **?** key explains the words of the page. `gonogo doctor`, in a terminal, lists the agent programs it found and what is wrong.

<style>
/* seven steps: the count of a countdown page starts at four (custom.css) */
.countdown.countdown .vp-doc { counter-reset: t-minus 7; }
</style>
