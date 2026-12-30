---
description: "gonogo gives every pi agent a safety net, which blocks commands that destroy work and reads of secret files, a todo list and /context. They come with gonogo; nothing is downloaded. The extensions of your own ~/.pi stay out until you switch them on."
---

# pi extras: safety net, todo list, /context

pi has no permission modes, no protection and no todo list of its own. gonogo already gives it [tool rules](./permissions.md). It also starts every pi agent with parts of two extensions of other projects:

| What | From | Switch |
|---|---|---|
| **Safety net**: blocks commands that destroy work | [cc-safety-net](https://github.com/kenryu42/cc-safety-net) (MIT) | **pi: block destructive commands** |
| **Todo list** and **`/context`** | [pi-code](https://github.com/ilovepixelart/pi-code) (MIT), these two parts only | **pi: todo list and /context** |

- **Both are on.** Each switch ([Settings](./flight-rules.md), **Room**, **Features**) is one for the room and applies at each agent's next start.
- **Nothing is downloaded.** The files come inside gonogo. At each start they are copied to `~/.gonogo/agents/<name>/pi-packages/`, so an edit there does not last. `~/.pi` and your project are not touched.
- **Which version:** `gonogo doctor` prints it under pi (`gonogo adds: …`). Each gonogo release takes the newest ones.

## The safety net

It works in every mode, Bypass too. A block is final: no GO and no `allow` rule lets the call through.

| | In the main checkout | In a linked worktree ([Worktrees](./worktrees.md), [Sandbox](./clean-room.md)) |
|---|---|---|
| `git reset --hard`, `git clean -fd`, `git restore <file>`, `git checkout -- <file>` | blocked | run |
| `git push --force`, `git branch -D`, `git stash clear` | blocked | blocked |
| `rm -rf` outside the project, `find … -delete` | blocked | blocked |
| Reading or writing `.env` and keys such as `~/.ssh/id_rsa` | blocked | blocked |
| `rm -rf build`, `git push --force-with-lease`, `git merge --abort`, `git rebase --abort`, `.env.example` | run | run |

A policy file of cc-safety-net in the repository can only make it stricter. Your own `~/.cc-safety-net` is not read for these agents.

What you see:

- The blocked call in [Tool calls](./telemetry.md), marked failed. Many in a short time trip [Auto-stop](./redline.md), as any failed call does.
- The reason, in the agent's terminal. The agent reads it too. Its log of blocked calls is in `agents/<name>/.cc-safety-net/` (kept 7 days).

## The todo list and /context

- **The agent keeps a list** with its `todo` tool when the work has several steps. pi shows it in the terminal, above the input box. It is not the room's [Tasks](./flight-plan.md), and the page does not show it.
- **You can type in the terminal:** `/todos` shows the whole list, `/todos-widget off|compact|full` says how much of it stays on the screen, `/context` says how much of the model's context is used. Close `/todos` with Escape: a message to the agent that arrives while it is open can get lost.
- **It never asks you.** The gate knows the tool as `TodoWrite`, as in Claude Code: a `deny` rule with that name stops it, and Tool calls shows it so.
- **If you have pi-code or another `todo` tool in your own pi** and [your own extensions load](#your-own-extensions), that one is used.
- **The rest of pi-code is not shipped.** Its subagents, monitor, hooks and MCP support run commands that your tool rules do not see.

## Your own extensions

**gonogo's pi agents do not load the extensions you installed in pi.** An extension can run commands, add tools and start other agents, and gonogo's rules do not see what it does by itself. Only pi's built-in extensions and those of gonogo load. The pi you start yourself is not changed.

To load yours too: [Settings](./flight-rules.md), **Room**, **Features**, **pi: load your own extensions**. It is off until you turn it on, is one switch for the room, and applies at each agent's next start.

| With the switch off | |
|---|---|
| Extensions in `~/.pi/agent/extensions`, in `settings.json`, and in packages you installed | not loaded |
| Extensions of the project (`.pi/extensions`, `.pi/settings.json`), in a [Sandbox](./clean-room.md) too | not loaded |
| What such an extension adds: tools, commands, shortcuts, a model provider or its login | gone. An agent whose model comes from such a provider does not start: pick another model or turn the switch on. The model list leaves those models out |
| Your logins, `models.json`, `settings.json`, `mcp.json` and its servers | work |
| Skills, prompt templates and themes, also those in packages you installed | work |
| pi's built-in extensions (`mcp`, `codemode`, `tool-search`, `llama.cpp`) | load, also one that you disabled in `pi config` |

## When one cannot load

An agent still starts. gonogo asks each new pi version once whether it can load the extensions. One that it cannot load, or whose files cannot be copied, is left out and the Inbox says so. The same goes for a built-in extension that a later pi no longer has. If the files are missing from the install, the log and `gonogo doctor` say so: reinstall gonogo.

## Limits

- **The safety net is a seat belt, not a wall.** It reads the command line. A script (`bash x.sh`) or a program (`python3 -c …`) that deletes files is not seen, and an agent that runs scripts can edit the policy file in its own folder. For a wall, use a [Sandbox](./clean-room.md).
- In a Sandbox the pi of the image is not asked whether it can load the extensions. If it cannot, that agent does not start.
- With your own extensions switched on, a call one of their tools makes is judged by its name only, and what an extension does outside a tool call is not judged at all.
- A built-in extension that a later pi adds loads only after a gonogo release that knows it.
- Only pi agents have them. Claude Code and opencode do not.
- Not run: a real Sandbox, a real model. See [What was not verified](../reference/not-verified.md).
