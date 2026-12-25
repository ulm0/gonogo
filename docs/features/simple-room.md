---
description: "The first screen of a new gonogo: one question, the answer of the agent, and the few things you need to decide. How to go to the full room and back."
---

# The Simple room: the first screen

A new install opens on the **Simple room**. It asks one question, "What do you want built?", and shows what the agent answers. The other panels are one key away, in the **full room**. Nothing is switched off: the Simple room only leaves things out of the page.

## Who gets it

- **A new install** starts with the Simple room, in its first room (main).
- **An install you already had** keeps the full room. So does any room you add later. You can choose the Simple room there too.
- **The choice is for everyone in the room**, in every browser. It is not a setting of your browser.

## What is on the screen

From top to bottom:

1. **What do you want built?** Write what you want, in your own words. Enter sends, Shift+Enter is a new line. It goes to FLIGHT, the agent that leads the others. When more than one agent can take messages, the list **Send to** chooses who gets it.
2. **Builds in** and a folder: where FLIGHT works. **Change** picks another folder; **Use this folder and restart FLIGHT** makes it so. When the [project folder](./rooms.md) of the room is another one, a line under it says "New agents start in" with that folder: FLIGHT keeps its own folder until you move it with **Change**.
3. **Spending:** "no limit", or what the room may spend. **Set a limit** asks for dollars a day. At the limit gonogo stops the agents. The amount is an estimate at list prices, not a bill. Token limits and the other periods are in the [Budget](./propellant.md).
4. **What needs you**, when something does: an agent that asks for a go, a permission, or a [hire](./relief.md), with the keys **GO** and **NO-GO**.
5. **The card of the agent:** your last message, its answer, and a word for its state. When it finished, the card also says how many files changed, if the folder is a git repository. Its keys:
   - **See changes** (or **Open files** when nothing changed) shows the work on the page [Git](./recorder.md) or [Files](./hangar.md).
   - **Open terminal** shows the terminal of the agent, and **Hide terminal** puts it away.
   - **Show earlier** shows the messages and answers before this one. **Show all** opens a long text, **Copy answer** copies it.
6. **Agents**, once there is more than FLIGHT: one line for each. Press a line to see the card of that agent. The box at the top then writes to it.
7. **When you have time:** one line with a step of [Get started](./flight-rules.md#commissioning), until you put it away.
8. **Show the full room.**

A row of small chips stands at the top when a limit or a problem has something to say: a dollar limit has its chip from 80 % on.

## When the terminal opens by itself

You do not need the terminal to read an answer. The card opens it without a press when it is the only place to look:

- the agent is starting, asks something, or waits for you in the terminal (a sign-in, for example);
- its [engine](./engine-bay.md) does not report its answers to gonogo. Then the card says "This engine does not report its answer here. Read it in the terminal."

An agent that is stopped has a key **Start**. With the terminal open, **Stop** and **More** are there too; **More** has the other keys of the agent, such as Edit, Hold and Restart.

## Go to the full room, and back

| To | Do |
|---|---|
| see every panel | press **Show the full room** at the foot of the page |
| come back | press **Simple view**, beside **Layout** (it says **Simple** on a phone) |
| choose from another page | [Settings](./flight-rules.md) > **Room** > **Room view**: **Simple** or **Full** |

**Layout** has the same choice, under **Room view**.

A room that has its own arrangement, made with [Edit room](./room-editor.md), always shows that arrangement. The Simple room needs the default one: reset it in Edit room first.

The top bar is shorter in the Simple room. **Messages**, **Settings** and **Help** are keys; the rest (Jump to, Rooms, Missions, Tasks, Shared notes, Schedules, Theme, Audit log, Docs, Account) is in **More**. On a phone the bar at the bottom has **Room**, **Messages**, **Settings** and **More**.

## Nothing is switched off

Every feature keeps running, and the agents have the same tools in both rooms. The pages you do not see are in **More**, in [Jump to](./patch-panel.md) (Cmd+K or Ctrl+K) and in the full room. To switch a feature off for good, use [Feature toggles](./features.md).

The full room shows the same answer: it is the fold **Last answer** in the panel of the agent.

## Where the answers are kept

- The last 20 answers of each agent are in `answers.json`, in the home of the room, readable only by your user (0600). They are still there after a restart of gonogo.
- An answer is not a message. It is not in [Messages](./comms.md) or in the Inbox.

## API

| Route | Does |
|---|---|
| `GET /api/page-mode` | `{ "mode": "simple" }` or `{ "mode": "full" }` |
| `PUT /api/page-mode` | the same body chooses it for the room |
| `GET /api/agents/<name>/said` | `{ said, earlier }`: the last answer of an agent and the ones before it. An API key with the scope `read` is refused |

The choice is in `<room home>/page-mode.json` (0600). A file gonogo cannot read is kept as `page-mode.json.bad`, and the room is Full.
