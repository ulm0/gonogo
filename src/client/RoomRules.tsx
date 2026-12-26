/**
 * Settings, Room: Instructions for agents (the room rules of docs/features/door.md), the Director's own text that every agent of the room gets at the start of a session, in the role
 * text, whatever its engine. It is the strongest text a console reads, so it is edited here only, behind the password again (api.ts turns the server's
 * step-up answer into the dialog and sends the change again), and a repo's AGENTS.md is only pointed to, never copied into it.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { RulesView } from '../shared/protocol.js';
import * as api from './api.js';
import { asSaved, bytesOf, bytesText, rulesProblem } from './roomRulesModel.js';
import { More } from './SettingsMore.js';
import { useRun } from './WallView.js';
import './settings-form.css';
import './settings-blocks.css';
import { Textarea } from '@/ui/textarea.js';
import { Button } from '@/ui/button.js';

interface TextBlockProps {
  /** The name of the row this block is the body of: the heading a screen reader hears, and the words in the names of the keys. */
  title: string;
  /** What this text does, in one sentence. */
  hint: string;
  /** The rest there is to know, folded under the form, and the words of its fold. */
  more: ReactNode;
  about: string;
  placeholder: string;
  label: string;
  /** The server trims this text (the rules do; the template is kept as typed). */
  trims: boolean;
  load(): Promise<RulesView>;
  save(text: string): Promise<RulesView>;
}

/** An editor for one of the Director's texts kept by the server (the rules, the template of the closing checklist): the size in bytes, the cap, SAVE, DISCARD and CLEAR. */
function TextBlock({ title, hint, more, about, placeholder, label, trims, load, save: send }: TextBlockProps): ReactElement {
  const id = useId();
  const [view, setView] = useState<RulesView | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run } = useRun();
  useEffect(() => {
    let live = true;
    load().then(
      (found) => {
        if (!live) return;
        setView(found);
        setText(found.text);
      },
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const max = view?.max ?? 8192;
  const bytes = bytesOf(asSaved(text, trims));
  const invalid = rulesProblem(text, max, trims);
  const changed = view !== null && asSaved(text, trims) !== view.text;
  const apply = (next: string): void =>
    run(async () => {
      const saved = await send(next);
      setView(saved);
      setText(saved.text);
    });
  return (
    <section className="set-block" aria-labelledby={`${id}-title`}>
      <h2 className="sr-only" id={`${id}-title`}>
        {title}
      </h2>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {view !== null && (
        <div className="set-form set-wide">
          <div className="field set-field">
            <label htmlFor={`${id}-text`}>{label}</label>
            <Textarea
              variant="field"
              id={`${id}-text`}
              className="rules-text"
              value={text}
              placeholder={placeholder}
              autoComplete="off"
              autoCapitalize="sentences"
              spellCheck
              aria-invalid={invalid !== null || undefined}
              aria-describedby={`${id}-hint ${id}-count`}
              onChange={(event) => setText(event.target.value)}
            />
            <p className="hint" id={`${id}-count`} data-over={invalid !== null || undefined}>
              {bytesText(bytes, max)}
              {view.updatedAt === null ? ' · none saved yet' : ` · saved ${new Date(view.updatedAt).toLocaleString()}`}
            </p>
            {invalid !== null && (
              <p className="error" role="alert">
                {invalid}
              </p>
            )}
          </div>
          <div className="set-keys">
            <Button type="button" data-kind="primary" aria-label={`Save ${title.toLowerCase()}`} aria-disabled={!changed || invalid !== null || busy || undefined} onClick={() => changed && invalid === null && !busy && apply(text)}>
              Save
            </Button>
            <Button type="button" data-kind="quiet" aria-label={`Discard changes to ${title.toLowerCase()}`} aria-disabled={!changed || busy || undefined} onClick={() => changed && !busy && setText(view.text)}>
              Discard changes
            </Button>
            <Button type="button" data-kind="danger" aria-label={`Clear ${title.toLowerCase()}`} aria-disabled={view.text === '' || busy || undefined} onClick={() => view.text !== '' && !busy && apply('')}>
              Clear
            </Button>
          </div>
          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      <p className="hint set-text" id={`${id}-hint`}>
        {hint}
      </p>
      <More about={about}>{more}</More>
    </section>
  );
}

export function RoomRulesBlock(): ReactElement {
  return (
    <TextBlock
      title="Instructions for agents"
      label="Instructions"
      trims
      placeholder="Always branch from main. Report in two lines. Never touch the migrations folder."
      load={api.rulesView}
      save={api.setRules}
      hint="Every agent of this room reads this text when it starts: how you branch, how you report, what never to touch."
      about="who reads them, and where"
      more={
        <>
          They are added at the end of the role text, under &ldquo;Room rules, written by the Director&rdquo; (the system prompt on Claude Code and pi, the first prompt on the other engines), so an agent reads them as your own words: only you can change them, and only here. They reach the
          engines gonogo can give a role to (Claude Code, Gemini CLI, Codex, opencode, Antigravity, pi); the others, and a custom command, get nothing. A repo&apos;s own <code>AGENTS.md</code> is never copied into them: an agent is only told to read it, and the project&apos;s rules win over
          these.
        </>
      }
    />
  );
}

export function RitualTemplateBlock(): ReactElement {
  return (
    <TextBlock
      title="Closing checklist template"
      label="One line for each thing to check"
      trims={false}
      placeholder={'Tests pass on main\nNotes written in the Shared notes\n# a line that starts with # is a comment'}
      load={api.ritualTemplate}
      save={api.setRitualTemplate}
      hint="A new mission starts with these lines as its closing checklist: what you want checked before it is called done."
      about="what counts as a line, and what the list does"
      more={
        <>
          A new mission copies it (a mission already made keeps its own list, which you edit on the mission page), and only you tick the lines. A line starting with <code>#</code> and a blank line are left out; at most 20 lines of 200 characters count. It is never a gate: a mission closes
          with items open.
        </>
      }
    />
  );
}
