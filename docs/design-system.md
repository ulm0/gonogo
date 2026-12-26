---
outline: [2, 3]
---

<script setup>
import { ref } from 'vue';
import { BUILTIN_LIVERIES, CONTRAST_PAIRS, LIVERY_TOKENS, contrast } from '../src/shared/livery';

// Everything below is drawn by the app's own CSS (src/client/tokens.css, primitives.css and shadcn.css, loaded by .vitepress/theme); keys, chips and controls
// wear the class lists of src/client/ui (src/shared/controls.ts), given to this page as $ui.
const look = ref('instrument');
const tiles = [
  { kind: 'idle', name: 'FLIGHT', n: '01', lines: ['Lead agent: takes the', 'brief, runs the room'], state: 'Idle 9 m' },
  { kind: 'working', name: 'FIDO', n: '03', lines: ['Architect: picks the', 'shape of the change'], state: 'Working 2 m' },
  { kind: 'needs', name: 'GUIDO', n: '04', lines: ['Permission: Bash', 'git push origin'], state: 'Needs you' },
  { kind: 'starting', name: 'DPS', n: '06', lines: ['Data: schemas', 'and queries'], state: 'Starting' },
  { kind: 'stopped', name: 'RETRO', n: '12', lines: ['Code reviewer', ''], state: 'Stopped' },
  { kind: 'crashed', name: 'ROOM B', n: '07', lines: ['Port 7801 in use', 'starting again'], state: 'Crashed' },
  { kind: 'open', name: 'PAO', n: '14', lines: ['Docs, README', 'changelog'], state: 'Open' },
];
const lowest = (tokens) => Math.min(...CONTRAST_PAIRS.flatMap(([text, on]) => on.map((s) => contrast(tokens[text], tokens[s])))).toFixed(2);
</script>

# Design system

gonogo looks like hardware: a warm grey body, lighter modules with thin edges, keys with a thick bottom edge, and small dark LCD
screens. Colour is a small light, or a tint on the one module that needs you. This page uses the app's own stylesheets.

<HardwareMock class="doc-mock" />

## Where it lives

| File | What it holds |
|---|---|
| [`src/client/tokens.css`](https://github.com/ulm0/gonogo/blob/main/src/client/tokens.css) | Every colour, font and radius. `:root` is the default theme (Instrument; a theme is a "livery" in the code); each other theme is a block on `[data-livery='<slug>']`. |
| [`src/client/primitives.css`](https://github.com/ulm0/gonogo/blob/main/src/client/primitives.css) | The classes the hardware is built from: type, LCD, module, LED, lamp, flood, field (its label), tile, console tile, the motion. Plain CSS and data attributes, no script. |
| [`src/client/ui/`](https://github.com/ulm0/gonogo/tree/main/src/client/ui) | The components of shadcn/ui, in the Instrument's look: `Button` (a key), `Badge` (a chip), `Input`, `NativeSelect`, `Textarea`, `Checkbox`, `Radio`, `Switch` (native elements), `Dialog`, `Popover`, `Tooltip`, `Kbd`, and the threads' `Thread`, `Message` and `PromptInput` (Nexus UI). Every key, chip and control of the app is one of them. |
| [`src/shared/controls.ts`](https://github.com/ulm0/gonogo/blob/main/src/shared/controls.ts) | The class lists of the key, the chip and the controls (`BUTTON_CLASS`, `CHIP_CLASS`, `INPUT_CLASS`, ...) and of the top bar: one source for the components, the pages the server writes (login, rooms) and this site. |
| [`src/client/shadcn.css`](https://github.com/ulm0/gonogo/blob/main/src/client/shadcn.css) | Tailwind's theme and utilities (no Preflight), and shadcn's colours as aliases of the theme's tokens, so every theme recolours the components. |
| [`src/client/base.css`](https://github.com/ulm0/gonogo/blob/main/src/client/base.css) | The app page only: box sizing, the 13 px body, no margins on headings, the focus ring, reduced motion. |
| `src/client/shell.css`, `forms.css`, `loop.css`, ... | The layout of one view each (top bar, wall, room, hire form, messages, ...), built from `tokens.css`, `primitives.css` and the ui components. They declare no colour of their own. |
| [`src/shared/livery.ts`](https://github.com/ulm0/gonogo/blob/main/src/shared/livery.ts) | The 28 colour tokens with the role of each, the contrast rule and the values of the six themes. A test keeps it equal to `tokens.css`. |
| `src/client/look.ts` | Puts a theme on the page: `data-livery` and `data-scheme` on `<html>`, and the values as properties of `:root` (how a theme an agent designed arrives). |
| `.vitepress/theme/index.ts` | Loads `tokens.css`, `primitives.css` and `shadcn.css` into this site, and gives its pages and mocks the class lists as `$ui` (`:class="$ui.button"`). |
| `docs/brand/` | The logo, as SVG. |
| `docs/design/instrument/*.dc.html` | The first mockups. They are history: the sizes are in `primitives.css` and on this page. |

In the app `data-livery` is on `<html>`; on any element it applies to everything inside: `<div data-livery="night-shift">`.

## Themes

Six ship (see [Theme](./features/livery.md)). A theme changes colour only. Each swatch is `var(--token)` in a `data-livery` box,
with its `livery.ts` value.

<div class="ds-liveries">
<section v-for="l in BUILTIN_LIVERIES" :key="l.slug" class="ds-frame" :data-livery="l.slug">
<div class="ds-livery-head"><span class="legend">{{ l.name }}</span><code class="ds-code">data-livery="{{ l.slug }}"</code><span class="chip" :class="$ui.badge" data-tone="quiet">lowest pair {{ lowest(l.tokens) }}:1</span></div>
<span class="ds-livery-desc">{{ l.description }}</span>
<div class="ds-swatches">
<div v-for="t in LIVERY_TOKENS" :key="t.name" class="ds-swatch" :title="t.role"><span class="ds-chip" :style="{ background: `var(${t.name})` }"></span><span class="ds-swatch-name">{{ t.name }}</span><span class="ds-swatch-value">{{ l.tokens[t.name] }}</span></div>
</div>
</section>
</div>

Hover a swatch for its role. The roles, in short:

| Group | Tokens | Use |
|---|---|---|
| Surfaces | `--body`, `--panel`, `--key`, `--well` | the page; a module; a key, console or input (the most raised); a sunk, stopped or read-only surface |
| Lines | `--edge`, `--edge-2` | the thin line round a module or a key; the dashed line of an open position or a disabled key |
| Text | `--text`, `--text-2`, `--muted` | main text (and the fill of the primary key); second text, also on tints; small quiet text |
| Screen | `--lcd`, `--lcd-text`, `--lcd-dim`, `--lcd-warm` | the dark screen of the terminal, clocks and counts; its text; its quiet text; its text on a console that needs you |
| Signals | `--work`, `--you*`, `--go*`, `--nogo*` | the four signals, each with a tint, an edge or an ink where it needs one |
| Tracks | `--track`, `--seq-base` | an empty ring or bar; the empty line of a sequence track |

Every theme must pass (the app refuses one that does not): each text token reaches **4.5:1** (WCAG 2) on every surface it sits
on, and `--lcd` stays dark (the terminal draws for a dark screen). High Contrast and High Contrast Dark reach 7:1 everywhere; Low Ink Dark is a dark, dim look at 4.5:1 or better.

## Signals

One colour per meaning, the same in every view.

| Meaning | Light | Tint | Where |
|---|---|---|---|
| Working | `--work` (indigo) | none: the console's small LCD lights | console LED and screen, a chip outline, the sequence track |
| Needs you | `--you` (saffron) | `--you-tint`, `--you-edge`, `--you-ink`, `--lcd-warm`; a key on it has `--you-key` | the console, the dock that asks you, the wait lamp |
| Go, idle, under the limit | `--go` (sage), `--go-lit` on a dark key | `--go-tint`, `--go-ink` | idle LED, a go vote, Online, the chosen theme |
| No-go, danger, over the limit, Auto-stop | `--nogo` (raspberry) | `--nogo-tint`, `--nogo-text` | a no-go vote, an error, a danger key, Offline, the AUTO-STOP chip |
| Starting | `--work` | none, dashed edge | a console coming up |
| Stopped | `--edge-2` | `--well` | a stopped console |
| Open | none | none, dashed `--edge-2` | an open position |

Budget: go under the warning share, needs-you past it, no-go (blinking) over the limit. Its bar runs on `--track`.

## Live components

Pick a theme for the previews:

<div class="ds-row ds-picker" role="group" aria-label="Theme of the previews">
<button v-for="l in BUILTIN_LIVERIES" :key="l.slug" type="button" class="btn" :class="$ui.button" data-kind="quiet" :aria-pressed="look === l.slug" @click="look = l.slug">{{ l.name }}</button>
</div>

### Type

<div class="ds-frame" :data-livery="look">
<div class="ds-stack">
<div class="ds-spec"><span class="disp" style="font-size: 28px">Hire an agent</span><code class="ds-code">.disp · Geist 600, −0.02em, line-height 1.05</code></div>
<div class="ds-spec"><span>Brief FLIGHT to start the clock. Body text is Geist 400 at 13 px, line-height 1.4.</span><code class="ds-code">body · Geist 400 13/1.4</code></div>
<div class="ds-spec"><span class="legend">FLIGHT · Flight director</span><code class="ds-code">.legend · Geist Mono 600 12 px, 0.04em, capitals</code></div>
<div class="ds-spec"><span class="label">Agents at once</span><code class="ds-code">.label · Geist 600 13 px, sentence case, --muted</code></div>
<div class="ds-spec"><span class="lcd" style="padding: 8px 12px; display: inline-block"><span class="lcd-num" style="font-size: 40px">00:04:12</span></span><code class="ds-code">.lcd-num · Doto 900, tabular figures: numbers that count, only on an LCD</code></div>
<div class="ds-spec"><span class="muted">Lowercase letters, digits and hyphens.</span><code class="ds-code">.muted / .hint · --muted, 13 px under a field</code></div>
</div>
</div>

Three families, bundled from `@fontsource`: **Geist** for reading (text, labels, hints), **Geist Mono** for keys and readouts (keys,
call signs, chips, states, times), **Doto** (dot matrix) for numbers on an LCD and the logo.

No text is under **12 px**, on a phone too. Labels and hints are 13 px and sentence case, typed that way in the source. Keys and
readouts are 12 px capitals with 0.02em to 0.08em spacing. A box around text has a minimum height, never a fixed one, so that it
grows with the text. `test/design-system.test.ts` fails on a smaller size and on a label typed in capitals.

### Keys

<div class="ds-frame" :data-livery="look">
<div class="ds-row">
<button type="button" class="btn" :class="$ui.button">Messages</button>
<button type="button" class="btn" :class="$ui.button" data-kind="primary">+ Hire agent</button>
<button type="button" class="btn" :class="$ui.button" data-kind="quiet">Cancel</button>
<button type="button" class="btn" :class="$ui.button" data-kind="danger">Stop</button>
<button type="button" class="btn" :class="$ui.button" disabled>Send</button>
<button type="button" class="btn" :class="$ui.button" data-shape="round" aria-label="Add">+</button>
</div>
<div class="ds-row" style="margin-top: 10px">
<button type="button" class="btn" :class="$ui.button" data-size="big" data-kind="primary" style="flex: 1">Hire FIDO</button>
</div>
</div>

`<Button>` (`ui/button.tsx`; a link or another element takes its look with `asChild`): at least 44 px tall, 1 px edge with a 3 px bottom edge, Geist Mono capitals; pressed, it moves down 2 px. `data-kind`:
`primary` (dark face, one per view), `quiet`, `danger`. `data-size="big"`: 56 px form key. `data-shape="round"`: 44 px disc.
Disabled (`disabled`, or `aria-disabled="true"` to keep focus while busy) is dashed and flat.

### Lights

<div class="ds-frame" :data-livery="look">
<div class="ds-row">
<span class="ds-led"><span class="led" data-kind="working" data-on="true"></span>working</span>
<span class="ds-led"><span class="led" data-kind="needs" data-on="true" data-blink="true"></span>needs you (blinks)</span>
<span class="ds-led"><span class="led" data-kind="idle"></span>idle</span>
<span class="ds-led"><span class="led" data-kind="stopped"></span>stopped</span>
<span class="ds-led"><span class="led" style="--led: var(--nogo)" data-on="true"></span>no-go</span>
</div>
<div class="ds-row" style="margin-top: 12px">
<span class="lamp" data-link="up"><span class="led" data-on="true"></span>Online</span>
<span class="lamp" data-link="wait"><span class="led" data-on="true" data-blink="true"></span>Connecting</span>
<span class="lamp" data-link="down"><span class="led" data-on="true"></span>Offline</span>
</div>
</div>

`.led`: an 8 px light in `--led`, coloured by `data-kind` (console state) or by setting `--led`. `data-on="true"` adds a ring
(`0 0 0 3px`, 22%); `data-blink="true"` breathes (1.5 s, off under reduced motion). `.lamp`: a light with a word.

### Chips

<div class="ds-frame" :data-livery="look">
<div class="ds-row">
<span class="chip" :class="$ui.badge" data-tone="lit">Working</span>
<span class="chip" :class="$ui.badge" data-tone="amber">Permission</span>
<span class="chip" :class="$ui.badge" data-tone="go">Go</span>
<span class="chip" :class="$ui.badge" data-tone="nogo">Auto-stop</span>
<span class="chip" :class="$ui.badge" data-tone="quiet">Idle 9 m</span>
<span class="chip" :class="$ui.badge" data-tone="ink">3</span>
</div>
</div>

`<Badge>` (`ui/badge.tsx`): Geist Mono 500, 12 px, capitals, a pill. `data-tone`: `lit`, `amber`, `go`, `nogo`, `quiet`, `ink`.

### Modules, floods and the LCD

<div class="ds-frame" :data-livery="look">
<div class="ds-grid">
<section class="module ds-pad"><span class="label">Mission</span><div class="lcd ds-lcd"><span class="ds-lcd-line">Brief FLIGHT to start the clock.</span><span class="lcd-num ds-clock">00:00:00</span></div><span class="label">No mission yet</span></section>
<section class="flood ds-pad" data-tone="amber"><span class="label"><span class="led" data-on="true" data-blink="true"></span> FIDO asks for a go</span><span>Push the branch and open the pull request?</span></section>
<section class="flood ds-pad" data-tone="go"><span class="label"><span class="led" data-on="true"></span> Go</span><span>Every console voted go.</span></section>
<section class="flood ds-pad" data-tone="nogo"><span class="label"><span class="led" data-on="true"></span> No-go</span><span>RETRO voted no-go: tests fail.</span></section>
</div>
</div>

`.module`: `--panel`, 1 px `--edge`, 12 px corners, named by a `.label` ("Mission"). `.flood`: the same, tinted by
`data-tone` (`amber`, `go`, `nogo`, `lit`); its label turns `--text-2`. `.lcd`: a sunk dark screen (`--lcd`, `inset 0 2px 6px`,
8 px corners), text `--lcd-text` or `--lcd-dim`.

### Tiles and consoles

<div class="ds-frame" :data-livery="look">
<div class="ds-tiles">
<button v-for="t in tiles" :key="t.name" type="button" class="tile room-tile" :data-kind="t.kind">
<span class="tile-head"><span class="led" :data-kind="t.kind" :data-on="t.kind === 'working' || t.kind === 'needs'" :data-blink="t.kind === 'needs'"></span><span class="tile-legend">{{ t.name }}</span><span class="tile-num">{{ t.n }}</span></span>
<span class="tile-lcd"><span class="tile-sub">{{ t.lines[0] }}</span><span class="tile-sub">{{ t.lines[1] }}</span></span>
<span class="tile-foot"><span class="tile-state">{{ t.state }}</span></span>
</button>
</div>
</div>

`.tile`: a key holding a console, position or option. `data-kind` (`working`, `needs`, `starting`, `stopped`, `crashed`, `open`, none for
idle) sets light and surface; `aria-pressed="true"` rings the chosen one. `.room-tile`: `.tile-head` (light, `.tile-legend`,
`.tile-num`), a two-line `.tile-lcd` of at least 45 px (lit while working, warm when it needs you or crashed), `.tile-foot` with `.tile-state`. The rooms
page at `/` is one `.room-tile` for each room under the same top bar as the app, with `crashed` for a room that did not
stay up; its keys are the ordinary `.btn` (OPEN primary, REMOVE `danger`) and the remove question is a `.flood` with `data-tone="nogo"`.

### Fields

<div class="ds-frame" :data-livery="look">
<div class="ds-stack" style="max-width: 420px">
<div class="field"><label for="ds-name">Name</label><input id="ds-name" class="input" :class="$ui.input" value="fido" /><span class="hint">Lowercase letters, digits and hyphens.</span></div>
<div class="field"><label for="ds-bad">Working directory</label><input id="ds-bad" class="input" :class="$ui.input" aria-invalid="true" value="~/no/such/folder" /></div>
<span class="error" role="note">That folder does not exist.</span>
<div class="field"><label for="ds-role">Role</label><textarea id="ds-role" class="textarea" :class="$ui.textarea" rows="2">Architect: picks the shape of the change.</textarea></div>
</div>
</div>

`.field`: label (13 px, weight 500, `--text-2`), control, `.hint`. `<Input>` (`ui/input.tsx`): 46 px on `--key`, `--well` when read-only; `aria-invalid="true"` draws a 2 px
`--nogo` edge, reason in an `.error` below. `<Textarea variant="field">` is mono.

### Tabs

<div class="ds-frame" :data-livery="look">
<div class="ds-stack" style="max-width: 420px">
<span class="tabs" role="tablist" aria-label="Example"><button type="button" role="tab" class="btn tab" :class="$ui.button" data-kind="primary" aria-selected="true" aria-label="Inbox, 2 unread">Inbox <span class="chip" :class="$ui.badge" data-tone="amber" aria-hidden="true">2</span></button><button type="button" role="tab" class="btn tab" :class="$ui.button" data-kind="quiet" aria-selected="false" tabindex="-1">All messages</button></span>
</div>
</div>

`.tabs` holds `<Button className="tab">` keys with `role="tab"`: the chosen one `data-kind="primary"` and `aria-selected`, the others quiet with `tabindex="-1"`, so that Tab enters the bar once and the arrow keys, Home and End walk it. A count is an amber chip that is `aria-hidden`, and the key's `aria-label` says it in words ("Inbox, 2 unread"). Each key is 44 px; under 700 px they share the width. Messages uses it.

### Select, check, radio, switch and icons

Native controls, so the keyboard, the screen reader and the form come for free, drawn in the instrument's look with the theme's tokens. No script and no dependency.

<div class="ds-frame" :data-livery="look">
<div class="ds-stack" style="max-width: 420px">
<div class="field"><label for="ds-sel">Engine</label><select id="ds-sel" class="input" :class="$ui.select"><option>Claude Code</option><option>Gemini CLI</option><option>pi</option></select></div>
<div class="field"><label for="ds-sel-bad">Model</label><select id="ds-sel-bad" class="input" :class="$ui.select" aria-invalid="true"><option>pick one</option></select></div>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-c1" type="checkbox" class="check" :class="$ui.checkbox" checked /><label for="ds-c1">Own git worktree</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-c2" type="checkbox" class="check" :class="$ui.checkbox" /><label for="ds-c2">Also delete its folder</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-c3" type="checkbox" class="check" :class="$ui.checkbox" disabled /><label for="ds-c3">Disabled</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-r1" type="radio" name="ds-r" class="radio" :class="$ui.radio" checked /><label for="ds-r1">All changes</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-r2" type="radio" name="ds-r" class="radio" :class="$ui.radio" /><label for="ds-r2">Only what is staged</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-s1" type="checkbox" role="switch" class="switch" :class="$ui.switch" checked /><label for="ds-s1">Enabled</label></span>
<span style="display: flex; align-items: center; gap: 12px; min-height: 44px"><input id="ds-s2" type="checkbox" role="switch" class="switch" :class="$ui.switch" /><label for="ds-s2">Off</label></span>
<span class="label">Icons</span>
<span style="display: flex; gap: 16px; font-size: 20px"><span class="icon" data-icon="lock" role="img" aria-label="lock"></span><span class="icon" data-icon="chevron-right" role="img" aria-label="closed"></span><span class="icon" data-icon="chevron-down" role="img" aria-label="open"></span><span class="icon" data-icon="half" role="img" aria-label="theme"></span></span>
</div>
</div>

`<NativeSelect>` is the field with a chevron of `--text-2` (4.5:1 and better on `--key`); `data-fit` makes it as wide as its longest option for a select that shares a line. `<Checkbox>` and `<Radio>` (`ui/checkbox.tsx`) are 22 px with a 2 px `--muted` edge and, when on, the dark `--go-ink` with a mark in `--key`; `<Switch>` is a 44 by 26 px track with a thumb, on a native checkbox with `role="switch"`. Give each a `<label>` that fills a 44 px row, so the row is the touch target. `.icon` is a shape drawn in the colour of the text around it (`lock`, `chevron-right`, `chevron-down`, `half`); under Windows forced colours the shapes take the system's colours (checked boxes and switches are Highlight with a Canvas mark; that was written from the CSS spec and not run on Windows), the app has no emoji, and an icon that carries meaning needs `role="img"` and a label, or a word next to it.

### Elements of the feature pages

Each is built from the keys, chips, lights, modules and fields above, so it follows the theme. The feature pages show them in use.

<div class="ds-frame" :data-livery="look">
<div class="ds-stack" style="max-width: 460px">
<span class="label">Engine, model and effort chips</span>
<span style="display: flex; flex-wrap: wrap; gap: 4px 6px"><span class="chip" :class="$ui.badge" data-tone="quiet">Claude Code</span><span class="chip" :class="$ui.badge" data-tone="quiet">opus · position default</span><span class="chip" :class="$ui.badge" data-tone="quiet">effort high · room default</span></span>
<span class="label">Feature toggle row</span>
<div style="display: grid; gap: 6px"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px"><input type="checkbox" role="switch" class="switch" :class="$ui.switch" checked aria-label="Missions" /><span style="font-weight: 600">Missions</span><span class="hint">Groups tasks and the cost of a goal.</span><span class="chip" :class="$ui.badge" data-tone="quiet">needs Tasks</span></span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px"><input type="checkbox" role="switch" class="switch" :class="$ui.switch" aria-label="Review" /><span style="font-weight: 600; opacity: 0.6">Review</span><span class="hint">Your notes on what an agent changed.</span></span><div style="border: 1px solid var(--edge); border-radius: 4px; padding: 8px; display: flex; flex-wrap: wrap; gap: 4px 10px" role="group" aria-label="Plan for Review"><span style="flex-basis: 100%">Turning Review on needs nothing else.</span><button type="button" class="btn" :class="$ui.button">CANCEL</button><button type="button" class="btn" :class="$ui.button" data-kind="primary">TURN ON</button></div></div>
<div style="display: grid; gap: 6px"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px"><input type="checkbox" role="switch" checked aria-label="Missions" /><span style="font-weight: 600">Missions</span><span class="hint">Groups tasks and the cost of a goal.</span><span class="chip" :class="$ui.badge" data-tone="quiet">needs Tasks</span></span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px"><input type="checkbox" role="switch" aria-label="Review" /><span style="font-weight: 600; opacity: 0.6">Review</span><span class="hint">Your notes on what an agent changed.</span></span><div style="border: 1px solid var(--edge); border-radius: 4px; padding: 8px; display: flex; flex-wrap: wrap; gap: 4px 10px" role="group" aria-label="Plan for Review"><span style="flex-basis: 100%">Turning Review on needs nothing else.</span><button type="button" class="btn" :class="$ui.button">CANCEL</button><button type="button" class="btn" :class="$ui.button" data-kind="primary">TURN ON</button></div></div>
<span class="label">Version in the top bar</span>
<span style="font-family: var(--font-mono); font-size: 12px; line-height: 1.4; display: inline-flex; gap: 6px"><span style="color: var(--text-2)">0.3.0</span><span style="color: var(--you-ink)">0.3.1 out</span></span>
<span class="label">Verdict line and review note</span>
<span style="font-weight: 600">Approved 2 minutes ago.</span>
<span style="font-weight: 600; color: var(--you-ink)">Approved 2 minutes ago: an older diff (the changes have moved on since).</span>
<div style="display: grid; gap: 4px; padding: 8px 10px; border: 1px solid var(--you-edge); border-radius: 4px; background: var(--well)"><span style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><span class="chip" :class="$ui.badge" data-tone="amber">WARNING</span><span style="font-weight: 600">GUIDO</span></span><span>Does urgent mail skip Hold?</span><span style="display: flex; gap: 8px"><span class="btn" :class="$ui.button" data-kind="quiet">Resolve</span><span class="btn" :class="$ui.button" data-kind="quiet">Delete</span></span></div>
<span class="label">Mission: tasks and cost</span>
<div style="display: grid; gap: 4px"><span class="label">Tasks</span><span class="lcd-num">3 / 7</span></div>
<div style="display: grid; gap: 6px"><span class="label">Cost</span><span>$1.20 of $10.00</span><span style="display: flex; gap: 8px; align-items: center"><span class="hint">Budget in dollars</span><span class="input" :class="$ui.input" style="flex: 1; padding: 6px 8px">$10.00</span><span class="btn" :class="$ui.button">Set</span></span></div>
<span class="label">Plan quota block</span>
<div style="display: grid; gap: 6px"><span style="display: grid; grid-template-columns: 64px 1fr; gap: 8px; align-items: center"><span class="legend">WEEK</span><span style="height: 8px; border-radius: 4px; background: var(--key); overflow: hidden"><i style="display: block; width: 82%; height: 100%; background: var(--you)"></i></span></span><span class="lcd-num">82 %, resets in 28 h 0 min</span><span class="hint">from Claude Code: your plan's own number.</span></div>
<span class="label">Update confirmation</span>
<div style="display: grid; gap: 6px; padding: 8px 10px; border: 1px solid var(--edge); border-radius: 4px; background: var(--well)"><span class="hint">2 agents are working and 1 is idle: they will all stop. Autostart is on: they start again by themselves.</span><span style="display: flex; gap: 8px"><span class="btn" :class="$ui.button" data-kind="primary">Update now</span><span class="btn" :class="$ui.button" data-kind="quiet">Cancel</span></span></div>
<span class="label">Expose check lines</span>
<pre class="lcd" style="margin: 0; font-size: 12px; overflow-x: auto">pass  /api/state answers 401 with no credential
FAIL  /hook/x/Stop answered 200: it must be 404</pre>
<span class="label">Exposed to (Settings, Account, Sessions)</span>
<span class="hint">Exposed to: gonogo.example.com (page), hooks.example.com (webhooks only). Login: ready (account and second factor).</span>
<span class="label">History row (Schedules)</span>
<div style="display: grid; grid-template-columns: auto auto 1fr auto; gap: 4px 10px; align-items: center"><span class="lcd-num">08:12</span><span class="chip" :class="$ui.badge" data-tone="quiet">Webhook</span><b>Deploys</b><span class="chip" :class="$ui.badge" data-tone="nogo">refused</span><span class="hint" style="grid-column: 1 / -1">deploy finished · ana is not in the room</span></div>
<span class="label">Worktree line</span>
<span style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap"><span class="chip" :class="$ui.badge" data-tone="quiet">WORKTREE</span><span class="hint">Branch <code>gonogo/ana</code>, clean, merged into main.</span></span>
<span class="label">Room editor: card, grip and tray</span>
<div style="display: grid; gap: 8px"><div class="module" style="position: relative; display: grid; gap: 4px; min-height: 64px; padding: 8px 10px 14px"><span style="display: flex; gap: 8px; align-items: center"><span style="font-weight: 600">Agents at once</span><span class="hint">2 × 2</span><span class="btn" :class="$ui.button" data-kind="quiet" style="margin-left: auto">Hide</span></span><span aria-hidden="true" style="position: absolute; right: 2px; bottom: 2px; width: 22px; height: 22px; border-right: 3px solid var(--text-2); border-bottom: 3px solid var(--text-2); border-radius: 0 0 4px 0"></span></div><div class="module" style="display: flex; gap: 8px; align-items: center; padding: 8px 10px"><span class="label">Hidden</span><span class="btn" :class="$ui.button">Restore activity</span></div></div>
<span class="label">Notifications switch</span>
<div style="display: flex; gap: 8px; justify-content: space-between; align-items: center"><span class="hint">On in this browser.</span><button type="button" class="btn" :class="$ui.button" aria-pressed="true">Turn notifications off</button></div>
<span class="label">Terminal frame</span>
<pre class="lcd" style="margin: 0; font-size: 12px; overflow-x: auto">gonogo   1 ROOM  2 INBOX 1  3 NEEDS 1  4 POLL  connected
NEEDS 1: ana: permission request: Bash: git push (press 3)
ROOM
> * flight      working   flight
  ! ana         needs you fido      permission request: Bash: git push
  . guido       idle      guido
  - retro       stopped</pre>
<span class="label">Update strip</span>
<span style="display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; padding: 2px 8px 2px 14px; border: 1px solid var(--edge); border-radius: var(--radius-key); background: var(--well); color: var(--text-2); font-size: 12px">gonogo 0.3.0 is out (this is 0.2.0). To update, run: <code style="color: var(--text)">npm install -g @ulm0/gonogo</code><span class="btn" :class="$ui.button" data-kind="quiet">Copy</span></span>
</div>
</div>

These are drawn from the app's own rules (the chips of an agent, Review, the feature toggle row, Missions, Worktrees, Room editor, Notifications, the terminal client and Rollout): the verdict line is bold text, amber with the tone token when it was of an older diff; a note has a border in its tone (and the word on a chip, never colour alone); the room editor's card is a `.module` with a handle row and a corner grip of `--text-2`, and its tray a `.module` with Restore keys; the terminal frame is `.lcd` text with a glyph and a word for each state. Only the tokens above colour them, so text keeps 4.5:1 (7:1 in High Contrast and High Contrast Dark). The tab bar of Messages is the Tabs control above, with the count of Inbox in its name. The version in the top bar is the app's small mono `--text-2` text beside the logo; a newer one is a second link in `--you-ink` (`0.3.1 out`), underlined on hover or focus (on a phone it replaces the running version, so the bar stays one line). The feature toggle row is a `role="switch"` checkbox (a lock, not a switch, for a core feature), the name in bold (60% opacity when off), its hint, and quiet chips for what it needs and what uses it; the plan of a change opens under its row as a `--edge` bordered group with CANCEL and a primary TURN ON or TURN OFF.

## Shape, depth and motion

| | Value | Where |
|---|---|---|
| Radius | `--radius-key` 8 px, `--radius` 10 px, `--radius-module` 12 px, 999 px | keys, inputs, LCDs; tiles and big keys; modules and floods; chips |
| Edges | 1 px `--edge`; keys and tiles 3 px at the bottom (4 px on a big key) | everything that is raised |
| Dashed | 1 px `--edge-2` | an open position, a disabled key, a console that is starting |
| Depth | LCD: `inset 0 2px 6px rgb(0 0 0 / 35%)`; LED ring: `0 0 0 3px` at 22% | no drop shadows anywhere |
| Focus | `outline: 2px solid var(--text)`, offset 2 px | every focusable thing (`:focus-visible`), and the chosen tile |
| Touch | 44 px at least | every key, on a phone too |
| Spacing | 4, 6, 8, 10, 12, 14, 16 px; the page has 24 px sides, 12 px under 700 px | gaps inside and between modules |
| Motion | a key press (2 px down, no transition); `ins-led` breathing 1.5 s; `ins-step` and `ins-blink` | nothing moves under `prefers-reduced-motion: reduce` |

Under 700 px the wall folds into one module, the room into three columns, and a seven-key bar sits at the foot.

## This site

The docs use the same two files. `.vitepress/theme/custom.css` maps every `--vp-c-*` variable to a token; `LiverySwitch.vue` in
the top bar sets a theme on `<html>`, remembers it, and follows system light or dark until you pick one. Containers are the
status lights:

::: info
A plain module with the indigo light: something to know.
:::

::: tip
GO, sage: the way that works.
:::

::: warning
Needs you, saffron: read this before you go on.
:::

::: danger
NO-GO, raspberry: this breaks something or loses data.
:::

::: details A folded module
Open it for the rest.
:::

```sh
GONOGO_REDLINE=off gonogo --port 7890
```

## The logo

<div class="ds-logos">
<figure class="ds-frame" data-livery="instrument"><img src="/lockup.svg" alt="gonogo" width="240" /><figcaption class="label">lockup.svg</figcaption></figure>
<figure class="ds-frame" data-livery="night-shift"><img src="/lockup-dark.svg" alt="gonogo" width="240" /><figcaption class="label">lockup-dark.svg</figcaption></figure>
<figure class="ds-frame" data-livery="instrument"><img src="/lockup-stacked.svg" alt="gonogo" width="150" /><figcaption class="label">lockup-stacked.svg</figcaption></figure>
<figure class="ds-frame" data-livery="instrument"><img src="/mark.svg" alt="gonogo mark" width="64" /><figcaption class="label">mark.svg</figcaption></figure>
</div>

GO pressed (dark face, sage light), NO-GO up (light face, raspberry light), then the word in dots. Files in `docs/brand/`, shapes
only, no font. On a dark theme the app inverts the light lockup (`filter: invert(1) hue-rotate(180deg)`), keeping the hues.

## Rules

**Do**

- Take every colour from a token (`var(--panel)`); a new view declares layout only.
- Keys, chips and controls are the components of `src/client/ui`; new UI lays them out with Tailwind utilities when the layout is simple, and a view's existing CSS stays.
- Keep colour small: a light, a chip, or the tint of the one module that needs you.
- Counting numbers go in `.lcd-num` on an `.lcd`; names in Geist Mono capitals (`.label`, `.legend`).
- Keys at least 44 px tall; every state also in words, never colour alone.
- Check a new text/surface pair at 4.5:1 in all six themes and add it to `CONTRAST_PAIRS` in `livery.ts`.

**Don't**

- No hex values outside `tokens.css` (a test fails if a stylesheet declares a colour token; a shadow's black is the exception).
- No signal-colour floods or decoration: indigo always means working.
- No drop shadows, gradients or second radius scale.
- No Doto for words.
- Animate only states, and nothing under reduced motion.
- Never a light `--lcd`.
