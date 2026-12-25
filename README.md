<p><img src="docs/brand/lockup.svg" alt="gonogo" width="280"></p>

# gonogo

A web page for coding agents, on your own computer. You say what you want built; an agent (Claude Code, Codex, Gemini CLI and more) does the work in a folder you choose, asks you before it changes something, and shows you the answer and what changed. It starts with one box and one agent. When you want more, the full room holds a whole team: each agent runs as a real CLI in a terminal you can watch, on a phone too, and they message each other.

One Node process; closing the tab stops nothing; one person per installation.

Documentation: <https://gonogo.ulm0.com/>

## Install

Needs Node 24+, `git`, macOS or Linux (glibc), and one agent CLI on your `PATH`, **signed in: run `claude` once in a normal terminal and finish its sign-in first**. The package is `@ulm0/gonogo` (the unscoped `gonogo` is another project). With pnpm, name the [release](https://github.com/ulm0/gonogo/releases) version and exempt gonogo: where `minimumReleaseAge` is set, a young release is refused and `@latest` picks an older one.

```
npm i -g @ulm0/gonogo@latest && gonogo     # or once, with pnpm: pnpm --config.minimum-release-age-exclude=@ulm0/gonogo dlx @ulm0/gonogo@<version>
brew install ulm0/tap/gonogo              # Homebrew (macOS, Linux)
pnpm install && pnpm build && pnpm start   # from a clone
```

`EACCES` on `npm i -g`: use nvm or fnm, or `npm config set prefix ~/.npm-global` and `export PATH=~/.npm-global/bin:$PATH` (add it to `~/.bashrc`, or `~/.profile` under ash or sh, to keep it). Alpine (musl): not supported natively. The terminal library crashes on spawn, even with gcompat. Use the [Docker image](https://gonogo.ulm0.com/guide/docker).

Docker, credential first (`claude setup-token` on a machine where `claude` is signed in; without it FLIGHT, the first agent, says "Claude Code isn't signed in"). Set `VERSION` to the latest [release](https://github.com/ulm0/gonogo/releases) number; `claude setup-token` opens a browser on that machine and prints the token:

```
VERSION=0.29.0
export CLAUDE_CODE_OAUTH_TOKEN=PASTE_THE_TOKEN_HERE
curl -fsSLO https://raw.githubusercontent.com/ulm0/gonogo/v$VERSION/compose.yaml
docker compose up -d
sleep 5; docker compose logs gonogo
```

## The first minutes

1. The first start prints a `gonogo setup:` line with one link (with Docker it is in the logs). Open it, choose a name and a password, and you are signed in. It works once, for one hour. Treat it as a password: gonogo runs programs as you.
2. Say what you want in the box **What do you want built?**
3. Answer what the agent asks with **GO** or **NO-GO**. When it is done, **See changes** shows what it built.

Every step, with what you see: [Getting started](https://gonogo.ulm0.com/guide/getting-started). The words: [Glossary](https://gonogo.ulm0.com/guide/glossary).

## Good to know

State is in `~/.gonogo` (`/state/gonogo` in Docker). With Docker the port is published on every interface and the login is what keeps others out, so make it at once; `GONOGO_HOST=127.0.0.1` in a `.env` keeps it on the machine. Otherwise it stays on `127.0.0.1`: from another machine use `ssh -L 7777:127.0.0.1:7777 you@host`. For webhooks see [`docs/https.md`](docs/https.md).

[`compose.yaml`](compose.yaml) mounts the host's Docker socket, **which gives the container and every agent in it root over the host** ([Sandboxes in the container](docs/guide/docker.md#clean-room-in-the-container)); a plain `docker run` without it is in [Docker](docs/guide/docker.md).

## More

[Documentation](https://gonogo.ulm0.com/) (source in `docs/`), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`docs/backlog.md`](docs/backlog.md), [`CHANGELOG.md`](CHANGELOG.md). License: MIT, see [`LICENSE`](LICENSE) and `dist/client/THIRD-PARTY-NOTICES.md`.
