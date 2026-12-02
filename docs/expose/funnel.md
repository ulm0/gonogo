# Tailscale Funnel: the page on the public internet

<ExposeMock provider="funnel" class="doc-mock" />

**Who can open it:** anyone who has the address; your login and second factor are the only wall. **What Tailscale sees:** its relay servers do not decrypt the traffic; the TLS ends on this machine. Prefer [Serve](./tailscale.md) unless you need the open internet.


Give gonogo the address, the name and the header the proxy sets, and start it (until the login and its second factor are set up, the public name answers `503 not ready`; do that on `http://127.0.0.1:<port>/`):

```
gonogo --allow-host gonogo.tailnet-name.ts.net --public-url https://gonogo.tailnet-name.ts.net --trusted-proxy 127.0.0.1 --client-ip-header x-forwarded-for
```

`gonogo expose funnel --public-url https://gonogo.tailnet-name.ts.net` prints exactly this and the steps below. It runs nothing and holds none of your provider logins.

Then, in order:

```
tailscale funnel --bg http://127.0.0.1:7777
tailscale funnel status
gonogo expose check
```

- Needs a `funnel` node attribute for this machine and HTTPS certificates; only ports 443, 8443 and 10000; only `<machine>.<tailnet>.ts.net` names; the bandwidth limits are not configurable.

- The proxy must **overwrite** `X-Forwarded-For` with the address it saw, never pass the client's own through; do not use `cf-connecting-ip` here (it is a header any client can write unless Cloudflare is in front).

- **In Docker with the tunnel or proxy on the host,** gonogo sees it at the Docker bridge gateway (for example `172.17.0.1`: `docker network inspect bridge`), so give `--trusted-proxy` that address, not `127.0.0.1`. With the tunnel in the same container or network namespace, `127.0.0.1` is right.

## With Docker Compose

Funnel is the Tailscale overlay with `TAILSCALE_FUNNEL=true`: `docker compose -f compose.yaml -f compose.tailscale.yaml up -d` (see `compose.tailscale.yaml` and [Tailscale Serve](./tailscale.md#with-docker-compose)). The login with its second factor must be set up first.

**Tried:** not run against the real service. The commands follow the provider's documentation as read on 2026-11-18; `gonogo expose check` is the proof for your setup.
