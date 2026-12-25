# Room editor: where the blocks sit

<RoomEditorMock class="doc-mock" />

Rearrange the full Room view: its six blocks (MISSION, ACTIVITY, POLL, AGENTS AT ONCE, BUDGET, AGENTS) on a 12-column grid, hide the ones you do not use, and set the order of the agents. Without a saved layout the page is as it always was. Design and limits: [`docs/room-editor-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/room-editor-spec.md).

Open it with **Layout > Edit room** (**Layout** is beside **+ Hire agent**; in a room that already has its own layout, **Edit room** stands there) or the line **Edit room** of [Jump to](./patch-panel.md). It needs a pointer and a screen of 900 pixels or more. Nothing changes until SAVE. From the [Simple room](./simple-room.md) it opens the full room first. A room with a saved layout always shows that layout, whatever **Room view** says.

To hide a panel in your browser alone, use **Layout** instead: **Density** and **Each panel**.

## Blocks

- Drag by the title to move, by the corner to resize. Keyboard: focus a card, **M** to move or **R** to resize with arrows, **Enter** drops, **Escape** puts back (the page says `AGENTS AT ONCE, column 4, row 2, 4 wide, 2 high`).
- A block landing on another pushes it down; no two share a cell. Each has a smallest size.
- **Hide** (or **H**) moves a block to the tray with RESTORE, keeping its place. **AGENTS cannot be hidden.**
- While editing, live blocks are drawn as plain cards.

## Agents {#consoles}

In the AGENTS card, agents are chips. Drag one onto another, or focus, **M** and left/right arrows, to swap: the order is then yours. The select picks an automatic order: Positions (default), Needs you first (it follows the agents), or Name; **My order** is yours. SPARE stays last. The roster is untouched.

## Save, cancel, reset

SAVE keeps the layout for every browser; if another window saved first it is refused (cancel, edit again). CANCEL drops the draft. RESET TO DEFAULT asks once, then restores all or only the order of the agents.

## Hidden but live

A hidden block with activity shows a strip above the room with SHOW: `POLL: poll open, 2 of 4 answered.` (it still counts and ends), `AGENTS AT ONCE: 3 messages wait for a free slot.`, `BUDGET: near the budget (week).` (from 80 %). An agent that needs you still shows at the top of the room. Jump to has a line `Show` for each hidden block.

A phone shows the layout read-only: blocks stacked by row order, hidden ones left out, tiles in your order.

## API

Browser token.

| Route | Does |
|---|---|
| `GET /api/room` | `{ rev, layout: { blocks, desks } \| null }` |
| `PUT /api/room` | `{ rev, blocks, desks? }`; `rev` is the revision the draft came from: 409 if not current; 400 with the field for a bad layout (block outside the grid or under its minimum, two shown blocks overlapping, `operations` hidden) |
| `DELETE /api/room?rev=<n>` | reset (400 without `rev`, 409 if stale); `&part=desks` only the order |

A `room` frame carries the view. File `<home>/room.json` (0600); a damaged one is kept as `room.json.bad` and the default used; an unreadable one (permissions) is left. A block this version lacks comes in hidden at its default place; an unknown one is dropped, so a new block or downgrade never resets your layout.
