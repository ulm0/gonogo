# Simple room, readable answers, plain words (design)

Status: built in 0.29.0. The user page is [`docs/features/simple-room.md`](features/simple-room.md), the words of the page are in [`docs/guide/glossary.md`](guide/glossary.md); what was not run is at the end and in [`docs/reference/not-verified.md`](reference/not-verified.md).

## Intent

A person who opens gonogo for the first time should be able to type what they want built, see where it is built and what it may cost, and read the answer, without learning any name first. Before this work the first screen had every panel on it, the panels had names from a control room, and the answer of an agent could only be read in its terminal.

Three things follow, and they are independent of each other:

1. a **Simple** view of the room for a new installation, with the **Full** room one key away;
2. the **answer** of an agent as text on the page, not only in the terminal;
3. **plain words** for the names on the page.

## Goals

- A new installation opens on one question, one folder line, one spending line and the answer.
- Nothing is switched off: the server, the agents' tools and the API are the same in both views, and every page can be reached from both.
- Nobody who already uses gonogo gets another page after an update.
- An answer can be read, copied and found again after a restart of gonogo, also from a phone.

## Non-goals

- No saved name, API path, tool name, feature id, event kind or home file is renamed. Scripts, bookmarks and agents keep working.
- No question at the first start ("Simple or Full?"): a person who has never seen gonogo cannot answer it.
- No forced spending limit. The page says "Spending: no limit" and offers the key.
- No editor of the Simple view. A room that needs another arrangement uses Edit room (`docs/room-editor-spec.md`).

## Room view: Simple and Full

| Decision | Reason |
|---|---|
| Simple only hides on the page. | A view that switched features off would lose data or stop work. Features (`docs/features-spec.md`) already does that, and asks first. |
| The choice is the room's and is kept on the server, not in the browser. | A browser cannot tell a new installation from an old one that it opens for the first time, and a phone and a desk must show the same page. |
| Only a new installation starts in Simple. | After an update a person finds the page they know. |
| A saved layout wins over Simple. | The person made it. The Simple and Full keys then say that Simple needs the default layout, and that Edit room resets it. |

What Simple shows, in this order:

1. status chips, only when a limit or a problem needs saying;
2. the box "What do you want built?" with the key Send. With more than one agent it has a "Send to" list;
3. the folder ("Builds in …", key Change) and the spending ("Spending: no limit", key Set a limit). The folder key starts FLIGHT again in the new folder. A restart alone does not move FLIGHT, so when the project folder is another one the line says where new agents start and promises nothing. The limit is a dollar limit per day;
4. the agents that need the person;
5. the answer card of the selected agent, with its terminal behind the key Open terminal;
6. the list of agents, when there is more than one;
7. Get started, until it is done;
8. the key Show the full room.

There is one selected agent. The box, the answer card and the marked row always name the same one, also after a send, so a message cannot go to another agent than the one on the screen.

The terminal is shown without the key, and cannot be hidden, while the agent is not plainly running (it asks, needs the person, starts or is stopped) and for an engine whose answer gonogo cannot read. Sign-in and folder-trust questions appear only there.

The top bar of Simple has Messages, Settings, Help and the menu with everything else. Ctrl+K and Ctrl+B (Cmd on a Mac) do the same in both views: Ctrl+B writes to FLIGHT, in a dialog while the box is for another agent.

The full room keeps its layout. It gains a closed fold "Last answer" over the terminal, and the key Simple view.

### `page-mode.json`

`<home>/page-mode.json`, mode 0600, written to a temporary file and renamed:

```json
{ "version": 1, "mode": "simple" }
```

The home is **fresh** when the room is `main` and the home has no `agents.json`. This is asked before the first start writes one.

| At the start | View | On disk |
|---|---|---|
| the file is there and valid | what it says | unchanged |
| no file, fresh home | Simple | the file is written |
| no file, any other home (an upgrade, a restored backup, a second room) | Full | nothing, until someone chooses |
| the file is not valid | Full | kept as `page-mode.json.bad` |
| the file cannot be opened | Full | unchanged |

A file that cannot be read or written never stops a start.

### `GET` and `PUT /api/page-mode`

- `GET` answers `{ "mode": "simple" | "full" }`.
- `PUT { "mode": … }` answers the same. Another value is 400 `bad_request`, field `mode`: "mode must be simple or full". The value that is set already writes nothing and sends no frame.
- A change is sent to every page as the frame `{ t: 'page-mode', pageMode: { mode } }`, and the audit log says which view was set (kind `config`).
- `StateSnapshot.pageMode` is absent from an older server. The page then shows the full room.

## Readable answers

| Decision | Reason |
|---|---|
| The text is what the engine reports at the end of a turn (`last_assistant_message` of the Stop hook). The terminal is not read for it. | A terminal screen is wrapped, coloured and cut. The report is the text itself. |
| Answers are kept on disk. | After a restart of gonogo, or for a phone that connects later, the answer would else be gone although the page says the agent finished. |
| At most 20 per agent, each cut at 20,000 characters. | One small file that is rewritten after every turn. The conversation itself is in the engine's own history. |
| An API key with the scope `read` or `act` may not read them. | An answer is text of the terminal, and those keys may not read the terminal. |
| `answeredAt` is separate from the text. | An engine can report the end of a turn without its text. The page must still know that the agent finished. |

### `answers.json`

`<home>/answers.json`, mode 0600, one line of JSON, written whole after each change:

```json
{ "version": 1, "agents": [{ "name": "flight", "answeredAt": 1766660000000, "said": [{ "at": 1766660000000, "text": "Done.", "truncated": false }] }] }
```

`said` is newest first. A turn that ended without text sets `answeredAt` and adds nothing. The entry follows a rename and goes when the agent is removed. A file that cannot be read means no answers and a warning in the log. The warning does not quote the file, and the start goes on. The file is plain text on the disk, like the engines' own histories.

### `GET /api/agents/:name/said`

Answers `{ said, earlier }`. An unknown agent is 404.

- `said` is `{ at, text, truncated }`, or null when the last turn had no text. `said.at` equals `answeredAt`.
- `earlier` has the older ones, newest first.
- Who may read it: a signed-in browser and an API key with the scope `full`. Keys with `read` or `act` are refused, as for the terminal.

### `GET /api/messages/:id`

The whole message. The state and the frames carry a long message cut, and "Show all" on the page asks here. An unknown id is 404 "unknown message".

### `answeredAt` and `createdAt` on `AgentView`

- `answeredAt` (ms, or null): when the agent last ended a turn. It is the time of the end, not of a message, so it can be older than the newest message. A brief is finished when the agent took it, is idle, and `answeredAt` is later than the time it was taken.
- `createdAt` (ms): when the agent was hired. The answer card leaves out messages that are older, because a new agent can have the name of one that was removed; the server does the same with the kept answers at its start. An older server does not send it, and then those messages show.

### Markdown

An answer is drawn by gonogo's own small reader (`src/client/markdown.ts`, `MarkdownText.tsx`), without a new dependency. It makes React elements, never HTML. It knows headings, bold, italics, code, code blocks and lists. Anything else, a table for example, stays as the text that was written.

**Links.** The text of an answer can come from a web page or an issue that the agent read, so a link can lie. `[text](address)` draws the text and then the address, and only the address is the link. Only an `http` or `https` address in plain ASCII becomes a link, and it opens in a new tab with `noopener noreferrer`. An image is its alternative text: nothing is loaded. The marks that turn the order of a text around (U+202A to U+202E, U+2066 to U+2069) are not drawn, and a link stands apart from the text before it (`unicode-bidi: isolate`), so an address reads as what it opens.

## An address for every view

The view is in the part of the address after the `#`, for example `#/comms/inbox` or `#/console/flight`. Reload, Back and a bookmark work, and the address is kept over the login. The ids in it are the ones of the code, so they do not change when a word on the page does.

## Plain words

The page, the server's sentences and `gonogo tui` use the words of the glossary. The old names still find their line in Jump to, and the pages of the documentation name them once, because people search for them. The subjects that gonogo writes into messages ("Flight Plan:", "Launch Window:", "Uplink:") stay as they are on the wire and in saved messages: agents are told to look for them. The page, the terminal UI, chat forwards and notifications show the plain word in their place (`src/shared/wire-words.ts`).

What a script can notice:

- the **sentences** of API errors changed; codes, status numbers and fields did not;
- forwards to Slack and Telegram start with other words ("Auto-stop:" in place of "Redline:", "Poll:" in place of "T-minus:", "Task:" in place of "Flight Plan:");
- login alerts have the kind `security` (they were `redline`), see `docs/login-spec.md`;
- the first start prints a setup link, and its ready line has no key, see `docs/login-spec.md`.

## Left out

- **Tables, quotes and strikethrough** in answers. They stay text.
- **Answers of other engines than Claude Code, Gemini CLI and pi.** opencode reports the end of a turn without its text, and the rest report no turns, so their terminal is shown.
- **A full history of answers.** Only the last 20 of an agent are kept.
- **Who stopped an agent.** The line about a stopped agent cannot say whether a person, FLIGHT or a crash stopped it.
- **A Simple view of the terminal UI** (`gonogo tui`).
- **The messages of a removed agent in Messages.** They still show under a name that is used again. Only the answer card leaves them out.

## Checked and not checked

Unit tests: `test/pagemode.test.ts`, `test/answers.test.ts`, `test/answer.test.ts`, `test/markdown.test.ts`, `test/simple-room.test.ts`. Browser: `browser/simple.spec.ts` and the other journeys, in Chromium, with the stand-in agent.

Not run: a real engine CLI, Firefox, WebKit, a real phone, Docker, real push notifications, Slack or Telegram, a screen reader, another operating system. Find in page does not open a closed fold on a page that has the brief box.
