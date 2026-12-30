# Feature toggles: switch off what you do not use

<FeaturesMock class="doc-mock" />

[Settings](./flight-rules.md), **Room**, **Features** gives each feature of the room a switch. Off is really off: the key leaves the menus and [Jump to](./patch-panel.md), the server refuses its routes, agents lose its tools, background work stops. Nothing is deleted; turning it on brings the data back. To see less on the page without switching anything off, use the [Simple room](./simple-room.md). Design: [`docs/features-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/features-spec.md). Tried with the stand-in agent only ([What was not verified](../reference/not-verified.md)).

## Switch one

- Press the switch. The server's plan shows what else goes off ("Turning off Poll also turns off Stress test, which needs it."), what turns on because it is needed, and what it means for a feature that stays: turning one off, what "loses something"; turning one on, what "is on at once, and one thing more" (the agents that get its tools at their next start, say). Nothing changes until you press **Turn off** or **Turn on**; **Cancel** leaves it.
- **From its own row.** A feature that has a row in Settings is also turned on there: Theme, Closing checklist template, Hire requests, Agents at once, Chat integrations, Webhooks, Linked servers, Schedules, Knowledge and Search by meaning. While the feature is off its row stays in its place, says **Off** and has the switch **Turn on**. A plan with nothing to say is applied at once; any other is shown in the row and waits for **Turn on**. It is the same route and the same password as the row Features. Turning a feature off is in the row Features only.
- API: `PUT /api/features` with `{ off: [...] }`, then again with `confirm: true`. Apply sends the `expect` list of the plan shown; if the plan changed, 409 and nothing changes.
- **Needs:** a feature that needs another goes off with it. Stress test needs Poll; Missions needs Tasks; Graph, Knowledge anchors and Search by meaning need Shared notes; Git needs Files; Review needs Git; Chat integrations needs Webhooks.
- **Core, locked:** Agents and messages, Inbox, Audit log, Auto-stop and Hold (so ALL STOP and ALL RESUME stay), and the controls (Settings, Jump to, keys and engines). The detectors of Auto-stop have their own switch, `GONOGO_REDLINE=off`.
- **A poll that is open** blocks turning off Poll and Stress test: abort or clear it first.
- **Turning on** reaches a running agent at its next start (the plan names the agents to restart). Turning **Agents at once** off releases the messages that wait for it.
- **Saved** in `~/.gonogo/features.json`: the ids that are off, and `on`, the off-by-default features you switched on (new features are on, except pi: load your own extensions, Knowledge anchors and Search by meaning, which are off until you turn them on; unknown ids ignored). An unreadable file is kept as `.bad` and everything is on.
- `start_agent` (FLIGHT's tool for a stopped agent) is not a feature: its switch is *FLIGHT may start agents*, in Start again after a restart.

## What off does

| Surface | Effect |
|---|---|
| Page | Keys and menu lines, lines of Jump to, panels of the room and keys of an agent are hidden; an open view falls back to the Room. The panels POLL and AGENTS AT ONCE of the [room editor](../guide/the-room.md) are not drawn (the layout keeps their place); the tray shows them "off in Features" with no RESTORE |
| Server | `404` with code `feature_off` and `"... is off"`, before the handler. The address of a webhook and the calls of a linked server answer as an id that is not there |
| Agents | Tools are not listed and a call is refused (by the MCP library, in its own words). A new agent also gets them left out of `--allowedTools`; a running one keeps its list but its calls are refused |
| Background | Agents at once off: the limit is ignored, no message waits for load. Your messages as user turns off: your messages reach an agent as the pointer only, and it reads your words as data. pi: block destructive commands off: a pi agent starts without the [safety net](./pi-extras.md) from its next start. pi: todo list and /context off: the same for [these two](./pi-extras.md#the-todo-list-and-context). pi: your Claude subscription off: its models leave the list, and a pi agent with a `claude-code/` model [does not start](./pi-extras.md#your-claude-subscription). pi: load your own extensions off: a pi agent starts without [the extensions of your `~/.pi` and of the project](./pi-extras.md#your-own-extensions). Tool calls off: they are not recorded. Schedules off: they do not fire, and **one that came due is not caught up**. Chat integrations off: nothing is forwarded. Stress test off: a poll with a subject is refused |

## What can be switched

- **Switchable:** Your messages as user turns, pi: block destructive commands, pi: todo list and /context, pi: your Claude subscription, pi: load your own extensions (off until you turn it on), Agents at once, Poll, Stress test, Hire requests, Tasks, Missions, Shared notes, Knowledge anchors and Search by meaning (both off until you turn them on), Graph, Plan, Tool calls, Review, Memory, Files, Git, Schedules, Webhooks, Chat integrations, Linked servers, Theme.
- **Listed, not switchable** (the server refuses): Threads, Budget and Cost, Phone approvals.

## Limits

- Hire requests off leaves requests that already wait until they expire.
- Linked servers off stops its routes and calls; an open link is not closed.
