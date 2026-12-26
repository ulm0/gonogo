/**
 * Settings → Room → PROJECT FOLDER (docs/features/rooms.md, "Folders"): where the agents of this room work. The default is the folder gonogo was started in; a change
 * is for the agents that are hired or restarted after it, so when the boss runs in another folder the page offers to restart it. A write asks for the password again
 * (the dialog of api.ts); a refusal says why, in the words of the server.
 */
import { useEffect, useId, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { ProjectFolderCheck, ProjectFolderView } from '../shared/protocol.js';
import * as api from './api.js';
import { bossNeedsRestart, sourceText } from './projectFolderModel.js';
import './settings-form.css';
import { Input } from '@/ui/input.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** `onDone` (Simple): the field is open from the start, and one key sets the folder and restarts FLIGHT in it, then calls it; so does Cancel. */
export function ProjectFolderBlock({ onChanged, onDone }: { onChanged?: (view: ProjectFolderView) => void; onDone?: () => void } = {}): ReactElement {
  const id = useId();
  const [view, setView] = useState<ProjectFolderView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const oneKey = onDone !== undefined;
  const [editing, setEditing] = useState(oneKey);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restarted, setRestarted] = useState<string | null>(null);
  /** What the server says of the folder being typed, before it is saved: its reason, or its warning (both shown under the field). */
  const [check, setCheck] = useState<ProjectFolderCheck | null>(null);
  useEffect(() => {
    let live = true;
    api.projectFolder().then(
      (found) => {
        if (!live) return;
        setView(found);
        setText(found.dir);
      },
      (e: unknown) => live && setProblem(messageOf(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  // asked a moment after the last key, so a path is not checked letter by letter
  useEffect(() => {
    if (!editing || text.trim() === '') {
      setCheck(null);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(() => {
      api.checkProjectFolder(text.trim()).then(
        (found) => live && setCheck(found),
        () => live && setCheck(null),
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [editing, text]);
  const send = (dir: string | null): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setRestarted(null);
    api
      .setProjectFolder(dir)
      .then((next) => {
        setView(next);
        setEditing(false);
        onChanged?.(next);
      })
      .catch((e: unknown) => setError(messageOf(e)))
      .finally(() => setBusy(false));
  };
  // the boss's folder is changed, then it is started again in it (an agent keeps the folder it started in)
  const moveBoss = async (to: ProjectFolderView): Promise<void> => {
    if (to.boss === null) return;
    await api.edit(to.boss.name, { dir: to.dir });
    await api.restart(to.boss.name);
  };
  const setAndMove = async (dir: string): Promise<void> => {
    if (busy || view === null) return;
    setBusy(true);
    setError(null);
    try {
      const next = dir === view.dir ? view : await api.setProjectFolder(dir);
      setView(next);
      if (bossNeedsRestart(next)) await moveBoss(next);
      onDone?.();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const dir = text.trim();
    if (dir === '') return;
    if (oneKey) void setAndMove(dir);
    else send(dir);
  };
  const restartBoss = (): void => {
    if (view === null || view.boss === null || busy) return;
    const { name } = view.boss;
    setBusy(true);
    setError(null);
    moveBoss(view)
      .then(() => api.projectFolder())
      .then((next) => {
        setView(next);
        setRestarted(name);
      })
      .catch((e: unknown) => setError(messageOf(e)))
      .finally(() => setBusy(false));
  };
  // the check while typing and the refusal of the save are the same sentence: said once
  const wrong = error ?? (check?.ok === false ? (check.reason ?? null) : null);
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      {/* in Settings the row already has this name; in the Simple room the block stands alone and shows it */}
      <h2 className={oneKey ? 'label' : 'sr-only'} id={`${id}-title`}>
        Project folder
      </h2>
      <p className="hint set-text">
        {oneKey
          ? 'The folder FLIGHT works in. FLIGHT stops what it does now and starts again in the new one; other agents keep theirs.'
          : 'FLIGHT starts in this folder, and so does a new agent unless you choose another when you hire it.'}
      </p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {view !== null && (
        <>
          {/* the row above says the folder: only what it does not say is added, that nobody chose it */}
          {!oneKey && view.source === 'default' && (
            <p className="pf-now">
              <Badge data-tone="quiet">
                {sourceText(view.source)}
              </Badge>
            </p>
          )}
          {!oneKey && typeof view.warning === 'string' && view.warning !== '' && (
            <p className="flood pf-warning" data-tone="amber" role="note">
              {view.warning}
            </p>
          )}
          {!oneKey && view.note !== undefined && <p className="hint">{view.note}</p>}
          {!oneKey && bossNeedsRestart(view) && view.boss !== null && (
            <div className="flood pf-restart" data-tone="amber" role="note">
              <p>
                {view.boss.name} runs in <code>{view.boss.dir}</code>. A restart puts it in <code>{view.dir}</code>.
              </p>
              <Button type="button" data-kind="primary" aria-disabled={busy || undefined} onClick={restartBoss}>
                Restart FLIGHT now
              </Button>
            </div>
          )}
          {restarted !== null && (
            <p className="hint" role="status">
              {restarted} was restarted in this folder.
            </p>
          )}
          {editing ? (
            <form className="pf-editor" onSubmit={submit} aria-label="Change the project folder">
              <div className="field set-field">
                <label htmlFor={id}>Folder</label>
                <Input id={id} type="text" autoComplete="off" spellCheck={false} placeholder="the whole path, e.g. /home/you/project" value={text} autoFocus={oneKey} aria-invalid={wrong !== null || undefined} aria-describedby={wrong === null ? `${id}-keeps` : `${id}-wrong ${id}-keeps`} onChange={(e) => (setText(e.target.value), setError(null))} />
                {!oneKey && (
                  <p className="hint" id={`${id}-keeps`}>
                    Agents that run keep their folder until they restart.
                  </p>
                )}
              </div>
              {wrong !== null && (
                <p className="error" id={`${id}-wrong`} role="alert">
                  {wrong}
                </p>
              )}
              <div className="rules-keys">
                <Button type="submit" data-kind="primary" aria-label={oneKey ? undefined : 'Set the project folder'} aria-disabled={busy || text.trim() === '' || undefined}>
                  {!oneKey ? 'Set' : view.boss === null ? 'Use this folder' : 'Use this folder and restart FLIGHT'}
                </Button>
                {!oneKey && view.source === 'set' && (
                  <Button type="button" aria-label="Reset the project folder" aria-disabled={busy || undefined} onClick={() => send(null)}>
                    Reset
                  </Button>
                )}
                <Button
                  type="button"
                  data-kind="quiet"
                  onClick={() => {
                    if (oneKey) return onDone();
                    setEditing(false);
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
              {check !== null && check.ok && typeof check.warning === 'string' && check.warning !== '' && (
                <p className="flood pf-warning" data-tone="amber" role="note">
                  {check.warning}
                </p>
              )}
            </form>
          ) : (
            <>
              <Button
                type="button"
                data-kind="quiet"
                aria-label="Change the project folder"
                onClick={() => {
                  setText(view.dir);
                  setEditing(true);
                  setError(null);
                }}
              >
                Change
              </Button>
              {error !== null && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
