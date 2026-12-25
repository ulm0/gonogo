# Threads: messages as conversations

<PartyLineMock class="doc-mock" />

**Threads** (called Party Line before 0.29) is a key in **All messages**, the second tab of [Messages](./comms.md). With it on, the same messages show as conversations. It is also a line of [Jump to](./patch-panel.md) (Cmd+K or Ctrl+K). Design and limits: [`docs/party-line-spec.md`](https://github.com/ulm0/gonogo/blob/main/docs/party-line-spec.md).

## What is a thread

Messages carry no thread id. Two things group them:

- **A reply chain.** A message whose `inReplyTo` is a message on the page joins that message's thread when you send it or the sender is one of that message's two ends. An agent naming a message of a conversation it is not in is not added. Agents set `in_reply_to` in `send_message`; your answers from All messages, the [Inbox](./downlink.md) and Threads set it, as do replies in Slack or Telegram to a message that [gonogo sent there](./relay.md).
- **Same two parties and same subject** (either order). A leading `Re:` or `Fwd:` (any number, any case), case and spacing do not count. No subject: all subjectless messages between the two are one thread, titled by the first line of the first. Your briefs to FLIGHT (subject `Brief`) are one thread; a [schedule](./launch-window.md) or a [webhook](./uplink.md) is one thread per agent it sends to.

Threads are never merged; the right subject with other parties starts its own.

## The page

- One row per thread, newest message first: time, parties (call signs, YOU for you), title, count, and a chip when the newest is TO YOU, HELD or UNDELIVERED.
- The filters and the **Agent** list of All messages stay as they are. A thread is shown whole when any message of it fits them.
- A row opens in place: messages oldest first with route, time, text (`...(cut)` after 2000 characters), a bar on yours, chip and reason.
- The reply box sends as you via `POST /api/messages` to the agent that spoke last (if only you spoke, the one you wrote to last), subject `Re: <subject>`, in reply to the newest message. **Send to** picks another agent when there are two or more.
- A thread only with another server has no box (you cannot write to `name@station`).
- The newest 100 threads are drawn.

## Limits

Built in the page from the newest 200 messages (bodies cut to 2000 characters); after a restart the newest 100 from `messages.jsonl`. A thread whose first messages are gone starts at the oldest left. No option, file or route.
