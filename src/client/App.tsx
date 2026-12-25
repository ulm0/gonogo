import { StepUpDialog } from './StepUpDialog.js';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { RECONNECT_DELAYS_MS, RECONNECT_SERVER_GONE_AFTER } from '../shared/protocol.js';
import { Comms } from './Comms.js';
import type { StartupPolicy } from '../shared/protocol.js';
import { startNotifications } from './notify-browser.js';
import { startWorker } from './push-browser.js';
import * as api from './api.js';
import { BlackBox } from './BlackBox.js';
import { FlightPlan } from './FlightPlan.js';
import { Missions } from './Missions.js';
import { RoomDesktop } from './RoomLayout.js';
import { RoomScreen } from './RoomScreen.js';
import { Hangar } from './Hangar.js';
import { HireForm } from './HireForm.js';
import { LaunchWindow } from './LaunchWindow.js';
import { Livery } from './Livery.js';
import { MissionLog } from './MissionLog.js';
import { Recorder } from './Recorder.js';
import { PlotBoard } from './PlotBoard.js';
import { PatchPanel } from './PatchPanel.js';
import { BRIEF_SHOW } from './Brief.js';
import { BriefDialog } from './BriefDialog.js';
import { HelpDialog } from './HelpDialog.js';
import { HELP_SHOW } from './help.js';
import { FlightRules } from './Rules.js';
import { isBriefKey, isPanelKey, VIEW_FEATURE, VIEW_NAMES } from './shell.js';
import { PhoneConsoleScreen, useAgentList, usePhone, useSeats } from './RoomView.js';
import { createAnnouncer } from './room.js';
import { useFeature, useStore } from './store.js';
import { agentCounts, stripHidden, UPDATE_TRUST_TEXT, updateDialogText, verifyPanel } from './selfupdate.js';
import { BASE, goesToLogin, LOGIN_TRIED_KEY, loginAddress, MAIN_PATH } from './base.js';
import { copyText } from './uplink.js';
import { SERVER_GONE_TEXT } from './wording.js';
import { EngineStrip } from './EngineUpdates.js';
import { inMain, ROLLOUT_SHOW, setRolloutDismissed, useNewer, useRolloutDismissed } from './newer.js';
import { ExposureBanner } from './ExposureBanner.js';
import { SetupStrip } from './SetupStrip.js';
import { PhoneBar, TopBar } from './TopBar.js';
import './shell.css';
import { Button } from '@/ui/button.js';

/* ---- system states (System.dc.html) ---- */

function Unauthorized(): ReactElement {
  // the address gonogo prints has the key of the first setup in it: once a login exists that key is refused, and the tab says so instead of a bare refusal
  const oldLink = api.hadSetupLink();
  // not signed in is a step to take, not a failure: the tab goes to the login (it lands in the room again after it), and says so meanwhile
  useEffect(() => {
    if (oldLink) return;
    try {
      if (!goesToLogin(sessionStorage.getItem(LOGIN_TRIED_KEY), Date.now())) return;
      sessionStorage.setItem(LOGIN_TRIED_KEY, String(Date.now()));
    } catch {
      // no session storage: the key below is the way
      return;
    }
    location.replace(loginAddress(BASE, location.hash));
  }, [oldLink]);
  return (
    <main className="system">
      <section className="system-slab module" aria-label="Not signed in">
        <p className="label system-label">
          <span className="led" aria-hidden="true" />
          Login
        </p>
        <h1 className="disp system-word" data-ghost="true">
          SIGNED OUT
        </h1>
        <p className="system-lead">{oldLink ? 'This link was for the first setup.' : 'This tab is not signed in.'}</p>
        <p className="system-text">
          {oldLink ? 'A login exists now: sign in with your name and password. The address with # in it opens gonogo only until the login is set up.' : 'Log in with your account. Before an account is set up, open the address gonogo printed when it started: the part after # is the key.'}
        </p>
        <p className="system-actions">
          <Button asChild><a data-kind="primary" href={loginAddress(BASE, location.hash)}>
            {oldLink ? 'SIGN IN' : 'LOG IN'}
          </a></Button>
        </p>
      </section>
    </main>
  );
}

function Standby(): ReactElement {
  return (
    <main className="system">
      <section className="system-slab module" aria-label="Loading">
        <p className="label system-label">Loading</p>
        <h1 className="disp system-word" data-ghost="true">
          STANDBY
        </h1>
        <div className="system-steps" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="system-lead" role="status">
          Bringing up the room.
        </p>
        <p className="system-text muted">No agents are drawn until the server says who is hired.</p>
      </section>
    </main>
  );
}

const retryText = (failed: number): string => `Trying again in ${RECONNECT_DELAYS_MS[Math.min(failed, RECONNECT_DELAYS_MS.length - 1)] / 1000} s, attempt ${failed}.`;

function ServerGone(): ReactElement {
  const failed = useStore((s) => s.failedAttempts);
  return (
    <main className="system">
      <section className="system-slab module flood" data-tone="amber" aria-label="Server gone">
        <p className="label system-label">
          <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
          Loss of signal
        </p>
        <h1 className="disp system-word">LOS</h1>
        <p className="system-lead" role="status">
          The server stopped answering.
        </p>
        <p className="system-text">{`Is gonogo still running? ${retryText(failed)}`}</p>
        <div>
          <Button type="button" data-kind="primary" data-size="big" onClick={api.retryNow}>
            Retry now
          </Button>
        </div>
      </section>
    </main>
  );
}

/** The server answered, but this page threw while it took in the state: the error, not "the server stopped answering", so a report names the cause. */
function ClientError({ error }: { error: { message: string; details: string } }): ReactElement {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <main className="system" data-system="nogo">
      <section className="system-slab module flood" data-tone="nogo" aria-label="Client error">
        <p className="label system-label">
          <span className="led" data-on="true" aria-hidden="true" />
          Client error
        </p>
        <h1 className="disp system-word">NO-GO</h1>
        <p className="system-lead" role="alert">{`CLIENT ERROR: ${error.message}`}</p>
        <p className="system-text">The server answered, but this page failed to show it. Copy the details into a report.</p>
        <p className="system-actions">
          <Button type="button" data-kind="primary" onClick={() => void copyText(error.details).then(setCopied)}>
            {copied === true ? 'Copied' : copied === false ? 'Copy failed' : 'Copy details'}
          </Button>{' '}
          <Button type="button" data-kind="quiet" onClick={api.retryNow}>
            Retry now
          </Button>
        </p>
      </section>
    </main>
  );
}

/** Known state, but the server has not answered for a while: the room stays (it is the last truth we have) and says so. */
function GoneStrip(): ReactElement | null {
  const gone = useStore((s) => s.connection === 'reconnecting' && s.failedAttempts >= RECONNECT_SERVER_GONE_AFTER);
  if (!gone) return null;
  return (
    <p className="gone-strip flood" data-tone="amber" role="status">
      <span className="led" data-on="true" data-blink="true" aria-hidden="true" />
      {SERVER_GONE_TEXT}{' '}
      <Button type="button" data-kind="quiet" onClick={api.retryNow}>
        Retry now
      </Button>
    </p>
  );
}


/**
 * The same note in a room other than main. Its Update key lives in main (it asks before it stops every agent of main, with their count), so
 * here the key opens main with its strip shown; nothing is updated from this page. Dismissed for that version, like main's, in this browser.
 */
function OtherRoomStrip(): ReactElement | null {
  const info = useStore((s) => s.info);
  const latest = useNewer();
  const dismissed = useRolloutDismissed();
  if (inMain || latest === null || info === null || dismissed === latest) return null;
  return (
    <aside className="rollout-strip" aria-label="Update">
      <span>
        gonogo {latest} is out (this is {info.version}). Update it from the main room.
      </span>
      <Button asChild><a href={`${MAIN_PATH}?update`}>
        Open main to update
      </a></Button>
      <Button
        type="button"
        data-kind="quiet"
        onClick={() => {
          setRolloutDismissed(latest);
        }}
      >
        Dismiss
      </Button>
    </aside>
  );
}

/**
 * Rollout: a quiet note when a newer gonogo is out, with the way to update the install this one is (the command is shown; with an npm or pnpm
 * global install, or a container with an update hook, an Update button runs it). Never without that click. Dismissed for that version, in this browser only.
 */
function RolloutStrip(): ReactElement | null {
  const rollout = useStore((s) => s.rollout);
  const dismissed = useRolloutDismissed();
  const [copied, setCopied] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const code = useRef<HTMLElement | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [policy, setPolicy] = useState<StartupPolicy | null>(null);
  const agents = useStore((s) => s.agents);
  const strip = useRef<HTMLElement | null>(null);
  // the version key asks for the update itself (detail.start), not only for the strip: one click there, then the one confirmation here
  const startRef = useRef<(() => void) | null>(null);
  // set again by the render that shows the strip: a render that returns nothing leaves it empty, so a request that outlives the strip never starts an update by itself
  startRef.current = null;
  const [wantStart, setWantStart] = useState(false);
  useEffect(() => {
    const show = (event?: Event): void => {
      setRolloutDismissed('');
      if ((event as CustomEvent<{ start?: boolean }> | undefined)?.detail?.start === true) setWantStart(true);
      requestAnimationFrame(() => strip.current?.focus());
    };
    // opened from another room's note: show the strip at once
    if (inMain && location.search === '?update') show();
    window.addEventListener(ROLLOUT_SHOW, show);
    return () => window.removeEventListener(ROLLOUT_SHOW, show);
  }, []);
  useEffect(() => {
    if (wantStart) {
      setWantStart(false);
      startRef.current?.();
    }
  }, [wantStart, dismissed, rollout]);
  const update = rollout?.update;
  const busy = update !== undefined && (update.state === 'running' || update.state === 'reloading' || update.state === 'handed-off');
  // what the last Docker self-update left (done, rolled back) is shown after the restart, when the new version is no longer "newer"
  const result = update !== undefined && (update.state === 'done' || (update.state === 'failed' && !(rollout?.newer ?? false)));
  if (rollout === null || stripHidden(rollout, dismissed)) return null;
  const { command } = rollout;
  const latest = rollout.latest ?? update?.version ?? '';
  const inContainer = rollout.selfUpdate === true;
  // an image gonogo could not vouch for (the check was refused, or the image has no signature): said once, short, with the way on
  const failedVerify = update?.state === 'failed' && (update.verify === 'unattested' || update.verify === 'unchecked') && rollout.newer && !busy ? update.verify : null;
  const panelText = failedVerify === null ? null : verifyPanel(failedVerify);
  const press = (): void => {
    if (busy) return;
    setError(null);
    if (!inContainer) {
      api.startUpdate(latest).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
      return;
    }
    // a container update stops every agent: say so, with the autostart state, and ask once more
    setConfirming(true);
    api.startupSettings().then((found) => setPolicy(found.policy), () => setPolicy(null));
  };
  startRef.current = press;
  return (
    <aside className="rollout-strip" aria-label="Update" ref={strip} tabIndex={-1}>
      {rollout.newer && (
        <span>
          gonogo {latest} is out (this is {rollout.current}).{rollout.canUpdate === true ? '' : ' To update, run:'}
        </span>
      )}
      {rollout.canUpdate !== true && <code ref={code}>{command}</code>}
      {rollout.canUpdate === true && rollout.newer && failedVerify === null && !confirming && (
        <Button type="button" aria-disabled={busy || undefined} onClick={press}>
          Update to {latest}
        </Button>
      )}
      {confirming && !busy && (
        <div className="rollout-confirm" role="alertdialog" aria-label={`Update to ${latest}`}>
          <p>{updateDialogText(latest, agentCounts(Object.values(agents).map((a) => a.state)), policy)}</p>
          <details className="rollout-fold">
            <Button asChild><summary data-kind="quiet">
              What this runs
            </summary></Button>
            <p>{UPDATE_TRUST_TEXT}</p>
          </details>
          <Button
            type="button"
            data-kind="primary"
            onClick={() => {
              setConfirming(false);
              api.startUpdate(latest).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
            }}
          >
            Update now
          </Button>
          <Button type="button" data-kind="quiet" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      )}
      {failedVerify !== null && panelText !== null && (
        <div className="rollout-confirm" role="alert">
          <p>{panelText.problem}</p>
          {panelText.fix !== null && (
            <details className="rollout-fix">
              <Button asChild><summary data-kind="quiet">
                How to fix
              </summary></Button>
              <p>{panelText.fix}</p>
            </details>
          )}
          <Button type="button" onClick={() => api.startUpdate(latest, true).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))}>
            {panelText.button}
          </Button>
        </div>
      )}
      {update?.undo === true && (
        <Button type="button" aria-disabled={busy || undefined} onClick={() => api.undoUpdate().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))}>
          UNDO
        </Button>
      )}
      {rollout.canUpdate !== true && (
        <Button
          type="button"
          data-kind="quiet"
          onClick={() =>
            // Without a clipboard (plain http from another machine) the command is selected, to copy by hand.
            void copyText(command).then((ok) => {
              setCopied(ok);
              if (!ok && code.current !== null) window.getSelection()?.selectAllChildren(code.current);
            })
          }
        >
          {copied === null ? 'Copy' : copied ? 'Copied' : 'Not copied'}
        </Button>
      )}
      <Button
        type="button"
        data-kind="quiet"
        onClick={() => {
          setRolloutDismissed(latest);
        }}
      >
        Dismiss
      </Button>
      {rollout.installNote !== undefined && rollout.installNote !== '' && (
        <details className="rollout-fold rollout-note">
          <Button asChild><summary data-kind="quiet">
            About this install
          </summary></Button>
          <p>{rollout.installNote}</p>
        </details>
      )}
      {error !== null && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
      {update !== undefined && update.state !== 'idle' && failedVerify === null && (
        <div className="rollout-progress" role="status">
          <span>{update.note}</span>
          {update.tail.length > 0 && (
            <details>
              <summary>Installer output</summary>
              <pre>{update.tail.join('\n')}</pre>
            </details>
          )}
          {update.rollback !== null && (
            <span>
              To go back: <code>{update.rollback}</code>, then reload.
            </span>
          )}
        </div>
      )}
    </aside>
  );
}

/* ---- the live region ---- */

/** `n` changes with every write, so the same words twice in a row are read twice. */
function LiveRegion(): ReactElement {
  const list = useAgentList();
  const { legends } = useSeats();
  const unread = useStore((s) => s.downlink.unread);
  const poll = useStore((s) => s.poll);
  const limit = useStore((s) => s.governor.limit);
  const relief = useStore((s) => s.relief.length);
  const [out, setOut] = useState({ n: 0, text: '' });
  const [announcer] = useState(() => createAnnouncer((text) => setOut((o) => ({ n: o.n + 1, text }))));
  useEffect(() => announcer.update({ agents: list, unread, poll, limit, relief }, legends), [announcer, list, unread, poll, limit, relief, legends]);
  useEffect(() => {
    announcer.resume();
    return () => announcer.stop();
  }, [announcer]);
  return (
    <p className="sr-only" role="status" aria-live="polite">
      <span key={out.n}>{out.text}</span>
    </p>
  );
}

/* ---- page ---- */

function Screen({ phone }: { phone: boolean }): ReactElement {
  const form = useStore((s) => s.form);
  const shown = useStore((s) => s.view);
  const off = useStore((s) => s.features);
  // a view whose feature was switched off while it was open falls back to the Room
  const owner = VIEW_FEATURE[shown];
  const view = owner !== undefined && off.includes(owner) ? 'room' : shown;
  const activity = useStore((s) => s.activity);
  const agents = useStore((s) => s.agents);
  const list = useAgentList();
  if (form !== null) return <HireForm />;
  if (view === 'comms') return <Comms />;
  if (view === 'window') return <LaunchWindow />;
  if (view === 'plan') return <FlightPlan />;
  if (view === 'log') return <MissionLog />;
  if (view === 'livery') return <Livery />;
  if (view === 'hangar') return <Hangar />;
  if (view === 'recorder') return <Recorder />;
  if (view === 'board') return <PlotBoard />;
  if (view === 'blackbox') return <BlackBox />;
  if (view === 'rules') return <FlightRules />;
  if (view === 'missions') return <Missions />;
  return (
    <>
      {/* every other view shows its name as its title; the room shows none */}
      <h1 className="sr-only">{VIEW_NAMES.room}</h1>
      {phone ? <RoomScreen phone /> : <RoomDesktop />}
    </>
  );
}

/** The room's Brief box (YourConsole), when it is on the page and can be typed in; `flight`: and only while it writes to FLIGHT. */
const roomBrief = (flight = false): HTMLTextAreaElement | null => document.querySelector<HTMLTextAreaElement>(`.your-console ${flight ? '[data-flight] ' : ''}.brief-input:not(:disabled)`);

function Office(): ReactElement {
  const phone = usePhone();
  const form = useStore((s) => s.form);
  const consoleOpen = useStore((s) => s.consoleOpen);
  const view = useStore((s) => s.view);
  // one dialog at a time: a key pressed while any dialog is open (these three, step-up, Select text) does nothing (the Patch Panel has a Brief FLIGHT line)
  const [modal, setModal] = useState<'panel' | 'brief' | 'help' | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const want = isPanelKey(e) ? 'panel' : isBriefKey(e) ? 'brief' : null;
      // a key that ends an input-method composition is not a shortcut
      if (want === null || e.isComposing) return;
      // also stops the browser's own Ctrl+B (Firefox: the bookmarks sidebar)
      e.preventDefault();
      // every house Dialog marks its content so; a Popover is role=dialog too, so that role is not asked
      if (document.querySelector('[data-slot="dialog-content"]') !== null) return;
      if (want === 'brief') brief(false);
      else setModal(want);
    };
    // in the room the Brief box is on the page: the key goes to it instead of opening the same box in a dialog; a box that writes to another agent is not the one asked for
    const brief = (dialog: boolean): void => {
      const box = dialog ? null : roomBrief(true);
      if (box !== null) box.focus();
      else setModal('brief');
    };
    const onBrief = (e: Event): void => brief((e as CustomEvent).detail !== null);
    const onHelp = (): void => {
      if (document.querySelector('[data-slot="dialog-content"]') === null) setModal('help');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(HELP_SHOW, onHelp);
    window.addEventListener(BRIEF_SHOW, onBrief);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(HELP_SHOW, onHelp);
      window.removeEventListener(BRIEF_SHOW, onBrief);
    };
  }, []);
  const close = (): void => setModal(null);
  const patch = (
    <>
      <PatchPanel open={modal === 'panel'} onClose={close} onBrief={() => setModal('brief')} />
      <BriefDialog open={modal === 'brief'} onClose={close} />
      <HelpDialog open={modal === 'help'} onClose={close} />
    </>
  );
  // A console open on a phone is a full screen with its own header and no bottom bar.
  if (phone && consoleOpen && form === null && view === 'room') {
    return (
      <>
        <PhoneConsoleScreen />
        <LiveRegion />
        {patch}
      </>
    );
  }
  return (
    <>
      {view === 'room' && form === null && (
        <a
          className="skip-link"
          href="#brief"
          onClick={(event) => {
            event.preventDefault();
            roomBrief()?.focus();
          }}
        >
          Skip to the Brief box
        </a>
      )}
      <TopBar phone={phone} onPanel={() => setModal('panel')} />
      <SetupStrip />
      <ExposureBanner />
      <GoneStrip />
      <RolloutStrip />
      <OtherRoomStrip />
      <EngineStrip />
      <Screen phone={phone} />
      {phone && form === null && <PhoneBar onPanel={() => setModal('panel')} />}
      <LiveRegion />
      {patch}
    </>
  );
}

export function App(): ReactElement {
  // the counts of Knowledge anchors on the tiles: asked again when the log changes (an agent's Stop makes the server say so)
  const anchorsOn = useFeature('knowledge-anchors');
  // before the first state the page does not know which features are off (it assumes none); the route of an off feature answers 404, which the console would show
  const known = useStore((s) => s.info !== null);
  const logRev = useStore((s) => s.log.rev);
  useEffect(() => {
    if (anchorsOn && known) void api.loadKnowledge();
  }, [anchorsOn, known, logRev]);
  // browser notifications and the unread count in the tab title: the switch is in Flight Rules, and nothing asks for permission here
  useEffect(() => startNotifications(), []);
  // the service worker of the installed app (shell and push): only where the browser allows one
  useEffect(() => startWorker(), []);
  const connection = useStore((s) => s.connection);
  const loading = useStore((s) => s.info === null);
  const gone = useStore((s) => s.failedAttempts >= RECONNECT_SERVER_GONE_AFTER);
  const clientError = useStore((s) => s.clientError);
  return (
    <div className="app">
      {clientError !== null ? <ClientError error={clientError} /> : connection === 'unauthorized' ? <Unauthorized /> : loading ? gone ? <ServerGone /> : <Standby /> : <Office />}
      <StepUpDialog />
    </div>
  );
}
