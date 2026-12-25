# Spec: the app shell (Patch Panel, Flight Rules, Commissioning)

> On the page this is **Jump to**, **Settings** and **Get started** since the release after 0.28.0 (`docs/simple-room-spec.md`, "Plain words"). This file, the code, the routes and the files on disk keep the old name; keys and sentences of the page quoted below can have other words now.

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

- `store.view` gains `rules`, `showRules`. `src/client/Rules.tsx` renders the wall's `MaxQ` and `Propellant` (exported from
  `WallView.tsx`, unchanged) and keys to the views where the other settings live: Livery, Launch Window (schedules, Uplink, Relay,
  Docking), each console's Edit form. It adds no setting.
- On a phone the wall hides Propellant and flattens its modules; `rules.css` shows them whole on this screen.
- Top bar of the full room: Rooms, Messages, the Work menu, Jump to, Settings, Help and the ⋯ menu. Of the Simple room: Messages, Settings, Help and the ⋯ menu, which has the rest. The phone bar has Room, Messages, Work (full room only),
  Settings and More.
- Settings now has seven groups of rows, and each group has its address (`#/rules/<group>`).

## Commissioning

- Shown above the room while every agent is a boss (FLIGHT is created at the first start, so that is an empty room) and it was not
  put away. Steps, in this order: FLIGHT idle or working; FLIGHT briefed; the security note opened; a room budget, in tokens or dollars, in any window (not in the Simple room, which has the
  spending on a line of its own); a livery other than Instrument, or the Livery view opened from the checklist. One line shows the next step, over the list that a key opens.
- Remembered per browser: `localStorage` `gonogo.commissioning`, a JSON array of `away`, `note`, `livery` (unknown values and bad
  JSON read as none). Why not the server: it is a convenience like the selected console, a server-side flag would need a state
  file, a route and a migration, and the cost of a second device showing it once is one press. Flight Rules can reset it.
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
