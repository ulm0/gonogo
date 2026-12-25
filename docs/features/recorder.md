# Git: the changes and commits of an agent

<RecorderMock class="doc-mock" />

**Git** (called Recorder before 0.29) shows the changes, the diff and the last 50 commits of an agent, and commits with your message. It works on the folder of the agent, or on its worktree when it runs in a [sandbox](./clean-room.md). Git does not run inside the container of a sandbox, so this is how you commit its branch without a terminal. Open it with **Open git** in the panel of the agent, or with the key **Git** in [Files](./hangar.md). Under the diff: [Review](./review.md). Design and limits: [`docs/recorder-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/recorder-spec.md).

- **Changes**: branch and one row per file in words (`staged: modified`, `not staged: deleted`, `staged: renamed from a.txt`, `untracked`, `conflict`). At most 1000 files; an untracked folder is one row. A row shows that file's diff.
- **Diff**: read-only. **Not staged** (tree vs index), **Staged** (index vs last commit), **All changes** or one file. At most 256 KiB, then marked cut. A new file has no diff until staged.
- **Log**: last 50 commits (short hash, subject, author, time).
- **Commit**: message (1 to 10000 characters), then **All changes** (`git add -A`, commit) or **Only what is staged** (stage with git yourself).
- **Author**: from your git config (`user.name`, `user.email`). With none the commit is refused; gonogo never invents one.
- **No hooks run**, for any call (the agent can write them): your `pre-commit` does not run here.
- **Not here**: push, pull, checkout, reset, amend, branches, signing options.

It works on the **top** of a repository only: for an agent in a subfolder, or in a repository that holds gonogo's own folder, the page says why instead.

**A folder that is not in git yet**: the page says what git would give you and has the key **Ask FLIGHT to set up git**. The key opens the Brief FLIGHT box with the request in it; you read it and send it.

## API

Browser token; `<name>` is an agent.

| Route | Answer |
|---|---|
| `GET /api/agents/<name>/git` | `{ "repo": true, "branch", "files": [{ "path", "index", "tree", "from"? }], "more", "author": { "name", "email" } \| null }` or `{ "repo": false, "reason" }`; `index`, `tree` are the two letters of `git status --porcelain` |
| `GET .../git/diff?path=&staged=1` | `{ "diff", "truncated" }` |
| `GET .../git/log` | up to 50 `{ "hash", "author", "at", "subject" }` |
| `POST .../git/commit` | `{ "message", "scope": "all" \| "staged" }` -> `{ "commit": { "hash", "author", "at", "subject" } }`; 409 for no author, nothing to commit, nothing staged, or a git refusal (its first line) |

git runs with an argument list, no shell, no prompt, hooks off, 15 s read and 30 s write, environment limited to `PATH`, `HOME`, `USER`, `LOGNAME`, `XDG_CONFIG_HOME`, `TMPDIR`.
