# Troubleshooting

## The page

### The setup link does not work any more

It works once, for one hour. If you already made a login with it, open `http://127.0.0.1:7777/` and log in. If not, the token gonogo takes now is in `setup-token` in its home folder (`~/.gonogo`, in Docker `/state/gonogo`): open `/setup` on the computer gonogo runs on, or from your own network, and paste it.

### I lost the panels of the room

The room shows the Simple view. Press **Show the full room** at the bottom of it, or open **Settings**, **Room**, **Room view**. It changes for every browser of this room. Nothing was switched off.

### Simple does not show

A room with its own arrangement always shows that. Open **Edit room** and reset it to the default layout first.

### The page says "Offline"

It lost its connection to gonogo, so what it shows can be old. It connects again by itself. If it does not, check that gonogo is still running.

## Agents

### An agent is "needs you"

The reason is on the agent. Answer it in the agent's terminal: `startup dialog: answer it in the terminal` is usually Claude Code's once-per-folder trust question; permission requests are answered there too.

### An agent is "needs you" with "Claude Code isn't signed in"

Its terminal shows "Not logged in · Run /login". Open the agent's terminal and run `/login` there, or give the container the credential (`CLAUDE_CODE_OAUTH_TOKEN`, see the Docker guide). Until then the agent is not counted as ready and its messages wait (`waiting: <name> isn't signed in`). A first start of Claude Code on a computer shows its own setup (theme, login) first: the reason says "first run of Claude Code: finish its setup in the terminal".

### An agent stays "starting"

Open its terminal; an unrecognised dialog shows there.

### An answer is not in the room, only in the terminal

gonogo shows what the engine reports at the end of a turn. opencode and a custom command report no text, so their terminal is shown in its place. For the other engines the card says what happened, for example that the agent ended its turn without a text.

### An agent was stopped by Auto-stop

Auto-stop stops an agent that makes the same call five times in a row, fails again and again, sends one agent message after message, or is over its budget. The reason is on the agent. Read its terminal, then press **RESUME** ([Auto-stop](../features/redline.md)).

## Messages that wait {#mail-that-waits}

### `held: text in <name>'s input`

The input box holds text you typed. Submit it, or clear it with Ctrl-C (or Esc twice); the message goes in within about two seconds.

### `held: no hook has reached gonogo from <name>; is its folder trusted?`

Claude Code holds hooks back in an untrusted folder. Outside seed mode, answer the trust dialog in the terminal; in seed mode, restart the agent. Otherwise something blocks the hook URL.

### `held: pointer not confirmed within 2 s`

Claude Code did not report the typed pointer as submitted, and gonogo does not retry. Press Enter in that terminal to send it, or Ctrl-C to clear it.

### `not read: <name> did not read it after two pointers`

The agent never called `read_messages`. Ask it to in its terminal.

## Names and saved state

### A rename says the name is taken by a notes folder

The folder is left over from a removed agent: `agents/<name>/` is still in the home ([State on disk](./configuration.md#state-on-disk)). Pick another name, or delete the folder if you do not need its `memory.md`. Hiring under that name works and reuses the old notes.

### `<file> was saved by a newer gonogo (format version N; ...)`

Start the newer gonogo, move the file away, or restore its `.bak-v<n>` copy ([Versions of the saved state](./configuration.md#versions-of-the-saved-state)).

### `another gonogo is using <dir>`

Stop the other one, or delete `server.lock` in that directory if none is running.
