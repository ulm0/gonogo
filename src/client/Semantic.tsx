/**
 * Settings, Knowledge: SEARCH BY MEANING (docs/features/semantic-search.md). Nothing while the feature is off (the row offers Turn on). Two modes: MANAGED (gonogo runs its own Ollama on this machine:
 * it downloads the pinned release once, starts it when an entry has to be indexed, stops it when it is idle; the block shows what it is doing, the model, the keep-alive,
 * the idle time, the CPU threads, a memory limit and its log) and REMOTE (an Ollama server you run: the endpoint, the host you confirm when it is not this machine, and an
 * API key for one behind a proxy). Everything is saved behind the password again (api.ts turns the server's step-up answer into the dialog). The page shows counts and fixed
 * words from the server, never what a server said.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { SemanticRequest, SemanticView } from '../shared/protocol.js';
import * as api from './api.js';
import { EMBEDDING_MODELS, managedStatusText, semanticStatusText } from './semanticview.js';
import { More } from './SettingsMore.js';
import { useFeature, useStore } from './store.js';
import { useRun } from './WallView.js';
import './settings-form.css';
import './settings-blocks.css';
import { Checkbox, Radio } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

type Mode = 'managed' | 'remote';

export function SemanticBlock(): ReactElement | null {
  const on = useFeature('semantic-search');
  const known = useStore((s) => s.info !== null);
  const id = useId();
  const [view, setView] = useState<SemanticView | null>(null);
  const [mode, setMode] = useState<Mode>('managed');
  const [endpoint, setEndpoint] = useState('');
  const [model, setModel] = useState('');
  const [confirm, setConfirm] = useState('');
  const [key, setKey] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [ack, setAck] = useState(false);
  const [keepAlive, setKeepAlive] = useState('');
  const [idle, setIdle] = useState('');
  const [threads, setThreads] = useState('');
  const [memory, setMemory] = useState('');
  const [tested, setTested] = useState<string | null>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  const { busy, error, run } = useRun();
  // the page asks only when the feature is on: the route of a feature that is off answers 404
  const logRev = useStore((s) => s.log.rev);
  useEffect(() => {
    if (!on || !known) return;
    let live = true;
    api.getSemantic().then(
      (found) => {
        if (!live) return;
        setView(found);
        // the first setup starts on the managed mode; a saved one shows what it is
        // where the Clean Rooms share gonogo's network (the Docker default) the first setup starts on Remote: managed there needs him to say he understands
        setMode((was) => (view === null ? (found.configured ? found.mode : found.managed?.shared === true ? 'remote' : 'managed') : was));
        if (view === null) setAck(found.acknowledged);
        setEndpoint((was) => (was === '' ? found.endpoint : was));
        setModel((was) => (was === '' ? found.model : was));
        setConfirm((was) => (was === '' ? (found.confirmed ?? '') : was));
        if (found.managed !== null) {
          const s = found.managed.settings;
          setKeepAlive((was) => (was === '' ? s.keepAlive : was));
          setIdle((was) => (was === '' ? String(s.idleMinutes) : was));
          setThreads((was) => (was === '' ? String(s.threads) : was));
          setMemory((was) => (was === '' ? String(s.memoryMb) : was));
        }
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
    // `view` is only read to tell the first answer from the next ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, known, logRev]);
  // while it is off the row offers Turn on and draws no block
  if (!on) return null;
  const managed = view?.managed ?? null;
  // the managed server has no login, and the Clean Rooms of this gonogo reach 127.0.0.1: saving managed needs his word
  const needsAck = mode === 'managed' && managed?.shared === true && !(view?.acknowledged ?? false);
  const num = (text: string): number => (/^\d{1,7}$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
  const request = (): SemanticRequest => {
    if (mode === 'managed') return { mode, model, keepAlive: keepAlive.trim(), idleMinutes: num(idle), threads: num(threads), memoryMb: num(memory), ...(ack ? { acknowledge: true } : {}) };
    return { mode, endpoint, model, ...(confirm.trim() === '' ? {} : { confirm: confirm.trim() }), ...(removeKey ? { apiKey: null } : key === '' ? {} : { apiKey: key }) };
  };
  const changed =
    view !== null &&
    (!view.configured ||
      mode !== view.mode ||
      (mode === 'managed' && needsAck && ack) ||
      model !== view.model ||
      (mode === 'remote' && (endpoint !== view.endpoint || confirm !== (view.confirmed ?? '') || key !== '' || removeKey)) ||
      (mode === 'managed' &&
        managed !== null &&
        (keepAlive !== managed.settings.keepAlive || idle !== String(managed.settings.idleMinutes) || threads !== String(managed.settings.threads) || memory !== String(managed.settings.memoryMb))));
  const save = (): void =>
    run(async () => {
      const saved = await api.putSemantic(request());
      setView(saved);
      setKey('');
      setRemoveKey(false);
      setTested(null);
    });
  const action = (what: 'start' | 'stop'): void => run(async () => setView(await api.semanticManaged(what)));
  const showLog = (): void => run(async () => setLines(await api.semanticManagedLogs()));
  const percent = managed?.progress != null && managed.progress.total > 0 ? Math.min(100, Math.floor((managed.progress.done / managed.progress.total) * 100)) : null;
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="sr-only" id={`${id}-title`}>
        Search by meaning
      </h2>
      <p className="hint set-text">The text of every entry of the Shared notes is sent to an Ollama server, which turns it into numbers to search by.</p>
      <More about="where the notes go">Either to an Ollama that gonogo runs on this machine (managed) or to one you run (remote). While it does not answer, search is a word search. The index is kept in this room.</More>
      {view !== null && (
        <>
          <fieldset className="rules-keys" aria-label="Mode">
            <label>
              <Radio name={`${id}-mode`} checked={mode === 'managed'} disabled={managed === null || managed.state === 'unsupported'} onChange={() => setMode('managed')} /> Managed: gonogo runs Ollama
            </label>
            <label>
              <Radio name={`${id}-mode`} checked={mode === 'remote'} onChange={() => setMode('remote')} /> Remote: an Ollama you run
            </label>
          </fieldset>
          {mode === 'managed' && managed !== null && (
            <>
              <More about="what gonogo downloads and runs">
                gonogo downloads Ollama {managed.version} once (the file is 1.6 GB, of which about 80 MB are kept), checks its checksum before it opens it, and runs it only on 127.0.0.1 with a port of its own. It starts when an entry has to be indexed and stops after the idle time. Indexing on
                a CPU is slow: about half a second a piece of an entry, so a large log takes a while (the progress is below, and search by words works meanwhile).
              </More>
              {managed.shared && (
                <div className="hint set-text" role="note">
                  <p>
                    <strong>Agents in a sandbox can reach this Ollama.</strong> The sandboxes of this gonogo share its network, so an agent in one can reach the Ollama that gonogo runs on 127.0.0.1. Ollama has no login: such an agent could pull or delete models, chat with it, and fill the
                    disk, and a flaw in Ollama would be a way out of the sandbox. Remote (an Ollama outside this container) does not have this problem.
                  </p>
                  <label>
                    <Checkbox checked={ack || view.acknowledged} disabled={view.acknowledged} onChange={(e) => setAck(e.target.checked)} /> I understand, and I want the managed Ollama anyway
                  </label>
                </div>
              )}
              <p className="hint set-text" role="status">
                {managedStatusText(managed)}
              </p>
              {percent !== null && <progress aria-label="Progress" max={100} value={percent} />}
            </>
          )}
          <div className="set-form">
            {mode === 'managed' && managed !== null && (
              <>
                <div className="field set-field">
                  <label htmlFor={`${id}-keep`}>Keep the model in memory for</label>
                  <Input id={`${id}-keep`} value={keepAlive} autoComplete="off" spellCheck={false} aria-describedby={`${id}-keep-h`} onChange={(e) => setKeepAlive(e.target.value)} />
                  <p className="hint" id={`${id}-keep-h`}>
                    A time such as 5m.
                  </p>
                </div>
                <div className="field set-field">
                  <label htmlFor={`${id}-idle`}>Stop Ollama after minutes without a request</label>
                  <Input id={`${id}-idle`} inputMode="numeric" value={idle} autoComplete="off" aria-describedby={`${id}-idle-h`} onChange={(e) => setIdle(e.target.value)} />
                  <p className="hint" id={`${id}-idle-h`}>
                    0: never.
                  </p>
                </div>
                <div className="field set-field">
                  <label htmlFor={`${id}-threads`}>CPU threads for an embedding</label>
                  <Input id={`${id}-threads`} inputMode="numeric" value={threads} autoComplete="off" aria-describedby={`${id}-threads-h`} onChange={(e) => setThreads(e.target.value)} />
                  <p className="hint" id={`${id}-threads-h`}>
                    0: Ollama chooses.
                  </p>
                </div>
                <div className="field set-field">
                  <label htmlFor={`${id}-mem`}>Memory limit in MB</label>
                  <Input id={`${id}-mem`} inputMode="numeric" value={memory} autoComplete="off" aria-describedby={`${id}-mem-h`} onChange={(e) => setMemory(e.target.value)} />
                  <p className="hint" id={`${id}-mem-h`}>
                    0: none. Over it Ollama is stopped.
                  </p>
                </div>
              </>
            )}
            {mode === 'remote' && (
              <>
                <div className="field set-field">
                  <label htmlFor={`${id}-endpoint`}>Endpoint</label>
                  <Input id={`${id}-endpoint`} value={endpoint} autoComplete="off" spellCheck={false} onChange={(e) => setEndpoint(e.target.value)} />
                </div>
                <div className="field set-field">
                  <label htmlFor={`${id}-confirm`}>Send my notes to this host</label>
                  <Input id={`${id}-confirm`} value={confirm} autoComplete="off" spellCheck={false} aria-describedby={`${id}-confirm-h`} onChange={(e) => setConfirm(e.target.value)} />
                  <p className="hint" id={`${id}-confirm-h`}>
                    The host name, as in the endpoint. Only when it is not this machine.
                  </p>
                </div>
                <div className="field set-field">
                  <label htmlFor={`${id}-key`}>API key</label>
                  <Input
                    id={`${id}-key`}
                    type="password"
                    value={key}
                    autoComplete="new-password"
                    spellCheck={false}
                    aria-describedby={`${id}-key-h`}
                    onChange={(e) => {
                      setKey(e.target.value);
                      setRemoveKey(false);
                    }}
                  />
                  <p className="hint" id={`${id}-key-h`}>
                    {view.apiKeySet ? 'A key is saved: type another to replace it. ' : ''}For an Ollama behind a proxy. Sent as Authorization: Bearer, over https or to this machine only.
                  </p>
                </div>
                {view.apiKeySet && (
                  <label>
                    <Checkbox checked={removeKey} onChange={(e) => setRemoveKey(e.target.checked)} /> Remove the saved key
                  </label>
                )}
              </>
            )}
            <div className="field set-field">
              <label htmlFor={`${id}-model`}>Model</label>
              <Input id={`${id}-model`} list={`${id}-models`} value={model} autoComplete="off" spellCheck={false} onChange={(e) => setModel(e.target.value)} />
              <datalist id={`${id}-models`}>
                {EMBEDDING_MODELS.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.note}
                  </option>
                ))}
              </datalist>
            </div>
          </div>
          <p className="hint set-text" role="status">
            {semanticStatusText(view)}
            {tested !== null ? ` ${tested}` : ''}
          </p>
          <div className="set-keys">
            <Button type="button" data-kind="primary" aria-disabled={!changed || busy || (needsAck && !ack) || undefined} onClick={() => changed && !busy && !(needsAck && !ack) && save()}>
              Save
            </Button>
            <Button
              type="button"
              aria-disabled={busy || changed || undefined}
              onClick={() => !busy && !changed && run(async () => setTested(`Test: the endpoint answers with vectors of ${(await api.testSemantic()).dimension} numbers.`))}
            >
              Test
            </Button>
            {mode === 'managed' && managed !== null && view.mode === 'managed' && (
              <>
                <Button type="button" aria-disabled={busy || changed || managed.state === 'ready' || undefined} onClick={() => !busy && !changed && managed.state !== 'ready' && action('start')}>
                  Start Ollama
                </Button>
                <Button type="button" aria-disabled={busy || managed.state === 'off' || undefined} onClick={() => !busy && managed.state !== 'off' && action('stop')}>
                  Stop Ollama
                </Button>
                <Button type="button" aria-disabled={busy || undefined} onClick={() => !busy && showLog()}>
                  Show its log
                </Button>
              </>
            )}
          </div>
          {/* what the server wrote is shown as plain text, never as markdown or HTML: a request path in it can be an agent's */}
          {lines !== null && mode === 'managed' && (
            <pre className="hint" aria-label="What Ollama wrote last" tabIndex={0}>
              {lines.length === 0 ? 'Nothing yet.' : lines.join('\n')}
            </pre>
          )}
          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
