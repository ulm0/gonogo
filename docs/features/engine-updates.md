---
description: "In the Docker install, gonogo says when Claude Code, pi or opencode has a newer release and updates it with one click, or by itself: no image build, no container restart."
---

# Engine updates from the page

The image carries Claude Code, pi and opencode at fixed versions, and they release much more often than gonogo. In the Docker install, gonogo says when an engine that a hired agent uses has a newer release, and one click takes it: no image build, no container restart. In other installs you update your own CLIs; gonogo does not touch them.

## The notice

Once a day, together with its own [update check](rollout.md), gonogo asks `registry.npmjs.org` for the newest stable release of the three engines that is at least one day old. It sends nothing about you or the machine. `GONOGO_UPDATE_CHECK=0` or `--no-update-check` turns both checks off.

In room main, a strip under the top bar has one line for each engine that a hired agent of any room uses and that has a newer release:

```text
Claude Code 2.1.356 is out (this is 2.1.325). 3 agents use it.   [UPDATE CLAUDE CODE]
```

**DISMISS** hides what the strip shows now, in this browser. A later release shows again.

**FLIGHT RULES > System and update > Engines** (room main) lists all three engines, used or not, with the version, where it comes from (the image, or updated here) and when gonogo last checked.

## Update

The click asks your password again when you sign in with an account. gonogo then:

1. installs the release into the data folder: `npm install --global --prefix <GONOGO_HOME>/engines/<engine>/<version> <package>@<version>`;
2. runs the new program with `--version`;
3. only if it answers with that version, points `<GONOGO_HOME>/engines/bin/<name>` at it. That folder is first on `PATH`.

A console started after that runs the new copy. Running consoles keep the old one until you relaunch them. One engine installs at a time. A failed install changes nothing: the strip says why, and **TRY AGAIN** repeats it.

The data folder keeps the new copy and the one before it (a running console may still read it). A copy is about 310 MiB for Claude Code, 170 MiB for pi and 1.1 GiB for opencode (its package brings four Linux builds), so leave room for two of each you update.

## By itself

**Update these engines by itself** (the same Engines row) is off until you turn it on; turning it on asks your password again when you sign in with an account. On, gonogo installs a release as soon as the daily check finds it, without a click:

- only releases at least a day old, for engines a hired agent uses, one engine at a time;
- never a new major version (2.x to 3.x): that one waits for your click;
- a release that failed to install is not tried again by itself; a newer one is, and **TRY AGAIN** repeats it by hand.

Running consoles keep the old copy until you relaunch them. **With it on, the publisher's code runs on your machine without you reading it or clicking**; the day of cooling is the only delay.

## Go back

**Use the image's `<version>`** in the Engines row removes the link, so new consoles start the image's copy again. It does not ask for the password, and it turns **Update these engines by itself** off, or the next check would take again what you just left.

A newer image wins by itself: at start, gonogo drops a downloaded copy that is not newer than the image's.

## Clean Room

Consoles on the default image get the same copy: the engines folder is mounted read-only. A Clean Room with its own image keeps its own engines.

## Security and limits

- The install runs the publisher's install scripts, outside the signed image. It takes fixed package names and exact versions at least a day old, on your click or, if you turned it on, by itself.
- The user gonogo runs as can write the engines folder, so an agent outside a Clean Room can change a downloaded engine that other agents run. See [Security](../reference/security.md).
- gonogo reads the engines' screens to know their state, and this was checked with the image's versions only. If a newer engine confuses it, go back.
- Not tried in the real image: see [Not verified](../reference/not-verified.md).
