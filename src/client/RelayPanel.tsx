/**
 * Chat integrations, the body of its row in Settings (docs/shell-spec.md): Slack, Telegram, GitHub and Linear, one at a time. A service shows its
 * steps first, then its two halves by name: Outgoing (what gonogo posts to it: a token and a place, Test and Remove, and which kinds of item
 * are posted) and Incoming (what it sends to gonogo: the webhooks of its kind with their addresses, and a key that makes one). GitHub and Linear
 * only send. The token is typed here once and never comes back: the page asks the server for the view again after each change, and the view has
 * no token.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { roomOrigin } from './base.js';
import type { FormEvent, ReactElement } from 'react';
import { RELAY_FORWARD_KINDS } from '../shared/protocol.js';
import type { RelayService, RelayTargetView, RelayView } from '../shared/protocol.js';
import * as api from './api.js';
import { FORWARD_LABELS, lastText, parts, SERVICES, TARGET_FIELDS, targetProblems, toggled } from './relay.js';
import type { ServiceInfo, TargetProblems } from './relay.js';
import { CHAT_NAMES, CHAT_SERVICES, chatConnected } from './settingsBlocksModel.js';
import type { ChatService } from './settingsBlocksModel.js';
import { useNow, useStore, showHistory } from './store.js';
import { copyText, endpointOf, lastText as deliveryText } from './uplink.js';
import { Editor, SecretPanel } from './UplinkPanel.js';
import type { Shown } from './UplinkPanel.js';
import { useRun } from './WallView.js';
import './loop.css';
import './launch.css';
import './uplink.css';
import './relay.css';
import './settings-form.css';
import './settings-blocks.css';
import { Checkbox } from '@/ui/checkbox.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';
import { Badge } from '@/ui/badge.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const selectAll = (event: { currentTarget: HTMLInputElement }): void => event.currentTarget.select();

interface Shared {
  view: RelayView | null;
  setView(view: RelayView): void;
  now: number;
  onNotice(text: string): void;
}
type Acts = Omit<Shared, 'view'>;

/** Which kinds of item gonogo posts: one list for every saved target, shown with each service gonogo can post to. */
function Forward({ view, setView, onNotice }: Shared): ReactElement {
  const id = useId();
  const { busy, error, run } = useRun();
  return (
    <div className="set-form" role="group" aria-labelledby={`${id}-title`}>
      <h4 className="label" id={`${id}-title`}>
        What gonogo posts
      </h4>
      {RELAY_FORWARD_KINDS.map((kind) => (
        <div className="win-check" key={kind}>
          <Checkbox
            id={`${id}-${kind}`}
            checked={view?.forward.includes(kind) ?? false}
            disabled={view === null}
            aria-disabled={busy || undefined}
            onChange={(e) => {
              const on = e.target.checked;
              if (view !== null) {
                run(async () => {
                  setView(await api.setRelayForward({ kinds: toggled(view.forward, kind, on) }));
                  onNotice(`${FORWARD_LABELS[kind]}: ${on ? 'forwarded' : 'not forwarded'}.`);
                });
              }
            }}
          />
          <label htmlFor={`${id}-${kind}`}>{FORWARD_LABELS[kind]}</label>
        </div>
      ))}
      <p className="hint">One list for Slack and Telegram: what is ticked goes to every saved target as soon as it happens.</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The place gonogo posts to: a bot token and a channel or chat. The saved token is never shown; an empty field keeps it. */
function Target({ service, label, saved, setView, now, onNotice }: Acts & { service: RelayService; label: string; saved: RelayTargetView | null }): ReactElement {
  const id = useId();
  const [token, setToken] = useState('');
  const [to, setTo] = useState(saved?.to ?? '');
  const [problems, setProblems] = useState<TargetProblems>({});
  const [busy, setBusy] = useState(false);
  const { busy: acting, error, run } = useRun();
  const place = TARGET_FIELDS[service];
  useEffect(() => setTo(saved?.to ?? ''), [saved?.to]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const found = targetProblems({ token, to }, saved !== null);
    setProblems(found);
    const bad = found.token !== undefined ? 'token' : found.to !== undefined ? 'to' : null;
    if (bad !== null) {
      document.getElementById(`${id}-${bad}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      setView(await api.setRelayTarget(service, token.trim() === '' ? { to: to.trim() } : { token: token.trim(), to: to.trim() }));
      setToken('');
      onNotice(`${label} target saved.`);
    } catch (e) {
      const field = (e as { field?: unknown }).field;
      if (field === 'token' || field === 'to') {
        setProblems({ [field]: messageOf(e) });
        document.getElementById(`${id}-${field}`)?.focus();
      } else setProblems({ to: messageOf(e) });
    }
    setBusy(false);
  }
  const fieldError = (field: keyof TargetProblems): ReactElement | null =>
    problems[field] === undefined ? null : (
      <p className="error" id={`${id}-${field}-error`}>
        {problems[field]}
      </p>
    );
  const last = saved?.last ?? null;

  return (
    <form className="rl-target set-form" aria-label={`${label} target`} noValidate onSubmit={(e) => void submit(e)}>
      <div className="field set-field" data-invalid={problems.token !== undefined ? '' : undefined}>
        <label htmlFor={`${id}-token`}>Bot token</label>
        <Input
          id={`${id}-token`}
          aria-label={`Bot token of ${label}`}
          type="password"
          value={token}
          placeholder={saved === null ? '' : 'Saved. Leave empty to keep it.'}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={problems.token !== undefined}
          aria-describedby={problems.token !== undefined ? `${id}-token-error` : undefined}
          onChange={(e) => {
            setToken(e.target.value);
            setProblems((p) => ({ ...p, token: undefined }));
          }}
        />
        {fieldError('token')}
      </div>
      <div className="field set-field" data-invalid={problems.to !== undefined ? '' : undefined}>
        <label htmlFor={`${id}-to`}>{place.to}</label>
        <Input
          id={`${id}-to`}
          value={to}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={problems.to !== undefined}
          aria-describedby={[`${id}-to-hint`, problems.to !== undefined ? `${id}-to-error` : ''].filter(Boolean).join(' ')}
          onChange={(e) => {
            setTo(e.target.value);
            setProblems((p) => ({ ...p, to: undefined }));
          }}
        />
        {fieldError('to')}
        <p className="hint" id={`${id}-to-hint`}>
          {place.hint}
        </p>
      </div>
      <div className="set-keys">
        <Button type="submit" data-kind="primary" aria-label={`Save target for ${label}`} aria-disabled={busy || undefined}>
          {busy ? 'Saving…' : 'Save target'}
        </Button>
        <Button
          type="button"
          aria-label={`Test the ${label} target`}
          aria-disabled={saved === null || acting || undefined}
          onClick={() =>
            saved !== null &&
            run(async () => {
              const next = await api.testRelayTarget(service);
              setView(next);
              onNotice(`${label}: ${next[service]?.last?.note ?? 'sent'}`);
            })
          }
        >
          Test
        </Button>
        {saved !== null && (
          <Button
            type="button"
            data-kind="danger"
            aria-label={`Remove the ${label} target`}
            aria-disabled={acting || undefined}
            onClick={() =>
              run(async () => {
                setView(await api.removeRelayTarget(service));
                setToken('');
                onNotice(`${label} target removed.`);
              })
            }
          >
            Remove
          </Button>
        )}
      </div>
      <p className="win-last">
        {saved === null ? 'No target yet: nothing is sent to ' + label + '.' : lastText(last, now)}
        {last !== null && (
          <>
            {' '}
            <Badge data-tone={last.ok ? 'go' : 'nogo'}>
              {last.ok ? 'sent' : 'failed'}
            </Badge>
          </>
        )}
      </p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** One service: its steps, then Outgoing (where gonogo can post to it) and Incoming. `hidden`: another service is the one chosen; this one keeps what was typed in it. */
function Service({ info, connected, hidden, ...shared }: Shared & { info: ServiceInfo; connected: boolean; hidden: boolean }): ReactElement {
  const id = useId();
  const uplinks = useStore((s) => s.uplinks).filter((u) => u.kind === info.kind);
  const [making, setMaking] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const add = useRef<HTMLButtonElement | null>(null);
  const { onNotice, now } = shared;
  // the steps are open until the service is connected; decided once, so that saving a target does not fold the steps a person is following
  const [stepsOpen] = useState(!connected);
  const closeTo = (clear: () => void): void => {
    clear();
    add.current?.focus();
  };
  return (
    <div className="set-block" hidden={hidden}>
      <p className="hint set-text">
        {info.target === null
          ? `${info.label} only sends to gonogo: there is one half to set up, Incoming.`
          : `Two halves: Outgoing, where gonogo posts to ${info.label}, and Incoming, where ${info.label} sends to gonogo. Each works without the other.`}
      </p>
      <details className="rules-fold" open={stepsOpen}>
        <summary className="hint">Steps to connect {info.label}</summary>
        <ol className="set-steps">
          {info.steps.map((step) => (
            <li key={step}>{parts(step).map((p, i) => (p.code ? <code key={i}>{p.text}</code> : p.text))}</li>
          ))}
        </ol>
      </details>
      {info.target !== null && (
        <section className="set-part" aria-labelledby={`${id}-out`}>
          <h3 id={`${id}-out`} className="label">
            Outgoing: gonogo posts to {info.label}
          </h3>
          <Target {...shared} service={info.target} label={info.label} saved={shared.view?.[info.target] ?? null} />
          <Forward {...shared} />
        </section>
      )}
      <section className="set-part" aria-labelledby={`${id}-in`}>
        <h3 id={`${id}-in`} className="label">
          Incoming: {info.label} sends to gonogo
        </h3>
        <p className="hint set-text">A webhook is an address {info.label} posts to; each post reaches an agent as a message. The address needs a public HTTPS name that is allowed here: see Reverse proxy in the docs.</p>
        {info.target === 'telegram' && shared.view?.telegram != null && shared.view.telegramInbound !== undefined && (
          <p className={shared.view.telegramInbound.mode === 'error' ? 'error' : 'hint set-text'} data-inbound={shared.view.telegramInbound.mode}>
            {shared.view.telegramInbound.note}
          </p>
        )}
        {uplinks.length > 0 && (
          <ul className="rl-uplinks" aria-label={`${info.label} webhooks`}>
            {uplinks.map((u) => {
              const url = endpointOf(roomOrigin(), u.id);
              return (
                <li key={u.id}>
                  <h4 className="win-name">{u.name}</h4>
                  <div className="up-url">
                    <Input readOnly className="up-value" aria-label={`Address of ${u.name}`} value={url} spellCheck={false} onFocus={selectAll} />
                    <Button type="button" aria-label={`Copy address of ${u.name}`} onClick={() => void copyText(url).then((ok) => onNotice(ok ? `Address of ${u.name} copied.` : 'Could not copy. Select the address and copy it.'))}>
                      Copy
                    </Button>
                  </div>
                  <p className="win-last">
                    {deliveryText(u, now)}{' '}
                    <Button type="button" data-kind="quiet" aria-label={`History of ${u.name}`} onClick={() => showHistory({ source: u.id })}>
                      History
                    </Button>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {making && (
          <Editor
            uplink={null}
            kind={info.kind}
            name={info.label}
            hint={info.kind === 'slack' ? 'Slack, Basic Information, App Credentials, Signing Secret.' : info.kind === 'linear' ? 'The Signing secret that Linear shows for the webhook.' : undefined}
            onDone={() => closeTo(() => setMaking(false))}
            onSecret={setShown}
          />
        )}
        {shown !== null && <SecretPanel shown={shown} onDone={() => closeTo(() => setShown(null))} onNotice={onNotice} />}
        <Button type="button" ref={add} aria-label={`Make a ${info.label} webhook`} onClick={() => setMaking(true)}>
          Make webhook
        </Button>
      </section>
    </div>
  );
}

/** The body of the Chat integrations row: the four services to choose from, and the one that is chosen (the other three stay mounted, hidden). */
export function RelayPanel(): ReactElement {
  const titleId = useId();
  const now = useNow();
  const uplinks = useStore((s) => s.uplinks);
  const [view, setView] = useState<RelayView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [picked, setPicked] = useState<ChatService | null>(null);
  useEffect(() => {
    let alive = true;
    api.getRelay().then(
      (v) => alive && setView(v),
      (e: unknown) => alive && setProblem(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, []);
  // the choice is fixed once the answer is in: a target removed later must not move the form to another service
  useEffect(() => {
    if (view !== null || problem !== null) setPicked((p) => p ?? chatConnected(view, uplinks)[0] ?? CHAT_SERVICES[0]);
  }, [view, problem]);
  const shared: Shared = { view, setView, now, onNotice: setNotice };
  const connected = chatConnected(view, uplinks);
  // the one that is set up shows first; with none, the first of the list
  const kind = picked ?? connected[0] ?? CHAT_SERVICES[0];
  return (
    <section className="set-block" aria-labelledby={titleId}>
      <h2 id={titleId} className="sr-only">
        Chat integrations
      </h2>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <div className="set-tabs" role="group" aria-label="Service">
        {CHAT_SERVICES.map((s) => (
          <Button key={s} type="button" data-kind={s === kind ? 'primary' : 'quiet'} aria-pressed={s === kind} onClick={() => setPicked(s)}>
            {CHAT_NAMES[s]}
            {connected.includes(s) && <span className="sr-only">, connected</span>}
          </Button>
        ))}
      </div>
      {view === null && problem === null ? <p className="hint">Reading what is connected…</p> : SERVICES.map((info) => <Service key={info.kind} hidden={info.kind !== kind} info={info} connected={connected.includes(info.kind)} {...shared} />)}
      <p className="hint up-notice" role="status">
        {notice}
      </p>
    </section>
  );
}
