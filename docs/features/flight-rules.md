# Settings and Get started

<FlightRulesMock class="doc-mock" />

**Settings** (called Flight Rules before 0.29) holds the settings of the room. Open it with the key **Settings** in the top bar (at the bottom on a phone), or from [Jump to](./patch-panel.md). There are seven groups and one is open at a time. Each setting is a row with its name, what it is now, and **Edit**, which opens the setting in place. The settings are kept on the server, so every device shows the same; only the row **This browser** is for the browser you use. Design: [`docs/shell-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/shell-spec.md).

A row of a feature that is [switched off](./features.md) is not shown, or says that it is off.

## Room

| Row | What |
|---|---|
| Room view | **Simple** or **Full** ([The Simple room](./simple-room.md)) |
| Theme | the theme in use, and the key to choose one ([Theme](./livery.md)) |
| Project folder | the folder your agents work in ([Rooms](./rooms.md)) |
| Tab name | name in the browser tab title (`<name> · gonogo`, `(3) <name> · gonogo` with unread items). Kept on the server, up to 40 characters, control characters removed; empty restores the default (`GONOGO_STATION`, else `gonogo`). `GET` and `PUT /api/tab-name` `{ "name": "..." \| null }`, file `<home>/tabname.json` |
| Room rules | your text for every agent of the room, sent in the role text of each agent at the start of a session ([Room rules](./door.md)). Changing it asks for the password again; it shows its size in bytes against the 8 KiB cap |
| Closing checklist template | the list every new mission copies ([Missions](./missions.md#the-closing-checklist)), with the same cap and the same password |
| This browser | the switch for [notifications](./notifications.md), **Push to this device** ([phone app](./mobile.md)), **Show Get started again** |

## Agents

| Row | What |
|---|---|
| Agents | every agent with **Edit** (directory, role, engine, permission mode, tools and skills). The budget of one agent is in its own panel |
| Engine, model and effort | what an agent starts with when it has none of its own: the engine, the model per engine and per position, the effort, the permission mode, the sandbox type ([Engine](./engine-bay.md#model)) |
| Tool permissions | what an agent may do without asking, must ask about, or never does ([Tool permissions](./permissions.md)) |
| Tools and skills | MCP servers and skill folders every agent gets; an agent's own win and it can switch one off ([Tools and skills](payload.md)). No value is shown after saving |
| Global MCP servers | the servers of your own Claude Code ([Global MCP servers](./global-mcp.md)) |
| Auto-review | reviews of your pull requests ([Auto-review](./auto-review.md)) |
| Skills registry | the skill folders of the room and of each agent, who gets which, and the key to add or remove one of the room's. **Add from the list**, here and in Tools and skills, picks a checked entry ([Registry](registry.md)) |
| Subagents | how many helpers a Claude Code agent may start ([Subagents](./subagents.md)) |
| Co-author and PR footer | the line in the commits and the pull requests of the agents ([Co-author line](./coauthor.md)) |
| Sandbox API key | whether the API key stays out of the container of a sandbox ([Sandbox API key](./egress.md)) |

## Budget and limits

| Row | What |
|---|---|
| Agents at once | how many agents may work at the same time (called Max Q before) |
| Budget: tokens and dollars | the limits of the room ([Budget](./propellant.md), [Cost](./cost.md)) |

These are the panels of the room itself: a limit set here is the limit you see there.

## Automation and connections

| Row | What |
|---|---|
| Schedules | the same list as the page [Schedules](./launch-window.md), which also has the history |
| Webhooks | addresses that turn a post into a message ([Webhooks](./uplink.md)) |
| Chat integrations | Slack, Telegram, GitHub, Linear ([Chat integrations](./relay.md)) |
| Linked servers | links to another gonogo ([Linked servers](./docking.md)) |
| Start again after a restart | which agents start with gonogo ([Start again after a restart](./autostart.md)) |

## Knowledge

| Row | What |
|---|---|
| Switch and repositories | what must stay true about a repository ([Knowledge](./knowledge.md)) |
| Semantic search | search of the Shared notes by meaning ([Search by meaning](./semantic-search.md)) |

## Security

| Row | What |
|---|---|
| Login, sessions, API keys, second factor | your account ([Login](./login.md)) |
| Room keys | environment variables (a Bedrock login, say) every agent gets; an agent's own key wins; an agent in a sandbox gets only the keys switched on for it ([Room keys](room-keys.md)). No value is shown after saving |
| Phone approvals | answer an agent from your phone ([Phone approvals](./phone-approvals.md)) |
| Hold all agents | **ALL STOP** and **ALL RESUME** ([Hold](./hold.md)) |
| Hire requests | what FLIGHT may hire without asking you ([Hire requests](./relief.md)) |

## System and update

| Row | What |
|---|---|
| Version and update check | the version that runs, and **CHECK NOW** ([Update notice](./rollout.md)) |
| Update by itself | automatic updates, for the Docker install ([Update from the page](./update.md)) |
| Engines | the versions of the engines ([Engine updates](./engine-updates.md)) |
| Reload after an update | starts the new version ([Live reload](./live-reload.md)) |
| Runtime settings | some options of gonogo, for this room or for all rooms ([Configuration](../reference/configuration.md)) |
| Features | switch off what you do not use ([Feature toggles](./features.md)) |

## Get started {#commissioning}

**Get started** (called Commissioning before 0.29) is the checklist of a new room. It stands above the room while FLIGHT is the only agent, until you press **Put away**. It shows one line, the next step; **Show the steps** opens all five:

1. **Start FLIGHT:** done when FLIGHT is idle or working (past its startup questions). **Open FLIGHT** opens its terminal.
2. **Brief FLIGHT:** done when you sent FLIGHT a message. **Open the box** puts the keyboard in the brief box.
3. **Read the security note:** **Show the note** opens it and ticks the step. Its first line says whether you must do anything, such as set up your login; the other lines are only the ones that apply to you. Full story: [Security](../reference/security.md).
4. **Set a budget:** done when the room has a token limit or a dollar budget in any window. **Settings** opens the row.
5. **Pick a theme:** done when the theme is not Instrument, or once you opened Theme from this key.

**What do these words mean?** opens the help. In the [Simple room](./simple-room.md) the checklist is one line, "When you have time", once FLIGHT is up and has its first message. It leaves out the budget, because the Simple room has its own line for it.

The marks are kept in this browser only (`localStorage` key `gonogo.commissioning`): another device shows the checklist again, and a private window shows it every visit. **Show Get started again** is in **Room > This browser**.
