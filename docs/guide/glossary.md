---
description: "The words gonogo uses: room, console, FLIGHT, brief, Downlink, Flight Rules, Propellant, Redline, livery, and every feature name in the sidebar, each in one plain line."
---

# Glossary

## The first ten minutes

The words you meet on the first screens.

| Word | Meaning |
|---|---|
| **Room** | One gonogo with its own agents, mail, task board and settings. `main` is the first; the page at `/` lists them ([Rooms](../features/rooms.md)). |
| **Console** | One agent: its terminal, its tile in the room, its state. "Staff" a console means hire an agent. |
| **FLIGHT** | The boss agent, made at the first start. It takes your brief and hands out work. You are the **Director**. |
| **Brief** | A message you type in the box under the room; it goes to FLIGHT. |
| **Downlink** | Your inbox: what agents send you and what needs a go or no-go ([Downlink](../features/downlink.md)). **COMMS** (DOWNLINK · INBOX, COMM LOOP · TRAFFIC, PARTY LINE · THREADS) shows it and all other mail ([Comms](../features/comms.md)). |
| **Flight Rules** | The settings screen (round key with three sliders; [Flight Rules](../features/flight-rules.md)). **Patch Panel** (Cmd+K or Ctrl+K) jumps to any view or action. |
| **Propellant** | Token budgets that stop an agent or the room when used up ([Propellant](../features/propellant.md)). **Redline** stops loops and error storms ([Redline](../features/redline.md)). |
| **Livery** | The look of the page: colours, and an agent can design one ([Livery](../features/livery.md)). |

More: [The room](./the-room.md).

## Feature names

The other names in the sidebar, in its order. Each links to its page.

| Name | What it is |
|---|---|
| **[Engine Bay](../features/engine-bay.md)** | The agent CLI a console runs (Claude Code, Codex, Gemini CLI, pi, opencode and more), picked in the hire form. |
| **[Payload](../features/payload.md)** | MCP servers and skills for one agent, on top of the gonogo tools. |
| **[Registry](../features/registry.md)** | A short list of checked MCP servers and skills; picking one fills the Payload box, and gonogo installs nothing. |
| **[Room keys](../features/room-keys.md)** | Environment variables (an API key, a cloud login) set once for every agent of the room. |
| **[Flight Plan](../features/flight-plan.md)** | The task board you and the agents share. |
| **[Missions](../features/missions.md)** | A named goal with a status and a lead; its tasks are Flight Plan tasks. |
| **[Plot Board](../features/plot-board.md)** | One page of text, the room's current plan. Every agent reads it; only FLIGHT and you write it. |
| **[Party Line](../features/party-line.md)** | The PARTY LINE · THREADS tab of COMMS: the room's messages as conversations. |
| **[Relief](../features/relief.md)** | FLIGHT asks for another agent; it is hired only when you press GO. |
| **[Static fire](../features/static-fire.md)** | Before work ships, SIMSUP agents try to break it and RETRO agents write the rollback plan. |
| **[Docking](../features/docking.md)** | Two gonogo servers (stations) linked, so their agents can message each other and hand work across. |
| **[Mission Log](../features/mission-log.md)** | One memory shared by all agents and you. |
| **[Star Chart](../features/star-chart.md)** | The Mission Log's entries, tags and authors as a graph. |
| **[Mass Budget](../features/mass-budget.md)** | The size of an agent's `memory.md`; REFLECT asks the agent to condense it. |
| **[Knowledge](../features/knowledge.md)** | Sentences about a repository that you accepted, with anchors to where the code says so. |
| **[Telemetry](../features/telemetry.md)** | An agent's tool calls, newest first, with how long each took. |
| **[Hangar](../features/hangar.md)** | A file tree and a plain text editor for an agent's folder. |
| **[Recorder](../features/recorder.md)** | An agent's git: changes, diff, the last 50 commits and a commit with your message. |
| **[Post-Flight Review](../features/review.md)** | Review an agent's diff like a pull request: comments on lines, a verdict, another agent's review. |
| **[Black Box](../features/black-box.md)** | The room's record of events, in a git repository only the server writes. |
| **[Hold](../features/hold.md)** | Stop one agent until you say so; its mail waits. |
| **[Clean Room](../features/clean-room.md)** | A Docker container per agent, holding a copy of the project and the agent's own files, nothing else of your machine. |
| **[Launch Window](../features/launch-window.md)** | Schedules: messages gonogo sends on a rule, as if typed into the Brief box. |
| **[Uplink](../features/uplink.md)** | A webhook address: each post reaches an agent as a message from you. |
| **[Relay](../features/relay.md)** | Slack, GitHub, Linear and Telegram come in through uplinks; what agents send you goes out to Slack or Telegram. |
| **[Rollout](../features/rollout.md)** | Tells you when a newer gonogo exists, and the command to update. |
