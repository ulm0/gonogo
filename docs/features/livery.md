# Theme: the look of gonogo

<LiveryMock class="doc-mock" />

**Theme** (called Livery before 0.29) picks the look of gonogo and can ask an agent to design a new one. Open it from **More > Theme** in the top bar, from **Settings**, **Room**, **Theme**, or in [Jump to](./patch-panel.md), where `Apply theme` and a name puts one on. The look is the room's, so every device that opens the room shows it. Design: [`docs/livery-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/livery-spec.md).

## Themes {#liveries}

A theme sets the 28 colour tokens of `src/client/tokens.css` (`--body`, `--panel`, `--key`, `--text`, `--lcd`, the signals, ...). Each is a plain CSS colour: `#rgb`, `#rrggbb`, `rgb()`, `hsl()` or `oklch()`; no alpha, names or `var()`.

Built in: **Instrument** (default), **Night Shift** (dark graphite, mint screen), **Low Ink** (near-white paper, thin lines, pale tints), **Low Ink Dark** (dim graphite, pale text, thin quiet lines), **High Contrast** (black on white, all text 7:1 or better) and **High Contrast Dark** (white on black, all text 7:1 or better).

**Refused unless:** every text token reaches 4.5:1 (WCAG 2) on its surfaces (pairs in the spec and `src/shared/livery.ts`), and `--lcd` (terminal screen) is dark.

The page lists every theme with a sample of its colours and **Apply**, and **Delete** for custom ones (it asks first). The one you use says **In use**. The choice is stored on the server for every device. Terminal follows `--lcd` and `--lcd-text`; browser bar (`theme-color`) follows `--body`.

## Design one

Write a line (up to 500 characters), pick an agent (FLIGHT by default), press **Ask for a theme**. The agent calls `livery_submit` (`name`, `description`, `tokens`); the result is checked (refusals list failing pairs), saved, and announced as a THEME line in the [Inbox](./downlink.md). **It is not applied**: pick it in the list. Any agent can call `livery_submit`; at worst it adds one of 12 custom themes or replaces an unused custom one.

## Files

`~/.gonogo/liveries/<slug>.json` per custom theme (name, description, author, tokens); `~/.gonogo/livery.json` for the chosen one. Read at start. Copy between machines or write by hand: the same check applies and failing files are skipped with a warning.

## API

- `GET /api/liveries` (also what `PUT` and `DELETE` answer): `{ "current": "night-shift", "liveries": [{ "slug", "name", "description", "builtin", "author", "tokens" }] }`
- `PUT /api/livery` `{ "slug": "night-shift" }`
- `DELETE /api/liveries/:slug` (custom only; 403 for built-in)
- `POST /api/liveries/design` `{ "to": "boss", "brief": "..." }` (201, the send result)

The state snapshot has `livery`; the WebSocket has a `livery` frame.
