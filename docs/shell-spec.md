# Spec: the app shell (Patch Panel, Flight Rules, Commissioning)

> On the page this is **Jump to**, **Settings** and **Get started** since 0.29.0 (`docs/simple-room-spec.md`, "Plain words"). This file, the code, the routes and the files on disk keep the old name; keys and sentences of the page quoted below can have other words now.

Written and built 2026-11-18. Two items of `docs/backlog.md` section 9: the command bar (here the Patch Panel) and the onboarding
wizard with a settings screen (here Commissioning and Flight Rules). Client only: no route, no frame, no state file and no protocol
type changed.

## Names

A patch panel connects any line to any other: the command bar. Flight rules are what the room runs by: its settings.
Commissioning is bringing a new station into service: the first-run checklist. None clashes with a position, a wall module or a
feature.

## Patch Panel

- `src/client/shell.ts` (pure, tested): `commands()` builds the lines from the room (consoles in room order by call sign, the eight
  views, then the actions, Help and Docs among them); `fuzzyCost()` and `matchCommands()` filter and rank; `isPanelKey()` and `stepIndex()` are the keys.
- Only actions that exist: `openConsole`, the `show*` views, `openHire`, the Brief dialog (`onBrief`), `api.startPoll`, `api.markAllRead`, `api.selectLivery`. A poll is listed only when `pollButtons` offers POLL and
  `pollTargets` is not empty; Mark read only with unread items; Apply livery only for liveries not in use.
- Match: the letters of the query, spaces ignored, in order, any case. A letter right after the last costs 0, one at the start of a
  word 1, any other the letters skipped plus 2. A match in the hidden words (an agent's own name, and the old name of a view, such as `black box` or `livery`)
  costs 3 more than the same in the label. Ties keep the panel's order.
- `src/client/PatchPanel.tsx`: a `<dialog>` opened with `showModal()` (the browser traps focus and makes the page inert), the
  field a `combobox` with `aria-activedescendant` over a `listbox` of `option`s, so the keyboard never leaves the field. Esc and
  CLOSE close it; a click on the backdrop too. A line that changes the page closes the panel first and gives the keyboard back to
  the opener, then the view takes it to its title. A request keeps the panel open until it answers and shows its error.
- Open: Cmd+K or Ctrl+K on `window` (bubble phase: xterm takes Ctrl+K inside a terminal first), the key Jump to… in the top bar of the full room (Jump on a phone), and
  Jump to… in the ⋯ menu of the Simple room (More on a phone).

## Brief dialog (2026-11-25)

- `isBriefKey()` in `shell.ts`: B with Cmd or Ctrl, no Alt or Shift. The `keydown` listener in `Office` (`App.tsx`, on `window`, bubble phase) handles both keys and keeps one state, `'panel' | 'brief' | null`. A key opens its dialog only when no dialog is open: it asks the page for `[data-slot="dialog-content"]`, which every house `Dialog` has (these two, the step-up check, Select text), so a press over any of them does nothing and nothing stacks. Not `role=dialog`: a Popover has that role too, and Cmd/Ctrl+K over an open popover still opens the panel. A key with `isComposing` (an input method) is ignored. `preventDefault` stops the browser's own Ctrl+B (Firefox's bookmarks).
- `src/client/BriefDialog.tsx`: the house `Dialog` holding `Brief` unchanged (its own label `sr-only` there, by `[&_.brief-label]:sr-only`: the title says the same), so long text, `enterSends` and Make this a mission are the same code as the room's box. The field takes the focus (Close does when the field is off); Esc and CLOSE shut it and give the keyboard back to the opener. `Office` renders it on every screen, the phone console included (there only by a keyboard: that screen has no top bar or PATCH key, so a touch screen opens it from the Patch Panel elsewhere).
- After a send it stays open with the sent note: the Director sees it went, and Esc is one key. The draft lives in `BriefDialog` (`Brief`'s `draft`), so a text not sent survives Esc and Close; a send clears it. Make this a mission closes it first (`Brief`'s `onLeave`) and gives the keyboard back, then opens the draft.
- `Brief` now says `This room has no FLIGHT to brief.` when there is no boss (it was a silent disabled box).
- The panel's Brief FLIGHT line opens the dialog (`onBrief`) instead of going to the room and focusing `.brief-input`; the panel no longer takes `phone`. The brief step of Get started goes to the box in the page, and opens the dialog when the room shows none or its box writes to another agent (`showBrief()` in `Brief.tsx`; Ctrl+B follows the same rule).
- shortcut: Ctrl+B typed in a terminal stays there (xterm takes it first, as with Ctrl+K; agents use it: Claude Code's background key, tmux's prefix); Cmd+B, or the panel, works there. On a Mac, Ctrl+B in a text field (Cocoa's back one character) is taken, as Ctrl+K is. Upgrade if people ask for either.

## Flight Rules

On the page: **Settings**. This section owns its layout; `docs/features/flight-rules.md` is the page for people and lists every row (`test/docs-settings.test.ts` holds it to the table).

**The table.** `src/client/settingsIndex.ts` is the only place that holds a group (id, name, what it applies to, one line on what it holds) and a row (id, group, name, the line that says what it is, the words that find it, what it applies to, whether it asks for the password, the feature that gates it). `Row` takes an id and reads the rest; the search and Jump to read the same table. Nothing else names a row: a key elsewhere that leads to one (`rulesTarget.ts`) names its id.

- Nine groups, in this order: `room` Room, `agents` Agents, `sandbox` Sandbox, `spending` Spending and limits, `notifications` Notifications, `connections` Connections, `knowledge` Knowledge, `account` Account, `system` System.
- Each group has its address, `#/rules/<group>`. An id from before still opens its group (`budget` is `spending`, `auto` is `connections`, `security` is `account`; an unknown id is `room`), and the address is rewritten. A row has no address (shortcut in `route.ts`).
- Every setting is in exactly one row, and no setting is dropped. A runtime setting is in the row `runtimeRowOf` gives it (`runtimeSettingsModel.ts`); one with no place of its own is in **Advanced**, so a new one is never lost.
- `store.view` has `rules`; `showRules(group?)` opens it. The wall's `MaxQ` and `Propellant` (from `WallView.tsx`, unchanged) are the blocks of the rows Agents at once and Budget. On a phone the wall hides Propellant and flattens its modules; `rules.css` shows them whole on this screen.

**Layout.**

- 700 px and wider: a title line with `Settings`, the key back to the room and the field `Find a setting`. Under it two columns: the list of the groups at the left (200 px, sticky, one link a group, the open one with `aria-current="true"`) and one column of rows beside it, at most 760 px wide, at the left, not centred in the window.
- With no group in the address the first group (Room) is shown. The Settings key of the top bar and of Jump to opens the group used last.
- Under 700 px: `#/rules` with no group is the list of the groups as a screen of its own, each line with the name and one line on what the group holds, at least 44 px high, under the search field. A group is a screen of its own with the key `All settings` back to the list; list and group are two steps for the browser's Back. The Settings key opens the list. There is no `select` of groups.
- Under the title of a group one line says what it applies to: `This room.`, `Every room of this install.` or `This browser only.` A row that differs carries its own scope after its description.
- A group is drawn the first time it is shown and then stays in the page, hidden: text typed in a row is still there after a look at another group. A value is asked only for a group that was shown.

**A row** is one line of the list, left to right and close together: its name (600 weight) over one line that says what it is (13 px, muted, about 70 characters at most), what it is now, then its control or its key. Three kinds, one look:

1. **Inline.** The setting is one switch, one select, one or two keys or a link: the control sits in the row and nothing folds.
2. **Fold.** `details.lay-row` with its `summary`. The key at the right says `Change` when closed (`Open` for a row that only holds a list or actions) and `Close` when open; the whole summary is the click target and the key is `aria-hidden`. The block is drawn the first time the row opens.
3. **Off.** The feature of the row is off: the row stays in its place, says `Off` and has the switch `Turn on`, which asks the server for the plan and applies it as the Features row does (same routes, same password). No row disappears because of a feature switch, and no text sends the person to another row to turn it on.

- The class names `lay-rules`, `lay-group-nav`, `lay-group-body`, `lay-row`, `lay-row-name`, `lay-row-now`, `lay-row-body` are kept: the browser specs and `geometry.ts` read them. A row has `data-row="<id>"`, an off row `data-off`.
- Measured in a browser: on a desktop no row is wider than 800 px, and what a row says it is now (or its control) starts within 480 px of its name (`settingsRows` in `browser/geometry.ts`). `browser/settings.spec.ts` checks it at 1920, 1440 and 1024 px, with the search, an old address and `Turn on`; `browser/phone.spec.ts` checks the list of groups and the way back; the screens audit (`browser/screens.spec.ts`) takes Settings and the rooms list at 1920 x 1080 too.
- The value of a row says the state, never a list of what is inside: `none connected`, `Slack, GitHub`, `off`, `no limit`, `2 keys`. An inline row whose control shows the state has no value. The value is asked again when the row closes and when a save inside it succeeds.
- A row that asks for the password again says `Asks for your password.` at the end of its description, before anything is pressed. shortcut: a hand-kept flag in the table, read it from `stepup.ts` when the two drift.
- A row whose block has nothing to show in this install has no key and says why in its description (`Only for the Docker install.`).
- Inside an open row: label over field (a visible label, 13 px), one column, a field at most 420 px wide (a long text area 560 px), the keys in one line under the fields with a gap of 8 px, text lines about 70 characters at most. No control whose only label is a placeholder.
- A row that a key elsewhere or a search result opened is marked for two seconds and gets the keyboard.

**Find a setting.**

- `searchSettings` (pure, `settingsIndex.ts`, unit-tested) filters the table: case and accents ignored, every typed word must be in the name, the keywords, the description or the name of the group; a match in the name ranks first. The keywords hold the names from before ("room rules", "flight rules", "redline", "room keys", "runtime settings", "login", "2fa", "totp", "mcp", "slack", "bypass", "dark", "dollars", "update").
- While the field has text the groups give way to the results: name, group, description. Enter opens the first, a click any one: the group, then the row by its id (`openRules`), and the field is emptied. Escape empties it. No result: `Nothing matches "<text>". Try another word, or ask in Help.`
- Jump to has one line a row, `Settings: <name>`, found by the same keywords, behind an agent, a view or an action that matches as well; with nothing typed these lines are left out. The two `Budget:` lines stay.

**The bars.** Top bar of the full room: Rooms, Messages, the Work menu, Jump to, Settings, Help and the ⋯ menu. Of the Simple room: Messages, Settings, Help and the ⋯ menu, which has the rest. The phone bar has Room, Messages, Work (full room only), Settings and More. `Account` in the ⋯ menu opens the group Account, with no row forced open.

## Commissioning

- Shown above the room while every agent is a boss (FLIGHT is created at the first start, so that is an empty room) and it was not
  put away. Steps, in this order: FLIGHT idle or working; FLIGHT briefed; the security note opened; a room budget, in tokens or dollars, in any window (not in the Simple room, which has the
  spending on a line of its own); a livery other than Instrument, or the Livery view opened from the checklist. One line shows the next step, over the list that a key opens.
- Remembered per browser: `localStorage` `gonogo.commissioning`, a JSON array of `away`, `note`, `livery` (unknown values and bad
  JSON read as none). Why not the server: it is a convenience like the selected console, a server-side flag would need a state
  file, a route and a migration, and the cost of a second device showing it once is one press. Settings, Room, Get started resets it (the key Show it again).
- shortcut: the security note is a short summary in the page, not the docs page (the app asks no other host). It is built from what applies to this room now (`securityNote.ts`), and its first line says whether there is something to do. If the
  note grows, link the docs site.

## Help and addresses

- **Help** (`HelpDialog.tsx`, `help.ts`): how to start, where the work is, what it costs, and the words. The words are the tables of `docs/guide/glossary.md`, read at build time, so the page and the documentation cannot differ. The page asks no other host for them.
- **Addresses** (`route.ts`): the open view is in the `#` part of the address, so Reload, Back and a bookmark work. See `docs/simple-room-spec.md`.

## Not done

- No new settings, no per-user settings, no shortcut editor, no recent or pinned lines in the panel.
- Not verified: Firefox and Safari (`<dialog>` focus return differs), a real screen reader, a phone's software keyboard over the panel.

## Moved from the user page

- Commissioning marks (put away, note read, livery opened) live in one `localStorage` key, `gonogo.commissioning`: a convenience like the selected console, with no server state and no migration. A private window or blocked site data shows the checklist on every visit; nothing else breaks.
