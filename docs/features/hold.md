# Hold: stop one agent until you say so

<HoldMock class="doc-mock" />

**Hold** pauses one agent. The key is in the panel of the agent, with **Edit** and **Restart** (on a phone press **More** first; in the [Simple room](./simple-room.md) press **Open terminal**, then **More**). The page says it under the keys: "Hold stops its work now; its messages wait until you resume it."

It works like an [Auto-stop](./redline.md) that you ask for: a working agent gets an Escape that interrupts its turn, the agent shows **ON HOLD**, and its messages wait (`held: <name> is on hold`).

- **End it:** **RESUME** (`POST /api/agents/:name/resume`), **STOP**, typing into its terminal, or a restart.
- **API:** `POST /api/agents/:name/hold`.
- Not shown in the [Inbox](./downlink.md) (you did it).
- **Every agent at once:** **ALL STOP** and **ALL RESUME**, in **Settings**, **Agents**, **Hold all agents** and in [Jump to](./patch-panel.md).
- **Limits:** offered while the agent is idle or working; an agent asking you something must be answered first. Only engines with hooks can be held (Claude Code and Gemini CLI); custom commands and other engines cannot.
