# Contributing

Fixes and small features are welcome. For anything large, open an issue first. A security problem never goes in a public issue: see [SECURITY.md](https://github.com/ulm0/gonogo/blob/main/SECURITY.md).

## How a change lands

1. Branch from `main`, one change per branch.
2. Run the checks below.
3. Add a fragment in `changes/` (see below).
4. Open a pull request with the template filled in: what and why, the checks you ran, and what you did not verify.
5. Every pull request that changes code gets a **security review** (injection, secrets, permissions, dangerous commands, data loss) as well as a correctness review. Docs-only changes need the correctness review only.
6. It is **squash-merged** into `main`. Merge commits and rebase merges are off, and the branch is deleted on merge.

## Run the checks

You need Node 24 or newer and the pnpm release that `packageManager` in `package.json` pins (`corepack enable pnpm` installs it).

```
pnpm install
pnpm typecheck        # server, client and tests
pnpm exec vitest run  # the whole suite, a few minutes
pnpm build            # client (vite) and server (tsc) into dist/
pnpm check:pack       # packs the project and runs it in plain Node
pnpm docs:build       # the docs site; a dead link fails it
```

All of these must pass before you say a change is done. `check:pack` needs the npm registry and rebuilds `dist`, so do not run it while something else uses `dist`. Run the browser smoke as well when you touch the page, the web server or the login (below).

## Changelog fragments

Do not edit `CHANGELOG.md` in your pull request. Add one file in `changes/`, named after your branch with each `/` written as `-` (`fix/login-redirect` becomes `changes/fix-login-redirect.md`). Files only: a folder in `changes/` stops the release. The file holds the changelog bullet or bullets for your change:

```
- **A short bold name.** What changed for the person who uses gonogo, in one or two sentences.
```

The release pull request folds the fragments into `CHANGELOG.md` with `pnpm changelog:release` and deletes them. Details: [changes/README.md](https://github.com/ulm0/gonogo/blob/main/changes/README.md). In the release pull request also run `node scripts/refresh-prices.mjs` (the bundled price snapshot, `docs/features/cost.md`) and commit the file if it changed.

Then run `pnpm pi:update` (`scripts/pi-packages.mjs`, the pi extensions gonogo ships, `docs/features/pi-extras.md`). It moves each one to its newest release, or to the head of its branch when it has no releases, and prints the old and new version and which shipped files changed. Read that diff with the `git diff` command it prints: this code runs inside every pi agent. Then run `pnpm exec vitest run test/pi-packages.test.ts`, which loads them in the real pi, and commit `package.json`, `pnpm-lock.yaml` and, when it changed, `pnpm-workspace.yaml`: pnpm takes a release that is less than a day old and lists it there under `minimumReleaseAgeExclude`. Without that file the next `pnpm install --frozen-lockfile` fails, in CI and in the image. Read pi-claude-code with most care: it follows the head of `main`, no age check applies to it, and your Claude login passes through it. It needs the npm registry and GitHub. When one package fails, the script still updates the others, names the one that failed and exits with 1.

## Say what you did not run

Tests use a stand-in agent, a fake clock and mocked services. If your change depends on something you did not run for real (a real engine CLI, real Docker, a real registry, a phone, another OS), say so in the pull request. If it changes what users can rely on, add a line to [docs/reference/not-verified.md](https://gonogo.ulm0.com/reference/not-verified).

## Docs

The docs are VitePress, in `docs/`. Pages are listed in `.vitepress/config.mts`. Run `pnpm docs:dev` for live reload. The site (gonogo.ulm0.com) is published **with the next release tag**, not on every merge. A docs-only fix can go out sooner: a maintainer runs the **Release** workflow by hand with `docs_only` checked.

Write plain, short English. A new feature needs tests (unit and routes), a spec in `docs/<name>-spec.md`, a page in `docs/features/` with its sidebar line, and a line in the revision log of `docs/contract.md`.

## Where things are

- `src/shared/protocol.ts`: every shared type.
- `src/server/`: the hub (`hub.ts`, pure logic, tested with a fake clock), the web server (`web.ts`), the launcher and the MCP server.
- `src/client/`: React 19 and Vite. Logic that tests need lives in plain `.ts` files (the test config has no JSX).
- `docs/contract.md`: the design and its revision log. `docs/backlog.md`: what is planned.

Mark a known limit in the code with `shortcut: <the limit>, <when to upgrade>`.

## The stand-in agent

`test/fake-claude.mjs` stands in for `claude`. It checks the arguments and the generated `settings.json` and `mcp.json`, draws a screen, posts the same hooks and calls the same MCP tools. `test/e2e.test.ts` runs the real server with it end to end, with no model and no account. When you add or rename a tool or change `mcp.json`, update its `ALLOWED_TOOLS` and its checks.

It proves gonogo's side only. A change to how a real CLI starts, reports state or receives mail needs a run of that CLI.

## The browser smoke

`browser/smoke.spec.ts` drives Chromium (Playwright) through the built server and the stand-in agent: login, headers, styles, a room, a console, the rows of Settings and a mission. It spends nothing.

```
pnpm build
pnpm exec playwright install --with-deps chromium   # once, about 150 MB
pnpm exec playwright test
```

CI runs it on pull requests that touch the client, the auth and web server files, CSS, `public/` or the Vite config, and before every release. It checks a few exact design values as a canary for a broken style sheet. If you change the design, change them in the spec too. Firefox and WebKit run locally only: `PW_BROWSERS=firefox,webkit pnpm exec playwright test browser/smoke.spec.ts`.

## The real smoke

```
pnpm build
pnpm smoke:real --spend
```

It runs the built server with the real `claude` (haiku): it hires an agent, passes messages and a go/no-go poll, then stops everything. **It spends subscription tokens.** It refuses to run without `--spend` and is not part of CI. It needs a signed-in `claude` and a folder Claude Code already trusts (`--dir`). Run it before a release and after changing the launcher, hooks, terminal rules or message delivery.

## Dependencies

Add no dependency without a reason. pnpm runs no dependency build script, and the install fails when a package has one that `allowBuilds` in `pnpm-workspace.yaml` does not name (`true` runs it, `false` does not).

Renovate (`renovate.json`) opens updates on Monday mornings, once a release is at least a day old. Security fixes do not wait. Updates to `@lydell/node-pty`, `@modelcontextprotocol/sdk` and `ws` get the `needs-real-smoke` label: run the real smoke before you merge them. So do `cc-safety-net` and `pi-code`, which wait a week because they release often and run inside every pi agent; the release step above takes the newest anyway. Renovate opens no update for `pi-claude-code` (a branch, not a version), but its monthly lock file refresh can move it: read that diff too, `https://github.com/earendil-works/pi-claude-code/compare/<old>...<new>` with the commits of `pnpm-lock.yaml`. The passkey library (`@simplewebauthn/*`) waits two weeks and is never merged without a person reading its release notes. When you add a version that is less than a day old, pnpm writes that exact version to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`: commit it with the lock file, because `pnpm install --frozen-lockfile` refuses a young release that is not listed. Never list a whole package. Remove the lines once the release is a day old.

## Saved state

Every JSON file under the home holds a `version`. To change a format, add a step to its entry in `src/server/migrate.ts`, update the store, and add a fixture and a test in `test/migrate.test.ts`.

## Secrets

Never put a token, webhook secret or credential in a test, fixture, log line, commit or document. Tests never call an outside service: mock `fetch` or start a local server.

## Commits and pull requests

- The squash commit takes the pull request title. Write it as what changed, in plain words. Conventional prefixes are optional (`docs:` is common).
- When an AI agent helped, end the commit message with a `Co-authored-by:` line for it (for example `Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>`). Agents working in a gonogo room add a second line for their position: `Co-authored-by: guido (gonogo) <guido@gonogo.invalid>`.
- Pull requests written with gonogo end their body with:

  ```
  🤖 Generated with [gonogo](https://gonogo.ulm0.com/)
  ```

- Never put a link to a chat or agent session in a commit or a pull request.
