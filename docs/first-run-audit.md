# First-run audit: the first ten minutes of a new gonogo user

Ordered by how badly each point stops a newcomer. Redone 2026-11-29 against gonogo 0.23.1 (npm) and `ghcr.io/ulm0/gonogo:latest` (0.23.1, Claude Code 2.1.325 in the image), by SURGEON, for FLIGHT. The first audit (2026-11-23, 0.13.0, EECOM) is in git history; what it found and what became of it is in the last table. Nothing was fixed here: PAO and CONTROL take the fixes.

## What was done, and what it cannot say

The newcomer knows Claude Code but not gonogo, and has only the README and the docs site. Everything ran inside one isolated docker-in-docker (`docker:27.5.1-dind`, compose v2.33.0); nothing on the host was touched. This time a real browser was used: Chromium from `mcr.microsoft.com/playwright:v1.65.1-noble`, inside the same dind, at 1280×800.

- **Docker path.** The README block, word for word (`VERSION=0.23.1`, `curl -fsSLO .../v0.23.1/compose.yaml`, `docker compose up -d`, `docker compose logs gonogo`), with **no credential** exported, because none was available. Then the ready address, `/setup` with a wrong and a right setup token, the room, the Commissioning checklist, the hire form, and a brief to FLIGHT in the browser.
- **npm path.** A fresh `node:24-bookworm-slim` container as the user `node`, with no git: `npm i -g @ulm0/gonogo@latest`, the README's EACCES fix, `npm i -g @anthropic-ai/claude-code` (2.1.332, never run before), `gonogo doctor`, `gonogo`, and the browser at `127.0.0.1:7777`. First with the real `claude`, as far as its sign-in. Then with the test suite's stand-in agent (`test/fake-claude.mjs`) for the mechanics: account, brief, reply, staffing a second console, adding a room.

**It cannot say** what a real Claude answers, or how long a person takes: no Claude sign-in was available and none was borrowed. So the requested **time to the first agent answering a brief is not measured**. The machine times are in the table near the end. Phone, macOS, `brew` and `pnpm dlx` were not run.

## Friction points, worst first

### 1. Docker without a credential still looks ready: FLIGHT is green, Commissioning ticks "Staff FLIGHT", the brief is "delivered", nothing answers

*Stops the newcomer completely, and the screen says all is well. This is a bug: the product means to catch it and does not.*

Seen: `docker compose up -d` with no `CLAUDE_CODE_OAUTH_TOKEN` (compose does not ask). FLIGHT's console shows `Not logged in · Run /login` under Claude Code's welcome header. FLIGHT's state is `idle` (green). Commissioning says "1 of 5 done", with "Staff FLIGHT, done". A brief "Say hello and list the files" goes to **DELIVERED**. Claude prints `⎿ Not logged in · Please run /login` under it, and 40 s later FLIGHT is still `IDLE`, with `needsKind: null`.

Cause: gonogo has the check (`SIGNED_OUT_PATTERN`, `src/server/constants.ts:318`), the reason text (`SIGNED_OUT_REASON`, `constants.ts:324`) and the switch to needs-you (`src/server/hub.ts:1750`). But `analyzeScreen` looks for the words only in the footer, **below** the input box (`src/server/terminal.ts:166`). Claude Code 2.1.325 prints them in its notice row, right **above** the box's top rule. At 46 columns that row comes right under the welcome header; at 120 it is 30 rows below it:

```
 ▝▝   ▝▝   /work/gonogo-data/projects
                  Not logged in · Run /login
──────────────────────────────────────────────
❯
──────────────────────────────────────────────
  ⏸ manual mode on
```

The unit test only covers the footer position (`test/terminal.test.ts:228`). Getting started's "No credential in Docker" box describes this as expected ("FLIGHT looks ready (green)").

Fix:
- **Product:** also read the notice row right above the box's top rule. Fixed in #361 (SURGEON), with the real screens as tests.
- **Docs, after that fix:** the "No credential in Docker" box says what the page then shows (FLIGHT needs you: "Claude Code isn't signed in").

### 2. Signing Claude in from the web console: the login URL wraps, and "c to copy" does nothing

*Stops a newcomer who has never run `claude` on this machine, or whose server has no browser.*

Seen on the npm path, with `claude` installed and never run. gonogo does say so: FLIGHT is NEEDS YOU, "first run of Claude Code: finish its setup in the console". Then the console walks through the theme, then "Select login method", then:

```
 Browser didn't open? Use the URL below to
 sign in (c to copy)
https://claude.ai/oauth/authorize?z-i4ZOX_vOe-
uf9v5DZy4qU6BaNt8_LK6eK8RudzMN8PQ
```

- The console is about 44 columns wide, so the URL breaks across two rows. A mouse selection copies it with a line break in it.
- Pressing `c` sends the URL by OSC 52. The page's terminal does not handle OSC 52 (there is no OSC 52 handler or clipboard addon in `src/client`). Checked in Chromium with clipboard permission: the clipboard was unchanged.
- Claude then says "(Sent via OSC 52 · select the URL manually if paste fails)".
- The URL is not a link either: there is no link addon.
- EXPAND gives one long row, and then the copy works. Nothing on the screen says so.

The README tells the reader to run `claude` once in a normal terminal first, which avoids all this. But a newcomer who skipped that line meets it here.

Fix:
- **Product:** handle OSC 52 writes in the console's terminal (write to `navigator.clipboard`, so it works only on a user gesture or a focused page) and make URLs clickable (`@xterm/addon-web-links`).
- **Copy:** add one line to the "first run of Claude Code" reason: "Signing in? EXPAND the console before you copy the URL."

### 3. Where do I go after the account? Two landings for the same install

*Costs a click and a moment of doubt.*

Seen:
- The ready address (`/#token=…`) lands in the room `/r/main/`, with the setup strip on top. That is the fix of the first audit, and it works.
- Making the account at `/setup` lands on `/`, which is the **list of rooms** (one card, "MAIN", OPEN, "ONLY MAIN SO FAR").
- Typing `127.0.0.1:7777/` after that lands in the room again.
- Logging in at `/login` also lands in the room.

So the newcomer's first view after the account is the one screen they have not seen, and in the room the word "Rooms" is a link to it.

Fix: after setup, go where the login goes (the room, when there is only `main`).

### 4. The setup page warns about plain http on 127.0.0.1 (Docker)

*Small, but it is on the one page where trust is decided.*

Seen in Docker, at `http://127.0.0.1:7777/setup`: "Opened over plain http: on a shared network anyone listening can read the password and the session." The page was opened on the same machine. In the container the request comes from the Docker bridge address, so the server does not see loopback. This was not seen on the npm path.

Fix: treat a request whose Host is `127.0.0.1` or `localhost` as local for this warning, or reword it ("If you opened this from another machine…").

### 5. The Getting started text for Docker and for `sudo` disagree with the block

*Costs a re-read.*

Seen: README and Getting started both say "as root drop `sudo`" before a block that has no `sudo`. The block's `sleep 5` is enough here: the ready line came about 1 s after start, though the first `up` pulled the image (25 s in all).

Fix: delete "as root drop `sudo`".

### 6. `npm i -g` fails with EACCES on a stock Node; the fix is in the README, not in the error

*Generic npm; costs a minute because the README now answers it.*

Seen: `EACCES: permission denied, mkdir '/usr/local/lib/node_modules/@ulm0'` as the user `node`. The README's line (`npm config set prefix ~/.npm-global` and `PATH`) worked as written. Both packages installed in 7 s. npm 12 also prints "install-scripts" warnings for Claude Code. They are harmless here: `claude --version` worked, and gonogo staffed it.

Fix: none needed in the product. Optionally, Getting started could carry the same EACCES line as the README.

### 7. Without git the start says little

*Slows, does not stop.*

Seen: the README says git is needed. With no git, `gonogo` starts and logs only `the Black Box does not commit: git was not found on the PATH` (a `warn` among info lines). `gonogo doctor` says `git not found: agents cannot add a co-author line to their commits`. That understates it: the Recorder, worktrees and the Black Box need git too.

Fix: doctor's git line names everything that needs git ("the Black Box, worktrees, Recorder and co-author lines need git 2.31+").

### 8. `gonogo doctor` is shorter, but still ends in a 13-row table

*Noise at the moment of greatest doubt.*

Seen: `ok Claude Code` comes first, then "11 other engines are not installed (gonogo doctor --all)", which is the first audit's fix. But a "reads AGENTS.md / role from gonogo" table of 13 engines follows, 11 of them not installed. In an npm install inside a container it also ends with `Docker self-update needs the Docker socket`, which does not apply to an npm install.

Fix: list the AGENTS.md table only for installed engines (all with `--all`). Say the Docker line only when gonogo runs from the image.

### 9. In an npm install inside a container, the ready line's hint is wrong

*Edge case: a newcomer who tries gonogo in a dev container or a VM-like container.*

Seen: the npm `gonogo` in a container prints "in a container, 127.0.0.1 is the container's own: open http://<this machine's address>:7777 from any device on your network". The front port listens on 127.0.0.1 only: the container's own address answered ECONNREFUSED.

Fix: print that hint only when the server listens on `0.0.0.0` (the image does; `npm` does not).

### 10. Small things

- Hire form: the first look says "Pick a position or No position, name it and point it at a folder. Everything else can wait." The button reads "FIX THE NAME TO STAFF A CONSOLE" until a name is typed, then "STAFF HELPER". The Working directory is filled with the room's Project folder. With a name and a role, staffing took about 4 s to idle (stand-in). This works well.
- The engine list offers `opencode` and `pi` as installed in the Docker image, but neither has a credential there. A newcomer who picks one meets the same silent no-answer as point 1, by another path (not run).
- New room form: the id error is clear ("a room id is a lower-case letter, then up to 23 lower-case letters, digits or dashes"). The room came up at once. "A folder asks for your password." under Project folder is cryptic: it means a non-default folder needs the login password again.
- The setup page's wrong-token message is now right: "That setup token is wrong: copy it again from the start-up output, or from the setup-token file in gonogo's home folder."
- The setup token lasts one hour. The strip and the setup page say where the file is, but not what to do after the hour (restart prints a new one; not run).

## What went right

- Docker: the README block works as pasted. No `.env`, no `GONOGO_DATA`, no `chown`: the entrypoint fixes the owners and says so, and warns that a new empty data folder may mean the data is elsewhere.
- npm: install, start and the ready line take seconds. The setup strip ("Step one: set up your login") is on the first screen, so the newcomer meets the setup.
- A first-run `claude` is caught and named: "first run of Claude Code: finish its setup in the console", NEEDS YOU.
- Commissioning has "WHAT DO THESE WORDS MEAN?", and each step says what it is and where to go.
- Brief, reply and staffing work (stand-in). The reply raised COMMS to 2 unread, and the brief showed READ in FLIGHT's comm loop.

## The machine times (not the human's)

| Step | Time |
|---|---|
| `curl` compose + `docker compose up -d`, image pulled the first time | 25 s |
| Container start to the `gonogo ready:` line | about 1 s |
| `npm i -g @ulm0/gonogo@latest @anthropic-ai/claude-code` (after the EACCES fix) | 7 s |
| `gonogo` start to the ready line (npm) | under 1 s |
| Setup form, right token, to a session | under 1 s |
| Staff a console to idle (stand-in) | about 4 s |
| Brief to a real answer | **not measured** (no credential) |

## The first audit's points on 0.23.1

| 0.13.0 point | Now |
|---|---|
| 1. Docker without a credential looks ready | **Still there**: the check exists but misses Claude Code 2.1.325's notice row above the box (point 1 above; fixed in #361) |
| 2. Claude's first-run dialogs in the web terminal | Caught and named; the README says to run `claude` once. Sign-in from the console is point 2 above |
| 3. The ready address skips the setup | Fixed: setup strip on the first screen |
| 4. First page is a list of one room | Fixed for the ready address; still the landing after setup (point 3) |
| 5. No copy-and-paste Docker path | Fixed: one block, works as pasted |
| 6. Reaching it from another machine | README has the `ssh -L` line (not re-checked on the site) |
| 7. Where the reply appears | Getting started says "The answer shows in FLIGHT's console"; Commissioning says it too |
| 8. EACCES | README line, works |
| 9. Doctor wall of "not found" | Mostly fixed (point 8) |
| 10. Wrong-token message | Fixed |
| 11. Vocabulary | Fixed: "WHAT DO THESE WORDS MEAN?" and the glossary page |
| 12. git not a stated requirement | Stated; what lacks without it is understated (point 7) |
