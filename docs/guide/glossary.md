---
description: "The words gonogo uses, each in one plain line, with the name it had before: room, agent, FLIGHT, Brief, Inbox, Settings, Budget (Propellant), Auto-stop (Redline), Theme (Livery) and the rest."
---

<!-- The Help panel of the app reads the tables of this page (src/client/help.ts). Keep the three columns, and the word in bold. -->

# Glossary

Most old names still work in **Jump to** (Cmd+K or Ctrl+K), and they are in the addresses of these pages, in the tools of the agents and in the files on disk.

## The first ten minutes

The words you meet on the first screens.

| Word | Old name | Meaning |
|---|---|---|
| **Room** | | One team of agents with its own messages, tasks and settings. The first is called `main`; you can make more ([Rooms](../features/rooms.md)). |
| **Agent** | Console, Crew | One coding program, such as Claude Code or Codex, that works for you in a terminal of its own. You hire it, and it keeps its name, its role and its folder. |
| **FLIGHT** | The boss | The lead agent, made at the first start. It takes your brief and hands out the work. |
| **You** | Director | The person at the page. Agents still write "the Director" when they mean you. |
| **Brief** | | What you ask for, in the box at the top of the room. It goes to FLIGHT. |
| **Answer** | | What an agent said at the end of its work. It is in the room, at that agent. |
| **Online / Offline** | Link up, Link down | Whether this page is connected to gonogo. Offline, what you see can be old; the page connects again by itself. |
| **GO / NO-GO** | | Your yes or no to what an agent asks: a permission, a hire, a vote. |
| **Console** | | The panel that shows one agent's terminal, its budget and its memory file. |
| **Messages** | Comms | One view with two tabs: Inbox and All messages ([Messages](../features/comms.md)). |
| **Inbox** | Downlink | What agents send you, and what gonogo noticed ([Inbox](../features/downlink.md)). |
| **Settings** | Flight Rules | Every setting of gonogo, in nine groups with a search field ([Settings](../features/flight-rules.md)). |
| **Jump to** | Patch Panel | Type a few letters to reach any agent, view or action ([Jump to](../features/patch-panel.md)). |
| **Budget** | Propellant | How many tokens or dollars the room and each agent may use ([Budget](../features/propellant.md)). |
| **Auto-stop** | Redline | Stops an agent by itself after a loop, an error storm or a budget that is used up ([Auto-stop](../features/redline.md)). |
| **Theme** | Livery | The look of the page: its colours, and an agent can design one ([Theme](../features/livery.md)). |

More: [The room](./the-room.md).

## Feature names

The other names you meet, in the order of the sidebar.

| Word | Old name | Meaning |
|---|---|---|
| **Engine** | Engine Bay | The CLI an agent runs (Claude Code, Codex, Gemini CLI, pi, opencode and more), picked in the hire form ([Engine](../features/engine-bay.md)). |
| **Tools and skills** | Payload | MCP servers and skills for one agent, on top of the gonogo tools ([Tools and skills](../features/payload.md)). |
| **Registry** | | A short list of checked MCP servers and skills. Picking one fills the box; gonogo installs nothing ([Registry](../features/registry.md)). |
| **Keys** | Clearance | Environment variables (an API key, a cloud login) of one agent; the ones for every agent are in Settings, Agents, Environment variables for agents ([Environment variables for agents](../features/room-keys.md)). |
| **Tasks** | Flight Plan | The task board you and the agents share ([Tasks](../features/flight-plan.md)). |
| **Mission** | | A named goal with a status and a lead; its tasks are on the task board ([Missions](../features/missions.md)). |
| **Plan** | Plot Board | One page of text, the room's current plan. Every agent reads it; only FLIGHT and you write it ([Plan](../features/plot-board.md)). |
| **All messages** | Comm Loop, Traffic | What you send the agents, what they send each other, and what they send you. Answers to a brief are not here ([Messages](../features/comms.md)). |
| **Threads** | Party Line | A switch in All messages: the same messages as conversations ([Threads](../features/party-line.md)). |
| **Hire request** | Relief | FLIGHT asks for another agent; it is hired only when you press GO ([Hire requests](../features/relief.md)). |
| **Poll** | T-minus | The agents vote go or no-go before you go ahead. |
| **Stress test** | Static fire | Before work ships, SIMSUP agents try to break it and RETRO agents write the way back ([Stress test](../features/static-fire.md)). |
| **Linked servers** | Docking, station | Two gonogo servers linked, so their agents can message each other and hand work across ([Linked servers](../features/docking.md)). |
| **Shared notes** | Mission Log | One memory shared by all agents and you ([Shared notes](../features/mission-log.md)). |
| **Get started** | Commissioning | The checklist of a new room, until you put it away ([Get started](../features/flight-rules.md#commissioning)). |
| **Graph** | Star Chart | The shared notes, their tags and their authors as a graph ([Graph](../features/star-chart.md)). |
| **Memory** | Mass Budget | The notes an agent keeps for itself, and how long they are. Condense (Reflect in old versions) asks the agent to make them shorter ([Memory](../features/mass-budget.md)). |
| **Knowledge** | | Sentences about a repository that you accepted, with the place in the code that says so ([Knowledge](../features/knowledge.md)). |
| **Tool calls** | Telemetry | What an agent ran, newest first, and how long each call took ([Tool calls](../features/telemetry.md)). |
| **Files** | Hangar | A file tree and a plain text editor for an agent's folder ([Files](../features/hangar.md)). |
| **Git** | Recorder | The git of an agent's folder: changes, diff, the last 50 commits and a commit with your message ([Git](../features/recorder.md)). |
| **Review** | Post-Flight Review | Review an agent's diff like a pull request: comments on lines, a verdict, another agent's review ([Review](../features/review.md)). |
| **Audit log** | Black Box | The room's record of events, in a git repository only the server writes ([Audit log](../features/black-box.md)). |
| **Agents at once** | Max Q | The most agents that may work at the same time ([The room](./the-room.md#positions-t-minus-max-q-and-custom-agents)). |
| **Hold** | | Stop one agent until you say so; its messages wait ([Hold](../features/hold.md)). |
| **Sandbox** | Clean Room | A Docker container for one agent, with a copy of the project and nothing else of your machine ([Sandbox](../features/clean-room.md)). |
| **Schedules** | Launch Window | Messages gonogo sends to an agent by itself, at the times you set ([Schedules](../features/launch-window.md)). |
| **Webhook** | Uplink | An address: each post to it reaches an agent as a message from you ([Webhooks](../features/uplink.md)). |
| **Chat integrations** | Relay | Slack, Telegram, GitHub and Linear come in through webhooks; what agents send you goes out to Slack or Telegram ([Chat integrations](../features/relay.md)). |
| **Update notice** | Rollout | Tells you when a newer gonogo is out, and how to update ([Update notice](../features/rollout.md)). |
