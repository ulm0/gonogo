import { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import type { FormEvent, KeyboardEvent, ReactElement } from 'react';
import { MISSION_NAME_MAX_CHARS, providerInfo } from '../shared/protocol.js';
import { longTextKind, longTextNote } from '../shared/longtext.js';
import type { AgentView } from '../shared/protocol.js';
import { briefState, finishedText } from './answer.js';
import { useWork, WorkKey } from './AnswerPanel.js';
import * as api from './api.js';
import { BASE } from './base.js';
import { recipients } from './launch.js';
import { legendOf } from './loop.js';
import { draftFromBrief } from './missionsModel.js';
import { showCard } from './simple.js';
import { openNewMission, selectAgent, useStore } from './store.js';
import { briefLiveText, briefSentText } from './wording.js';
import './loop.css';
import { Textarea } from '@/ui/textarea.js';
import { Button } from '@/ui/button.js';
import { NativeSelect } from '@/ui/native-select.js';

/** Enter sends, Shift+Enter makes a newline; Enter that confirms an input-method composition is not a send. Every box that sends on Enter asks this. */
export const enterSends = (event: Pick<KeyboardEvent<HTMLTextAreaElement>, 'key' | 'shiftKey' | 'nativeEvent'>): boolean => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;

/** The phone layout hides the label, so its placeholder has to say whom the box is for. */
const PHONE = '(max-width: 699px)';
const onPhone = (): boolean => typeof matchMedia === 'function' && matchMedia(PHONE).matches;
function subscribePhone(notify: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const query = matchMedia(PHONE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

/** Each brief box keeps its own text: the room's, the one of Messages and the dialog's. */
export type BriefSlot = 'room' | 'comms' | 'dialog';

const draftKey = (slot: BriefSlot): string => `gonogo.brief-draft:${BASE}:${slot}`;

export const BRIEF_SHOW = 'gonogo:brief-show';
/** Asks for the box that writes to FLIGHT, from anywhere: the room's when it is on the page, else the dialog. With `change`, always the dialog, its text changed so for the person to read and send. */
export const showBrief = (change: ((draft: string) => string) | null = null): void => void window.dispatchEvent(new CustomEvent(BRIEF_SHOW, { detail: change }));

/** A text not sent yet, kept in this browser tab until it is sent, so that a reload or a look at another view does not lose it. */
export function useBriefDraft(slot: BriefSlot): [string, (text: string) => void] {
  const key = draftKey(slot);
  const [text, setText] = useState(() => {
    try {
      return sessionStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  });
  return [
    text,
    (next) => {
      setText(next);
      try {
        if (next === '') sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, next);
      } catch {
        // storage is blocked, or the text is too long for it: not kept; an older, shorter text must not come back in its place
        try {
          sessionStorage.removeItem(key);
        } catch {
          // blocked
        }
      }
    },
  ];
}

/** A brief the server took: the line under the box follows its message until the next send. */
interface Sent {
  id: string;
  /** The agent's name. */
  to: string;
  shown: string;
  note: string | null;
  file: boolean;
}

/** The line about a brief that was sent, from the live message and agent, and the key to what was made once the turn ended. */
function useSent(sent: Sent | null): { text: string; tone: 'ok' | 'danger'; done: boolean; work: ReturnType<typeof useWork> } | null {
  const item = useStore((s) => (sent === null ? undefined : s.activity.find((i) => i.id === sent.id)));
  const agent = useStore((s) => (sent !== null && Object.hasOwn(s.agents, sent.to) ? s.agents[sent.to] : undefined));
  // the job goes on after FLIGHT's turn when others have a part of it
  const others = useStore((s) => (agent?.boss === true ? Object.values(s.agents).filter((a) => a.name !== agent.name && a.state === 'working').length : 0));
  const state = item !== undefined && agent !== undefined ? briefState(item, agent) : 'waiting';
  // once it finished it stays finished: what the agent does later is not this brief
  const [doneId, setDoneId] = useState<string | null>(null);
  const finished = state === 'finished';
  useEffect(() => {
    if (finished && sent !== null) setDoneId(sent.id);
  }, [finished, sent]);
  const work = useWork(sent?.to ?? '', item?.at ?? null, finished ? (agent?.answeredAt ?? null) : null);
  if (sent === null) return null;
  const done = finished || doneId === sent.id;
  let text = briefSentText(sent.note, sent.to, sent.shown);
  if (done) text = finishedText(sent.shown, work ?? null, others);
  else if (state === 'stopped_short') text = `Sent. ${sent.shown} stopped without an answer. Look in its terminal.`;
  else if (item !== undefined && agent !== undefined) text = briefLiveText(item, agent, sent.shown);
  const lost = item?.status === 'undelivered';
  if (sent.file && !lost) text += ` The whole text was saved as a file; ${sent.shown} got its path and the first lines.`;
  return { text, tone: lost ? 'danger' : 'ok', done, work };
}

/**
 * The box that briefs FLIGHT, or another agent that can read messages. Its field has the class `brief-input`, so a screen can send the
 * keyboard there. `onLeave` runs before a key of the box changes the page (the Brief dialog closes then). `draft` keeps the text outside
 * the box, so the dialog's survives Esc; without it the box keeps the text of its `slot`. `label`: a question in place of "Brief FLIGHT", shown large over the
 * box, on a phone too; the box is the first thing of its page then (Simple), and writes to the agent whose card is under it: picking another one here shows that card.
 */
export function Brief({ boss, onLeave, draft, slot = 'room', label }: { boss: AgentView | null; onLeave?: () => void; draft?: [string, (text: string) => void]; slot?: BriefSlot; label?: string }): ReactElement {
  const id = useId();
  // a room that never made a mission is not offered one while typing: the first comes from the Missions view
  const useMission = useStore((s) => s.missions.length > 0 && !s.features.includes('missions'));
  const phone = useSyncExternalStore(subscribePhone, onPhone, () => false);
  const own = useBriefDraft(slot);
  const [text, setText] = draft ?? own;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ text: string; unreached: boolean } | null>(null);
  const online = useStore((s) => s.connection === 'open');
  // "Could not reach the server" is true only until the page is connected again
  useEffect(() => {
    if (online) setFailed((was) => (was?.unreached === true ? null : was));
  }, [online]);
  const [sent, setSent] = useState<Sent | null>(null);
  const live = useSent(sent);

  const agents = useStore((s) => s.agents);
  const order = useStore((s) => s.order);
  const asks = label !== undefined;
  // Simple has one current agent: the box, the list and the card name the same one, also when it cannot read messages
  const current = useStore((s) => (!asks || s.selected === null || s.selected === boss?.name || !Object.hasOwn(s.agents, s.selected) ? null : s.selected));
  const list = useMemo(() => recipients(order.flatMap((name) => (Object.hasOwn(agents, name) ? [agents[name]] : [])), agents, current), [order, agents, current]);
  const [chosen, setChosen] = useState('boss');
  // an agent that left the room, or whose engine cannot read messages any more, is not written to: FLIGHT is
  const to = asks ? (current ?? 'boss') : list.some((r) => r.value === chosen) ? chosen : 'boss';
  const pick = (value: string): void => {
    if (!asks) return setChosen(value);
    const name = value === 'boss' ? boss?.name : value;
    if (name !== undefined) selectAgent(name);
  };
  const target = to === 'boss' ? boss : agents[to];
  const shown = to === 'boss' ? 'FLIGHT' : legendOf(to, agents);

  const stopped = target !== null && target.state === 'stopped';
  const deaf = target !== null && !target.boss && !providerInfo(target.provider).mcp;
  const body = text.trim();
  // a text over a message's size goes as a file (shared/longtext.ts); one over the most a file takes is refused here, before anything is sent
  const kind = longTextKind(body.length);
  const long = longTextNote(body.length, shown);
  const blocked = target === null || stopped || deaf || busy || kind === 'too_long';

  async function send(): Promise<void> {
    if (blocked || body === '') return;
    setBusy(true);
    setFailed(null);
    setSent(null);
    try {
      const answer = await api.sendMessage({ to, subject: 'Brief', body });
      if (!answer.ok || answer.status === 'undelivered') {
        setFailed({ text: answer.note ?? 'The message could not be delivered.', unreached: false });
      } else {
        setText('');
        if (asks) showCard();
        // the next brief goes to FLIGHT again, not to an agent picked once; in Simple the current agent stays
        setChosen('boss');
        setSent({ id: answer.id, to: target.name, shown, note: answer.note, file: kind === 'file' });
      }
    } catch (e) {
      setFailed({ text: e instanceof Error ? e.message : String(e), unreached: (e as api.ApiFailure).status === undefined });
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void send();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (enterSends(event)) {
      event.preventDefault();
      void send();
    }
  };

  const off = target === null ? 'This room has no FLIGHT to brief.' : stopped ? `${shown} is stopped. Start it to brief.` : deaf ? `${shown} cannot read messages. Pick another agent.` : null;
  const result = failed !== null ? { text: failed.text, tone: 'danger' as const } : live;
  // a brief that went to another agent keeps its line while FLIGHT cannot be briefed
  const shows = off === null || (sent !== null && sent.to !== target?.name);
  const note = shows ? result : { text: off, tone: 'ok' as const };
  const ended = shows && failed === null && sent !== null && live?.done === true;
  return (
    <form className="brief" data-asks={asks || undefined} data-flight={to === 'boss' || undefined} onSubmit={onSubmit}>
      {/* beside the list of agents, "Send to" is the word: the name of the box is then for a screen reader */}
      <label className={!asks && list.length > 1 ? 'sr-only' : 'brief-label'} htmlFor={`${id}-text`}>
        {label ?? `Brief ${shown}`}
      </label>
      {list.length > 1 && (
        <span className="brief-whom">
          <label htmlFor={`${id}-to`}>Send to</label>
          <NativeSelect id={`${id}-to`} className="brief-to" value={to} onChange={(event) => pick(event.target.value)}>
            {list.map((r) => {
              const agent = r.value === 'boss' ? boss : agents[r.value];
              const gone = agent === null ? ' (not hired)' : agent?.state === 'stopped' ? ' (stopped)' : '';
              return (
                <option key={r.value} value={r.value} disabled={gone !== ''}>
                  {r.label}
                  {gone}
                </option>
              );
            })}
          </NativeSelect>
        </span>
      )}
      <Textarea variant="field"
        id={`${id}-text`}
        className="brief-input"
        rows={1}
        value={text}
        placeholder={asks ? (phone ? 'Say it in your own words.' : 'Say it in your own words. Enter sends, Shift+Enter is a new line.') : phone ? `Brief ${shown}` : 'What do you want done? Enter sends, Shift+Enter is a new line.'}
        disabled={target === null || stopped || deaf}
        aria-describedby={`${id}-note ${id}-long`}
        aria-keyshortcuts="Meta+B Control+B"
        aria-invalid={kind === 'too_long' || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Button type="submit" className="brief-send" data-kind="primary" aria-disabled={blocked || body === ''}>
        {busy ? 'Sending…' : 'Send'}
      </Button>
      {useMission && to === 'boss' && body !== '' && (
        <Button type="button" className="brief-mission" data-kind="quiet" onClick={() => {
            const draft = draftFromBrief(text, MISSION_NAME_MAX_CHARS);
            onLeave?.();
            openNewMission(draft);
          }}>
          Make this a mission
        </Button>
      )}
      <p id={`${id}-long`} className={long?.tone === 'danger' ? 'error brief-note brief-long' : 'hint brief-note brief-long'}>
        {long?.text}
      </p>
      <div className="brief-end" data-done={ended || undefined} data-sent={(shows && failed === null && live?.tone === 'ok') || undefined}>
        <p id={`${id}-note`} className={note?.tone === 'danger' ? 'error brief-note' : 'hint brief-note'} role="status">
          {note?.text}
        </p>
        {ended && <WorkKey name={sent.to} work={live.work} onLeave={onLeave} />}
      </div>
    </form>
  );
}
