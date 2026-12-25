/**
 * What the Director asked an agent and what it answered, so that nobody has to read a terminal for it. Two sources: its messages to him
 * and the text of its last turn (GET /api/agents/<name>/said). An agent's words are untrusted: they show as plain text, never as markup.
 * Also here, for the line under the Brief box (Brief.tsx): what the folder holds once a turn ended, and the key that opens it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { AgentView, LastSaid } from '../shared/protocol.js';
import { answerThread, changesText, panelState, waitText, workOf } from './answer.js';
import type { Answer, Work } from './answer.js';
import * as api from './api.js';
import { whenText } from './inbox.js';
import { legendOf } from './loop.js';
import { openHangar, openRecorder, useFeature, useStore } from './store.js';
import { copyText } from './uplink.js';
import './loop.css';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import { Message, MessageContent, MessageStack } from '@/ui/nexus/message.js';

export interface AnswerPanelProps {
  agent: AgentView;
  /** The heading; without it, what the room calls the agent (FLIGHT). Not drawn when compact. */
  heading?: string;
  /** Inside a fold that has its own title ("Last answer"): only the conversation, with no heading, state or line of files. */
  compact?: boolean;
  /** Draws the key that shows or hides the terminal. */
  onOpenTerminal?: () => void;
  /** Whether the terminal shows now: the key then says "Hide terminal". */
  terminalOpen?: boolean;
}

/** The text of the agent's last turn, read again when a turn ends. The one of another agent or of an earlier process is never shown. */
function useSaid(agent: AgentView): { said: LastSaid | null; failed: string | null; loading: boolean } {
  const { name } = agent;
  const at = agent.answeredAt ?? null;
  const [held, setHeld] = useState<{ name: string; at: number | null; said: LastSaid | null; failed: string | null }>({ name, at: null, said: null, failed: null });
  useEffect(() => {
    if (at === null) return setHeld({ name, at, said: null, failed: null });
    let live = true;
    api.lastSaid(name).then(
      (said) => live && setHeld({ name, at, said, failed: null }),
      (e: unknown) => live && setHeld({ name, at, said: null, failed: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [name, at]);
  const mine = held.name === name;
  return { said: mine ? held.said : null, failed: mine ? held.failed : null, loading: at !== null && !(mine && held.at === at) };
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

/** The key over each answer: low for a mouse, so that two short answers stay together; 44 px for a finger as every key. */
const SMALL = 'pointer-fine:min-h-7 data-[kind=plain]:pointer-fine:px-2.5';

/** One answer, whole or with a key that reads the rest; it can be copied once it is whole. */
function AnswerText({ answer, shown, now }: { answer: Answer; shown: string; now: number }): ReactElement {
  const [full, setFull] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const cut = answer.truncated && answer.id !== 'said' && full === null;
  const text = full ?? answer.text;
  const readAll = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      setFull((await api.message(answer.id)).body);
      setNote(null);
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : String(e), failed: true });
    } finally {
      setBusy(false);
    }
  };
  const copy = async (): Promise<void> => {
    const ok = await copyText(text);
    setNote({ text: ok ? 'Copied.' : 'The browser would not copy it: select the text and copy it by hand.', failed: !ok });
  };
  return (
    <Message from="assistant" className="max-w-full" aria-label={`${shown}, ${whenText(answer.at, now)}`}>
      <MessageStack className="gap-1">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-mono text-[11.5px]">{whenText(answer.at, now)}</span>
          {cut ? (
            <Button type="button" data-kind="plain" className={SMALL} aria-disabled={busy || undefined} onClick={() => void readAll()}>
              Read all
            </Button>
          ) : (
            <Button type="button" data-kind="plain" className={SMALL} onClick={() => void copy()}>
              Copy
            </Button>
          )}
          <span role="status" className={note?.failed === true ? 'text-destructive-foreground' : undefined}>
            {note?.text}
          </span>
        </p>
        <MessageContent className="mb-0 px-0 leading-[1.55] text-foreground">
          {/* plain text: an agent's words never become links or markup here */}
          <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
            {text}
            {cut ? ' …' : ''}
          </span>
        </MessageContent>
        {answer.truncated && answer.id === 'said' && <p className="hint">This is the start of a long answer. The terminal has all of it.</p>}
      </MessageStack>
    </Message>
  );
}

/** What you asked an agent and what it answered, as plain text. */
export function AnswerPanel({ agent, heading, compact = false, onOpenTerminal, terminalOpen = false }: AnswerPanelProps): ReactElement {
  const activity = useStore((s) => s.activity);
  const agents = useStore((s) => s.agents);
  const { said, failed, loading } = useSaid(agent);
  const shown = legendOf(agent.name, agents);
  const { brief, answers } = answerThread(activity, agent, said);
  const state = panelState(brief, agent);
  const done = state.text === 'finished';
  const work = useWork(agent.name, brief?.at ?? null, done && !compact ? (agent.answeredAt ?? null) : null);
  // while the text is on its way an empty panel does not say that there is none
  const wait = loading && done && answers.length === 0 ? null : waitText(brief, answers.length, agent, shown);
  const now = Date.now();

  // a new answer is brought into view at its first line, not at its last
  const box = useRef<HTMLDivElement | null>(null);
  const newest = answers.at(-1);
  const newestKey = newest === undefined ? null : `${newest.id} ${newest.at}`;
  useLayoutEffect(() => {
    const last = box.current?.querySelector<HTMLElement>('[data-answer]:last-of-type');
    if (box.current && last) box.current.scrollTop = last.offsetTop - box.current.offsetTop;
  }, [newestKey]);

  return (
    <section data-slot="answer" aria-label={`What ${shown} answered`} className="flex min-w-0 flex-col gap-2">
      {!compact && (
        <header className="flex items-center gap-2">
          <h2 className="legend min-w-0 truncate">{heading ?? shown}</h2>
          <Badge data-tone={state.tone}>{state.text}</Badge>
        </header>
      )}
      {(brief !== null || answers.length > 0) && (
        <div ref={box} tabIndex={0} role="group" aria-label={`Conversation with ${shown}`} className="answer-scroll flex max-h-[40vh] min-w-0 flex-col gap-3 overflow-y-auto">
          {brief !== null && (
            <Message from="user" aria-label={`You, ${whenText(brief.at, now)}`}>
              <MessageStack>
                <MessageContent className="border border-border bg-secondary text-foreground">
                  {/* your own words, for the thread: All messages has them whole */}
                  <span className="line-clamp-3 [overflow-wrap:anywhere] whitespace-pre-wrap">{brief.body}</span>
                </MessageContent>
              </MessageStack>
            </Message>
          )}
          {answers.map((answer) => (
            <div key={`${answer.id} ${answer.at}`} data-answer="">
              <AnswerText answer={answer} shown={shown} now={now} />
            </div>
          ))}
        </div>
      )}
      {failed !== null ? <p className="error">{failed}</p> : wait !== null && <p className="hint">{wait}</p>}
      {!compact && (done || onOpenTerminal !== undefined) && (
        <div className="flex flex-wrap items-center gap-2">
          {done && work != null && (
            <span className="me-1 text-[13px]" title="Counted against the last commit">
              {changesText(work)}
            </span>
          )}
          {done && <WorkKey name={agent.name} work={work} />}
          {onOpenTerminal !== undefined && (
            <Button type="button" data-kind="plain" aria-expanded={terminalOpen} onClick={onOpenTerminal}>
              {terminalOpen ? 'Hide terminal' : 'Open terminal'}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
