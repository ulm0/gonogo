/**
 * What the Director asked an agent and what it answered, so that nobody has to read a terminal for it. Two sources: its messages to him
 * and the text of its turns (GET /api/agents/<name>/said). An agent's words are untrusted: markdown.ts reads them, and they never become HTML.
 * Also here, for the line under the Brief box (Brief.tsx): what the folder holds once a turn ended, and the key that opens it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { ActivityItem, AgentView, SaidAnswers } from '../shared/protocol.js';
import { askedText, changesText, conversation, lastPart, panelState, waitText, workOf } from './answer.js';
import type { Answer, AnswerThread, Work } from './answer.js';
import * as api from './api.js';
import { whenText } from './inbox.js';
import { legendOf } from './loop.js';
import { cutText } from './markdown.js';
import { MarkdownText } from './MarkdownText.js';
import { openHangar, openRecorder, useFeature, useStore } from './store.js';
import { copyText } from './uplink.js';
import { useRun } from './WallView.js';
import './loop.css';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import { Message, MessageContent, MessageStack } from '@/ui/nexus/message.js';

export interface AnswerPanelProps {
  agent: AgentView;
  /** The heading; without it, what the room calls the agent (FLIGHT). Not drawn when compact. */
  heading?: string;
  /** Inside a fold that has its own title ("Last answer"), over a terminal: only the conversation, in a box of its own height, with no heading, state or line of files. */
  compact?: boolean;
  /** Draws the key that shows or hides the terminal. */
  onOpenTerminal?: () => void;
  /** Whether the terminal shows now: the key then says "Hide terminal". */
  terminalOpen?: boolean;
}

const NOTHING: SaidAnswers = { said: null, earlier: [] };

/** What the agent said when its turns ended, read again when a turn ends and when the page is connected again. The words of another agent are never shown. */
export function useSaid(agent: AgentView): SaidAnswers & { failed: string | null; loading: boolean } {
  const { name } = agent;
  const at = agent.answeredAt ?? null;
  const online = useStore((s) => s.connection === 'open');
  const [held, setHeld] = useState<{ name: string; at: number | null; saids: SaidAnswers; failed: string | null }>({ name, at: null, saids: NOTHING, failed: null });
  useEffect(() => {
    if (at === null) return setHeld({ name, at, saids: NOTHING, failed: null });
    if (!online) return;
    let live = true;
    api.lastSaid(name).then(
      (saids) => live && setHeld({ name, at, saids, failed: null }),
      (e: unknown) => live && setHeld((was) => ({ name, at, saids: was.name === name ? was.saids : NOTHING, failed: e instanceof Error ? e.message : String(e) })),
    );
    return () => {
      live = false;
    };
  }, [name, at, online]);
  const mine = held.name === name;
  return { ...(mine ? held.saids : NOTHING), failed: mine ? held.failed : null, loading: at !== null && !(mine && held.at === at) };
}

/**
 * What the agent's folder holds once a turn ended at `endedAt` (null: none has yet), with the commits since `since`. undefined until it is
 * known; null when it is not a repository, git could not be read, or the Git view is off. The last answer stays until the next turn's.
 */
export function useWork(name: string, since: number | null, endedAt: number | null): Work | null | undefined {
  const git = useFeature('recorder');
  const key = `${name} ${since}`;
  const [held, setHeld] = useState<{ key: string; work: Work | null } | null>(null);
  useEffect(() => {
    if (endedAt === null || !git) return;
    let live = true;
    Promise.all([api.gitStatus(name), api.gitLog(name).catch(() => [])]).then(
      ([status, log]) => live && setHeld({ key, work: workOf(status, log, since) }),
      () => live && setHeld({ key, work: null }),
    );
    return () => {
      live = false;
    };
  }, [name, since, endedAt, git, key]);
  if (!git) return null;
  return held?.key === key ? held.work : undefined;
}

/** See changes when there are some, else the folder's files; nothing while it is not known, or when both views are off. */
export function WorkKey({ name, work, onLeave }: { name: string; work: Work | null | undefined; onLeave?: () => void }): ReactElement | null {
  const files = useFeature('hangar');
  if (work === undefined) return null;
  const changed = work !== null && work.files + work.commits > 0;
  if (!changed && !files) return null;
  return (
    <Button
      type="button"
      data-kind="plain"
      onClick={() => {
        onLeave?.();
        (changed ? openRecorder : openHangar)(name);
      }}
    >
      {changed ? 'See changes' : 'Open files'}
    </Button>
  );
}

/** The keys under a text: low for a mouse, so that two short answers stay together; 44 px for a finger as every key. */
const SMALL = 'pointer-fine:min-h-7 data-[kind=plain]:pointer-fine:px-2.5';

/** A text that starts short, with what its key does: the rest is here, or the server has it (a message over the size of the live list). */
function useWhole({ id, text, truncated }: { id: string; text: string; truncated: boolean }, lines: number, chars: number, read = (body: string): string => body): { whole: string | null; shown: string; long: boolean; open: boolean; busy: boolean; error: string | null; toggle(): void } {
  const [body, setBody] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useRun();
  const missing = truncated && id !== 'said' && body === null;
  const all = read(body ?? text);
  const start = cutText(all, lines, chars);
  const toggle = (): void => {
    if (!missing) return setOpen(!open);
    run(async () => {
      setBody((await api.message(id)).body);
      setOpen(true);
    });
  };
  return { whole: missing ? null : all, shown: open ? all : (start ?? all), long: missing || start !== null, open, busy, error, toggle };
}

/** Your own words: the start of a long text, the rest behind a key. */
function Asked({ brief, now }: { brief: ActivityItem; now: number }): ReactElement {
  const text = useWhole({ id: brief.id, text: brief.body, truncated: brief.truncated }, 4, 240, (body) => askedText(brief.subject, body));
  return (
    <Message from="user" aria-label={`You, ${whenText(brief.at, now)}`}>
      <MessageStack className="gap-1">
        <MessageContent className="border border-border bg-secondary leading-[1.55] text-foreground">
          <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
            {text.shown}
            {text.long && !text.open ? ' …' : ''}
          </span>
        </MessageContent>
        {text.long && (
          <Button type="button" data-kind="plain" className={SMALL} aria-expanded={text.open} aria-label={text.open ? 'Show less of your message' : 'Show all of your message'} aria-disabled={text.busy || undefined} onClick={text.toggle}>
            {text.open ? 'Show less' : 'Show all'}
          </Button>
        )}
        {text.error !== null && <p className="error">{text.error}</p>}
      </MessageStack>
    </Message>
  );
}

/** One answer. A very long one shows its start, cut at a whole line, and the rest behind a key. */
function AnswerText({ answer, shown, now }: { answer: Answer; shown: string; now: number }): ReactElement {
  const text = useWhole(answer, 30, 2000);
  const { whole } = text;
  const [copied, setCopied] = useState<boolean | null>(null);
  const failed = text.error ?? (copied === false ? 'The browser would not copy it: select the text and copy it by hand.' : null);
  return (
    <Message from="assistant" className="max-w-full" aria-label={`${shown}, ${whenText(answer.at, now)}`}>
      <MessageStack className="gap-1">
        <p className="font-mono text-[12px] text-muted-foreground">{whenText(answer.at, now)}</p>
        <MessageContent className="mb-0 px-0 leading-[1.55] text-foreground">
          <MarkdownText text={text.shown} />
        </MessageContent>
        {answer.truncated && answer.id === 'said' && (text.open || !text.long) && <p className="hint">This is the start of a longer answer. The rest may still be in the terminal.</p>}
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {text.long && (
            <Button type="button" data-kind="plain" className={SMALL} aria-expanded={text.open} aria-disabled={text.busy || undefined} onClick={text.toggle}>
              {text.open ? 'Show less' : 'Show all'}
            </Button>
          )}
          {whole !== null && (
            <Button type="button" data-kind="plain" className={SMALL} onClick={() => void copyText(whole).then(setCopied)}>
              Copy answer
            </Button>
          )}
          <span role="status" className={failed !== null ? 'text-destructive-foreground' : undefined}>
            {failed ?? (copied === true ? 'Copied.' : '')}
          </span>
        </div>
      </MessageStack>
    </Message>
  );
}

function Pair({ thread, shown, now }: { thread: AnswerThread; shown: string; now: number }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {thread.brief !== null && <Asked key={thread.brief.id} brief={thread.brief} now={now} />}
      {thread.answers.map((answer) => (
        <div key={`${answer.id} ${answer.at}`} data-answer="">
          <AnswerText answer={answer} shown={shown} now={now} />
        </div>
      ))}
    </div>
  );
}

/** What you asked an agent last and what it answered, and behind a key everything before that. */
export function AnswerPanel({ agent, heading, compact = false, onOpenTerminal, terminalOpen = false }: AnswerPanelProps): ReactElement {
  const activity = useStore((s) => s.activity);
  const agents = useStore((s) => s.agents);
  const { said, earlier, failed, loading } = useSaid(agent);
  const [all, setAll] = useState(false);
  const shown = legendOf(agent.name, agents);
  const [newest = { brief: null, answers: [] }, ...older] = conversation(activity, agent, said === null ? earlier : [said, ...earlier]);
  const last = lastPart(newest);
  const { brief, answers } = last;
  const more = older.length > 0 || answers.length < newest.answers.length;
  const state = panelState(brief, agent);
  const done = state.text === 'finished';
  const work = useWork(agent.name, brief?.at ?? null, done && !compact ? (agent.answeredAt ?? null) : null);
  // while the text is on its way an empty panel does not say that there is none
  const wait = loading && done && answers.length === 0 ? null : waitText(brief, answers.length, agent, shown);
  const now = Date.now();

  // in the fold's box a new answer is brought into view at its first line, not at its last
  const box = useRef<HTMLElement | null>(null);
  const top = answers.at(-1);
  const topKey = top === undefined ? null : `${top.id} ${top.at}`;
  useLayoutEffect(() => {
    if (!compact || box.current === null) return;
    const answer = [...box.current.querySelectorAll<HTMLElement>('[data-newest] [data-answer]')].at(-1);
    if (answer !== undefined) box.current.scrollTop = answer.offsetTop - box.current.offsetTop;
  }, [compact, topKey]);

  return (
    <section
      ref={box}
      data-slot="answer"
      aria-label={`What ${shown} answered`}
      tabIndex={compact ? 0 : undefined}
      className={compact ? 'answer-scroll flex max-h-[40vh] min-w-0 flex-col gap-2 overflow-y-auto' : 'flex min-w-0 flex-col gap-2'}
    >
      {!compact && (
        <header className="flex items-center gap-2">
          <h2 className="legend min-w-0 truncate">{heading ?? shown}</h2>
          <Badge data-tone={state.tone}>{state.text}</Badge>
        </header>
      )}
      {(brief !== null || answers.length > 0) && (
        <div data-newest="">
          <Pair thread={all ? newest : last} shown={shown} now={now} />
        </div>
      )}
      {failed !== null ? <p className="error">{failed}</p> : wait !== null && <p className="hint">{wait}</p>}
      {(more || (!compact && (done || onOpenTerminal !== undefined))) && (
        <div className="flex flex-wrap items-center gap-2">
          {!compact && done && work != null && (
            <span className="me-1 text-[13px]" title="Counted against the last commit">
              {changesText(work)}
            </span>
          )}
          {!compact && done && <WorkKey name={agent.name} work={work} />}
          {onOpenTerminal !== undefined && !compact && (
            <Button type="button" data-kind="plain" data-terminal-key="" aria-expanded={terminalOpen} onClick={onOpenTerminal}>
              {terminalOpen ? 'Hide terminal' : 'Open terminal'}
            </Button>
          )}
          {more && (
            <Button type="button" data-kind="plain" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Hide earlier' : 'Show earlier'}
            </Button>
          )}
        </div>
      )}
      {all && older.length > 0 && (
        <ol aria-label={`Earlier with ${shown}, newest first`} className="m-0 flex list-none flex-col p-0">
          {older.map((thread) => (
            <li key={thread.brief?.id ?? 'before'} className="border-t border-border py-4 last:pb-0">
              <Pair thread={thread} shown={shown} now={now} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
