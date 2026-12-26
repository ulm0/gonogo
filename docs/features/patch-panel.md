# Jump to: every agent, view and action from the keyboard

<PatchPanelMock class="doc-mock" />

**Jump to** (called Patch Panel before 0.29) is one field that reaches every agent, view and common action of the room. Design and limits: [`docs/shell-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/shell-spec.md).

- **Open**: Cmd+K or Ctrl+K, or the field **Jump to…** in the top bar (**Jump** on a phone). In the [Simple room](./simple-room.md) it is **More > Jump to…** on a wide screen. Ctrl+K inside a terminal stays in the terminal (it cuts the line there); Cmd+K opens Jump to there.
- **What is in it**, only what can be done now:
  - **Agents:** `Open` and the call sign or the name of each agent.
  - **Views:** Inbox, All messages, Threads, Room, Missions, Plan, Audit log, Files, Git, Schedules, Tasks, Shared notes, Theme, Settings.
  - **Actions:** Budget: prices, Budget: limits, Help: what the words mean, Docs (new tab), Rooms, Edit room, New mission, Hire agent, Brief FLIGHT, Start a go/no-go poll (when someone can answer), ALL STOP: hold every agent, ALL RESUME: resume every held agent, Mark the inbox read (when something is unread). A room with its own layout also has Reset the room layout and a line for each hidden block.
  - **Themes:** `Apply theme` and the name, for each theme not in use. They show once you type.
  - **Settings:** `Settings:` and the name of a setting, one line for each row of [Settings](./flight-rules.md) (`Settings: Second factor`, `Settings: Message hops`). The line opens the group and the row. They show once you type, after an agent, a view or an action that matches as well, and a setting whose feature is off keeps its line, since its row has the switch that turns it on.
- **Find**: type letters of a line in order (`sn` finds Shared notes); letters in a row or at the start of a word rank first. The names from before 0.29 still find their line: `flight rules` finds Settings, `hangar` finds Files, and the old name of a setting finds its line: `room keys` finds Settings: Environment variables for agents, `runtime settings` finds Settings: Advanced. Up and Down choose (they wrap), Enter or a click runs the line, Esc or **Close** shuts it.
- **Running**: a view or an agent opens at once and the panel closes. An action that asks the server (a poll, the inbox, a theme) keeps the panel open until it answers, so errors show there.
- **Accessibility**: a modal dialog with a combobox; the keyboard stays inside; on close without running, focus returns.
- Nothing is stored or sent until a line runs.

## Brief FLIGHT anywhere

- **Open**: Cmd+B or Ctrl+B on any screen (the room, Messages, Tasks, Files, the hire form, an agent on a phone with a keyboard), or the line Brief FLIGHT of Jump to (this is how a touch screen opens it). Ctrl+B inside a terminal stays in the terminal; Cmd+B works there too. In the room the key goes to the Brief box on the page, and no dialog opens; while that box writes to another agent, the dialog opens, so the key always writes to FLIGHT.
- **Sends**: the same box as the room's: Enter sends to this room's FLIGHT, Shift+Enter is a new line, a long text goes as a file, **Make this a mission** (shown once the room has a mission) closes the dialog and opens the draft. The page under it does not change.
- **After a send**: the dialog stays open and shows the sent note. Esc or **Close** shuts it and the keyboard goes back to where it was. A text not sent is still there the next time it opens.
- **No FLIGHT, or FLIGHT stopped**: the box is off and says so, as in the room.
- One dialog at a time: Cmd/Ctrl+B or Cmd/Ctrl+K while any dialog is open (the panel, the brief, a password check, Select text) does nothing.
