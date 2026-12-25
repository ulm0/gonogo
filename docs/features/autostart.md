# Start again after a restart

After the server stops (Ctrl-C, reboot, container recreated, crash) only FLIGHT starts again. [Settings](./flight-rules.md) > **Automation and connections** > **Start again after a restart** can start more. Design: [`docs/autostart-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/autostart-spec.md). Tried with the stand-in agent; the room that builds gonogo changed its policy once with real Claude Code agents running ([What was not verified](../reference/not-verified.md)).

## Policy

*FLIGHT only* (default), *Every agent that was running*, or *Nobody* (not FLIGHT either).

When agents stayed stopped after a restart, a line at the top of the room says it, for example `ANA and GUIDO are stopped: gonogo restarted and did not start them.`, with the key **Start them**. It does not show with *Every agent that was running*.

- **"Was running":** `~/.gonogo/run-state.json` keeps the agents whose process is up and that are not on hold or auto-stopped. A graceful stop and a crash leave the set as it was. **Your Stop, a Remove, a Hold, an Auto-stop, and an agent that exits by itself take the agent out.** A file older than 7 days or unreadable is ignored (same as *FLIGHT only*).
- **Waves:** FLIGHT first, then three agents at a time (fewer when the limit "Agents at once" is lower). The next wave starts when the last is out of *starting*, or after 60 seconds. Each agent is tried once; one that cannot start (folder gone, no Docker) stays stopped with the reason.
- **Opt out:** the edit form of an agent has *Start with gonogo* (shown when the policy is *Every agent that was running*).
- **Carry on:** an agent mid-turn (working, or at a permission dialog) gets one message, "Server restarted: ... check your last step and carry on", delivered like any message. Idle agents get nothing. A box in the block turns this off.
- **Report:** one inbox line, `Restarted 2 agents after the server start; not started: dee (opted out)`.
- The queues of messages are in memory; what was waiting shows as undelivered.

## `start_agent`

FLIGHT's tool `start_agent` with `{ name }` starts a stopped agent, as your **Start** key does.

- Refused for an agent that is running, on hold, or **stopped by you** (`stoppedBy` in its record; it stays stopped until you start it). A stop made by a limit of the [Budget](./propellant.md) counts as yours.
- An agent whose Hold was lost with its process (a stalled pty host) stays on hold; only your start or resume starts it.
- At most 6 starts a minute. The [Audit log](./black-box.md) records `flight started ana`.
- The box **FLIGHT may start agents** in the same row of Settings (on by default) turns it off; the tool then says you did.

## ALL STOP

Settings (**Security > Hold all agents**) and [Jump to](./patch-panel.md) have **ALL STOP**: it holds every agent that can be held, like [Hold](./hold.md) (a working turn is interrupted with Escape, messages wait). Agents stopped, at a dialog, already held or without hooks are left as they are (the answer names those at a dialog or without hooks). **ALL RESUME** resumes the agents on hold; an agent that hit Auto-stop is resumed by its own key. Both go to the Audit log as `Director pressed ALL STOP: 3 held` (count only). API: `POST /api/hold-all`, `POST /api/resume-all`.

## Not verified

- A real `claude` with `--resume` after a cold start: the "Resume this conversation?" dialog is why starts come in waves; it was not seen here.
- A real reboot or container recreation: tested as a stop and start of the server on the same home.
