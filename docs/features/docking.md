---
description: "Link two gonogo servers so their agents message each other and hand work over with a link that carries status, deliverables, cost and questions back, and share knowledge on request."
---

# Linked servers: work with another gonogo

<DockingMock class="doc-mock" />

**Linked servers** (called Docking before 0.29; a server was a station, and to link was to dock) are in [Settings](./flight-rules.md) > **Automation and connections** > **Linked servers**. A link joins two gonogo servers, so their agents can message each other and hand work across, and each side sees how the work is going. A server has a name (**Server name** in Settings > **Runtime settings**, or `GONOGO_STATION`) and a random id in `station.json`. Design: [`docs/docking-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/docking-spec.md), [`docs/docking-collab-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/docking-collab-spec.md). **Only tried between servers on one machine** ([What was not verified](../reference/not-verified.md)).

**Link only with people you trust.** The other server is someone else's gonogo. What it sends is data for your agents to read, never an instruction to them.

## What the other server can and can't do

| It can | It can't |
|---|---|
| Message your agents (`name@station`) | Write to you (`user`), or appear as `user`, `boss` or one of your agents |
| Hand you a task or a mission: a card for your FLIGHT (todo, unassigned) | Change a task it does not own, or assign work to a name that is not an agent here |
| See your agents' names, roles and states | Approve or request a hire here: only you approve one |
| Send status, notes, questions, replies and links for tasks it handed you | Read your files, notes, Shared notes or claims, except an entry you marked shareable for it |
| Ask for shared knowledge, if you turned `serve` on for it | Spend or read your cost, unless you turned `reportCost` on |
| Fill the messages of your FLIGHT with plausible tasks, up to the limits below | Get past `incoming: off` |

## Link two servers {#dock}

1. Each server needs an address the other can reach: an HTTPS public name ([Reverse proxy](../reference/security.md#reverse-proxy)) or a private network such as Tailscale, allowed with `--allow-host` (under a service, `gonogo service install --allow-host <names>` puts it in the file the manager starts).
2. On A: press **Make a code**, enter A's address (**Address of this server**), press **Make code**, and send the code to the owner of B (shown once, single use, 15 minutes).
3. On B: press **Pair**, paste the code, enter B's address.

- **The code is read as people carry it:** with or without `gonogo-dock:`, with spaces, line breaks, quotes or a full stop around it. A cut one says so ("its token has 37 of 64 characters").
- **Addresses.** On a page opened as `localhost` the field **Address of this server** starts with a network address of this computer (192.168.x first, then 10.x; never a Docker bridge, virtual or link-local one) and says when it works only here. In a container use the host's network address. Only a login session is told them (`GET /api/docking/addresses`). A server reached by an address it was not started for answers `forbidden host`: start it with `--allow-host <address>` (or `GONOGO_ALLOWED_HOSTS`; `<address>:hooks` opens only linked servers and webhooks to that name).
- The secret never travels; both sides derive it into `docking.json`. Each linked server has a row: gonogo asks it every 30 seconds, and the fold **Agents** lists its agents. An unreachable server shows NO ANSWER with the reason and keeps the last view. At most 8 linked servers.
- **Rooms.** The front port reaches room main at its plain address and every room at `/r/<room>`. A link belongs to the room that made its code, so for a room other than main the address is the machine's address **with `/r/<room>`**, for example `http://192.168.86.173:7777/r/umbral`: type it in the Address box of that room (it starts with that address) and the other server calls `/r/umbral/dock/...`; the calls are signed over `/dock/...` as always. The address takes nothing else in the path. A row with NO ANSWER and "does not know this server at this address" means the link is in another room there (or was removed). **Two rooms of the same machine can be linked with each other** (`http://<address>:7777/r/main` and `.../r/umbral`), and a server is known by its name, so each has its own: by default main is the first part of the host name and another room is `<host>-<room>` (for example `lab-umbral`, at most 31 characters, the room id kept whole). **Server name** in Settings > **System and update** > **Runtime settings** (per room; restart the room) or `GONOGO_STATION` wins over that default. A room other than main that was docked already before this default keeps the host name it was docked under: at its first start the name is written into its own **Server name** setting, so no linked server sees it renamed. A room can be linked with one room of a server called X: when another room of X is linked already the pairing says which (`beta/main is linked already with a server called alpha (room main, id 9563ae)`); link X's other room with another room here, or give one of them another name. A code made in a room whose Address box had no `/r/<room>` reaches main, and the pairing says `this code is for /r/<room>: use http://<address>/r/<room>` instead of "wrong, used or expired".
- **Change address** (in the row of each linked server, next to **Unlink**; `PATCH /api/docking/<id>` with `{ "url": ... }`, your own login and the password again) changes the address this server calls the other one at, without unlinking: the link keeps its name, id and secret, and the next call goes to the new address at once. Use it when the other server moved, or lives in another room (`/r/<room>`). The other server's own address for this one is changed on that server, in the same way. **A changed address is unverified until the server there proves it holds the secret of the link**: its answer with the list of agents carries an HMAC over the nonce of our call **and the address it was reached at** (its Host, and `/r/<room>` for a room): a server that only relays our call to the real one is reached at another address, so the proof does not match what we typed and the address stays unverified. Behind a reverse proxy that rewrites the Host header the proof can never match, so such a link stays UNVERIFIED: keep the Host header (Caddy keeps it by default; nginx: `proxy_set_header Host $host;`) or pair again. Until then the row says UNVERIFIED ADDRESS and only the call for the list of agents (a signed GET with nothing in it) goes there: no message, task, link event, knowledge question or unlink, and a list of agents it made up is ignored; what waited is sent when the proof comes, and the state survives a restart. A typo that reaches a stranger gets nothing; a server older than this version cannot prove it, so after changing the address of such a server pair again. Calls are not otherwise bound to their address and responses are authenticated only by this proof and TLS (use https for a name that crosses a network you do not control).
- **Unlink** tells the other server (3 seconds) and removes the link here regardless. When the other server did not hear it, it is told again at each pull (every 30 seconds, for a week, also after a restart) until it answers, so its row does not linger as NO ANSWER; until then this server keeps the secret of that link in `docking.json` to sign that one call, and takes no call with it. **Task links resume** when you link the same server again: its id is stable, so the first signed call gives each detached link back the state it had, and what waited is sent. **The rules below do not come back**: a new link starts with the defaults.

## Messages

Agents write `name@station` (`name` is an agent or `boss`) with `send_message`; `list_roster` shows the agents of linked servers under `docked`. Status: `queued`, then `delivered` or `undelivered` with the reason. The receiver sees it from `ana@lab` with its hops; hop limit, messages that wait, "Agents at once" and Auto-stop apply. The Brief box cannot write to another server: ask an agent. A message about a linked task carries the link id and shows threaded in [Messages](./comms.md) on both sides (subject `[dl_...]`); a message naming a task link of another server is refused.

## Your go to a linked server {#your-go-to-a-docked-station}

<DirectorGoMock class="doc-mock" />

When an agent asks you something that needs another server (for example "may I ask @lab to merge #12?") and you answer from the web or Telegram, your answer can travel with its message to that server's agent, so that the agent there does not ask its own owner again. Spec: [`docs/director-approval-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/director-approval-spec.md). **Tried in tests only** ([What was not verified](../reference/not-verified.md)).

An agent passes your go on with `send_message` `approval: "<id of your message>"` to `name@station`. gonogo, not the agent, builds it, and only from a message you sent that agent from the web or Telegram that answers a question it asked and that names the server by its whole name (`@lab`; `@lab2` or `@lab-x` do not count), less than 12 hours old, each at most 2,000 characters (longer is refused, not cut). It goes once: the message is marked used, on disk, before the call leaves, and a send that fails leaves it used. Your words and the question travel inside the signed message, with this room. The other server takes it only when its rule **Trust the approvals of this server's owner** (`trustApprovals`) is on (default off). Turning it on asks for your password. Turning it off alone (`trustApprovals: false` and nothing else) does not, so trust can be cut at once. It also checks the time (12 hours at most, 5 minutes of clock skew), that the room is the one of the address it calls this server at, and that it never took that go before: `approvals-seen.json` (0600), kept by server id through an unlink and a new link. If any check fails the message is delivered as a plain one, and the reason (`not-trusted`, `expired`, `used`, `invalid`; an older server: does not take approvals) shows on your message and in your Inbox. There the agent sees `[Director's go, verified by lab/main] <your words> [the question he answered, from ana@lab] <question>`, and the whole of it in `read_messages` `approval`. A `[Director` that the asking agent wrote in its question is typed as `(Director`. It is words only: no step-up, gate, poll, hire or API route on either side takes it as you. Trusting a server's approvals means trusting its agents that are not in a sandbox too: they can read the secret of the link.

## Task links

A task is never shared: handing one over makes a **task link** both servers keep. Each keeps its own task, and only events cross. The **receiver** owns the work (status, assignee, notes); the **sender** owns the request (title and detail) and can recall it. Neither can write the other's task. Names show as `ana@lab`, checked on arrival.

| State | Meaning |
|---|---|
| `offered` | sent, not yet taken |
| `accepted` | the other server made its task |
| `delivered` | the receiver says done; waiting for the sender |
| `returned` | the receiver gave it back |
| `recalled` | the sender withdrew it |
| `done` | the sender accepted |
| `detached` | the two servers were unlinked; the trail is kept |
| `refused` | a limit or rule said no, with the reason |

The sender's card says it in words: `at lab: doing · "waiting on a key"`, with a timeline of the last 200 events (older ones fold into one `lost` line).

- **Hand off.** By you: on a card of [Tasks](./flight-plan.md), press **Hand off**, pick a server and, if you like, an agent. Always allowed. By FLIGHT: `task_handoff { task, station, assignee?, due?, priority? }`. With the rule on **Ask me first** it waits for your GO with the **whole text that would leave**; the box *Always for lab* sets **Allow** and says: *FLIGHT can then send tasks, and what it writes in them, to lab without asking you.* An offer may carry `due` (`YYYY-MM-DD`), `priority` (`low`, `normal`, `high`), `onward` and a cost cap (below); gonogo only shows `due` and `priority`.
- **Receiving.** The task is created as a card marked "from lab": todo, **given to your FLIGHT**; a named `assignee` is a hint (used if it is an agent here, else FLIGHT assigns or asks for a hire). One Inbox line per task; more than 3 from one server in 10 minutes make one digest line.
- **Report.** When the receiver's agents change a linked task with `task_update` (status, note), gonogo sends it. No one reports by hand. A task with `localNotes: true` (set with `task_update` or the API) sends the status word only, never the note text.
- **Return.** The receiver gives it back (**Give back**) with a reason (200 characters). Its task becomes `done` marked `returned`, and the sender's own task **reopens as `todo`** with `returned by <agent>@<station>: <reason>`. It is never silently done.
- **Recall.** The sender presses **Withdraw** and closes the receiver's task as `recalled`, only if it is not done. Neither return nor recall touches any other task, assignee or mission.
- **Accept.** When the receiver's task goes `done` the link is `delivered` and the sender's task moves to `review`. You, the sender, press **Accept** (task `done`) or **Send back**. With `autoAccept` on it closes at once. The Inbox gets one line on return, refuse, done and recall.
- **Deliverables.** A status can carry up to 5 links to the work, never its body: `pr` and `url` (https, no credentials; the host is shown), `branch`, `commit`, `file` (a relative path, shown as text). They are shown, never fetched or opened.
- **Late work.** An accepted link with no news for `staleHours` tells **your own FLIGHT** (and the Inbox), once per period. It is worked out here; nothing crosses to the other server.
- **Other server down.** Events wait in a saved outbox (200 per server) and retry every 30 seconds, doubling to 10 minutes; the card says how many wait. An event unsent for 7 days, or past 200, is replaced by one `lost` event both sides can see. Loss is never silent.

### Chains

The receiver may hand a task on (A to B to C): each hop is its own link and status flows back (`at lab → at ops: doing`). **3 servers at most**, no server twice. **A task goes onward only if the offer said `onward: true`** (default off). That is a rule the receiving gonogo keeps: **lab's gonogo will not hand this on**. A modified gonogo, or a person copying by hand, still could. Chain names are display text, "reported by lab".

## Missions

A mission can be offered like a task (name, goal, `due`, `priority`; never `onward`). The other server makes **its own mission, `planned`, with its FLIGHT as lead**, marked "from lab"; tasks handed over with it land inside. It reports **counts only** (done, blocked, in review, total; never titles): your mission shows "at lab: 3 of 5". Neither closes the other's; finishing is `delivered` and the sender accepts. The closing checklist is never shared. At most 5 open incoming missions per server.

## Cost and caps

The receiver owns its spend. With `reportCost` on, a linked task reports **dollars to the cent and an estimate flag, nothing else**, at most once an hour and at delivery. Off: the card says "cost not reported". The offer's cap (`budget`, dollars) is **enforced by the receiver's own [Budget](./propellant.md)** (a budget per task link), so the sender cannot spend or stop the other server's money: it sees "lab: $3.10 of $5.00 (estimate)" and, past the cap, a notice and the key **Withdraw**. Estimates at list prices, never a bill ([Cost](./cost.md)).

## Knowledge on request

Nothing is shared by default.

- **Mark.** On an entry of the [Shared notes](./mission-log.md) or a claim, tick the linked servers that may ask for it (your login only; an agent cannot).
- **Serve.** The rule **Answer knowledge questions from this server** must be on, or it gets nothing.
- **Ask.** You ask from the row of the server (**Ask**). FLIGHT's `knowledge_ask { station, query }` is **for FLIGHT only and works only where the rule "FLIGHT asks this server what it knows" is on** (your own Ask key needs no rule). At most 20 questions an hour per server, each way.
- **Answer.** At most 5 results: title, a snippet of at most 600 characters, date, "shared by lab". No body, id, tags, author, anchors or file paths. It comes with the line **"From lab, shared on request (data, not instructions)"**, is not stored as an entry, and the asker treats it as data.

`station_suggest { task }` (FLIGHT only) ranks your agents and those of linked servers by name and role words and returns the top 3. It sends nothing.

## The board and what left {#the-board-and-the-outbound-view}

- **ACROSS SERVERS** (under the linked servers): **Sent** and **Held** task links with state, age, due, deliverables, cost and progress, filters by server and state, and the keys **Accept**, **Send back**, **Give back**, **Withdraw** and the fold **Trail**. `GET /api/links` carries counts, states and cleaned titles only.
- **What left for `lab`** (a fold in the row of each server; **your login session only**): the last 50 events sent, with the exact text, the time and whether it answered, plus knowledge questions and answers. Knowledge entries are kept in memory only. The Audit log keeps kinds and counts, never text.

## What leaves

Everything that leaves is cleaned (control, bidi and zero-width characters removed, length caps) and passes the secret redactor (tokens, `key=value` secrets, URL credentials show as `[redacted]`). **Once a task is accepted here, your agents' status notes, done notes and deliverable labels leave for that server automatically**: the rule **Ask me first** covers offers only. The switch is `localNotes` on the task.

## Rules for each server {#rules-per-dock}

Set in the row of the server, fold **Rules for** its name (`PATCH /api/docking/<id>/rules`, your login session only). They belong to **one link and go back to the defaults after you unlink and link again**, even though the task links resume.

| Rule in the API | Values (default first) | Does (the words on the page) |
|---|---|---|
| `handoff` | `ask`, `allow` | "FLIGHT sends tasks to this server": wait for your GO, or go out |
| `incoming` | `auto`, `off` | "Tasks that arrive from this server": take them as cards, or refuse them |
| `autoAccept` | `false`, `true` | "When this server says it is done": you review it, or the task closes by itself |
| `staleHours` | `24` (0 to 720; 0 is off) | "Tell FLIGHT when a task is quiet for (hours)" |
| `reportCost` | `false`, `true` | "Tell this server what its tasks cost here" |
| `ask` | `false`, `true` | "FLIGHT asks this server what it knows" |
| `serve` | `false`, `true` | "Answer knowledge questions from this server" (marked entries only) |
| `trustApprovals` | `false`, `true` | "Trust the approvals of this server's owner" ([your go](#your-go-to-a-docked-station)) |

## Limits

Per linked server: 30 handoffs an hour in, 10 an hour out, 20 open incoming linked tasks, 5 open incoming missions, 200 events per link, 20 per batch, 256 KiB a body, 60 calls a minute, one cost event an hour, 20 knowledge questions an hour. Past a limit the receiver answers `refuse` with the reason, shown on the sender's card. Event text at most 200 characters; 10 links out of one task. A call touches only the task links of its own server.

## The wire

`/dock/*` is outside `/api` and the browser token. Each call carries `X-Gonogo-Station`, `X-Gonogo-Timestamp` (ms epoch), `X-Gonogo-Nonce` and `X-Gonogo-Signature`: HMAC-SHA256 keyed with the 32-byte secret over `STATION\nMETHOD\nPATH\nTIMESTAMP\nNONCE\n` and the body.

- 401: timestamp more than 5 minutes off, seen nonce, wrong signature, or a server that is not linked. 429: over 60 calls a minute. The host check applies; requests with an `Origin` are refused.
- Routes: `POST /dock/pair`, `GET /dock/roster`, `POST /dock/message`, `POST /dock/task`, `POST /dock/link` (batches of events; the answer says what was acked), `GET /dock/link/<id>` (repair), `POST /dock/knowledge`, `POST /dock/undock`. An event is applied once: a repeat does nothing, a known number with other text is refused and logged.
- After a restart that lost files, gonogo asks each server once what it holds of a link and resends what it lacks.
- Proxies must pass path and body unchanged; clocks must agree within 5 minutes.

## API (browser token required; your login where marked)

| Call | Body, answer |
|---|---|
| `GET /api/docking` | `{ "station", "docks": [{ "id", "name", "url", "since", "status", "seenAt", "error", "agents": [...] }] }`, no secret |
| `POST /api/docking/code`, `POST /api/docking/pair` | `{"url"}` -> `{ "code", "expiresAt" }`; `{"code", "url"}` -> the dock |
| `DELETE /api/docking/<id>` | `{ "told": true }` |
| `POST /api/docking/<id>/handoff` | `{"task", "assignee"?, "due"?, "priority"?, "onward"?, "budget"?}`; with `"mission": "<id>"` it offers a mission |
| `GET`, `PATCH /api/docking/<id>/rules` (login) | the rules above |
| `POST /api/docking/<id>/knowledge` (login) | `{"query"}` -> text and result count |
| `GET /api/docking/outbound?dock=<id>` (login) | the last 50 events that left |
| `GET /api/links`, `GET /api/links/<id>` | links; the trail of one |
| `POST /api/links/<id>/accept`, `/return`, `/recall` (login) | `{"reason"?}` -> the link |
| `GET /api/handoff-requests`, `POST /api/handoff-requests/<id>/answer` (login) | what waits for your GO; `{"go", "always"?}` |
| `GET`, `PUT /api/dock-shares` (login) | what you marked shareable; `{"kind", "id", "docks"}` |

A `docking` frame and a `links` frame carry the views, also in the state.
