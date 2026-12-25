/**
 * Plot Board: the one current plan of the room. The text is plain: it is shown in a box as it was typed, never as HTML or
 * markdown. The Director edits it here; the boss writes it with board_write; every agent reads it. The page asks the server
 * every few seconds (there is no frame): a box nobody typed in follows the server, a box with typing in it stays as it is and
 * says when the board moved on, and a save names the revision it started from, so it cannot replace text the Director did not see.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { BOARD_MAX_CHARS } from '../shared/protocol.js';
import type { BoardView } from '../shared/protocol.js';
import * as api from './api.js';
import { boardMode, conflictText, countText, tidy, writtenText } from './board.js';
import { useRefresh } from './refresh.js';
import { useStore } from './store.js';
import { BackToRoom } from './BackToRoom.js';
import { VIEW_NAMES } from './shell.js';
import './loop.css';
import './records.css';
import { Textarea } from '@/ui/textarea.js';
import { Button } from '@/ui/button.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The plan and the box that edits it: the page below, and a fold of the Missions view. */
export function PlanBox(): ReactElement {
  const id = useId();
  const agents = useStore((s) => s.agents);
  const [server, setServer] = useState<BoardView | null>(null);
  const [text, setText] = useState('');
  /** The revision the text in the box was started from. */
  const [base, setBase] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // what the box holds now, and what it held when it was last the server's text: a box that still holds it has not been typed in
  const typed = useRef('');
  const synced = useRef<string | null>(null);

  const adopt = (view: BoardView): void => {
    setServer(view);
    setText(view.text);
    setBase(view.revision);
    typed.current = view.text;
    synced.current = view.text;
  };

  useRefresh(() => {
    api.readBoard().then(
      (view) => {
        setServer(view);
        setError(null);
        // a box nobody typed in follows the board; one with typing in it keeps it
        if (synced.current === null || typed.current === synced.current) adopt(view);
      },
      (e: unknown) => setError(messageOf(e)),
    );
  });

  const mode = server === null ? 'clean' : boardMode(tidy(text), base, server);
  const save = async (): Promise<void> => {
    if (busy || server === null || mode !== 'edited') return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.writeBoard(text, base);
      adopt(saved);
      setNotice('Saved.');
    } catch (e) {
      if ((e as { status?: unknown }).status === 409) {
        // the board moved on: show what is there now, and keep the typing
        const latest = await api.readBoard().catch(() => null);
        if (latest !== null) setServer(latest);
        setError(latest === null ? messageOf(e) : conflictText(latest, agents));
      } else setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="rec-lead">The one current plan of the room. Every agent can read it; only FLIGHT and you can write it. It is not Tasks (the task board) or Shared notes (what agents learned).</p>
      <form
        className="module rec-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-text`}>Plan</label>
          <Textarea variant="field"
            id={`${id}-text`}
            className="rec-text"
            rows={18}
            value={text}
            maxLength={BOARD_MAX_CHARS}
            spellCheck={false}
            aria-describedby={`${id}-meta`}
            disabled={server === null}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
              typed.current = e.target.value;
              setText(e.target.value);
              setNotice('');
            }}
          />
        </div>
        <p className="hint" id={`${id}-meta`}>
          {server === null ? 'Loading…' : `${writtenText(server, agents, Date.now())} ${countText(text)}.`}
        </p>
        {mode === 'stale' && server !== null && (
          <p className="flood rec-stale" data-tone="amber" role="status">
            {conflictText(server, agents)}
          </p>
        )}
        {error !== null && mode !== 'stale' && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="rec-actions">
          <Button type="submit" data-kind="primary" data-size="big" aria-disabled={busy || mode !== 'edited' || undefined}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          <Button
            type="button"
            data-size="big"
            data-kind="quiet"
            aria-disabled={server === null || mode === 'clean' || undefined}
            onClick={() => {
              if (server === null || mode === 'clean') return;
              adopt(server);
              setError(null);
              setNotice(mode === 'stale' ? 'Loaded the latest.' : 'Typing discarded.');
            }}
          >
            {mode === 'stale' ? 'Load the latest' : 'Discard typing'}
          </Button>
        </div>
      </form>
      <p className="sr-only" role="status">
        {notice}
      </p>
    </>
  );
}

/** The view of the Patch Panel's Room plan line. */
export function PlotBoard(): ReactElement {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="rec" aria-labelledby={titleId}>
      <header className="loop-head">
        <h1 id={titleId} ref={heading} tabIndex={-1} className="disp loop-title rec-heading">
          {VIEW_NAMES.board}
        </h1>
        <BackToRoom />
      </header>
      <PlanBox />
    </section>
  );
}
