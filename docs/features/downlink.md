# Inbox: what needs your eye

<DownlinkMock class="doc-mock" />

**Inbox** (called Downlink before 0.29) is the first tab of [Messages](./comms.md): what the agents send you, and what gonogo noticed. Design: [`docs/downlink-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/downlink-spec.md).

## What lands in it

- Every message an agent sends to you (`user` in the API).
- Not here: the answer to a brief. An answer is not a message; read it in the room, at the agent.
- One line each for: an [Auto-stop](./redline.md) (the agent and the reason, a used-up budget included); the result of a poll (GO, HOLD or ABORTED with the note; a [stress test](./static-fire.md) adds every answer); a [schedule](./launch-window.md) that failed; a [webhook](./uplink.md) refused for a bad signature more than 3 times in 10 minutes (per webhook, never the secret); a task an agent moved to blocked or review (not your own moves); a [hire request](./relief.md) FLIGHT made and its end: hired, refused, expired or failed; a permission dialog (`ana asks: Bash: pnpm vitest run`), once per dialog, in the Inbox only, not sent to a chat; a new [login](./login.md) or a change of an account.
- Each line starts with a word for its kind, such as AUTO-STOP, POLL, SCHEDULE, WEBHOOK, TASK, HIRE REQUEST, PERMISSION or SECURITY.

## The page

- State is server-side (all devices agree): unread, read, archived (archived is read). Opening or answering marks an item read. A login of a browser gonogo knows, or on this computer, comes in as read. No mark-unread.
- Filters ALL, MESSAGES, EVENTS (these hide archived), ARCHIVED; **Mark all read**. Unread first, then newest, with a lit light; a read item stays until you leave the page. Newest 100 per filter.
- A closed row shows the first line of the message. It opens in place with the reply box (goes to the sender, in its thread). Each item has **Mark read** and **Archive**.
- Keys (page focused, not typing): `j`/`k` move, `e` archives, `r` opens a message at its reply box.
- Kept: newest 200 messages to you (restored from `messages.jsonl` after restart) and newest 1000 events. Older messages stay in **All messages** and in the log.

## API

- `GET /api/downlink` -> `{ "unread": 2, "items": [...] }`, newest first.
- `POST /api/downlink/read`, `POST /api/downlink/archive` take `{"ids": ["m12", "e3"]}` (1 to 200 ids; unknown skipped).
- `POST /api/downlink/read-all` takes nothing.

All answer the view, also in the state and in a `downlink` WebSocket frame.
