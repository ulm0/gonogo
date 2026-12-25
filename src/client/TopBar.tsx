/**
 * The top bar (docs/ui-semantic.md, "The top bar"): the logo and the version as a key, the link lamp, Rooms, Comms, a Work menu, a visible "Jump to…" field and a ⋯ menu.
 * One row at 1280 px. On a phone the same things: the bar has logo, version, lamp, Rooms and Jump; a bar at the bottom has Room, Comms, Work and More.
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { ArrowDown01Icon, MoreHorizontalIcon, Search01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { DOCS_URL } from '../shared/protocol.js';
import * as api from './api.js';
import { CheckNow } from './CheckNow.js';
import { Pop } from './Pop.js';
import { MAIN_PATH, ROOMS_PATH, setPublicOrigin } from './base.js';
import { commsName, unreadText } from './inbox.js';
import { useNeeds } from './NeedsYou.js';
import { CHANGELOG_URL, inMain, ROLLOUT_SHOW, useNewer, useRolloutDismissed } from './newer.js';
import { activeOf, activeText } from './plan.js';
import { showComms, showLivery, showLog, showLoop, showMissions, showPlan, showRoom, showRules, showWindow, useStore } from './store.js';
import { noStripFor } from './selfupdate.js';
import { VIEW_NAMES } from './shell.js';
import { versionLabel } from './topbarModel.js';
import logo from '../../docs/brand/lockup.svg';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import { cn } from '@/lib/utils.js';
import { GROW_CLASS, MARK_CLASS, MARK_NAME_CLASS, TOPBAR_CLASS } from '../shared/controls.js';

function LinkLamp(): ReactElement {
  const connection = useStore((s) => s.connection);
  const text = connection === 'open' ? 'LINK UP' : connection === 'connecting' ? 'CONNECTING' : 'LINK DOWN';
  return (
    <span className="lamp flex-none whitespace-nowrap" role="status" data-link={connection === 'open' ? 'up' : connection === 'connecting' ? 'wait' : 'down'}>
      <span className="led" data-on={connection === 'open'} data-blink={connection === 'connecting'} aria-hidden="true" />
      {/* a phone shows the light alone while the link is up; its word when it is not (the light alone would be colour alone for those two states) */}
      <span className={connection === 'open' ? 'max-[699px]:sr-only' : undefined}>{text}</span>
    </span>
  );
}

/** The small count of the Flight Plan: the tasks that are being worked on or are stuck. Saffron when one is blocked. */
function PlanCount(): ReactElement | null {
  const tasks = useStore((s) => s.tasks);
  const active = activeOf(tasks);
  if (active.doing + active.blocked === 0) return null;
  return (
    <Badge data-tone={active.blocked > 0 ? 'amber' : 'quiet'} aria-label={activeText(active)}>
      {active.doing + active.blocked}
    </Badge>
  );
}

/**
 * The small count of the Comms key, from any page: what waits on the Director first (a console asking, a hire request, a handoff, a message that asks: the Needs you list), else what he has
 * not read. The server keeps the unread count, so the phone and the desk show the same. The words are in the name of the key, so the number is not read twice.
 */
function UnreadCount(): ReactElement | null {
  const unread = useStore((s) => s.downlink.unread);
  const { n } = useNeeds();
  const shown = n > 0 ? n : unread;
  if (shown === 0) return null;
  return (
    <Badge data-tone="amber" aria-hidden="true">
      {shown}
    </Badge>
  );
}


/** The version, as a key: whether this install is current, CHECK NOW, and what is out. In another room Update is main's, so it links there. */
function VersionButton({ phone }: { phone: boolean }): ReactElement | null {
  const info = useStore((s) => s.info);
  const newer = useNewer();
  const rollout = useStore((s) => s.rollout);
  const dismissed = useRolloutDismissed();
  const canUpdate = useStore((s) => s.rollout?.canUpdate === true);
  const canUndo = useStore((s) => s.rollout?.update?.undo === true);
  const installing = useStore((s) => ['running', 'reloading', 'handed-off'].includes(s.rollout?.update?.state ?? ''));
  const selfUpdate = useStore((s) => s.rollout?.selfUpdate === true);
  const [undoError, setUndoError] = useState<string | null>(null);
  // one line of confirmation for what stops agents and is not asked elsewhere: UNDO, and an update that is not a container's (a container's is asked by the strip)
  const [ask, setAsk] = useState<'update' | 'undo' | null>(null);
  // the webhook addresses the page shows use the public address when the Director gave one (docs/expose-spec.md)
  setPublicOrigin(info?.publicUrl);
  if (info === null) return null;
  const label = versionLabel(info.version, newer, phone);
  // 320 px on a phone too: ! wins over the phone sheet's width (layout.css), as the old rule did by its weight
  return (
    <Pop className="[&_.lay-pop]:w-80! [&_[data-slot=button]]:tabular-nums" name={label.name} label={label.text}>
      {(close) => {
        // the strip under the top bar already has the Update key while it is shown (it is dismissed in this browser, or it is not): the version key then points to it, so no key is there twice
        const noStrip = newer !== null && !installing && noStripFor(inMain, rollout, dismissed, newer);
        return (
        <div>
          <p className="m-0 flex items-center justify-between gap-2">
            gonogo {info.version} <Badge data-tone={newer === null ? 'go' : 'amber'}>{newer === null ? 'up to date' : 'update available'}</Badge>
          </p>
          {newer !== null && <p className="hint">{newer} is out.{noStrip ? ' Updating stops every agent while it installs, and it can be undone.' : ' The Update key is in the strip under the top bar.'}</p>}
          {inMain && <CheckNow />}
          {undoError !== null && (
            <p className="error" role="alert">
              {undoError}
            </p>
          )}
          {ask !== null && (
            <div className="flex flex-col gap-2" role="alertdialog" aria-label={ask === 'undo' ? 'UNDO the last update' : `Update to ${newer}`}>
              <p>
                {ask === 'undo'
                  ? 'UNDO stops every agent and goes back to the version before this update.'
                  : `Update to ${newer}? It installs the new version and reloads gonogo; the agents stop while it reloads unless gonogo runs with --pty-host.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  data-kind="primary"
                  onClick={() => {
                    setAsk(null);
                    if (ask === 'update') {
                      window.dispatchEvent(new CustomEvent(ROLLOUT_SHOW, { detail: { start: true } }));
                      close();
                    } else {
                      setUndoError(null);
                      api.undoUpdate().then(close, (e: unknown) => setUndoError(e instanceof Error ? e.message : String(e)));
                    }
                  }}
                >
                  {ask === 'undo' ? 'UNDO now' : 'Update now'}
                </Button>
                <Button type="button" data-kind="quiet" onClick={() => setAsk(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2" hidden={ask !== null}>
            {newer !== null && noStrip && (
              inMain ? (
                <Button
                  type="button"
                  data-kind="primary"
                  onClick={() => {
                    if (canUpdate && !selfUpdate) {
                      setAsk('update');
                      return;
                    }
                    window.dispatchEvent(new CustomEvent(ROLLOUT_SHOW, { detail: { start: canUpdate } }));
                    close();
                  }}
                >
                  {canUpdate ? `Update to ${newer}` : 'How to update'}
                </Button>
              ) : (
                <Button asChild><a data-kind="primary" href={`${MAIN_PATH}?update`}>
                  Open main to update
                </a></Button>
              )
            )}
            {canUndo && inMain && (
              <Button
                type="button"
                data-kind="quiet"
                onClick={() => setAsk('undo')}
              >
                UNDO the last update
              </Button>
            )}
            <Button asChild><a data-kind="quiet" href={CHANGELOG_URL} target="_blank" rel="noreferrer noopener">
              What&apos;s new
            </a></Button>
          </div>
        </div>
        );
      }}
    </Pop>
  );
}

/** A key of a menu: it shows its view and closes the menu. */
function Item({ label, run, close, aria, count }: { label: string; run(): void; close(): void; aria?: string; count?: ReactElement | null }): ReactElement {
  return (
    <Button
      type="button"
      className="w-full justify-start text-left"
      data-kind="quiet"
      aria-label={aria}
      onClick={() => {
        run();
        close();
      }}
    >
      {label}
      {count}
    </Button>
  );
}

function WorkMenu({ phone, up = false }: { phone: boolean; up?: boolean }): ReactElement {
  const off = useStore((s) => s.features);
  const goBrief = (): void => {
    showLoop();
    // The brief box is at the foot of the loop (its field has the class `brief-input`); it exists once the loop has rendered.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.brief-input')?.focus());
  };
  return (
    <Pop label={<>Work <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" aria-hidden="true" /></>} name="Work" up={up} align="start">
      {(close) => (
        <div className="flex flex-col gap-1" role="group" aria-label="Work">
          {phone && <Item label="Brief" aria="Brief FLIGHT" run={goBrief} close={close} />}
          {!off.includes('missions') && <Item label={VIEW_NAMES.missions} run={showMissions} close={close} />}
          {!off.includes('flight-plan') && <Item label={VIEW_NAMES.plan} run={showPlan} close={close} count={<PlanCount />} />}
          {!off.includes('mission-log') && <Item label={VIEW_NAMES.log} run={showLog} close={close} />}
          {!off.includes('launch-window') && <Item label={VIEW_NAMES.window} run={showWindow} close={close} />}
        </div>
      )}
    </Pop>
  );
}

function MoreMenu({ up = false }: { up?: boolean }): ReactElement {
  const off = useStore((s) => s.features);
  return (
    <Pop label={up ? 'More' : <HugeiconsIcon icon={MoreHorizontalIcon} className="size-4" aria-hidden="true" />} name="More" up={up} align="end">
      {(close) => (
        <div className="flex flex-col gap-1" role="group" aria-label="More">
          <Item label={VIEW_NAMES.rules} run={showRules} close={close} />
          {!off.includes('livery') && <Item label={VIEW_NAMES.livery} run={showLivery} close={close} />}
          <Button asChild><a className="w-full justify-start text-left" data-kind="quiet" href={DOCS_URL} target="_blank" rel="noreferrer noopener">
            Docs
          </a></Button>
        </div>
      )}
    </Pop>
  );
}

export function TopBar({ phone, onPanel }: { phone: boolean; onPanel(): void }): ReactElement {
  const unread = useStore((s) => s.downlink.unread);
  const { n: needs } = useNeeds();
  const view = useStore((s) => s.view);
  return (
    <header className={cn(TOPBAR_CLASS, '[&_[data-slot=button]]:flex-none [&_[data-slot=button]]:whitespace-nowrap')}>
      <h1 className={MARK_CLASS} aria-label="gonogo">
        <img className={MARK_NAME_CLASS} src={logo} alt="" aria-hidden="true" />
      </h1>
      <VersionButton phone={phone} />
      <span className={GROW_CLASS} />
      <LinkLamp />
      {/* a round key on a phone: the bar has no room for the word beside the logo, the version, the lamp and Jump */}
      {phone ? (
        <Button asChild><a className="w-11 flex-none p-0 text-[18px]" data-kind="quiet" href={ROOMS_PATH} aria-label="Rooms" title="Rooms">
          <span className="size-4 [background:linear-gradient(currentColor,currentColor)_0_0/7px_7px_no-repeat,linear-gradient(currentColor,currentColor)_100%_0/7px_7px_no-repeat,linear-gradient(currentColor,currentColor)_0_100%/7px_7px_no-repeat,linear-gradient(currentColor,currentColor)_100%_100%/7px_7px_no-repeat]" aria-hidden="true" />
        </a></Button>
      ) : (
        <>
          <Button asChild><a data-kind="quiet" href={ROOMS_PATH}>
            Rooms
          </a></Button>
          <Button type="button" data-kind="quiet" aria-label={commsName(unread, needs)} aria-current={view === 'comms' ? 'page' : undefined} onClick={() => showComms()}>
            {VIEW_NAMES.comms}
            <UnreadCount />
          </Button>
          <WorkMenu phone={false} />
        </>
      )}
      <Button type="button" className="min-w-[200px] justify-start max-[700px]:min-w-0" data-kind="quiet" aria-label="Jump to… an agent, a view or an action" aria-keyshortcuts="Meta+K Control+K" onClick={onPanel}>
        <HugeiconsIcon icon={Search01Icon} className="size-3.5" aria-hidden="true" />
        <span className="flex-1 text-left">{phone ? 'Jump' : 'Jump to…'}</span>
        <kbd className="[font:inherit] text-[11px] text-muted-foreground max-[700px]:hidden">⌘K</kbd>
      </Button>
      {!phone && <MoreMenu />}
    </header>
  );
}

/** A phone's bottom bar: Room, Comms, Work, More. */
export function PhoneBar(): ReactElement {
  const view = useStore((s) => s.view);
  const unread = useStore((s) => s.downlink.unread);
  const { n: needs } = useNeeds();
  // child selectors: the bar's own keys only; a menu's panel is not portalled, and its items keep their own padding and badges
  return (
    <nav className="phone-bar sticky bottom-0 mt-auto flex gap-[3px] bg-background px-1.5 pt-2 pb-3 [&>*]:flex-1 [&>[data-slot=button]]:relative [&>[data-slot=button]]:min-h-12 [&>[data-slot=button]]:min-w-11 [&>[data-slot=button]]:flex-[1_1_0] [&>[data-slot=button]]:gap-1 [&>[data-slot=button]]:rounded-[9px] [&>[data-slot=button]]:px-px [&>[data-slot=button]]:text-[11px] [&>[data-slot=button]]:tracking-normal [&>.lay-anchor>[data-slot=button]]:relative [&>.lay-anchor>[data-slot=button]]:min-h-12 [&>.lay-anchor>[data-slot=button]]:min-w-11 [&>.lay-anchor>[data-slot=button]]:flex-[1_1_0] [&>.lay-anchor>[data-slot=button]]:gap-1 [&>.lay-anchor>[data-slot=button]]:rounded-[9px] [&>.lay-anchor>[data-slot=button]]:px-px [&>.lay-anchor>[data-slot=button]]:text-[11px] [&>.lay-anchor>[data-slot=button]]:tracking-normal [&>.lay-anchor>[data-slot=button]]:w-full [&>[data-slot=button]>[data-slot=badge]]:absolute [&>[data-slot=button]>[data-slot=badge]]:m-0 [&>[data-slot=button]>[data-slot=badge]]:px-1.5 [&>[data-slot=button]>[data-slot=badge]]:py-px [&>[data-slot=button]>[data-slot=badge]]:top-[-8px] [&>[data-slot=button]>[data-slot=badge]]:right-1.5" aria-label="Sections">
      <Button type="button" data-kind={view === 'room' ? 'primary' : undefined} aria-current={view === 'room' ? 'page' : undefined} onClick={showRoom}>
        {VIEW_NAMES.room}
      </Button>
      <Button type="button" data-kind={view === 'comms' ? 'primary' : undefined} aria-label={commsName(unread, needs)} aria-current={view === 'comms' ? 'page' : undefined} onClick={() => showComms()}>
        {VIEW_NAMES.comms}
        <UnreadCount />
      </Button>
      <WorkMenu phone up />
      <MoreMenu up />
    </nav>
  );
}
