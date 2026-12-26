/**
 * Settings, Notifications, the body of the row Push to this device (docs/features/mobile.md): push to the installed app. One key turns it on for the device in your hand (the
 * click is what lets the browser ask for permission, which iOS also needs), one check chooses to see the sender and the first words
 * on the lock screen (off: a generic line), and the devices that already get a push are listed, each with a key to take it off.
 */
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import { pushTest } from './api.js';
import { PUSH_TEXT } from './push.js';
import { disablePush, enablePush, removeDevice, usePushStatus } from './push-browser.js';
import './settings-form.css';
import './settings-blocks.css';
import { Checkbox } from '@/ui/checkbox.js';
import { Button } from '@/ui/button.js';

export function PushBlock(): ReactElement {
  const id = useId();
  const { status, view, mine } = usePushStatus();
  const [snippet, setSnippet] = useState(false);
  // what the last press answered: a test that went out is news, anything else is what went wrong
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const on = status === 'on';
  const blocked = status !== 'on' && status !== 'off';
  const fail = (text: string | null): void => setNote(text === null ? null : { text, ok: false });
  return (
    <div className="set-block">
      <p className="hint set-text" role="status">
        {PUSH_TEXT[status]}
      </p>
      <div className="set-switch">
        <Checkbox id={`${id}-snippet`} checked={snippet} disabled={on || blocked} onChange={(e) => setSnippet(e.target.checked)} />
        <label htmlFor={`${id}-snippet`}>Show who it is from and the first words on the lock screen</label>
      </div>
      <Button
        type="button"
        aria-pressed={on}
        aria-disabled={blocked || undefined}
        onClick={() => {
          if (blocked) return;
          setNote(null);
          if (on) void disablePush();
          else void enablePush(snippet).then(fail);
        }}
      >
        {on ? 'Turn push off for this device' : 'Turn push on for this device'}
      </Button>
      {note !== null && (
        <p className={note.ok ? 'hint' : 'error'} role={note.ok ? 'status' : 'alert'}>
          {note.text}
        </p>
      )}
      {view.devices.length > 0 && (
        <ul className="set-list" aria-label="Devices that get a push">
          {view.devices.map((d) => (
            <li key={d.id}>
              <span>
                {d.name}
                {d.id === mine ? ' (this device)' : ''}
                {d.snippet ? ', shows the text' : ''}
              </span>
              <span className="set-keys">
                <Button
                  type="button"
                  data-kind="quiet"
                  aria-label={`Send a test to ${d.name}`}
                  onClick={() =>
                    void pushTest(d.id).then(
                      (r) => setNote(r.ok ? { text: `Test sent to ${d.name}.`, ok: true } : { text: `Test not delivered: ${r.note}.`, ok: false }),
                      (e: unknown) => fail(e instanceof Error ? e.message : 'The test failed.'),
                    )
                  }
                >
                  Test
                </Button>
                <Button type="button" data-kind="danger" aria-label={`Remove ${d.name}`} onClick={() => void removeDevice(d.id)}>
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
