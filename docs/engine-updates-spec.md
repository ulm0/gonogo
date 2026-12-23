# Engine updates from the page (design)

Status: built. The user's page is [`docs/features/engine-updates.md`](features/engine-updates.md); what was not run is in [`docs/reference/not-verified.md`](reference/not-verified.md).

## Why

The Docker image installs Claude Code, pi and opencode at the versions written in `Dockerfile` (`CLAUDE_CODE_VERSION`, `PI_VERSION`, `OPENCODE_VERSION`). Nothing moves those lines, and the engines release much more often than gonogo does. On 2026-12-23 the image has 2.1.325 / 1.6.0 / 2.4.1 and npm has 2.1.356 / 1.11.0 / 2.6.7. In the 14 days before, Claude Code had 13 releases, opencode 9 and pi 4. Rebuilding the image for each one is not wanted.

## Goals

- In the Docker install, gonogo says when an engine that a hired agent uses has a newer release.
- One click updates that engine: no image build, no container restart.
- One click goes back to the image's copy.
- Clean Room agents on the default image get the same copy.

## Non-goals

- No install without a click, unless the Director turns on updates by themselves (below; added 2026-12-23, off by default).
- Nothing outside Docker: npm and Homebrew installs keep the user's own CLIs.
- No engines that the image does not carry.
- No version picker and no release channel setting.

## It fails if

- a failed update leaves a new console unable to start;
- a downloaded copy hides a newer copy from a newer image;
- files are replaced under a running console.

## Approaches

- **A. Install at run time into the data folder (chosen).** No image build, no restart. Cost: code from npm runs outside the signed image.
- **B. Rebuild and publish the image daily.** Reproducible, but every user downloads the engine layers again, recreating the container restarts every agent, and the Update button only sees new gonogo versions.
- **C. Turn on the engines' own updaters.** Least code, little control over versions, and gonogo turns opencode's off itself.

## Check

- Once a day, with gonogo's own update check and behind the same switch (`GONOGO_UPDATE_CHECK=0`, `--no-update-check`).
- It checks the three engines the image carries. The notice shows only those that a hired agent uses, in any room (no provider means `claude`).
- It offers the newest stable release that is at least one day old, as Renovate waits here.
- It asks registry.npmjs.org and sends nothing about the user or the machine.

## By itself

Added while building, at the Director's request. A switch in the ENGINES block, off by default; turning it on asks for the password, turning it off does not. On, the daily check's offer installs at once (no time window: nothing restarts), one engine at a time, only for engines a hired agent uses, never a new major version. A failed release is not tried again by itself. **Use the image's version** turns the switch off, or the next check would take the same release again.

## Page

The Director of a Docker install is in the middle of running a room. The job: notice a new engine, take it with one click, carry on. It uses the existing update note and Flight Rules blocks: no new component, no new colour.

**Notice**, main room, where the gonogo update note sits, one row for each engine:

```text
Claude Code 2.1.356 is out (this is 2.1.325). 3 agents use it.   [UPDATE CLAUDE CODE]
opencode 2.6.7 is out (this is 2.4.1). 1 agent uses it.          [UPDATE OPENCODE]
                                                                 [DISMISS]
```

**Flight Rules, ENGINES block**, the place that stays:

```text
Claude Code   2.1.356   updated here     [USE THE IMAGE'S 2.1.325]
pi            1.6.0     from the image
opencode      2.4.1     from the image   [UPDATE TO 2.6.7]
Checked 3 hours ago.
```

| Row state | Text | Button |
|---|---|---|
| newer | `<engine> <new> is out (this is <old>). N agents use it.` | UPDATE `<ENGINE>` |
| installing | `Installing <engine> <new>...` | disabled |
| done | `<engine> <new> installed. Running consoles keep <old> until relaunched.` | none |
| failed | `<engine> <new> did not install: <reason>. <old> stays.` | TRY AGAIN |

- The notice shows only when a used engine has a newer release, or a result to report.
- Dismiss holds for those versions, in this browser, as for the gonogo note.
- No confirm dialog, because nothing stops. The update button asks for the password again, as updating gonogo does (`stepup.ts`). Going back to the image's copy does not ask.
- The ENGINES block says when the check is off, or when nothing has been checked yet.
- The notice has a label, results are announced, and a busy button keeps focus (`aria-disabled`, as the gonogo one does). Rows wrap on a phone.

## Install

`<GONOGO_HOME>` is the data folder of the whole install, shared by all rooms.

- `npm install --global --prefix <GONOGO_HOME>/engines/<engine>/<version> <package>@<version>`, with fixed package names, no shell and a small environment, as `updater.ts` does.
- Run the new program with `--version`. Only when it answers with that version, point `<GONOGO_HOME>/engines/bin/<name>` at it (rename a new link over the old one).
- `<GONOGO_HOME>/engines/bin` is first on `PATH` (Docker only), so a new console starts the new copy.
- Keep the current and the previous copy, because a running console may still read it. Delete older ones. Claude Code is about 350 MiB a copy.
- At start, remove a link whose copy is not newer than the image's.
- One install at a time. A failure leaves the link as it was.
- "Use the image's version" removes the link.
- `DISABLE_AUTOUPDATER` and `OPENCODE_DISABLE_AUTOUPDATE` stay set.

## Clean Room

With the default image, mount `<GONOGO_HOME>/engines` read-only at the same path and start the engine by its full path. A custom image keeps its own engines.

## Security

- An install runs the publisher's install scripts, outside the signed image. It takes fixed names and exact versions at least a day old, on the Director's click, with the password again.
- The user gonogo runs as can write the engine folder. Agents outside Clean Room run as that user too, so one of them could change a downloaded engine that the others run. Without the Docker socket this is new: the image's copy is root's. With the compose socket such an agent can already reach root (`docs/guide/docker.md`). Clean Room agents get the folder read-only.

## Also in the same change

- Renovate watches the three engine versions in `Dockerfile`, so each release ships recent engines.
- Docs: `docs/features/engine-bay.md` ("gonogo never installs an agent CLI" is no longer true in Docker), `docs/guide/docker.md`, `docs/reference/security.md`, a page in `docs/features/`, the revision log of `docs/contract.md` and a `changes/` fragment.

## Tests

Version choice (engines in use, age, stable only), install with a fake npm (success, wrong `--version`, failed install), link removal at start, the password on the route, Clean Room arguments and the page states. No test calls the registry.

## Limits

- gonogo reads the engines' screens to know their state, and this was checked with the image's versions only. A newer engine can break it, and the stand-in agent cannot catch that. Going back is the answer.
- Not tried yet: installing at run time in the real image.

## Left to the builder

Module and route names, where the check's answer is cached, and the final words on the page.
