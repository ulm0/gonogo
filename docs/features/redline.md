# Auto-stop: the circuit breaker

<RedlineMock class="doc-mock" />

**Auto-stop** (called Redline before 0.29) stops a runaway agent by itself on:

| Trip | When |
|---|---|
| Loop | same tool, same input, 5 times in a row; a new message from you starts the count again; mail of another agent, or a turn Claude Code starts by itself (a wake-up, a job, background work that ended), does not |
| Error storm | 8 failed tool calls within 2 minutes, or 3 API errors within 10 minutes |
| Ping-pong | more than 15 messages to the same recipient within 10 minutes |
| [Budget](./propellant.md) | a token limit or a dollar budget reached |

A working agent gets an Escape (it interrupts its turn). The room says **HIT AUTO-STOP** with the reason, and the messages for that agent wait until **RESUME** (or `POST /api/agents/:name/resume`) or **STOP**. Typing into its terminal, a restart or a stop also ends the trip.

Some names stay old, for scripts and saved files: in the API the reason starts with `redline:`. The send result of a message that waits is `held: auto-stop on <name>`.

Custom agents and engines without hooks never trip; Gemini CLI only on loop and ping-pong. `GONOGO_REDLINE=off` disables loop, error storm and ping-pong (the limits of the Budget still apply); default on ([Configuration](../reference/configuration.md#options)).
