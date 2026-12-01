# Heuristics review: real signals, fail-safe defaults, visibility, tests

**Status (2026-12-01):** PRs 1 to 3 are merged (#384, #387, #389, #390, #392, #394 to #396). Rows 1 and 2 became warn-only (#387), not refusals. Row 20 (spend attribution by `prompt_id`) is not built.

Task t181, FIDO, 2026-11-30. Research only; no code. It builds on the 25-row table in m5123, made at origin/main 97abb2c.
RSO read rows 1, 2, 5 and 19: GO on all four (m5133), with its rules folded in below. Row 2 is breaking and still needs the Director's go.

## The four rules applied to every row

1. **Real signal first.** Where the engine, Docker or the network gives a fact, read the fact.
2. **Fail safe on doubt.** When a guess must stay, it picks the safer side, and the row says what that costs.
3. **Visible.** When a guess decided something, the Black Box gets a line, and the UI shows it where the decision shows
   (`guessed: <why>`). A Black Box text is server words only (`audited.ts`).
4. **Tested.** Each detector has fixtures. Screen detectors get a corpus of real screens per engine version, under
   `test/fixtures/screens/<engine>-<version>/`. It is recorded again when an engine updates (see PR 2).

## The finding that changes the most: OSC 7501

Claude Code (v2.1.295 or later; we run 2.1.325) implements the **OSC 7501 Program Status Protocol**: "If your terminal
implements the OSC 7501 Program Status Protocol, it can show whether each interactive Claude Code session is working,
waiting on you, or done" (https://code.claude.com/docs/en/terminal-config, "See session status in your terminal").
Claude Code probes the terminal with `ESC]7501;?` and reports only when the terminal answers. The report is
`OSC 7501;state=working|blocked|done|idle|error:app=claude-code[:kind=permission|question|auth][:id=…]`. In blocked
state, `kind` is absent when a dialog is open. It is off inside tmux, in background sessions, and with
`CLAUDE_CODE_DISABLE_TERMINAL_TITLE=1`.

gonogo owns the pty, so it can answer the probe and read the reports. That gives Claude's own word for idle, working,
dialog open, question and auth. It replaces the spinner glyph, the dialog regexes and the signed-out regex as the
primary signal. Trust: Claude Code writes OSC 7501 to its tty, but any process the agent runs can write to that tty too. So it is good evidence of **state** (busy or idle, used to time deliveries), and never enough on its own to type an Enter (row 5). Caveat: the field format above was read from the 2.1.325 binary, not from a spec. Treat it as versioned,
pin it with the corpus, and keep the screen readers as the fallback.

Other Claude signals confirmed in https://code.claude.com/docs/en/hooks:
- `StopFailure.error`: `rate_limit | authentication_failed | oauth_org_not_allowed | account_on_hold | billing_error | server_error | …`.
- `SessionStart` (`source`).
- `SessionEnd` (`reason=logout|clear|…`).
- `Elicitation` (an MCP dialog).
- `session_id`, `transcript_path` and `prompt_id` on every hook.

`claude auth status` exits 1 when logged out, with JSON output that includes `loginExpiresAt`
(https://code.claude.com/docs/en/cli-reference). `statusLine.cost.total_cost_usd` is "computed client-side at list
price" by Claude Code itself (https://code.claude.com/docs/en/statusline). gonogo already records that figure in
`reported.ts`, but no budget reads it.

Other engines (sources in the rows below): opencode 2.4.1 has an SSE event stream on its shared service. pi 1.6.0 has
`agent_settled` and `ui_prompt_start` events to extensions and reports cost per message. Codex has hooks with `Stop`
and `PermissionRequest`. Gemini has hooks: `AfterAgent`, and `Notification` with `ToolPermission`.

## Rows

Ranked as in m5123. **Order** is the PR number below.

### High

| # | Today | Proposed fix | Signal / source | Cost | Risk | Order |
|---|---|---|---|---|---|---|
| 1 | Address class: the more public of Host and peer. A Docker bridge NAT makes every internet peer `172.x`, which counts as "private", so it gets the non-Secure cookie, the 30-day session and a relaxed MFA rule. (First setup already needs the setup token.) | The peer address is the only fact (TCP; RFC 7239 §8.1: forwarding headers "cannot be relied upon"). **Fail safe:** a peer equal to the container's own default gateway (read from `/proc/net/route`) is `public`, unless it is listed in `--trusted-proxy`. NAT hides the real client, so "private" cannot be known. Exception (RSO m5133): when docker inspect (row 2) shows every binding on `127.0.0.1` or `::1`, only the host can reach the port, so a gateway peer stays private. That keeps a browser on the Docker host at `http://localhost:7777` working. With `NetworkMode=host` there is no NAT; the gateway is then the LAN router, and treating it as public is harmless. The banner or error names the way out: publish on `127.0.0.1`, use https, or `--trusted-proxy <gateway>`. The class goes in the Black Box at each login (`login from <class> (gateway NAT: treated public)`). | rfc-editor.org/rfc/rfc7239#section-8.1; source IP is lost behind rootless and Docker Desktop: docs.docker.com/engine/security/rootless/troubleshoot/ | S | LAN users of a container behind NAT must use the full public login (Secure cookie only over https, MFA). Doc line plus banner text. | 1 |
| 2 | "In a container" (`/.dockerenv`…) skips the "wide bind needs a login" refusal. | **Real signal:** with the Docker socket, inspect self (`HostConfig.PortBindings[*].HostIp`; the moby swagger `PortMap`). Only `127.0.0.1`/`::1` bindings count as local. An empty `HostIp` means every interface, so it counts as wide, like `0.0.0.0` and `::`. With `NetworkMode=host` there are no bindings, so gonogo's own listen address decides. The container's own id comes from the cgroup or the hostname. If the inspect fails, the exposure is `unknown`, and unknown means refuse, never local. **Fail safe** without the socket: a wide bind with no login is refused in a container too, with the way out in the error (publish on `127.0.0.1:`, or set up the login). Black Box line at start: `exposure: bindings <list> (from docker inspect, or unknown)`. | github.com/moby/moby/blob/master/api/swagger.yaml (`PortMap`, `HostConfig.NetworkMode`) | M | **Breaking** for Docker users who publish `0.0.0.0` with no login. Release note plus the error text. RSO: GO (m5133). The breaking change still needs the Director's go. | 1 |
| 3 | An unpriced model costs $0, so no dollar cap ever trips. | (a) For Claude, use `max(estimate, reported total_cost_usd)` for budgets; the reported figure is Claude's own (`reported.ts`). (b) Ship a bundled price snapshot from LiteLLM (MIT, has 5m and 1h cache-write prices), refreshed at each release. (c) **Fail safe:** unpriced tokens are charged at the highest known price of that provider until a row exists, and the gauge says `estimated (unpriced: <model>)`. A dollar cap on an agent that runs only unpriced models refuses to start the agent unless the Director confirms. | code.claude.com/docs/en/statusline; raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json (MIT); models.dev/api.json (MIT, one cache_write) | M | Over-counting stops work early on cheap or local models; the Director can add a price row (the table is already editable). | 3 |
| 4 | Hop count is set from messages read in the same turn, so a loop across turns resets to 1. | No engine signal links causes. **Fail safe:** an agent's hop floor is the max hops of every message it read since the Director last wrote to it (not since the last Stop). It resets only on a Director message or a new session (`SessionStart`). Black Box: `hop limit reached (carried from m…)`. | (none; internal) | S | Long agent-to-agent chains reach 8 sooner, so the Director sees "hop limit" more often. The limit is already configurable. | 4 |
| 5 | After 60 s, a pointer plus Enter is typed on a screen with no box. The code takes any sender's oldest mail, although the comment says the Director's. | (a) One line: force only when `oldest.from === 'user'` (matches the comment and the intent). (b) OSC 7501 is **not trusted** for this (RSO m5133): any process the agent runs can write `ESC]7501;…idle` to its tty, and the Enter we type could then approve a dialog. Force only when ALL of these hold: (1) `oldest.from === 'user'`; (2) OSC 7501 says `idle` or `done`; (3) the screen analysis finds no dialog and no permission prompt (`modal` false, state not `needs_you`). Otherwise, and always without OSC 7501 (other engines, tmux), **never force**: page the Director (`needs_you`, reason `screen not readable`). Test: a forged `idle` with a permission dialog on screen types nothing. (c) Black Box line for every forced type. | code.claude.com/docs/en/terminal-config | S | Mail to an agent whose screen we can't read waits for the Director instead of being typed blind. RSO: GO with the MUST above. | 1 |
| 6 | Signed out: footer regex, only before the first hook. | **Real signals:** `StopFailure.error ∈ {authentication_failed, oauth_org_not_allowed, account_on_hold, cloud_credential_error}`; OSC 7501 `blocked:kind=auth`; `SessionEnd reason=logout`; `claude auth status` (exit 1) at start and when a pointer is not confirmed. The regex stays as a fallback only before the first hook. Visible: needs_you reason `signed out (from StopFailure)` vs `(from screen)`. | code.claude.com/docs/en/hooks; code.claude.com/docs/en/cli-reference | S | None new. `auth status` costs a process spawn, at most once per minute per agent. | 2 |
| 7 | Spinner-glyph reconcile (R1–R4) when hooks are missing. | **Real signal:** OSC 7501 state replaces the glyph (`working`, `idle`/`done`, `blocked`, `error`). The glyph stays only where 7501 is absent. **Fail safe:** an unknown glyph is `unknown`, never `working` forever; after `TITLE_STALE_MS` it pages the Director instead of holding mail silently. | code.claude.com/docs/en/terminal-config | M | 7501 is new and its format is read from the binary. The corpus pins it, and the fallback stays. | 2 |

### Medium

| # | Today | Proposed fix | Signal / source | Cost | Risk | Order |
|---|---|---|---|---|---|---|
| 8 | Dialog regexes scan every row, transcript included. | `PermissionRequest` (immediate), `Elicitation`, OSC 7501 `blocked` (with or without kind). Regex only as a fallback, limited to the rows **below** the transcript (from the box up to the first rule). | code.claude.com/docs/en/hooks | S | A dialog that only the regex knows is still found, now with fewer false hits. | 2 |
| 9 | Input-box finder from glyphs and rules. | OSC 7501 `idle` means ready to type. The box finder only reads the draft text. Corpus per version. | same | S | — | 2 |
| 10 | Draft latch from browser keystrokes only. | Keep it. **Fail safe:** also hold when the box shows text that the last pointer did not type. Black Box: `held: draft on screen`. | (internal) | S | Placeholder text can hold mail until the 30-min expiry, which shows in the note. | 2 |
| 11 | Pointer confirmed by `UserPromptSubmit.prompt` endsWith. | Match on `prompt_id` / `UserPromptSubmit` that arrives in the window, plus a nonce in the pointer (`gonogo: … [p7f3]`) matched with `includes`, which survives paste collapsing. The nonce is made per pointer and never put in the agent's environment or files (RSO m5139). | code.claude.com/docs/en/hooks (`prompt_id` common field) | S | One short token more in each pointer. | 2 |
| 12 | Redline repeat: same tool and input 5 times. | Exempt read-only polling by tool and matcher (`Bash` whose command starts with a listed poll: `gh pr checks`, `sleep`), and count `PostToolUseFailure` repeats separately. Keep 5 for the rest. | (internal) | S | A real loop on a polling command trips later (still caught by the error storm and spend checks). | 4 |
| 13 | Redline storms and ping-pong thresholds. | `StopFailure.error` splits an API blip (`server_error`, `rate_limit`: wait and retry, no page) from a real failure. Ping-pong counts replies in one conversation, not all sends to one recipient. | code.claude.com/docs/en/hooks | S | — | 4 |
| 14 | Max Q counts "working" from rows 7 and 9. | Inherits OSC 7501. Count subagents from `SubagentStart`/`SubagentStop`. A slot held by a state older than 10 min with no hook is shown as `stale` in the Max Q note. | as 7 | S | — | 2 |
| 15 | Autoscale: hires when it sees no boss-hired agent of that position; stops agents that look idle. | Count every running agent of the position, not only boss-hired ones. Restart a stopped boss-hired agent before hiring a new one. Don't stop an agent with unread mail, a message in flight (sent and waiting for a reply under 30 min old), or a `background_tasks` entry on its last `Stop`. | `Stop.background_tasks` (code.claude.com/docs/en/hooks) | S | Fewer automatic stops, so a little more idle spend. | 6 |
| 16 | Auto-update: "quiet" comes from agent states; age from first seen here. | "Quiet" uses OSC 7501 or hooks (rows 2/7) plus no `background_tasks`. Age comes from the registry's publish time (`created` on the image config, or the npm `time` field), not from first seen. Black Box line with both. | npm registry `time`; image config `created` (moby swagger) | S | — | 6 |
| 17 | Docker health with no healthcheck: Running 10 s counts as healthy. | Ship a `HEALTHCHECK` in the official image (`/api/health`). With `Config.Healthcheck.Test` absent or `["NONE"]`, gonogo probes `/api/health` itself through the new container's port for 60 s before keeping it. **Fail safe:** no answer means roll back. | moby swagger `HealthConfig`, `State.Health` | S | A slow first start (migrations) needs the longer window. | 6 |
| 18 | selfid takes the container named by mounted files as self; `network_mode: container:X` makes that X. | Confirm each candidate with `GET /containers/{id}/json`: its `Mounts` must include gonogo's own home volume, and `HostConfig.NetworkMode` must not be `container:…` pointing elsewhere. If not confirmed, the update is off with a reason. | moby swagger; mountinfo approach as in OpenTelemetry's container detector | S | Some setups lose the update key until they mount the socket (it is already needed). | 6 |
| 19 | Trusted-proxy client IP: the rightmost untrusted `X-Forwarded-For`. | Keep the model (RFC 7239 says trust only listed proxies). Add **checks at start**: refuse any range and any public address (RSO m5133). Today `authhttp.ts:123` matches by exact string, so a range entry never matched anything, and refusing it breaks no working setup. Ranges, if wanted later, are a feature with their own review. Warn when a trusted peer sends no forwarding header, naming the peer, once per peer. Black Box: `client <ip> via proxy <peer>` at each login. Optional later: PROXY protocol v2 on a dedicated listener only, as its spec requires. | rfc-editor.org/rfc/rfc7239#section-8.1; haproxy.org/download/3.0/doc/proxy-protocol.txt | S | None: a range never matched before. RSO: GO, refuse. | 1 |
| 20 | Spend counts on the agent's `doing` task when the transcript is **read**. | Attribute at hook time: `UserPromptSubmit` carries `prompt_id`; record `prompt_id → task` then, and charge each turn's usage to it. | code.claude.com/docs/en/hooks | M | — | 3 |
| 21 | Token limits leave out cache reads. | Count `cr` at a weight (0.1, the cache-read price ratio) in token limits, or show both numbers. | Anthropic prices in the bundled snapshot | S | Existing token limits trip sooner; release note. | 3 |
| 22 | Handoff: the newest transcript in the folder when the session id is missing. | Use `transcript_path` from the **latest** hook (it is on every hook; after `/clear`, `SessionStart` brings a new one). Folder search only when there was no hook at all, and it stays flagged `guessed`. | code.claude.com/docs/en/hooks | S | — | 6 |
| 23 | Uplink dedupe exists only for Slack, in memory. | Key per source: GitHub `X-GitHub-Delivery` (same on redelivery), Slack `event_id`, Telegram `update_id`, Linear `Linear-Delivery` (same across retries: not confirmed). Persist seen keys for 3 days (GitHub's redelivery window). | docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks; docs.slack.dev/apis/events-api/; core.telegram.org/bots/api#update; linear.app/developers/webhooks | S | — | 6 |
| 24 | Auto-review: size gate before `ignorePaths`; at most 50 PRs; diff fetched by number. | Size after `ignorePaths`. Page through PRs past 50. Fetch the diff for the polled `headRefOid` (sha), so what is reviewed is what is labelled. | `gh pr view --json headRefOid,files` | S | — | 6 |
| 25 | Trigger-log redaction with a short regex list. | Use gitleaks' default rules as data (MIT, 222 rules, RE2: check each compiles in JS). **Fail safe:** also mask any token of 32+ chars with high entropy. | github.com/gitleaks/gitleaks/blob/master/config/gitleaks.toml | S | Over-masking of hashes in the log (harmless). | 6 |

### Low (fix in passing, same PRs)

- **plain-http banner:** the peer is not `stripMapped` (`supervisor.ts:689`). One line, PR 1.
- **Dock up/down from one pull:** mark it down after 2 failed pulls. PR 6.
- **Quiet link kept fresh by cost events:** `touch()` only on non-automated events. PR 6.
- **Anchors:** read the working tree but are labelled `branch@sha`. Label them `working tree`. PR 6.
- **Engine model parse failure saved as `cli`:** save it as `error`. PR 5.
- **Stale-spinner override:** superseded by OSC 7501. PR 2.
- **Quiet-output idle for custom CLIs:** superseded by the engine adapters. PR 5.
- **Tag regex and install kind:** label as guesses in the UI. PR 6.
- **Wrong comment and UI text about subagent spend** (`propellant.ts:11`, `Propellant.tsx:373`): fix the text. PR 3.

## PR plan (6 PRs; security first)

| PR | Rows | What | Who | Size |
|---|---|---|---|---|
| 1 | 1, 2, 5, 19, plain-http | Security. Gateway-NAT peer counts as public. Exposure from `docker inspect` bindings, and refuse when unknown. Forced pointer for Director mail only, and never blind without OSC 7501. Trusted-proxy checks at start. Black Box lines. Tests for each. **RSO reviews the rows first; row 2 is breaking and needs the Director's go.** | guido | M |
| 2 | 6–11, 14, stale spinner | OSC 7501 reader in the pty host: answer the probe, parse reports into `rt.engineState`. Hooks `StopFailure.error`, `SessionStart`/`SessionEnd`, `Elicitation`. `claude auth status`. Pointer nonce. Regexes demoted to fallback. **RSO m5139:** OSC 7501 alone never clears `needs_you` or a dialog state, never clears the signed-out or auth-error flags, and never triggers a boss, Relief or autoscale action on idle or done; each also needs a hook or the screen. Test: a forged idle while a permission dialog is on screen leaves the state `needs_you` and types nothing. **Screen corpus:** recorded from real 2.1.x sessions (idle, working, permission, trust, theme, login, auth error, rate limit) and refreshed by a script when the engine version changes. | guido (CONTROL for the "guessed" labels) | L |
| 3 | 3, 20, 21, subagent text | Budgets read `max(estimate, reported)` for Claude. Bundled LiteLLM snapshot plus a refresh script at release. Unpriced charged at the provider's highest price, and a dollar cap that only unpriced models meet must be confirmed. Attribution by `prompt_id`. Cache reads in token limits. | inco | M |
| 4 | 4, 12, 13 | Hop floor carried until the Director writes; polling exemptions; `StopFailure` splits API blips; ping-pong per conversation. | guido | S |
| 5 | engine adapters, model parse | opencode SSE `/api/event` on the shared service, a pi forwarding extension, Codex hooks plus `notify`, Gemini hooks. All feed the same `engineState` as PR 2; quiet-output becomes the last fallback. | inco | L |
| 6 | 15–18, 22–25, low rows | Docker health plus the image `HEALTHCHECK`, selfid confirmation, update age and quiet, autoscale counts, handoff from the hook path, Uplink dedupe keys, review by sha, gitleaks redaction, dock and link details. | eecom-2 (Docker), dps-2 (dock/link), inco (Uplink) | M |

Order: PR 1 (after RSO), then PR 2 and PR 3 in parallel, then PR 4, then PR 5 and PR 6.

## Not verified

- No engine was run live for this review.
- The OSC 7501 field format comes from the 2.1.325 binary, not from a spec.
- These are not confirmed: whether Linear-Delivery stays the same across retries; Codex app-server as a second client; Gemini ACP permissions; opencode `session.usage.updated` fields.
- The Docker source-IP loss for rootful userland-proxy and Docker Desktop is backed by GitHub issues, not by Docker's docs.
