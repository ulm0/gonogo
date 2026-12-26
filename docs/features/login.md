---
description: "Sign in to gonogo with a password, a second factor and passkeys: the first-run setup, sessions, API keys for scripts, and what is allowed from the internet."
---

# Login: an account instead of the token

<LoginMock class="doc-mock" />

Sign in with a **name and a password** instead of a pasted token. One account. Design and limits: [`docs/login-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/login-spec.md). Tried with real HTTP, WebSockets and unix sockets in tests; **not tried in a real browser, behind a real tunnel or with a real second factor** ([What was not verified](../reference/not-verified.md)).

**A signed-in session can run anything on this machine** (in the terminal of an agent, or with a message to an agent allowed to do anything). The login keeps strangers out; it does not make a stolen session harmless. A sandbox is the one real boundary for agents when the page is exposed ([Security](../reference/security.md)).

## First start

- The first start prints the address of the page and a setup link: `gonogo setup: open this link first, it makes your login (it works once, for one hour): http://127.0.0.1:7777/setup#token=...`. Open the link: the setup page fills in the **setup token** for you, and you give a name and a password of 12 characters or more. The token is also in `<home>/setup-token` (0600).
- With no account, the address with `#token=...` of an older install still opens the page, and its browser token works on the setup page too.
- A link to a page of the room survives the login: after you sign in, the page you asked for opens.
- **Setup is answered on this machine and your local network only.** A public name gets "login is not set up: open gonogo from this machine or your local network".
- **The old browser token dies when the account is made** (file deleted; `gonogo token rotate` refuses; `gonogo auth reset` does not bring it back).
- Passwords: argon2id (scrypt on Node older than 24.7), OWASP minimum cost, rehashed at login if the cost rises.
- **Remote scripts and TUIs then need a key**: `gonogo auth key add <name> --remote`, sent as `Authorization: Bearer gnk_...`. On this machine `gonogo tui` and scripts use the local socket.

## Sessions

Cookie `HttpOnly`, `SameSite=Strict`: `__Host-gonogo` (`Secure`) on a public name, `gonogo-session` on a loopback or private name (**not encrypted** over plain http; use https beyond your own network).

| Where | Idle | At most |
|---|---|---|
| a public name | 2 hours | 7 days |
| this machine or your network | 12 hours | 30 days |

- [Settings](./flight-rules.md), **Account**, **Sessions** lists the sessions, each as its browser and system (Chrome on macOS), when it was last used and from which address, with **End**; **End all others** and **Log out** are under the list. A password change ends all but the session that made it.
- Typing in a terminal keeps a session alive (once a minute at most); terminal output does not.
- WebSockets are checked every minute and close when their session is revoked, logged out, expired, or the password changes.
- A cookie-authenticated change without an `Origin` of this address is refused (CSRF), as is a WebSocket from another site.
- Pages carry a strict policy (`script-src 'self'`, `connect-src 'self'`, no frames). The login, setup and second-factor pages have one inline script besides their own file: it puts on the look of your last visit, and the dark look when the browser prefers dark and has kept none. The policy allows that one script by its sha256 hash; there is no `unsafe-inline`.
- **A socket is a terminal**: only a session, the local socket, the old token or a `full` key may open one. A key's socket ends when the key is revoked or expires; old-token sockets end when the account is made.

## Too many tries

- Failures wait 1, 2, 4 ... seconds, up to 15 minutes, **per client address, per known device, and once for all unknown devices**. A known device has a signed cookie from a full login and its own bucket.
- No lock. The way back is `gonogo auth reset` on the machine. Twenty failures in ten minutes from unknown devices raise an alert.
- **A request is local only when its Host and its source address are both local.** `Host: 127.0.0.1` from the internet is public, as is a request with a forwarding header (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`, ...) from a peer that is not a trusted proxy. This decides setup, the cookie and lifetime, usable keys, and who may lift the tamper pause.
- **In a container, the Docker gateway is a warning, not a refusal.** Behind Docker's bridge every internet peer shows up as the gateway (`172.17.0.1`), so its address says nothing about the client. A peer that is the gateway (read from `/proc/net/route`) is still taken for what its address says, the local network, so a browser on the LAN can set up and log in as before. The banner says so while it is in effect and the page is plain http (`nat-gateway`): publish the port on `127.0.0.1` only, or put https in front. It becomes public when a `--public-url` is set. A trusted proxy is not NAT; list a reverse proxy with `--trusted-proxy` only if it sets `X-Forwarded-For` (Docker's own port forwarding sends none). Each login says `(gateway NAT: the client behind Docker is unknown)` in the log and the Inbox. At start gonogo asks Docker (`docker inspect` of itself) who can reach the published ports: loopback-only means the gateway is the host, not a NAT, and the log says `exposure: bindings <list>`. With the port published to other machines, or not knowable (no Docker socket, nothing published), and no account yet, the banner shows `container-published` with the way in: `docker exec -i <container> gonogo auth setup <name>` makes the first account over the local socket (the password on standard input, shown as typed on a terminal: pipe it), or open the page from this machine. Nothing is refused. Not verified against a real Docker bridge, rootless Docker or Docker Desktop (the gateway is read from `/proc/net/route`, the bindings from `docker inspect`; both are tested against fixtures).
- **`--trusted-proxy` takes single private or loopback addresses.** A range (`10.0.0.0/8`) or a public address is refused at start, because the list is matched by exact address (a range never matched anything). A trusted proxy that sends no forwarding header is warned about once, by address. Each login says which class it was, the client address and the proxy, in the server log and the Inbox (the Audit log lives in the room, which the login does not reach).
- **Not seen:** a proxy on this machine that drops forwarding headers and rewrites the Host looks local. List it in `--trusted-proxy <ip>` (or `GONOGO_TRUSTED_PROXY`, comma list) so the forwarded address decides. Without it the client address is the proxy's. A forwarded address from anyone else changes nothing.

## Second factor (TOTP)

- In Settings, **Account**, **Second factor**, **Turn on** shows a key as text, with **Copy**, and an `otpauth://` address (**no QR code**). Add it to an authenticator, give the first code, and save the ten **recovery codes** (shown once).
- Login becomes password, then a six-digit code (or a recovery code, once). A code works once, in its 30-second step and one either side. A wrong code counts like a wrong password; the password again does not clear the waits.
- **No command for it.** Use the page from this machine or your network; headless: `ssh -L 8080:127.0.0.1:<port> <host>`, then `http://127.0.0.1:8080` (counts as this machine).
- **A public name cannot be signed in to without it.** On this machine or your network a password alone works, with the plain-http warning.
- Turning it off or making new recovery codes needs password **and** code. `gonogo auth reset` removes it with the account.

## Passkeys

Password and second factor in one step. In Settings, **Account**, **Passkeys**, press **Add a passkey for** the name of the page; the login page then shows **LOG IN WITH A PASSKEY** and the step-up offers USE A PASSKEY.

- **Public name over https only.** The rp id must be a domain (not an IP, `localhost`, this machine or your network's names). A passkey works **only at the name it was made for**; elsewhere the password stays. Behind a tunnel https is read from the origin the authenticator signed; a page over http is refused.
- Not slowed by the failure waits, but fully verified (signature, origin, rp id, a challenge used once within 5 minutes, user verification). A counter that does not rise raises an alert and is refused.
- **TOTP first**: the first passkey needs TOTP on; TOTP cannot be turned off while a passkey exists.
- **If the name changes**, every passkey stops. Sign in with password plus authenticator code (or recovery code; headless: the `ssh -L` tunnel above), remove the old passkeys, make new ones. Last resort: `gonogo auth reset`.
- Adding is behind the step-up. **Removing asks password and code (or a passkey).** Each raises an alert. Up to 20. The list shows name, rp id, made, last used, synced.
- Discoverable (`residentKey: required`): a security key with no room for passkeys cannot be used. Attestation `none`, user verification required. Made with pinned `@simplewebauthn/server` 14.0.3 (MIT).

## Confirming again (step-up)

A session whose password was checked over 5 minutes ago must re-confirm (password and code, or a passkey) before: a hire with its own command, a mode that works without asking, no sandbox, remote control or own keys, any agent edit except name, position, autostart, co-author line, model and effort (fields added later are asked too), room permissions, Features, the rules of the room, secrets of [webhooks](./uplink.md), [chat integrations](./relay.md) and [linked servers](./docking.md), engine keys, writing a file in an agent's folder, a commit, a Docker update, an engine update or turning automatic engine updates on, and the account's own changes. The page opens CONFIRM IT IS YOU and repeats the change; sockets stay open. Keys, the local socket and the old token are not asked.

**This is a speed bump, not a wall.** Typing into an agent, a message to an agent, GO on a permission dialog, hold, resume, and starting or restarting an agent are not behind it, and each can make an agent that is allowed to do anything run anything. What protects a session: the second factor, short lifetimes, **End** in the row Sessions, alerts.

## Alerts

A line SECURITY in the [Inbox](./downlink.md) for: account made, `gonogo auth reset`, every login, new API key, password change, second factor on or off, recovery code used or new ones made, the failure count above, the tamper alarm. The text has address and browser, never a secret.

- **What needs your eye is unread:** it also goes to your phone ([push](./mobile.md)) and to [chat integrations](./relay.md), under the switch "Auto-stop trips and login alerts". The [Audit log](./black-box.md) says only that there was an alert.
- **A login says where it came from:** `New login from this computer`, or `New login from another device (<address>)`, and the browser. It is unread when gonogo has not seen the browser before, or the address is new for this browser. A login on this computer, or from a browser gonogo knows at the same address as its last login, comes in as read.

## API keys

`gonogo auth key add <name> [--scope read|act|full] [--expires 90d] [--remote]`, or Settings, **Account**, **API keys** (a new key has a **Copy** key). Shown **once**, stored hashed, expires (90 days default), shows last use and address. Send `Authorization: Bearer gnk_...` (or the WebSocket subprotocol).

| Scope | Allows |
|---|---|
| `read` | state and lists |
| `act` | read, plus messages, answers, hold and resume, a poll's hold or abort, GO and NO-GO on a hire request |
| `full` | everything except the account (listed as dangerous); only `full` changes the rooms list |

- **Refused from a public name unless made with `--remote`.** Never reaches `/api/auth`. `read` and `act` keys cannot open a socket.

## A terminal on another machine

`gonogo tui --url https://...` shows a code; type it in the browser and approve ([TUI](tui.md)). The terminal gets its own session (a week idle, 30 days in all), listed in Settings, **Account**, **Sessions** as Terminal and its name, able to do what a browser session can except step-up routes and the account. It is a Bearer credential in `tui.json` on that machine: a stolen file is a stolen session, so end it there. First use from another network is a notice.

## On this machine: a unix socket

`gonogo tui`, `gonogo auth` and local scripts use **`<home>/run/api.sock`** (dir 0700, socket 0600; the file permissions are the credential): `curl --unix-socket <home>/run/api.sock http://localhost/api/state`.

- **No token is accepted on TCP once an account exists**, for any Host.
- Each room answers on `<room home>/run/room.sock` with no TCP credential for its page. Agents' `/hook` and `/mcp` keep their own tokens on the room's loopback port.

## Reset, and the tamper alarm

`gonogo auth reset` empties the account, writes a new setup token (not printed) and ends every session and key. A running gonogo raises the alert, closes sockets, and answers "login is not set up" on public names until you set up again from this machine.

An agent outside a sandbox runs as you and can write `<home>/auth.json`. gonogo makes that loud: it hashes the file after each own write and checks on a request (once a second) and every 5 seconds. An unknown change raises an alert, ends sessions, keys and devices it cannot match, rewrites the file from memory, and **pauses remote logins until you confirm on the machine** (Settings, **Account**, **Password**, or `gonogo auth confirm` with the password on standard input; checked against memory, never the file).

**When the page is exposed, any agent not in a sandbox can open the remote door** (this alarm, or its own `reset` and setup). Run agents in a sandbox.

## Limits

- No QR code. A change made while gonogo is stopped is not seen by the alarm.
- Does not publish gonogo ([Exposing gonogo safely](../https.md)).
- Telegram approvals (a permission or a hire request only), the paths of webhooks and linked servers (`/uplink/*`, `/dock/*`) and agents' paths do not use the login.
- A unix socket path is limited to about 100 characters: a very long home path cannot start.
