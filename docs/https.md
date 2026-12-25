# Exposing gonogo safely

> **Start here:** `gonogo expose <provider>` prints (or writes) the config for each provider below and `gonogo expose check` proves the public address is closed: see [Expose](./features/expose.md). The page on a public name needs the login with its second factor and an https `--public-url`; a webhook-only name is `--allow-host hooks.example.com:hooks`. The recipes on this page are older and were not run.

gonogo speaks plain HTTP, no TLS. Your login lets its holder run agents in `bypassPermissions` mode and type into every terminal, so read [Security](./reference/security.md) first.

<ProxyPathsMock class="doc-mock" />

**None of these recipes was run against a real Caddy, nginx or Tailscale.** They follow each tool's documentation and gonogo's routes.

## Choose how to reach it

1. **Do not expose it.** Keep the bind address `127.0.0.1` and tunnel: `ssh -L 7777:127.0.0.1:7777 you@host`, then open `http://127.0.0.1:7777/` (the first time, the setup link that gonogo printed).
2. **A private network ([Tailscale](#tailscale)).** Simplest for a phone or laptop; only your devices reach it.
3. **A public name behind an HTTPS reverse proxy.** Only for what the internet must reach: webhooks and a [linked server](./features/docking.md). Keep the page off the public name if you can.

Never run `--host 0.0.0.0` on a machine whose port is reachable from outside. In Docker, publish as `-p 127.0.0.1:7777:7777`.

## What must be reachable from outside

| Path | Who calls it | Public? |
|---|---|---|
| `POST /uplink/<id>` | GitHub, Slack, Linear, Telegram, monitors, scripts (webhooks and chat integrations) | Only if you use them. Proved by the secret of that webhook. |
| `/dock/*` | A linked gonogo (linked servers) | Only if you link one. Proved by a signature. |
| `/`, `/assets/*`, `/api/*`, `/ws` | Your browser | **No.** Use a private network, or see [The page behind a proxy](#the-page-behind-a-proxy). |
| `/hook/*`, `/mcp` | Your agents | **Never.** Agents call `127.0.0.1` (an agent in a sandbox calls `host.docker.internal`); a proxy can answer 404. |

Prefer a name for webhooks and linked servers alone: the proxy forwards `/uplink/` and `/dock/` and answers 404 for the rest. Whatever the proxy does, gonogo limits a webhook to 30 deliveries a minute, a linked server to 60 calls a minute, and a body to 256 KiB.

## Allow the name

gonogo refuses a request whose `Host` is not a loopback name, the bind address or an allowed name (`403 forbidden host`), and a browser request whose `Origin` is not its own `Host`. List every public name:

```
gonogo --allow-host hooks.example.com --allow-host gonogo.example.com
# or: GONOGO_ALLOWED_HOSTS=hooks.example.com,gonogo.example.com
```

A name that should serve **only** the webhooks is `--allow-host hooks.example.com:hooks`: gonogo itself answers `/uplink/*` and `/dock/*` there and 404 to everything else (no page, no login), so even a proxy that forwards too much opens nothing. In Docker: `-e GONOGO_ALLOWED_HOSTS=hooks.example.com:hooks`. The proxy must pass the client's `Host`: Caddy does; nginx needs `Host $http_host`.

## Webhooks and linked servers on a public name {#webhooks-and-docking-on-a-public-name}

Caddy gets its certificate itself (the name must point at the machine; ports 80 and 443 open):

```
hooks.example.com {
    @public path /uplink/* /dock/*
    handle @public {
        reverse_proxy 127.0.0.1:7777
    }
    handle {
        respond 404
    }
}
```

nginx (certificate paths as certbot writes them):

```nginx
server {
    listen 443 ssl;
    server_name hooks.example.com;
    ssl_certificate     /etc/letsencrypt/live/hooks.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/hooks.example.com/privkey.pem;

    location ~ ^/(uplink|dock)/ {
        client_max_body_size 256k;
        proxy_pass http://127.0.0.1:7777;
        proxy_set_header Host $http_host;
    }
    location / { return 404; }
}
```

Give senders `https://hooks.example.com/uplink/<id>` (the webhook's row shows the origin you opened the page on; replace it). Give the person of the other server `https://hooks.example.com` for the link. The traffic between linked servers is plain text unless that address is `https`.

## The page behind a proxy

Serve gonogo at the root of a name, not under a path (the client calls `/api` and `/ws` by absolute path). The proxy must pass WebSocket upgrades and allow long reads: stopping an agent can take 8 seconds and terminal sockets stay open for hours.

```
gonogo.example.com {
    @agents path /hook/* /mcp /mcp/*
    respond @agents 404
    reverse_proxy 127.0.0.1:7777
}
```

```nginx
server {
    listen 443 ssl;
    server_name gonogo.example.com;
    ssl_certificate     /etc/letsencrypt/live/gonogo.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/gonogo.example.com/privkey.pem;

    location ~ ^/(hook|mcp)(/|$) { return 404; }
    location / {
        proxy_pass http://127.0.0.1:7777;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

On a public name gonogo answers `503 not ready` until your login has a second factor. Anyone can still try the name, so guard it too: a private network, a client certificate, or a proxy that signs you in with a cookie. Not HTTP basic auth: the page sends its own `Authorization: Bearer` header on every `/api` call, so the proxy would refuse them (read from the code, not tried).

## The setup link and the browser token {#the-token-in-the-url}

The first start prints a setup link, `http://127.0.0.1:7777/setup#token=<setup token>` ([Login](./features/login.md)). It works once, for one hour, and only on the computer itself or your local network. The token stands after the `#`: browsers never send that part to a server.

While there is no login, a later start can print `gonogo ready: http://127.0.0.1:7777/#token=<64 hex>` instead. That is the **browser token**: whoever has that address can use gonogo. **It stops working for good when you make the login.** Until then:

- Treat the whole address as a password (bookmarks, chat, screenshots).
- The page keeps the token in that browser and removes it from the address bar. It then travels in the `Authorization` header of `/api` calls and the `Sec-WebSocket-Protocol` header of `/ws`. Do not log either. nginx's default log format logs neither; Caddy logs nothing unless you add `log`, and then drop request headers.
- Both lines are in gonogo's output (`docker logs`, the systemd journal, log shippers).
- The browser token never expires. To change it, delete `~/.gonogo/token` (in Docker `/state/gonogo/token`) and restart gonogo; the old address stops working. Better: make the login.

## Tailscale

Install [Tailscale](https://tailscale.com) on the gonogo machine and your devices, then on the gonogo machine:

```
tailscale serve --bg 7777
```

This serves `https://<machine>.<tailnet>.ts.net` with a certificate, to your devices only, forwarding to `127.0.0.1:7777`. Allow the name, and make your login first, on the machine itself. A `forbidden host` answer means the name is not allowed yet.

```
gonogo --allow-host <machine>.<tailnet>.ts.net
```

- Do not turn on Funnel for the page: it makes the name public.
- Two servers can be linked over a tailnet with each other's `https://...ts.net` address (each must reach the other and allow its own name). No public name needed.
- `--host 100.x.y.z` also works, but the page is then `http`, which browsers treat as not secure. Prefer `tailscale serve`.

## Checklist

- Bind address `127.0.0.1` (or the container port published on `127.0.0.1`).
- Every public name in `--allow-host`; TLS ends at the proxy.
- A public name forwards only `/uplink/` and `/dock/`, or the page is on a private network.
- `/hook/` and `/mcp` never forwarded.
- No shared log holds the setup link, the address with the browser token, or the `Authorization` and `Sec-WebSocket-Protocol` headers.
- The secrets of webhooks, chat integrations and linked servers are plain text in the home directory (mode 0600), see [Security](./reference/security.md).
