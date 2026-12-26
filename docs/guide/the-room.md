---
description: "The full room, part by part: the top bar, the status line, the agents, who FLIGHT is, the positions, and how messages and approvals travel."
---

# The room

A new install opens in the **Simple** room: one box, one agent ([The Simple room](../features/simple-room.md)). This page is about the **full** room, for a team of agents.

- **To get there:** press **Show the full room** at the foot of the Simple room, or go to **Settings**, **Room**, **Room view** and choose Full.
- **To go back:** press **Simple view** above the agents (on a phone **Simple**), or the same setting.

The choice is for everyone who opens this room, on every device. An install from before the Simple room opens in the full room, and so does every room you add later.

<RoomMock class="doc-mock" />

## The screen

The colour of a light says what an agent does: indigo works, green is idle, grey is stopped, saffron needs you. Sage is go; raspberry is no-go or danger. The page loads nothing from another host.

| Part | What it shows |
|---|---|
| Top bar | The logo, the version (press it to check for a newer one, [Update notice](../features/rollout.md)), Online or Offline, **Rooms**, **Messages** with the number that waits for you, **Work** (Missions, Tasks, Shared notes, Schedules), **Jump to…** (Cmd+K or Ctrl+K), **Settings**, **?** for help, and **…** (Theme, Audit log, Docs, Account, Log out) |
| Status line | Your last brief, the activity, the poll, how many agents may work at once, and the budget. Press one to open its panel |
| Brief FLIGHT | The box for what you want done. Cmd+B or Ctrl+B goes to it from any screen |
| Needs you | One block for each agent that asks for something and for each [hire request](../features/relief.md). **GO** and **NO-GO** answer the question in that agent's terminal |
| Get started | The first steps of a new room. **Put away** hides it; **Settings**, **Room**, **Get started** shows it again |
| Agents | One tile for each agent, and the open positions. **+ Hire agent** and a press on an open position open the hire form. **Layout** changes what stands where |
| The panel of one agent | Press a tile. State, **Edit**, **Open files** ([Files](../features/hangar.md)), **Open git** ([Git](../features/recorder.md)), **Hold**, **Restart**, **Stop**, its last answer, its terminal, its budget, its memory ([Memory](../features/mass-budget.md)), its tool calls and its messages |
| Messages | Two lists: **Inbox**, what agents send you and what gonogo noticed, and **All messages**, with a switch to **Threads** ([Messages](../features/comms.md)) |
| Phone (700 px and narrower) | One column, with a bar at the bottom: **Room**, **Messages**, **Work**, **Settings**, **More**. An agent opens on the whole screen |

In a terminal every key goes to the agent. Alt+Shift+T brings you back to the room.

Each view has a page of its own: [Schedules](../features/launch-window.md), [Tasks](../features/flight-plan.md), [Inbox](../features/downlink.md), [Shared notes](../features/mission-log.md), [Theme](../features/livery.md), [Jump to](../features/patch-panel.md), [Settings](../features/flight-rules.md), [Threads](../features/party-line.md), [Plan](../features/plot-board.md), [Audit log](../features/black-box.md).

## Hire an agent

Press **+ Hire agent**. The form asks for a position or none, an engine (the program the agent runs, Claude Code by default), a name, a role (what this agent does, in your words) and a working directory. The rest is under **More settings** and has good defaults.

::: details What the form accepts
- Name: lowercase letters, digits and hyphens, at most 32 characters. Role: at most 4000 characters.
- Working directory: a full path that exists. `~` is not expanded. It starts as the project folder of the room.
- At most 24 agents. A change with **Edit** applies when the agent starts again.
- Under More settings: [tool permissions](../features/permissions.md), [tools and skills](../features/payload.md), keys, a [sandbox](../features/clean-room.md), a [git worktree of its own](../features/worktrees.md). `bypassPermissions` needs a ticked box.
:::

## How messages travel

<MailPointerMock class="doc-mock" />

1. Each agent has its own settings, memory file and token, and talks to gonogo over MCP. The server writes who sent a message, so an agent cannot pretend to be another. Some of its tools: `send_message`, `list_roster`, `read_messages`, `go_nogo`, `task_list`, `task_create`, `task_update`, `mission_list`, `log_write`, `log_search`, `log_read`, `livery_submit`, `review_read`, `review_note`; only for FLIGHT: `mission_create`, `mission_update`, `board_read`, `board_write`, `hire_agent` and `fire_agent`.
2. The text of a message (at most 20000 characters) never goes through a terminal. gonogo types one line there: `gonogo: 2 new messages from ana, user. Call read_messages.`
3. It types that line only when the agent is idle, shows its input box, and has no dialog and no text of yours in it. An agent that works gets it when its turn ends; an agent that needs you gets it after your answer. A message to a stopped agent is not kept: it comes back as undelivered. gonogo knows the state from Claude Code's hooks, the window title and the screen.
4. **Your text comes first.** Text you typed in an agent's terminal holds its messages (`held: text in ana's input`) until you press Enter or Ctrl-C there, the box has been empty for 1 s, or 30 minutes pass. A line that is not confirmed in 2 s also waits for Enter or Ctrl-C in that terminal.
5. **No endless loops.** gonogo counts how far a message is from you. Yours is 0; one that an agent sends because of it is 1, and so on. After 8 steps the message goes to you and not to an agent.

Messages that wait are in memory. After a restart every agent but FLIGHT is stopped, and what was not read is shown as undelivered ([Start again after a restart](../features/autostart.md) starts the others too).

## FLIGHT {#flight-the-boss}

FLIGHT is the agent you brief, and it leads the others. The first start makes it, in the folder you started gonogo in. You can edit it but not remove it. It starts with the server, asks before it changes something, and can ask for more agents with `hire_agent`; nobody is hired until you press GO.

- In your home directory Claude Code asks whether you trust the folder at every start. Answer it in FLIGHT's terminal, or give FLIGHT a project folder with **Edit**. In Docker with seed mode a FLIGHT in the home directory does not start ([Security](../reference/security.md)).
- A question at the start (folder trust, a warning about bypass) is yours to answer in the agent's terminal. Until then the agent needs you and gets no messages. gonogo writes none of your Claude files.

## Positions, polls, agents at once, custom agents {#positions-t-minus-max-q-and-custom-agents}

- **Positions.** A position is a ready-made job: a name, a role text and a colour, all of which you can change. The names come from a mission control room: FLIGHT (lead), FAO (planner), FIDO (architect), GUIDO (backend), CONTROL (frontend), DPS (data), INCO (integrations), EECOM (infrastructure), BOOSTER (build and release), SURGEON (tests), SIMSUP (stress tests), RETRO (code review), JANITOR (cleanup), RSO (security), PAO (docs), CAPCOM (reports). When a name is taken the next agent gets a number (`guido-2`). JANITOR removes without asking only what can be made again and local branches that are merged; a worktree only when its owner is idle and says it is free. It asks FLIGHT before anything remote or irreversible, and never touches main, tags, releases, open pull requests, credentials or containers.
- **Poll** (once called T-minus). Press the poll in the status line and start one: every running agent with the gonogo tools, except FLIGHT, answers go or no-go with one sentence. The first no-go holds the poll and shows who and why; when that agent turns to go and all others are go, it reads GO, and FLIGHT is told. You can hold it, abort it (the agents are told to stand by) and clear it. A stopped agent counts as no-go. One poll at a time; a restart clears it.
- **Stress test** (once called Static fire). In the same panel: type what to test and press **Stress test**. SIMSUP agents try to break it and RETRO agents write the way back ([Stress test](../features/static-fire.md)).
- **Agents at once** (once called Max Q). How many agents with hooks (Claude Code, Gemini CLI, opencode, pi) may work at the same time: in the status line, in **Settings**, **Spending and limits**, **Agents at once**, or with `GONOGO_MAX_WORKING`. At the limit, a message from an agent to an idle agent waits (`waiting: load limit (N of M agents working)`); your messages and polls never wait. Custom agents and engines without hooks do not count.
- **Custom agents.** The position **Custom command** runs any command (words with spaces, or a JSON list of strings; at most 1000 characters; no shell) in the folder of the agent. It has no token, hooks or tools: a message to it comes back as undelivered. It says working while it prints and idle when it is quiet, and is never in a poll.

What stops an agent by itself: [Auto-stop](../features/redline.md), [Budget](../features/propellant.md), [Cost](../features/cost.md).
