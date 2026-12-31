---
description: "gonogo gives every pi agent a safety net, which blocks commands that destroy work and reads of secret files, a todo list and /context, and lets a pi agent use your Claude subscription. They come with gonogo; nothing is downloaded. The extensions of your own ~/.pi stay out until you switch them on."
---

# pi extras: safety net, todo list, Claude subscription

pi has no permission modes, no protection and no todo list of its own. gonogo already gives it [tool rules](./permissions.md). It also starts pi agents with extensions of three other projects:

| What | From | Switch |
|---|---|---|
| **Safety net**: blocks commands that destroy work | [cc-safety-net](https://github.com/kenryu42/cc-safety-net) (MIT) | **pi: block destructive commands** |
| **Todo list** and **`/context`** | [pi-code](https://github.com/ilovepixelart/pi-code) (MIT), these two parts only | **pi: todo list and /context** |
| **Your Claude subscription** as a model provider, only for an agent whose model starts with `claude-code/` | [pi-claude-code](https://github.com/earendil-works/pi-claude-code) (MIT) | **pi: your Claude subscription** |

- **All three are on.** Each switch ([Settings](./flight-rules.md), **Room**, **Features**) is one for the room and applies at each agent's next start.
- **Nothing is downloaded.** The files come inside gonogo. At each start they are copied to `~/.gonogo/agents/<name>/pi-packages/`, so an edit there does not last. `~/.pi` and your project are not touched.
- **Which version:** `gonogo doctor` prints it under pi (`pi extensions in this install: …`). Each gonogo release takes the newest release of the first two. pi-claude-code has no releases: it takes the head of its `main` branch, and doctor shows the commit after the `+`.

## gonogo inside pi

gonogo's own extension is in every pi agent and keeps a direct line to gonogo. Nothing to set up.

- **Your messages go straight in.** They do not pass through the input box, so text you left half typed there stays as it is and holds nothing back. While pi works, a message waits for the end of the turn.
- **GO and NO-GO answer one question**, the one you saw, and not whatever is on the screen by then. You can still answer in the terminal.
- **A NO-GO can say why.** Write it in the field beside the keys (500 characters): the agent reads it as the reason. After a GO the agent reads that the call waited for you.
- **When the line is down**, gonogo types into the terminal as before, and the reason field is not there. A question is never answered because a line dropped: it stays open.

With the switch **pi: tasks and plan in its console** (on; [Settings](./flight-rules.md), **Room**, **Features**; from the agent's next start):

| In pi's terminal | |
|---|---|
| A line above the input box | the agent's task in hand and how many messages wait |
| `/tasks` | the open [tasks](./flight-plan.md) of the room |
| `/inbox` | the messages waiting for this agent; they stay unread |
| `/done [t12] [note]` | marks a task of this agent done; without a number, the one it is doing |
| `/log <words>` | searches the [Shared notes](./mission-log.md) |

The commands use no tokens. At the start of a turn that a message begins, the agent also gets its open tasks and the room's [plan](./plot-board.md) (its first 1,500 characters), only when they changed since it last got them. That costs those tokens; the switch turns it off.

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
- **If you have pi-code, another `todo` tool or a command of one of these names in your own pi** and [your own extensions load](#your-own-extensions), yours is used.
- **The rest of pi-code is not shipped.** Its subagents, monitor, hooks and MCP support run commands that your tool rules do not see.

## Your Claude subscription

A pi agent can run on your Claude Pro or Max plan instead of an API key: pi hands each request to the `claude` program, which sends it with your login. pi keeps the conversation and runs the tools, so the [tool rules](./permissions.md), the safety net and [Tool calls](./telemetry.md) work as for any pi agent.

> **Experimental.** That is what its authors call it. Such use counts against your plan's limits today; Anthropic announced in 2026 that it would bill it apart, then put that on hold. It may also refuse a request as third-party use. Nothing changes for you until you pick one of these models.

**To use it:**

1. Install Claude Code on this machine and sign in: `claude auth login`.
2. In the agent's form, choose the engine **pi** and a model that starts with `claude-code/`, such as `claude-code/claude-opus-5-5`. The list has them once `claude` is signed in (**Refresh** asks again). It has the names that pi-claude-code knows; another full name, such as `claude-code/claude-sonnet-5-5`, can be typed.

**The prefix decides.** No other pi agent loads the extension, so a short name such as `sonnet` cannot land on your subscription. An agent with no model in its form or from the room keeps the `claude-code/` model of the conversation it resumes, chosen inside pi with `/model`.

**The agent does not start**, and its panel says why, when it could never work. The form warns about what it can see:

| Reason | What to do |
|---|---|
| The switch is off | turn it on, or pick another model |
| `claude` is not on the PATH (outside a sandbox) | install Claude Code. A copy [updated from the page](./engine-updates.md) is not used: the one on the PATH is |
| `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_FOUNDRY_API_KEY` or `CLAUDE_CODE_USE_BEDROCK`, `_VERTEX`, `_FOUNDRY` is set, in the agent's or the room's keys or in gonogo's environment | remove it. These send Claude Code somewhere else than your plan. (`ANTHROPIC_API_KEY` may stay: Claude Code does not get it.) |
| A [Sandbox](./clean-room.md) that [keeps the Anthropic API key out](./egress.md), with such a key | *Leave it in the container*, remove the key, or use an `anthropic/` model. The proxy does not take a subscription |
| pi-claude-code is missing from the install, or this pi cannot load it | reinstall gonogo, or update pi |

**Signed out:** the agent starts and asks you to sign in with `claude auth login`; pi's own `/login` does not do it. **In a sandbox** your login is not there: give the agent the key `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token` makes one).

**Budgets count it at list price**, as for Claude Code agents: dollars show what the tokens would cost through the API, not a charge. The provider is `claude-code` in the [Cost](./cost.md#by-engine-provider-and-model) table. Use the full model name: `claude-code/default`, or a short one such as `claude-code/opus`, has no price of its own and counts at the highest price. The [plan quota](./quota.md) gets no number from these agents.

If Claude reports that a request was charged to usage credits instead of your plan, the extension stops the turn. The key `PI_CLAUDE_CODE_ALLOW_USAGE_CREDITS=1` allows it.

## Your own extensions

**gonogo's pi agents do not load the extensions you installed in pi.** An extension can run commands, add tools and start other agents, and gonogo's rules do not see what it does by itself. Only pi's built-in extensions and those of gonogo load. The pi you start yourself is not changed.

To load yours too: [Settings](./flight-rules.md), **Room**, **Features**, **pi: load your own extensions**. It is off until you turn it on, is one switch for the room, and applies at each agent's next start.

| With the switch off | |
|---|---|
| Extensions in `~/.pi/agent/extensions`, in `settings.json`, and in packages you installed | not loaded |
| Extensions of the project (`.pi/extensions`, `.pi/settings.json`), in a [Sandbox](./clean-room.md) too | not loaded |
| What such an extension adds: tools, commands, shortcuts, a model provider or its login | gone. An agent whose model comes from such a provider does not start, and its panel names this switch: pick another model or turn the switch on. The model list leaves those models out |
| Your logins, `models.json`, `settings.json`, `mcp.json` and its servers | work |
| Skills, prompt templates and themes, also those in packages you installed | work |
| pi's built-in extensions (`mcp`, `codemode`, `tool-search`, `llama.cpp`) | load, also one that you disabled in `pi config` |

## When one cannot load

An agent still starts. gonogo asks each new pi version once whether it can load the extensions. One that it cannot load, or whose files cannot be copied, is left out and the Inbox says so. The same goes for a built-in extension that a later pi no longer has. The one exception is an agent with a `claude-code/` model, which does not start without [its extension](#your-claude-subscription). If the files are missing from the install, the Inbox and the log say so. That can happen when an update replaced gonogo's folder while it ran: restart gonogo. If it comes back, reinstall it. (`gonogo doctor` looks at the install it is run from, not at the gonogo that runs.)

## Limits

- **The safety net is a seat belt, not a wall.** It reads the command line. A script (`bash x.sh`) or a program (`python3 -c …`) that deletes files is not seen, and an agent that runs scripts can edit the policy file in its own folder. For a wall, use a [Sandbox](./clean-room.md).
- In a Sandbox the pi of the image is not asked whether it can load the extensions. If it cannot, that agent does not start.
- With your own extensions switched on, a call one of their tools makes is judged by its name only, and what an extension does outside a tool call is not judged at all.
- A built-in extension that a later pi adds loads only after a gonogo release that knows it.
- The effort setting may have no effect on a `claude-code/` model: an open report of pi-claude-code says so. Not checked.
- With your own extensions switched on and pi-claude-code among them, gonogo's switch being off does not stop a `claude-code/` agent: yours answers.
- Only pi agents have them. Claude Code and opencode do not.
- Not run: a real Sandbox, a real model, a real Claude login through pi. See [What was not verified](../reference/not-verified.md).
