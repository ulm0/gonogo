# Tasks: the task board

<FlightPlanMock class="doc-mock" />

**Tasks** (called Flight Plan before 0.29) is a task board shared by you and the agents. Open it from **Work > Tasks** in the top bar (in the [Simple room](./simple-room.md): **More > Tasks**) or in [Jump to](./patch-panel.md). Design: [`docs/flight-plan-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/flight-plan-spec.md).

## Tasks

- Fields: title (up to 200 characters, one line), detail (up to 4000; what done means), status, assignee (an agent or nobody), creator, history line per change (UTC time, who). Ids `t1`, `t2`, ...
- Status: `todo`, `doing`, `review`, `done`, `blocked`; any can move to any other.
- At most 500 open tasks (not `done`). The 100 most recently changed `done` tasks are kept.
- Tasks follow the name: after a rename, its tasks stay under the old name.

## The page

The columns are **Todo**, **Doing**, **Review**, **Blocked** and **Done** (stacked on a phone). A card shows the id, the agent that has the task with its light, and the title. Under it are two lists: **Status** moves the card to another column, and **Give it to** gives the task to an agent. The fold **Details** has the detail, the history, a **Mission** list once the room has a mission, and **Remove** (it asks first). When a [server is linked](./docking.md), **Hand off** sends the task there. **New task** opens the form. There is no drag and drop; after a move, the keyboard follows the card.

**Giving a task to an agent sends it a message** (only when the agent changes; an agent that takes a task itself gets none). The subject is `Flight Plan: t3 assigned to you: <title>`, which the page shows as `Task: ...`; the text is the detail and who gave it. It comes from you or from the agent that gave the task (the send limit, Auto-stop and the hop limit apply). If the agent cannot receive it (stopped, custom command), the task is still assigned with a note.

## Agent tools

In each Claude agent's `--allowedTools`, with one line in its role text.

| Tool | Arguments |
|---|---|
| `task_list` | `mine` (only the caller's), `status`. Most recently changed first, cut like `read_messages` with a count of the rest |
| `task_create` | `title`, `detail`, `assignee`, `missionId` |
| `task_update` | `id`, `status`, `assignee` (`null` unassigns), `note`, `missionId` (`null` unlinks) |

A task can serve one [mission](./missions.md). Any agent may create and update any task (the server stamps the agent); agents cannot change a title or remove a task.

## API

- `GET /api/tasks`
- `POST /api/tasks` `{"title": "Write the spec", "detail": "one page", "assignee": "ana"}` (`detail`, `assignee` optional)
- `PATCH /api/tasks/:id` with `status`, `assignee` or `note`
- `DELETE /api/tasks/:id`

The list is also in the state and in a `tasks` WebSocket frame.
