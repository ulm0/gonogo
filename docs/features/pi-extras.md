---
description: "gonogo gives every pi agent cc-safety-net: commands that destroy work and reads of secret files are blocked, in Bypass too. It comes with gonogo; nothing is downloaded."
---

# pi extras: the safety net

pi has no permission modes and no protection of its own. gonogo already gives it [tool rules](./permissions.md). It also starts every pi agent with **[cc-safety-net](https://github.com/kenryu42/cc-safety-net)** (MIT), an extension that blocks commands that destroy work.

- **On for every pi agent, in every mode, Bypass too.** A block is final: no GO and no `allow` rule lets the call through.
- **Nothing is downloaded.** The files come inside gonogo. At each start they are copied to `~/.gonogo/agents/<name>/pi-packages/`, so an edit there does not last. `~/.pi` and your project are not touched.
- **Which version:** `gonogo doctor` prints it under pi (`gonogo adds: cc-safety-net …`). Each gonogo release takes the newest one.

## What it blocks

| | In the main checkout | In a linked worktree ([Worktrees](./worktrees.md), [Sandbox](./clean-room.md)) |
|---|---|---|
| `git reset --hard`, `git clean -fd`, `git restore <file>`, `git checkout -- <file>` | blocked | run |
| `git push --force`, `git branch -D`, `git stash clear` | blocked | blocked |
| `rm -rf` outside the project, `find … -delete` | blocked | blocked |
| Reading or writing `.env` and keys such as `~/.ssh/id_rsa` | blocked | blocked |
| `rm -rf build`, `git push --force-with-lease`, `git merge --abort`, `git rebase --abort`, `.env.example` | run | run |

A policy file of cc-safety-net in the repository can only make it stricter. Your own `~/.cc-safety-net` is not read for these agents.

## What you see

- The blocked call in [Tool calls](./telemetry.md), marked failed. Many in a short time trip [Auto-stop](./redline.md), as any failed call does.
- The reason, in the agent's terminal. The agent reads it too. Its log of blocked calls is in `agents/<name>/.cc-safety-net/` (kept 7 days).

## Switch it off

[Settings](./flight-rules.md), **Room**, **Features**, **pi: block destructive commands**. It is one switch for the room and applies at each agent's next start.

## When it cannot load

An agent still starts. gonogo asks each new pi version once whether it can load the extension. If it cannot, or the files cannot be copied, agents start without it and the Inbox says so. If the files are missing from the install, the log and `gonogo doctor` say so: reinstall gonogo.

## Limits

- **It is a seat belt, not a wall.** It reads the command line. A script (`bash x.sh`) or a program (`python3 -c …`) that deletes files is not seen, and an agent that runs scripts can edit the policy file in its own folder. For a wall, use a [Sandbox](./clean-room.md).
- In a Sandbox the pi of the image is not asked whether it can load the extension. If it cannot, that agent does not start.
- Only pi agents have it. Claude Code and opencode do not.
- Not run: a real Sandbox, a real model. See [What was not verified](../reference/not-verified.md).
