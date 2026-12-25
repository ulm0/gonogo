# Plan: the one plan of the room

<PlotBoardMock class="doc-mock" />

**Plan** (called Plot Board before 0.29) is one page of text, the current plan of the room. Every agent reads it; only FLIGHT and you write it. It is not [Tasks](flight-plan.md) (the task board) or [Shared notes](mission-log.md) (what the agents learned). Open it in [Missions](missions.md), in the fold **The room's plan**, or in [Jump to](./patch-panel.md) (Cmd+K or Ctrl+K). Design and limits: [`docs/plot-board-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/plot-board-spec.md).

## The plan

- Plain text or markdown, at most 10000 characters, shown as typed. No NUL. Line ends kept as `\n`; trailing white space dropped. Empty allowed.
- **Revision**: 0 until the first write, then +1 per write that changes the text.
- A write names the revision it read; at another revision it is refused (`the plan is at revision 5, not 4: read it again, then write`).

## The page

A **Plan** box; under it the author (`Written by hand` for a hand-made file), time, revision, characters used. Then **Save**; the second key is **Discard typing**, or **Load the latest** when the plan changed meanwhile. The page polls every 5 s while visible: an untouched box follows the plan, a box with your typing keeps it.

## Agent tools

In each Claude agent's `--allowedTools`; its role text says to read the plan at the start.

| Tool | Does |
|---|---|
| `board_read` | `{ ok, text, revision, author, updatedAt, canWrite }` (`canWrite` true for FLIGHT) |
| `board_write` | `text`, `revision`; only FLIGHT (others get `only the boss may write the Plot Board`); answers `{ ok, revision, updatedAt }` |

Who is FLIGHT is checked at each call. Agents read the plan like a message: keep secrets out.

## File

`~/.gonogo/board.md` (0600): front matter (`version`, `revision`, `author`, `updatedAt`, each value JSON on one line), `---`, the plan. Read at start: a hand edit shows after a restart, and a write before then replaces it. A file without front matter is the plan (`Written by hand`); a plan over 10000 characters is cut when read. A `version` above 1 stops the start ([Configuration](../reference/configuration.md#versions-of-the-saved-state)).

## API

- `GET /api/board` -> `{ "text": "...", "revision": 4, "author": "flight", "updatedAt": 1763474580000 }` (`author`, `updatedAt` null if never written).
- `PUT /api/board` `{"text": "# This week", "revision": 4}` -> the new view. 400 names the bad field; 409 stale revision.

Writes are in the [Audit log](black-box.md).
