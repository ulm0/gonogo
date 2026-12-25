# Schedules: messages at a set time

<LaunchWindowMock class="doc-mock" />

**Schedules** (called Launch Window before 0.29) are messages gonogo sends by itself on a rule, as if you had typed them into the Brief box. Open the page from **Work > Schedules** in the top bar (in the [Simple room](./simple-room.md): **More > Schedules**) or in [Jump to](./patch-panel.md). The same schedules are a row of [Settings](./flight-rules.md), in **Automation and connections**, where [Webhooks](./uplink.md), [Chat integrations](./relay.md) and [Linked servers](./docking.md) are too. Design: [`docs/launch-window-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/launch-window-spec.md).

## A schedule

| Field | Limit |
|---|---|
| Name | up to 60 characters |
| Send to | FLIGHT, or an agent that can read messages |
| Subject | optional; the page shows `Schedule: <name>: <subject>`, and the agent reads `Launch Window:` in place of `Schedule:` |
| Message | up to 20000 characters |
| Rule | cron, below |

At most 50 schedules. A scheduled message waits like any other: for the limit **Agents at once**, an Auto-stop or a Hold.

**Rule:** five cron fields `minute hour day-of-month month day-of-week`, in the server's time zone (`TZ`). Fields take `*`, numbers, ranges (`9-17`), lists (`mon,wed`), steps (`*/15`, `10-50/10`); months `jan` to `dec`; days `sun` to `sat` or 0 to 7 (both Sunday). If both day fields are limited, either fires (`0 0 13 * fri` = every 13th and every Friday). Examples: `0 9 * * mon-fri` (weekdays 09:00), `30 8 1 * *` (the 1st at 08:30), `*/20 * * * *` (every 20 minutes). No `@daily`, no seconds. The form previews the next three fires (in the browser's zone) or the error.

**Rows** show the next fire (`in 3 h, 09:00 Mon`, or `off`), the last run and the hub's answer (`sent m12: queued`, `sent m13: held (...)`, `undelivered m14: ...`, `not sent: unknown recipient "ana"...`), a switch **Enabled**, and the keys **History**, **Run now** (sends at once, even when off), **Edit** and **Delete**.

## Limits

- **Missed fires are not replayed** (gonogo down, machine asleep); up to a minute late still fires. The start logs the schedules that missed one.
- Schedules follow the name of an agent: after a rename, edit the schedule or its runs end as `not sent`.
- Row times show in the browser's zone (the page says when it differs from the server's); a row's next fire is exact in any zone.

## API

- `GET /api/schedules`
- `POST /api/schedules` `{"name": "Standup", "to": "boss", "subject": "status", "body": "Where are you?", "rule": "0 9 * * mon-fri"}` (`enabled` defaults to true)
- `PATCH /api/schedules/:id` with the fields to change
- `DELETE /api/schedules/:id`
- `POST /api/schedules/:id/run`

The list is also in the state and in a `schedules` WebSocket frame.

## History

The **History** tab lists every run of every schedule, and every webhook, Telegram message read by polling and call from a linked server: [History of triggers](./triggers.md).
