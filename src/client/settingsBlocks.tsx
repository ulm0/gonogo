/**
 * The small blocks of Settings (docs/shell-spec.md): each is the control or the body of one row that is already named, so none draws a title of
 * its own. What a row says before it is opened is in settingsBlocksModel.ts.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import { PHONE_MODES } from '../shared/protocol.js';
import type { PhoneMode, RelayView } from '../shared/protocol.js';
import * as api from './api.js';
import { DetailChips } from './DetailChips.js';
import { STATUS_TEXT } from './notify.js';
import { disableNotifications, enableNotifications, useNotifyStatus } from './notify-browser.js';
import { useAgentList, useSeats } from './RoomView.js';
import { PHONE_TEXT } from './settingsBlocksModel.js';
import { openEdit, showLivery, useFeature } from './store.js';
import { legendOf } from './wall.js';
import './settings-form.css';
import './settings-blocks.css';
import { Button } from '@/ui/button.js';
import { Switch } from '@/ui/checkbox.js';
import { NativeSelect } from '@/ui/native-select.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Theme: the key that opens the themes. The row says the name of the one in use (`themeNow`). */
export function ThemeBlock(): ReactElement {
  return (
    <Button type="button" onClick={showLivery}>
      Choose a theme
    </Button>
  );
}

/** Get started: the key that brings the checklist back. The marks are the caller's (the checklist itself listens to them), so both come as props. */
export function GetStartedBlock({ marks, onShowAgain }: { marks: ReadonlySet<string>; onShowAgain(): void }): ReactElement {
  return (
    <Button type="button" aria-disabled={marks.size === 0 || undefined} onClick={() => marks.size > 0 && onShowAgain()}>
      Show it again
    </Button>
  );
}

/**
 * Browser notifications: one switch for this browser. Turning it on is the press that lets the browser ask for permission. Where the browser
 * stands in the way (blocked, no https, no notifications at all) the switch is off and cannot be pressed, and the line under it says what to do.
 */
export function NotifyBlock(): ReactElement {
  const id = useId();
  const status = useNotifyStatus();
  // on for this browser also while the browser has not been asked yet: the next press of the switch asks
  const on = status === 'on' || status === 'needs-permission';
  const blocked = status === 'unsupported' || status === 'insecure' || status === 'denied';
  // on and off need no more words than the row has; every other state says what stands in the way
  const note = status === 'on' || status === 'off' ? null : STATUS_TEXT[status];
  return (
    <span className="set-inline">
      <label className="set-switch">
        <Switch
          role="switch"
          checked={on}
          disabled={blocked}
          aria-label="Notifications in this browser"
          aria-describedby={note === null ? undefined : `${id}-note`}
          onChange={() => {
            if (status === 'on') disableNotifications();
            else void enableNotifications();
          }}
        />
        <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
      </label>
      {note !== null && (
        <p className="hint" id={`${id}-note`} role="status">
          {note}
        </p>
      )}
    </span>
  );
}

const PHONE_HINT: Record<PhoneMode, string> = {
  off: 'Nothing is sent to a phone.',
  telegram: 'A permission or hire request that waits goes to your Telegram chat with GO and NO-GO buttons. Needs Telegram set up in Chat integrations, both ways.',
  'remote-control': 'Lets you start a Claude Code agent with --remote-control, so you approve in the Claude app. Needs a claude.ai login; not for a sandbox or a room with an API key.',
  both: 'Both of the above; the first answer wins.',
};

/** Approve from the phone: where a permission or hire request that waits is sent. One select; the line under it says what the choice needs. */
export function PhoneApprovalsBlock(): ReactElement {
  const id = useId();
  const relayOn = useFeature('relay');
  const [view, setView] = useState<RelayView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // the read belongs to Chat integrations and answers 404 without it; the choice itself can be saved all the same
    if (!relayOn) return;
    let live = true;
    api.getRelay().then(
      (found) => live && setView(found),
      (e: unknown) => live && setError(messageOf(e)),
    );
    return () => {
      live = false;
    };
  }, [relayOn]);
  const unseen = view === null && !relayOn;
  return (
    <span className="set-inline">
      <NativeSelect
        data-fit
        aria-label="Where a request to approve is sent"
        aria-describedby={`${id}-hint`}
        value={unseen ? '' : (view?.phone ?? 'off')}
        disabled={view === null && relayOn}
        onChange={(event) => {
          setError(null);
          api.setPhoneMode(event.target.value as PhoneMode).then(setView, (e: unknown) => setError(messageOf(e)));
        }}
      >
        {unseen && (
          <option value="" disabled>
            Choose
          </option>
        )}
        {PHONE_MODES.map((m) => (
          <option key={m} value={m}>
            {PHONE_TEXT[m]}
          </option>
        ))}
      </NativeSelect>
      <p className="hint" id={`${id}-hint`}>
        {unseen ? 'Chat integrations is off, so the present choice is not shown here. The Telegram buttons need it on; the Claude app does not.' : view === null ? (error === null ? 'Reading the choice…' : '') : PHONE_HINT[view.phone]}
      </p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </span>
  );
}

/** Restart after an update: one key. It hands over to the installed gonogo; what the server answers is said beside it. */
export function ReloadBlock(): ReactElement {
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="set-inline">
      <Button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          setError(null);
          api.reloadServer().then(setNote, (e: unknown) => {
            setBusy(false);
            setError(messageOf(e));
          });
        }}
      >
        Reload gonogo
      </Button>
      {note !== null && (
        <p className="hint" role="status">
          {note}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </span>
  );
}

/** Hired agents: each with the key that opens its Edit form, where its folder, role, engine, permission mode, tools and skills are. */
export function AgentsBlock(): ReactElement {
  const list = useAgentList();
  const { legends } = useSeats();
  if (list.length === 0) return <p className="hint set-text">Nobody is hired yet.</p>;
  return (
    <ul className="set-list" aria-label="Hired agents">
      {list.map((a) => (
        <li key={a.name}>
          <span className="set-keys">
            <span className="rules-call">{legendOf(legends, a.name)}</span>
            <span className="hint">{a.name}</span>
            <DetailChips agent={a} />
          </span>
          <Button type="button" data-kind="quiet" aria-label={`Edit ${legendOf(legends, a.name)}`} onClick={() => openEdit(a.name)}>
            Edit
          </Button>
        </li>
      ))}
    </ul>
  );
}
