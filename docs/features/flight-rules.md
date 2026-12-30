# Settings and Get started

<FlightRulesMock class="doc-mock" />

**Settings** (called Flight Rules before 0.29) holds every setting of gonogo. Open it with the key **Settings** in the top bar (at the bottom on a phone), or from [Jump to](./patch-panel.md), which has one line for each setting: `Settings: <name>`. Design: [`docs/shell-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/shell-spec.md).

## The page

- **Groups at the side.** Nine groups, listed at the left; the one that is open is marked. Each group has its address (`#/rules/<group>`), so a reload or a bookmark opens the same one. The key **Settings** opens the group you used last (on a phone: the list of groups). An address from before (`#/rules/budget`, `#/rules/auto`, `#/rules/security`) opens the group that has those settings now.
- **What a group applies to.** One line under its title: *This room.*, *Every room of this install.* or *This browser only.* A setting that differs from its group says so after its description (*This device only.*, say).
- **Find a setting.** The field at the top looks in the names, the descriptions and other words for a setting, the names from before included (`room rules`, `2fa`, `slack`, `dark`). Every word you type must match. The results take the place of the groups: the name, the group, the description. Enter opens the first one, a click opens any; Esc empties the field. With no result it says `Nothing matches "<text>". Try another word, or ask in Help.`
- **One setting, one row.** From left to right: its **name** with one line that says what it is, **what it is now** (`no limit`, `none connected`, `Off`), then its control or its key. A row that asks for the password again says so at the end of its description, before you press anything: *Asks for your password.*

A row is one of three kinds:

1. **The control is in the row:** a switch, a list to choose from, one or two keys. Nothing opens.
2. **The row opens:** the key at the right says **Change** (**Open** for a row that holds a list or actions) and **Close** while it is open; the whole line is the click target. Inside, each field has its label over it, and the keys are in one line under the fields. The value beside the name is asked again when the row closes and after a save, so it says what was saved.
3. **The feature is off:** the row of a [feature that is switched off](./features.md) stays in its place, says **Off** and has the switch **Turn on**. It asks for the password, like the row **Features**.

A row with nothing to change in this install says why in its description (*Only for the Docker install.*).

**On a phone** (under 700 px) Settings starts with the list of the nine groups, each with one line on what it holds, under the field **Find a setting**. A group opens as a screen of its own; **All settings** goes back to the list, and so does the Back of the browser.

The tables below have every row, in the order of the page, with the line the page shows under its name.

## Room

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Project folder | The folder on this machine that FLIGHT works in. | yes | [Rooms](./rooms.md#folders) |
| Room view | Simple shows what needs you, Full every panel. Nothing is switched off. | no | **Simple** or **Full** ([The Simple room](./simple-room.md)) |
| Theme | The colours and the look of this room, on every device. | no | the name of the theme in use and the key **Choose a theme** ([Theme](./livery.md)) |
| Name in the tab | What the tab of the browser calls this room. | no | see below |
| Instructions for agents | Text that every agent of this room reads when it starts. | yes | called Room rules before; at most 8 KiB, with its size in bytes ([Instructions for agents](./door.md)) |
| Closing checklist template | The lines a new mission gets in its closing checklist. | yes | the same cap ([Missions](./missions.md#the-closing-checklist)) |
| Start again after a restart | Which agents start again by themselves after gonogo restarts. | no | [Start again after a restart](./autostart.md) |
| Get started | The first steps above the room. Show them again here. *This browser only.* | no | the key **Show it again** ([below](#commissioning)) |
| Features | Switch off the parts of gonogo this room does not use. | yes | [Feature toggles](./features.md) |

**Name in the tab** is the name in the title of the browser tab (`<name> · gonogo`, `(3) <name> · gonogo` with unread items). Kept on the server, up to 40 characters, control characters removed; empty restores the default (`GONOGO_STATION`, else `gonogo`). `GET` and `PUT /api/tab-name` `{ "name": "..." | null }`, file `<home>/tabname.json`.

## Agents

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Hired agents | Every agent of this room, with a key to its Edit form. | no | the row says **Open**; the Edit form has the directory, role, engine, permission mode, tools and skills of one agent |
| Engine and model | The engine, model and effort of an agent that has none of its own. | no | per engine and per position ([Engine](./engine-bay.md#model)) |
| Permission mode | What new agents do without asking, where their engine has that mode. | yes | the mode a new hire starts with; Auto runs as Accept edits on pi, opencode, Gemini CLI and Codex ([Engine](./engine-bay.md#permission-modes-of-each-engine)) |
| Tool permissions | Allow, ask or deny, tool by tool, for the agents of this room. | yes | [Tool permissions](./permissions.md) |
| Tools and skills | The MCP servers that every agent of this room gets. | yes | an agent's own win and it can switch one off ([Tools and skills](./payload.md)) |
| Your own MCP servers | Let agents use the MCP servers of your own Claude setup. | yes | called Global MCP servers before ([Your own MCP servers](./global-mcp.md)) |
| Skills registry | The skill folders the agents of this room can use. | yes | [Registry](./registry.md) |
| Subagents | Whether an agent may start helpers of its own, and how many. | no | [Subagents](./subagents.md) |
| Commit and pull request credit | The credit lines agents add to commits and pull requests. | no | called Co-author and PR footer before ([Co-author line](./coauthor.md)) |
| Environment variables for agents | Names and values every agent gets, such as a cloud login. | yes | called Room keys before; no value is shown after saving ([Environment variables for agents](./room-keys.md)) |
| Auto-review | Reviews of the pull requests of the repositories you list. | yes | [Auto-review](./auto-review.md) |
| Hire requests | What FLIGHT may hire by rule, without asking you each time. | yes | [Hire requests](./relief.md) |
| Hold all agents | Hold every agent now, or let the held ones go on. | no | **ALL STOP** and **ALL RESUME** ([Hold](./hold.md)) |

The budget of one agent is in its own panel. **Permission mode** was a field of the row Engine, model and effort before; **Environment variables for agents**, **Hire requests** and **Hold all agents** were in the group Security.

## Sandbox

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Sandbox type | The kind of container an agent in a sandbox runs in. | yes | the room's default; an agent can have its own ([Sandbox](./clean-room.md)) |
| Sandbox engine | The program that runs the sandboxes: Docker, Podman, containerd or sbx. | yes | the room's default; an agent can have its own ([Sandbox engine](./clean-room.md#sandbox-engine)) |
| Sandbox image | The Docker image an agent in a sandbox starts from. | yes | for this room or for all rooms ([Configuration](../reference/configuration.md)) |
| API key in the sandbox | Keep the Anthropic API key out of the containers of agents. | yes | a switch ([Sandbox API key](./egress.md)) |

Three of these were fields and rows of other groups before: **Sandbox type** in Engine, model and effort, **Sandbox image** in Runtime settings, **API key in the sandbox** (Sandbox API key) in Agents.

## Spending and limits

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Budget | Limits in tokens and dollars per window, and the prices. | no | the same panel as in the room ([Budget](./propellant.md), [Cost](./cost.md)) |
| Agents at once | At most this many agents work at the same time. | yes | called Max Q before; for this room, and inside the row the limit for all rooms, which is in System, **Advanced** while this row is off ([The room](../guide/the-room.md#positions-t-minus-max-q-and-custom-agents)) |
| Message hops | How often agents may pass one message on before it stops. | yes | for this room or for all rooms ([Configuration](../reference/configuration.md)) |

**Budget** and **Agents at once** are the panels of the room itself: a limit set here is the limit you see there. **Message hops** was one of the Runtime settings.

## Notifications

This browser only.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Browser notifications | A notification from this browser when something needs you. | no | a switch ([Notifications](./notifications.md)) |
| Push to this device | Notifications on this phone or computer while the page is closed. *This device only.* | no | [Phone app](./mobile.md) |
| Approve from the phone | Answer a permission or a hire request from your phone. *This room.* | yes | [Phone approvals](./phone-approvals.md) |

The first two were in the row This browser of the group Room. **Approve from the phone** is for the room, not the browser: every browser of the room shows the same choice. The row keeps its select while Chat integrations is switched off: the select then starts at **Choose**, because the present choice is not read, and the Claude app choice can still be saved.

## Connections

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Chat integrations | Slack, Telegram, GitHub and Linear: messages in and out. | yes | says which are connected, or `none connected` ([Chat integrations](./relay.md)) |
| Webhooks | Addresses that other services call to start work here. | yes | [Webhooks](./uplink.md) |
| Linked servers | A link to another gonogo server, to hand tasks over. | yes | with the setting **Server name**, which is in System, **Advanced** while this row is off ([Linked servers](./docking.md)) |
| Schedules | Messages sent by themselves at the times you set. | no | the same list as the page [Schedules](./launch-window.md), which also has the history |

**Start again after a restart** was here before; it is in the group Room now.

## Knowledge

This room.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Knowledge | Checks that what the shared notes claim is still in the code. | yes | called Switch and repositories before ([Knowledge](./knowledge.md)) |
| Search by meaning | Search the shared notes by what they mean, not only by word. | yes | called Semantic search before ([Search by meaning](./semantic-search.md)) |

## Account

Every room of this install.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Password | Change the password you sign in with. | yes | [Login](./login.md) |
| Second factor | A code from an authenticator app, asked when you sign in. | yes | [Login](./login.md#second-factor-totp) |
| Passkeys | Sign in with a fingerprint, a face or a security key. | yes | [Login](./login.md#passkeys) |
| Sessions | The browsers that are signed in. Log out here. | yes | the row says **Open** ([Login](./login.md)) |
| API keys | Keys for the scripts and tools that call gonogo. | yes | [Login](./login.md#api-keys) |

The five rows were one row, Login, sessions, API keys, second factor, in the group Security. **Account** in the menu **…** of the top bar opens this group.

## System

Every room of this install.

| Row | What it is | Asks for the password | More |
|---|---|---|---|
| Version and updates | The version that runs, the check for a newer one, how to update. | yes | **CHECK NOW** and the setting **Update check** ([Update notice](./rollout.md), [Update](./update.md)) |
| Update gonogo by itself | New versions of gonogo, installed in the hours you set. | yes | for the Docker install, in room main ([Update](./update.md#auto-update-docker-off-unless-you-turn-it-on)) |
| Engine updates | Newer versions of the programs that run the agents. | yes | for the Docker install, in room main ([Engine updates](./engine-updates.md)) |
| Restart after an update | Start the new version of gonogo after you updated it. | no | [Live reload](./live-reload.md) |
| Advanced | The agent command, the scrubbed variables and the log level. | yes | for this room or for all rooms ([Configuration](../reference/configuration.md)) |

**Advanced** has the runtime settings that have no row of their own. The others moved to the row they belong to: Sandbox image, Message hops, Agents at once, Server name (in **Linked servers**) and Update check (in **Version and updates**). While Linked servers is switched off, Server name is in Advanced; while Agents at once is switched off, so is its limit for all rooms, as **Agents at once, for all rooms**. The group was called System and update, and **Features** was its last row; it is in the group Room now.

## Get started {#commissioning}

**Get started** (called Commissioning before 0.29) is the checklist of a new room. It stands above the room while FLIGHT is the only agent, until you press **Put away**. It shows one line, the next step; **Show the steps** opens all five:

1. **Start FLIGHT:** done when FLIGHT is idle or working (past its startup questions). **Open FLIGHT** opens its terminal.
2. **Brief FLIGHT:** done when you sent FLIGHT a message. **Open the box** puts the keyboard in the brief box.
3. **Read the security note:** **Show the note** opens it and ticks the step. Its first line says whether you must do anything, such as set up your login; the other lines are only the ones that apply to you. Full story: [Security](../reference/security.md).
4. **Set a budget:** done when the room has a token limit or a dollar budget in any window. **Settings** opens the row **Budget** (Settings, Spending and limits).
5. **Pick a theme:** done when the theme is not Instrument, or once you opened Theme from this key.

**What do these words mean?** opens the help. In the [Simple room](./simple-room.md) the checklist is one line, "When you have time", once FLIGHT is up and has its first message. It leaves out the budget, because the Simple room has its own line for it.

The marks are kept in this browser only (`localStorage` key `gonogo.commissioning`): another device shows the checklist again, and a private window shows it every visit. To see it again: Settings, **Room**, **Get started**, key **Show it again**.
