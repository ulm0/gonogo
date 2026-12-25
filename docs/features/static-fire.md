# Stress test: break it before it ships

<StaticFireMock class="doc-mock" />

**Stress test** (called Static fire before 0.29): before work ships, ask agents to try to break it. Open the **Poll** chip in the status line, type what to test (`the login form`) in **What to test** and press **Stress test**. Every running SIMSUP agent tries to break it, every running RETRO writes the rollback plan to the [Shared notes](./mission-log.md); each answers with `go_nogo` (SIMSUP: go if it held, no-go with what broke; RETRO: go if it can be rolled back). Design and limits: [`docs/static-fire-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/static-fire-spec.md).

- **Asked**: running SIMSUP or RETRO agents, never FLIGHT. With neither, the key is off and the line under it says so; hire one (a second is `simsup-2`).
- **Tally**: the panel of the poll reads STRESS TEST, with the subject, each answer and each reason. It waits for every answer, then GO (all go) or NO-GO. **Hold**, **Abort** and **Clear** work as for a poll; one poll or stress test at a time.
- **Result**: once in the [Inbox](./downlink.md): `Stress test on the login form: HOLD: no-go: simsup · simsup: empty password accepted · retro: revert the merge`. FLIGHT is not told; you decide.
- **API**: `POST /api/poll` `{"subject": "the login form"}` (1 to 187 characters). None running: 400 `no SIMSUP or RETRO is running`. Hold, abort, clear are the poll's routes. No option.
