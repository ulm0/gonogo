/**
 * The top bar (docs/ui-semantic.md, "The top bar"): the logo and the version as a key, the link lamp, Rooms, Comms, a Work menu, a visible "Jump to…" field, Settings, Help and a ⋯ menu.
 * One row at 1280 px. On a phone the same things: the bar has logo, version, lamp, Rooms and Jump; a bar at the bottom has Room, Comms, Work, Settings and More.
 * The key of the view on show is filled; for a view of a menu both the menu's key and its line are.
 * In the Simple room the bar has Messages, Settings, Help and ⋯, which then holds everything else; a phone's bar has Room, Messages, Settings and More.
 */
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { ArrowDown01Icon, HelpCircleIcon, MoreHorizontalIcon, Search01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { DOCS_URL } from '../shared/protocol.js';
import * as api from './api.js';
import { CheckNow } from './CheckNow.js';
import { Pop } from './Pop.js';
import { LOGIN_PATH, MAIN_PATH, ROOMS_PATH, setPublicOrigin } from './base.js';
import { showHelp } from './help.js';
import { commsName, unreadText } from './inbox.js';
import { useNeeds } from './NeedsYou.js';
import { CHANGELOG_URL, inMain, ROLLOUT_SHOW, useNewer, useRolloutDismissed } from './newer.js';
import { activeOf, activeText } from './plan.js';
import { showBlackBox, showComms, showLivery, showLog, showLoop, showMissions, showPlan, showRoom, showRules, showWindow, useSimple, useStore } from './store.js';
import { LOGIN_ROW, openRules } from './rulesTarget.js';
import { noStripFor } from './selfupdate.js';
import { VIEW_NAMES } from './shell.js';
import type { View } from './shell.js';
import { versionLabel } from './topbarModel.js';
import logo from '../../docs/brand/lockup.svg';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import { cn } from '@/lib/utils.js';
import { GROW_CLASS, MARK_CLASS, MARK_NAME_CLASS, TOPBAR_CLASS } from '../shared/controls.js';

function LinkLamp(): ReactElement {
  const connection = useStore((s) => s.connection);
  return (
    <span className="lamp flex-none whitespace-nowrap" role="status" data-link={connection === 'open' ? 'up' : connection === 'connecting' ? 'wait' : 'down'}>
      <span className="led" data-on={connection === 'open'} data-blink={connection === 'connecting'} aria-hidden="true" />
      <span>{connection === 'open' ? 'Online' : connection === 'connecting' ? 'Connecting' : 'Offline'}</span>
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
  // shortcut: another room hears only of a newer version, not that nobody looked, so it says up to date with the check off: give /api/rooms that word when it misleads somebody
  const checked = !inMain || (rollout?.enabled === true && rollout.latest !== null);
  const label = versionLabel(info.version, newer, phone, checked);
  // 320 px on a phone too: ! wins over the phone sheet's width (layout.css), as the old rule did by its weight
  return (
    <Pop className="[&_.lay-pop]:w-80! [&_[data-slot=button]]:tabular-nums" name={label.name} label={label.text}>
      {(close) => {
        // the strip under the top bar already has the Update key while it is shown (it is dismissed in this browser, or it is not): the version key then points to it, so no key is there twice
        const noStrip = newer !== null && !installing && noStripFor(inMain, rollout, dismissed, newer);
        return (
        <div>
          <p className="m-0 flex items-center justify-between gap-2">
            gonogo {info.version} <Badge data-tone={newer !== null ? 'amber' : checked ? 'go' : 'quiet'}>{newer !== null ? 'update available' : checked ? 'up to date' : 'not checked'}</Badge>
          </p>
          {inMain && rollout?.enabled === false && <p className="hint">The update check is off: gonogo does not look for new versions.</p>}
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
function Item({ label, run, close, aria, count, current = false }: { label: string; run(): void; close(): void; aria?: string; count?: ReactElement | null; current?: boolean }): ReactElement {
  return (
    <Button
      type="button"
      className="w-full justify-start text-left"
      data-kind={current ? 'primary' : 'quiet'}
      aria-label={aria}
      aria-current={current ? 'page' : undefined}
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

/** The view on show, or null while the hire form is over it. */
const useHere = (): View | null => useStore((s) => (s.form === null ? s.view : null));
const WORK: readonly (View | null)[] = ['missions', 'plan', 'board', 'log', 'window'];
const MORE: readonly (View | null)[] = ['livery', 'blackbox'];

function WorkMenu({ phone, up = false }: { phone: boolean; up?: boolean }): ReactElement {
  const here = useHere();
  return (
    <Pop label={<>Work <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" aria-hidden="true" /></>} name="Work" up={up} align="start" current={WORK.includes(here)}>
      {(close) => (
        <div className="flex flex-col gap-1" role="group" aria-label="Work">
          <WorkItems phone={phone} close={close} />
        </div>
      )}
    </Pop>
  );
}

/** The views of the work, as lines of a menu. */
function WorkItems({ phone, close }: { phone: boolean; close(): void }): ReactElement {
  const off = useStore((s) => s.features);
  const here = useHere();
  const goBrief = (): void => {
    showLoop();
    // The brief box is at the foot of the loop (its field has the class `brief-input`); it exists once the loop has rendered.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.brief-input')?.focus());
  };
  return (
    <>
      {phone && <Item label="Brief" aria="Brief FLIGHT" run={goBrief} close={close} />}
      {!off.includes('missions') && <Item label={VIEW_NAMES.missions} run={showMissions} close={close} current={here === 'missions'} />}
      {!off.includes('flight-plan') && <Item label={VIEW_NAMES.plan} run={showPlan} close={close} current={here === 'plan'} count={<PlanCount />} />}
      {!off.includes('mission-log') && <Item label={VIEW_NAMES.log} run={showLog} close={close} current={here === 'log'} />}
      {!off.includes('launch-window') && <Item label={VIEW_NAMES.window} run={showWindow} close={close} current={here === 'window'} />}
    </>
  );
}

/** The way out, at the foot of the ⋯ menu. Drawn only where there is a login: without one the strip under the bar leads to the setup. */
function AccountItems({ close }: { close(): void }): ReactElement | null {
  const [account, setAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.authStatus().then((s) => live && setAccount(s.state === 'account'), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!account) return null;
  return (
    <>
      <Item
        label="Account"
        run={() => {
          openRules(LOGIN_ROW.group, LOGIN_ROW.row);
          showRules(LOGIN_ROW.group);
        }}
        close={close}
      />
      {/* no question first: the agents keep running and nothing is lost */}
      <Button type="button" className="w-full justify-start text-left" data-kind="quiet" onClick={() => api.authLogout().then(() => location.assign(LOGIN_PATH), (e: unknown) => setError(e instanceof Error ? e.message : String(e)))}>
        Log out
      </Button>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** In the Simple room it holds what the bar leaves out, and not what the bar has. */
function MoreMenu({ up = false, onPanel }: { up?: boolean; onPanel(): void }): ReactElement {
  const off = useStore((s) => s.features);
  const here = useHere();
  const simple = useSimple();
  const current = MORE.includes(here) || (simple && WORK.includes(here));
  return (
    <Pop label={up ? 'More' : <HugeiconsIcon icon={MoreHorizontalIcon} className="size-4" aria-hidden="true" />} name="More" up={up} align="end" current={current}>
      {(close) => (
        <div className="flex flex-col gap-1" role="group" aria-label="More">
          {simple && (
            <>
              <Item label="Jump to…" run={onPanel} close={close} />
              <Button asChild><a className="w-full justify-start text-left" data-kind="quiet" href={ROOMS_PATH}>
                Rooms
              </a></Button>
              <WorkItems phone={false} close={close} />
            </>
          )}
          {!off.includes('livery') && <Item label={VIEW_NAMES.livery} run={showLivery} close={close} current={here === 'livery'} />}
          <Item label={VIEW_NAMES.blackbox} run={showBlackBox} close={close} current={here === 'blackbox'} />
          {(!simple || up) && <Item label="Help" run={showHelp} close={close} />}
          <Button asChild><a className="w-full justify-start text-left" data-kind="quiet" href={DOCS_URL} target="_blank" rel="noreferrer noopener">
            Docs
          </a></Button>
          <AccountItems close={close} />
        </div>
      )}
    </Pop>
  );
}

/** Settings as a key of a bar, in the same place in both room views. `kind`: what the key is when its view is not on show. */
function SettingsKey({ kind }: { kind?: 'quiet' }): ReactElement {
  const here = useHere();
  return (
    <Button type="button" data-kind={here === 'rules' ? 'primary' : kind} aria-current={here === 'rules' ? 'page' : undefined} onClick={() => showRules()}>
      {VIEW_NAMES.rules}
    </Button>
  );
}

export function TopBar({ phone, onPanel }: { phone: boolean; onPanel(): void }): ReactElement {
  const unread = useStore((s) => s.downlink.unread);
  const { n: needs } = useNeeds();
  const here = useHere();
  const simple = useSimple();
  return (
    <header className={cn(TOPBAR_CLASS, '[&_[data-slot=button]]:flex-none [&_[data-slot=button]]:whitespace-nowrap')}>
      {/* not a heading: the title of the page is the view's */}
      <div className={MARK_CLASS}>
        <img className={MARK_NAME_CLASS} src={logo} alt="gonogo" />
      </div>
      <VersionButton phone={phone} />
      <span className={GROW_CLASS} />
      <LinkLamp />
      {!simple && (
        <Button asChild><a data-kind="quiet" aria-label="Rooms" href={ROOMS_PATH}>
          Rooms
        </a></Button>
      )}
      {!phone && (
        <>
          <Button type="button" data-kind={here === 'comms' ? 'primary' : 'quiet'} aria-label={commsName(unread, needs)} aria-current={here === 'comms' ? 'page' : undefined} onClick={() => showComms()}>
            {VIEW_NAMES.comms}
            <UnreadCount />
          </Button>
          {!simple && <WorkMenu phone={false} />}
        </>
      )}
      {!simple && (
        <Button type="button" className="min-w-[200px] justify-start max-[700px]:min-w-0" data-kind="quiet" aria-label="Jump to… an agent, a view or an action" aria-keyshortcuts="Meta+K Control+K" onClick={onPanel}>
          <HugeiconsIcon icon={Search01Icon} className="size-3.5 max-[699px]:hidden" aria-hidden="true" />
          <span className="flex-1 text-left">{phone ? 'Jump' : 'Jump to…'}</span>
          <kbd className="[font:inherit] text-[11px] text-muted-foreground max-[700px]:hidden">⌘K</kbd>
        </Button>
      )}
      {!phone && (
        <>
          <SettingsKey kind="quiet" />
          <Button type="button" data-kind="quiet" aria-label="Help" title="Help" onClick={showHelp}>
            <HugeiconsIcon icon={HelpCircleIcon} className="size-4" aria-hidden="true" />
          </Button>
          <MoreMenu onPanel={onPanel} />
        </>
      )}
    </header>
  );
}

/** A phone's bottom bar: Room, Comms, Work, Settings, More; the Simple room has no Work. */
export function PhoneBar({ onPanel }: { onPanel(): void }): ReactElement {
  const simple = useSimple();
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
      {!simple && <WorkMenu phone up />}
      <SettingsKey />
      <MoreMenu up onPanel={onPanel} />
    </nav>
  );
}
