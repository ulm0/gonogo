/**
 * A setting as a row of Settings (docs/shell-spec.md): its name with the line that says what it is, what it is now, then its control or its key.
 * The row takes the id of a line of the one table (settingsIndex.ts) and reads the rest from it. Three kinds, one look: a row whose control
 * sits in it (`inline`), a row that folds open on its block (details.lay-row), and a row whose feature is off, which stays in its place with
 * the switch that turns the feature on.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, ArrowUp01Icon } from '@hugeicons/core-free-icons';
import { FeaturePlanBox, useFeatureChange } from './Features.js';
import { rowAbout, settingById } from './settingsIndex.js';
import { cutMiddle } from './settingsRows.js';
import type { Setting, SettingId } from './settingsIndex.js';
import { useFeature } from './store.js';
import './settings-form.css';
import './settings-blocks.css';
import { Button } from '@/ui/button.js';
import { Switch } from '@/ui/checkbox.js';

/**
 * What a setting is now, and the function that asks for it again: a row calls it when it closes, a block after a save. Null while the answer is on
 * its way, 'unknown' if it failed. `on` false: the feature of the row is off and its route answers 404, so it is not asked.
 */
export function useValue<T = string>(ask: () => Promise<T>, on = true): readonly [T | 'unknown' | null, () => void] {
  const [value, setValue] = useState<T | 'unknown' | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    ask().then(
      (v) => live && setValue(v),
      () => live && setValue('unknown'),
    );
    return () => {
      live = false;
    };
    // `ask` is a new function at every render: the value is asked when the row is shown and each time `again` is called
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, turn]);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  return [on ? value : null, again];
}

/** The words of an answer that is more than a line of text (one request that serves two rows): the dots and 'unknown' pass through. */
export const said = <T extends object>(value: T | 'unknown' | null, text: (value: T) => string): string | null => (value === null || value === 'unknown' ? value : text(value));

/** Puts the keyboard on a row: its summary, or its first control that can be pressed; the row itself where it has neither. */
export const focusRow = (row: HTMLElement): void => (row.querySelector<HTMLElement>(':is(summary, button, select, input, a[href]):not(:disabled)') ?? row).focus();

function Text({ setting, why, off }: { setting: Setting; why?: string | null; off?: boolean }): ReactElement {
  return (
    <span className="lay-row-text">
      <span className="lay-row-name">{setting.name}</span>
      <span className="hint lay-row-about">{rowAbout(setting, why ?? null, off)}</span>
    </span>
  );
}

/**
 * The feature of the row is off: the switch asks the server for its plan, as the Features block does, and a plan that says something waits to be confirmed.
 * `mine`: set once this row's own switch asked for the feature, so that Row knows the change is its own when the feature comes on.
 */
function OffRow({ setting, feature, mine }: { setting: Setting; feature: string; mine: { current: boolean } }): ReactElement {
  const { pending, say, busy, ask, confirm, cancel } = useFeatureChange();
  const turnOn = (): void => {
    mine.current = true;
    ask(feature, true, true);
  };
  const leave = (): void => {
    mine.current = false;
    cancel();
  };
  return (
    <div className="lay-row" data-row={setting.id} data-off="">
      <div className="lay-row-line">
        <Text setting={setting} off />
        <span className="lay-row-control">
          <span className="lay-row-now">Off</span>
          <label className="set-switch">
            {/* not `disabled`: a switch that cannot take the keyboard would drop it to the page while the server answers */}
            <Switch role="switch" checked={false} aria-disabled={busy || undefined} aria-label={`Turn on ${setting.name}`} onChange={turnOn} />
            <span aria-hidden="true">Turn on</span>
          </label>
        </span>
      </div>
      {(pending !== null || say !== '') && (
        <div className="lay-row-body">
          {pending !== null && <FeaturePlanBox plan={pending.plan} turnOn name={setting.name} busy={busy} onConfirm={confirm} onCancel={leave} />}
          <p className="hint" role="status" aria-live="polite">
            {say}
          </p>
        </div>
      )}
    </div>
  );
}

interface RowProps {
  id: SettingId;
  /** What the setting is now: null while it is asked for; left out where the control of the row shows it (a select, a pair of keys). */
  now?: string | null;
  /** The control sits in the row, and nothing folds. */
  inline?: boolean;
  /** Why the row has nothing to change in this install; it is then a line with no key. */
  why?: string | null;
  /** The row was closed: the moment to ask for its value again. */
  onClose?(): void;
  children?: ReactNode;
}

export function Row({ id, now, inline = false, why = null, onClose, children }: RowProps): ReactElement {
  const setting = settingById(id);
  // a row with no feature is always on ('' is the id of none)
  const on = useFeature(setting.feature ?? '');
  const [open, setOpen] = useState(false);
  // the block is drawn the first time the row opens and stays, so that what was typed in it is still there when the row, or its group, is shown again
  const [opened, setOpened] = useState(false);
  // the feature was turned on by the switch of this row
  const mine = useRef(false);
  const [cameOn, setCameOn] = useState(false);
  useEffect(() => {
    // the block went with the row when its feature went off: the row that comes back is closed, and its key says so
    if (!on) {
      setOpen(false);
      setOpened(false);
    }
    const here = on && mine.current;
    mine.current = false;
    setCameOn(here);
    // the switch that was pressed is gone with the off row: the keyboard goes on at the row that took its place, not at the top of the page
    const row = document.querySelector<HTMLElement>(`.lay-row[data-row="${id}"]`);
    if (here && row !== null && document.activeElement === document.body) focusRow(row);
  }, [on, id]);
  if (!on && setting.feature !== null) return <OffRow setting={setting} feature={setting.feature} mine={mine} />;
  // said once the feature is on: the line of the off row went with it (a sibling of the row: a closed fold hides what is in it)
  const status = cameOn && (
    <p className="sr-only" role="status">
      {setting.name} is on.
    </p>
  );
  // a long value is cut in the middle for the eye; the whole of it is in the title and is what a screen reader reads
  const cut = cutMiddle(now ?? '…');
  const value =
    now === undefined ? null : cut === (now ?? '…') ? (
      <span className="lay-row-now">{cut}</span>
    ) : (
      <span className="lay-row-now" title={now ?? undefined}>
        <span aria-hidden="true">{cut}</span>
        <span className="sr-only">{now}</span>
      </span>
    );
  if (inline || why !== null) {
    return (
      <>
        {/* tabIndex: a row with nothing to press can still be where the search leaves the keyboard */}
        <div className="lay-row" data-row={id} tabIndex={-1}>
          <div className="lay-row-line">
            <Text setting={setting} why={why} />
            <span className="lay-row-control">
              {value}
              {why === null && children}
            </span>
          </div>
        </div>
        {status}
      </>
    );
  }
  return (
    <>
      <details
        className="lay-row"
        data-row={id}
        onToggle={(e) => {
          // a fold inside the block has a toggle of its own
          if (e.target !== e.currentTarget) return;
          setOpen(e.currentTarget.open);
          if (e.currentTarget.open) setOpened(true);
          else onClose?.();
        }}
      >
        <summary className="lay-row-line">
          <Text setting={setting} />
          {value}
          <Button asChild>
            <span className="lay-row-edit" data-kind="quiet" aria-hidden="true">
              {/* on a phone the arrow alone: the words of the row get the width (layout.css) */}
              <span className="lay-row-verb">{open ? 'Close' : setting.verb}</span>
              <HugeiconsIcon icon={open ? ArrowUp01Icon : ArrowDown01Icon} className="size-3.5" aria-hidden="true" />
            </span>
          </Button>
        </summary>
        {opened && <div className="lay-row-body">{children}</div>}
      </details>
      {status}
    </>
  );
}
