/**
 * Flight Rules, the settings screen: the settings the Director can already change, in one place. Max Q and the room's Propellant
 * are the wall's own modules; a setting that lives in its own feature (the livery, a console, the schedules and webhooks) is a
 * key that opens it. Commissioning, the checklist of an empty room, is here too: it uses the same keys.
 */
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import * as api from './api.js';
import { DOCS_URL } from '../shared/protocol.js';
import { DetailChips } from './DetailChips.js';
import { currentEntry } from './look.js';
import { ModelDefaultsBlock } from './ModelDefaults.js';
import { FeaturesBlock } from './Features.js';
import { PayloadDefaultsBlock } from './PayloadDefaults.js';
import { SkillsBlock } from './SkillsBlock.js';
import { KnowledgeBlock } from './Knowledge.js';
import { SemanticBlock } from './Semantic.js';
import { RitualTemplateBlock, RoomRulesBlock } from './RoomRules.js';
import { RoomKeysBlock } from './RoomKeys.js';
import { PermissionDefaultsBlock } from './PermissionDefaults.js';
import { AccountBlock } from './AccountBlock.js';
import { ReliefRulesBlock } from './ReliefRules.js';
import { AllStopBlock, CoauthorBlock, STARTUP_TEXT, StartupBlock, SubagentsBlock } from './StartupRules.js';
import { EgressBlock } from './EgressRules.js';
import { GlobalMcpBlock } from './GlobalMcp.js';
import { AutoReviewBlock } from './AutoReview.js';
import { AutoUpdateBlock } from './AutoUpdateRules.js';
import { EnginesRow } from './EngineUpdates.js';
import { VersionCheckBlock } from './CheckNow.js';
import { PushBlock } from './PushBlock.js';
import { disableNotifications, enableNotifications, useNotifyStatus } from './notify-browser.js';
import { STATUS_TEXT } from './notify.js';
import { TabNameBlock } from './TabName.js';
import { PHONE_MODES } from '../shared/protocol.js';
import type { PhoneMode, RelayView } from '../shared/protocol.js';
import { useAgentList, usePhone, useSeats } from './RoomView.js';
import { securityNote } from './securityNote.js';
import { briefedBoss, commissioningSteps, loadMarks, nextStep, saveMarks, showCommissioning, VIEW_NAMES } from './shell.js';
import type { Mark, Step } from './shell.js';
import { openConsole, openEdit, setRulesGroup, showLivery, showRoom, showRules, useFeature, useStore } from './store.js';
import { legendOf } from './wall.js';
import { MaxQ, Propellant } from './WallView.js';
import { Row, useValue } from './Row.js';
import { RoomViewKeys } from './RoomViewKeys.js';
import { DockingPanel } from './DockingPanel.js';
import { SchedulesBlock } from './LaunchWindow.js';
import { RelayPanel } from './RelayPanel.js';
import { UplinkPanel } from './UplinkPanel.js';
import { ProjectFolderBlock } from './ProjectFolder.js';
import { rowText as folderRowText } from './projectFolderModel.js';
import { BUDGET_ROW, DOCKING_ROW, LOGIN_ROW, openRules, ROOM_VIEW_ROW, takeRulesTarget } from './rulesTarget.js';
import { showHelp } from './help.js';
import { RuntimeSettingsBlock } from './RuntimeSettings.js';
import { summary as runtimeSummary } from './runtimeSettingsModel.js';
import { hireText, loginText, semanticText, skillsText } from './settingsRows.js';
import { BackToRoom } from './BackToRoom.js';
import './loop.css';
import './rules.css';
import { NativeSelect } from '@/ui/native-select.js';
import { Button } from '@/ui/button.js';

/** The checklist's marks, shared by every place that shows or resets it in this tab. */
let marks = loadMarks();
const markListeners = new Set<() => void>();
function setMarks(next: Set<Mark>): void {
  marks = next;
  saveMarks(marks);
  for (const l of [...markListeners]) l();
}
function useMarks(): ReadonlySet<Mark> {
  const [, render] = useState(0);
  useEffect(() => {
    const l = (): void => render((n) => n + 1);
    markListeners.add(l);
    return () => {
      markListeners.delete(l);
    };
  }, []);
  return marks;
}
const addMark = (mark: Mark): void => setMarks(new Set([...marks, mark]));

const PHONE_TEXT: Record<PhoneMode, string> = {
  off: 'Off',
  telegram: 'Telegram buttons',
  'remote-control': 'Claude app (Remote Control)',
  both: 'Both',
};
const PHONE_HINT: Record<PhoneMode, string> = {
  off: 'Nothing is sent to a phone.',
  telegram: 'A pending permission or hire request goes to your Telegram chat with GO and NO-GO buttons. Needs a Telegram target in Chat integrations and a Telegram webhook.',
  'remote-control': 'Lets you start a Claude Code agent with --remote-control, so you approve in the Claude app. Needs a claude.ai login; not for a sandbox or a room with an API key.',
  both: 'Both of the above; the first answer wins.',
};

/** Phone approvals: where a pending permission or hire request is sent. The Telegram target stays in Relay. */
function PhoneApprovals(): ReactElement {
  const id = useId();
  const relayOn = useFeature('relay');
  const [view, setView] = useState<RelayView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // the read belongs to the chat integrations and answers 404 without them; the choice itself can be saved all the same
    if (!relayOn) return;
    let live = true;
    api.getRelay().then((found) => live && setView(found), (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [relayOn]);
  const mode = view?.phone ?? 'off';
  const unseen = view === null && !relayOn;
  return (
    <section className="module rules-block" aria-labelledby={`${id}-phone`}>
      <h2 className="label" id={`${id}-phone`}>
        PHONE APPROVALS
      </h2>
      <NativeSelect
        data-fit
        aria-label="Phone approvals"
        value={unseen ? '' : mode}
        disabled={view === null && relayOn}
        onChange={(event) => {
          setError(null);
          api.setPhoneMode(event.target.value as PhoneMode).then(setView, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
        }}
      >
        {unseen && <option value="" disabled>Choose</option>}
        {PHONE_MODES.map((m) => (
          <option key={m} value={m}>
            {PHONE_TEXT[m]}
          </option>
        ))}
      </NativeSelect>
      <p className="hint">{unseen ? 'Chat integrations is off in the Features block, so the present choice is not shown here. The Telegram buttons need it on; the Claude app does not.' : PHONE_HINT[mode]}</p>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Live reload: hands over to the installed gonogo. With --pty-host the agents keep running; without it they stop and resume. */
function ReloadBlock(): ReactElement {
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="module rules-block" aria-labelledby={`${id}-reload`}>
      <h2 className="label" id={`${id}-reload`}>
        RELOAD
      </h2>
      <p className="hint">After you updated gonogo, start the new version. Started with --pty-host, the agents keep running and the page reconnects in a moment.</p>
      <Button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          setError(null);
          api.reloadServer().then(setNote, (e: unknown) => {
            setBusy(false);
            setError(e instanceof Error ? e.message : String(e));
          });
        }}
      >
        Reload gonogo
      </Button>
      {note !== null && <p className="hint" role="status">{note}</p>}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** The groups of Flight Rules, in order: the index at the top has a key for each, and each group below has its heading. */
const GROUPS: ReadonlyArray<readonly [string, string]> = [['room', 'Room'], ['agents', 'Agents'], ['budget', 'Budget and limits'], ['auto', 'Automation and connections'], ['knowledge', 'Knowledge'], ['security', 'Security'], ['system', 'System and update']];

/** The open group and how to change it: a context, so that Group is one component for good (one defined inside FlightRules is a new type at every render, and React would rebuild every block in it each time a value arrives). */
const GroupContext = createContext<{ open: string; setOpen(id: string): void; base: string }>({ open: '', setOpen: () => undefined, base: '' });

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }): ReactElement | null {
  const { open, base } = useContext(GroupContext);
  // option B: the index at the top chooses the group, and only that group is below it
  if (open !== id) return null;
  return (
    <section className="lay-group" id={`${base}-g-${id}`} aria-label={title} data-open>
      <h2 className="lay-group-title">{title}</h2>
      <div className="lay-group-body">{children}</div>
    </section>
  );
}

export function FlightRules(): ReactElement {
  const maxqOn = useFeature('maxq');
  const titleId = useId();
  const list = useAgentList();
  const { legends } = useSeats();
  const livery = useStore((s) => s.livery);
  const heading = useRef<HTMLHeadingElement | null>(null);
  // in the store, so that it is in the address: a reload opens the same group
  const asked = useStore((s) => s.rulesGroup);
  const openGroup = GROUPS.some(([id]) => id === asked) ? asked : 'room';
  const setOpenGroup = setRulesGroup;
  // a key elsewhere (the docked chip, Account in the ⋯ menu) can ask for one row, from here too: its group opens and so does the row
  const asks = useStore((s) => s.rulesAsked);
  useLayoutEffect(() => {
    const wanted = takeRulesTarget();
    if (wanted === null) return;
    setRulesGroup(wanted.group);
    requestAnimationFrame(() => {
      const name = [...document.querySelectorAll('.lay-row-name')].find((el) => el.textContent === wanted.row);
      const details = name?.closest('details');
      if (details instanceof HTMLDetailsElement) details.open = true;
      details?.querySelector('summary')?.focus();
      details?.scrollIntoView({ block: 'nearest' });
    });
  }, [asks]);
  const model = useValue(() => api.modelDefaults().then((m) => `${m.engine ?? 'claude'}${m.effort ? `, effort ${m.effort}` : ''}`));
  const perms = useValue(() => api.permissionDefaults().then((p) => `${Object.values(p.permissions as Record<string, unknown>).flat().length} rules`));
  const payload = useValue(() => api.payloadDefaults().then((p) => `${p.mcpServers.length} servers, ${p.skills.length} skills`));
  const sub = useValue(() => api.subagentSettings().then((x) => (x.mode === 'limit' ? `at most ${x.limit}` : x.mode)));
  const coauthor = useValue(() => api.coauthorSettings().then((c) => (c.enabled ? 'co-author line on' : 'co-author line off') + (c.prFooter ? ', PR footer on' : '')));
  const reviewNow = useValue(() => api.getAutoReview().then((r) => (r.settings.enabled ? `on, ${r.settings.repos.length} repos, ${r.jobs.filter((j) => j.status === 'done').length} drafts` : 'off')));
  const globalNow = useValue(() => api.globalMcp().then((g) => `${g.servers.length} found, ${g.host ? 'on' : 'off'} for agents${g.cleanRoom ? ', on in a sandbox' : ''}`));
  const egress = useValue(() => api.egressSettings().then((e) => (e.anthropic ? 'kept out of containers' : 'in the container')));
  const auto = useValue(() => api.autoUpdate().then((a) => (a.enabled ? 'on' : 'off')));
  const version = useStore((s) => s.info?.version ?? '');
  const tabName = useStore((s) => s.tabName);
  const pageMode = useStore((s) => s.pageMode);
  const governor = useStore((s) => s.governor);
  const schedules = useStore((s) => s.schedules.length);
  const uplinks = useStore((s) => s.uplinks.length);
  const docked = useStore((s) => s.docking.docks.length);
  const rules = useValue(() => api.rulesView().then((r) => (r.bytes === 0 ? 'none written' : `${r.bytes} bytes`)));
  const template = useValue(() => api.ritualTemplate().then((r) => (r.bytes === 0 ? 'none written' : `${r.bytes} bytes`)));
  const startup = useValue(() => api.startupSettings().then((x) => `after a restart: ${STARTUP_TEXT[x.policy]}`));
  const know = useValue(() => api.knowledge().then((k) => (k.enabled ? `on, ${k.repos.length} repositories` : 'off')), useFeature('knowledge-anchors'));
  const semantic = useValue(() => api.getSemantic().then(semanticText), useFeature('semantic-search'));
  const skills = useValue(() => api.payloadDefaults().then((p) => skillsText(p.skills.length)));
  const login = useValue(() => loginText(api.authStatus(), api.authAccount));
  const relayOn = useFeature('relay');
  const phoneNow = useValue(() => api.getRelay().then((v) => PHONE_TEXT[v.phone]), relayOn);
  const reliefOn = useFeature('relief');
  const hires = useValue(() => api.reliefView().then((v) => hireText(v.rules)), reliefOn);
  const folder = useValue(() => api.projectFolder().then(folderRowText));
  // the line of the row follows a change made in it (the value above was asked once, when the page opened)
  const [folderNow, setFolderNow] = useState<string | null>(null);
  const runtime = useValue(() => api.runtimeSettings().then(runtimeSummary));
  const keys = useValue(() => api.roomKeys().then((k) => `${k.keys.length} keys`));
  const off = useStore((s) => s.features);
  const current = useMarks();
  const phone = usePhone();
  const go = (id: string): void => {
    setOpenGroup(id);
    requestAnimationFrame(() => document.getElementById(`${titleId}-g-${id}`)?.scrollIntoView({ block: 'start' }));
  };
  const liveryBlock = (
    <section className="module rules-block" aria-labelledby={`${titleId}-look`}>
      <h2 className="label" id={`${titleId}-look`}>
        THEME
      </h2>
      <p className="rules-value">{currentEntry(livery).name}</p>
      <p className="hint">The look of every device.</p>
      <Button type="button" onClick={showLivery}>
        Choose a theme
      </Button>
    </section>
  );
  const consolesBlock = (
    <section className="module rules-block" aria-labelledby={`${titleId}-consoles`}>
      <h2 className="label" id={`${titleId}-consoles`}>
        AGENTS
      </h2>
      <p className="hint">Each agent's directory, role, engine, permission mode, tools and skills are in its Edit form; its own budget is in its panel.</p>
      <ul className="rules-consoles">
        {list.map((a) => (
          <li key={a.name}>
            <span className="rules-call">{legendOf(legends, a.name)}</span>
            <span className="hint rules-name">{a.name}</span>
            <DetailChips agent={a} />
            <Button type="button" data-kind="quiet" aria-label={`Edit ${legendOf(legends, a.name)}`} onClick={() => openEdit(a.name)}>
              Edit
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
  const browserBlock = (
    <section className="module rules-block" aria-labelledby={`${titleId}-browser`}>
      <h2 className="label" id={`${titleId}-browser`}>
        THIS BROWSER
      </h2>
      <Notifications />
      <PushBlock />
      <p className="hint">The Get started checklist shows on an empty room until you put it away. Only this browser remembers that.</p>
      <Button type="button" aria-disabled={current.size === 0 || undefined} onClick={() => current.size > 0 && setMarks(new Set())}>
        Show Get started again
      </Button>
    </section>
  );
  // The page replaces the room: the keyboard starts at its title.
  useEffect(() => heading.current?.focus(), []);
  return (
    <GroupContext.Provider value={{ open: openGroup, setOpen: setOpenGroup, base: titleId }}>
    <section className="rules lay-rules" aria-labelledby={titleId}>
      <header className="loop-head">
        <h1 id={titleId} ref={heading} tabIndex={-1} className="disp loop-title rules-title">
          {VIEW_NAMES.rules}
        </h1>
        <BackToRoom />
      </header>
      <nav className="lay-group-nav" aria-label="Groups of settings">
        {phone ? (
          <NativeSelect aria-label="Group of settings" value={openGroup} onChange={(e) => go(e.target.value)}>
            {GROUPS.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </NativeSelect>
        ) : (
          GROUPS.map(([id, title]) => (
            <Button asChild key={id}><a
              data-kind={openGroup === id ? 'primary' : 'quiet'}
              aria-current={openGroup === id ? 'true' : undefined}
              href={`#/rules/${id}`}
              onClick={(e) => {
                e.preventDefault();
                go(id);
              }}
            >
              {title}
            </a></Button>
          ))
        )}
      </nav>
      <Group id="room" title="Room">
        <Row name={ROOM_VIEW_ROW.row} now={pageMode === 'simple' ? 'Simple' : 'Full'}>
          <div className="rules-roomview">
            <RoomViewKeys />
            <p className="hint">Simple shows the brief, the answer and what needs you. Full shows every panel. Nothing is switched off: agents keep every tool.</p>
          </div>
        </Row>
        <Row name="Theme" now={currentEntry(livery).name}>{liveryBlock}</Row>
        <Row name="Project folder" now={folderNow ?? folder}><ProjectFolderBlock onChanged={(next) => setFolderNow(folderRowText(next))} /></Row>
        <Row name="Tab name" now={tabName.name ?? tabName.fallback ?? 'not set'}><TabNameBlock /></Row>
        <Row name="Room rules" now={rules}><RoomRulesBlock /></Row>
        <Row name="Closing checklist template" now={template}><RitualTemplateBlock /></Row>
        <Row name="This browser" now="notifications, push, Get started">{browserBlock}</Row>
      </Group>
      <Group id="agents" title="Agents">
        <Row name="Agents" now={`${list.length} hired`}>{consolesBlock}</Row>
        <Row name="Engine, model and effort" now={model}><ModelDefaultsBlock /></Row>
        <Row name="Tool permissions" now={perms}><PermissionDefaultsBlock /></Row>
        <Row name="Tools and skills" now={payload}><PayloadDefaultsBlock /></Row>
        <Row name="Global MCP servers" now={globalNow}><GlobalMcpBlock /></Row>
        <Row name="Auto-review" now={reviewNow}><AutoReviewBlock /></Row>
        <Row name="Skills registry" now={skills}><SkillsBlock /></Row>
        <Row name="Subagents" now={sub}><SubagentsBlock /></Row>
        <Row name="Co-author and PR footer" now={coauthor}><CoauthorBlock /></Row>
        <Row name="Sandbox API key" now={egress}><EgressBlock /></Row>
      </Group>
      <Group id="budget" title="Budget and limits">
        {maxqOn && <Row name="Agents at once" now={governor.limit === null ? 'no limit' : `at most ${governor.limit}`}><MaxQ /></Row>}
        <Row name={BUDGET_ROW.row} now="limits per window"><Propellant /></Row>
      </Group>
      <Group id="auto" title="Automation and connections">
        {!off.includes('launch-window') && <Row name="Schedules" now={`${schedules} ${schedules === 1 ? 'schedule' : 'schedules'}`}><SchedulesBlock /></Row>}
        {!off.includes('uplink') && <Row name="Webhooks" now={`${uplinks} ${uplinks === 1 ? 'webhook' : 'webhooks'}`}><UplinkPanel /></Row>}
        {!off.includes('relay') && <Row name="Chat integrations" now="Slack, Telegram, GitHub, Linear"><RelayPanel /></Row>}
        {!off.includes('docking') && <Row name={DOCKING_ROW.row} now={`${docked} linked`}><DockingPanel /></Row>}
        <Row name="Start again after a restart" now={startup}><StartupBlock /></Row>
      </Group>
      <Group id="knowledge" title="Knowledge">
        <Row name="Switch and repositories" now={know}><KnowledgeBlock /></Row>
        <Row name="Semantic search" now={semantic}><SemanticBlock /></Row>
      </Group>
      <Group id="security" title="Security">
        <Row name={LOGIN_ROW.row} now={login}><AccountBlock /></Row>
        <Row name="Room keys" now={keys}><RoomKeysBlock /></Row>
        <Row name="Phone approvals" now={relayOn ? phoneNow : 'Chat integrations is off'}><PhoneApprovals /></Row>
        <Row name="Hold all agents" now="one key"><AllStopBlock /></Row>
        <Row name="Hire requests" now={hires}>{reliefOn ? <ReliefRulesBlock /> : <p className="hint">Off. Turn on “Hire requests” in the Features block of this page to let FLIGHT ask for a hire.</p>}</Row>
      </Group>
      <Group id="system" title="System and update">
        <Row name="Version and update check" now={version === '' ? null : `${version}`}><VersionCheckBlock /></Row>
        <Row name="Update by itself" now={auto}><AutoUpdateBlock /></Row>
        <EnginesRow />
        <Row name="Reload after an update" now="on request"><ReloadBlock /></Row>
        <Row name="Runtime settings" now={runtime}><RuntimeSettingsBlock /></Row>
        <Row name="Features" now={off.length === 0 ? 'all on' : `${off.length} switched off`}><FeaturesBlock /></Row>
      </Group>
    </section>
    </GroupContext.Provider>
  );
}

/** Browser notifications: a switch for this browser. The key is the user action that lets the browser ask for permission. */
function Notifications(): ReactElement {
  const status = useNotifyStatus();
  const on = status === 'on' || status === 'needs-permission';
  const blocked = status === 'unsupported' || status === 'insecure' || status === 'denied';
  return (
    <div className="rules-notify">
      <h3 className="label">NOTIFICATIONS</h3>
      <p className="hint" role="status">
        {STATUS_TEXT[status]}
      </p>
      <Button
        type="button"
        aria-pressed={on}
        aria-disabled={blocked || undefined}
        onClick={() => {
          if (blocked) return;
          if (on && status === 'on') disableNotifications();
          else void enableNotifications();
        }}
      >
        {status === 'on' ? 'Turn notifications off' : 'Turn notifications on'}
      </Button>
    </div>
  );
}

const STEP_TEXT: Record<Step['id'], { title: string; detail: string }> = {
  flight: { title: 'Start FLIGHT', detail: 'FLIGHT is created at the first start. It is ready once it is up: answer a startup question, or sign in, in its terminal if it asks.' },
  brief: { title: 'Brief FLIGHT', detail: 'Type what you want done in the Brief box at the top of the room (\u2318B or Ctrl+B goes there). The answer shows in FLIGHT\u2019s console.' },
  propellant: { title: 'Set a budget', detail: 'A token budget for the room. Over it, Auto-stop stops the agents.' },
  livery: { title: 'Pick a theme', detail: 'The look every device shows.' },
  note: { title: 'Read the security note', detail: 'What your agents can read, and whether you have to do anything.' },
};

function SecurityNote(): ReactElement {
  const list = useAgentList();
  const linked = useStore((s) => s.docking.docks.length > 0);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.authStatus>> | null>(null);
  useEffect(() => {
    let live = true;
    api.authStatus().then(
      (next) => live && setStatus(next),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  const note = securityNote({
    login: status?.state ?? null,
    host: status?.host ?? '',
    https: location.protocol === 'https:',
    unasked: list.filter((a) => a.mode === 'bypassPermissions' && a.cleanRoom === null).map((a) => a.name),
    linked,
  });
  return (
    <>
      {note.todo !== null && <p><strong>{note.todo}</strong></p>}
      {note.lines.map((line) => <p key={line}>{line}</p>)}
    </>
  );
}

/** The first-run checklist, on an empty room: one line, the next step, over the list that a key opens. `simple`: only what the Simple room does not show already. */
export function Commissioning({ simple = false }: { simple?: boolean } = {}): ReactElement | null {
  const id = useId();
  const list = useAgentList();
  const propellant = useStore((s) => s.propellant);
  const livery = useStore((s) => s.livery);
  const current = useMarks();
  const activity = useStore((s) => s.activity);
  const [asked, setAsked] = useState<boolean | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  if (!showCommissioning(list, current)) return null;
  const boss = list.find((a) => a.boss);
  // the Simple room has the spending on a line of its own
  const steps = commissioningSteps(list, propellant, livery, current, briefedBoss(list, activity)).filter((s) => !(simple && s.id === 'propellant'));
  const next = nextStep(steps);
  // the two that make the room work; the others can wait
  const first = steps.some((s) => (s.id === 'flight' || s.id === 'brief') && !s.done);
  const open = asked ?? false;
  const putAway = (
    <Button
      type="button"
      data-kind="plain"
      onClick={() => {
        addMark('away');
        // the checklist and this key are gone: the keyboard goes to the first agent of the room, or to the Brief box where there is no list, not to the body of the page
        (document.querySelector<HTMLElement>('.matrix button') ?? document.querySelector<HTMLElement>('.brief-input'))?.focus();
      }}
    >
      Put away
    </Button>
  );
  const action: Record<Step['id'], ReactElement | null> = {
    flight: boss === undefined ? null : (
      <Button type="button" data-kind="plain" onClick={() => openConsole(boss.name)}>
        Open FLIGHT
      </Button>
    ),
    brief: (
      <Button
        type="button"
        data-kind="plain"
        onClick={() => {
          // the box is at the top of the room, on a desk and on a phone (its field has the class `brief-input`)
          showRoom();
          requestAnimationFrame(() => document.querySelector<HTMLElement>('.brief-input')?.focus());
        }}
      >
        Open the box
      </Button>
    ),
    propellant: (
      <Button type="button" data-kind="plain" aria-label="Settings, to set the budget" onClick={() => { openRules(BUDGET_ROW.group, BUDGET_ROW.row); showRules(BUDGET_ROW.group); }}>
        {VIEW_NAMES.rules}
      </Button>
    ),
    livery: (
      <Button
        type="button"
        data-kind="plain"
        onClick={() => {
          addMark('livery');
          showLivery();
        }}
      >
        {VIEW_NAMES.livery}
      </Button>
    ),
    note: (
      <Button
        type="button"
        data-kind="plain"
        onClick={() => {
          setAsked(true);
          setNoteOpen(true);
          // this key goes with its line: the keyboard goes on at the note
          requestAnimationFrame(() => document.querySelector<HTMLElement>('.commission-note > summary')?.focus());
        }}
      >
        Show the note
      </Button>
    ),
  };
  if (simple) {
    // the question and FLIGHT's own card say the first two already; the note stays while it is read, although opening it was the step
    const step = noteOpen ? 'note' : first || next === null ? null : next.id;
    if (step === null) return null;
    const { title, detail } = STEP_TEXT[step];
    return (
      <section className="simple-later" aria-labelledby={`${id}-title`}>
        <div className="simple-later-row">
          <div>
            <h2 id={`${id}-title`}>When you have time: {title.charAt(0).toLowerCase() + title.slice(1)}</h2>
            <p className="hint">{detail}</p>
          </div>
          {step === 'note' ? (
            <Button
              type="button"
              data-kind="plain"
              aria-expanded={noteOpen}
              onClick={() => {
                if (!noteOpen) addMark('note');
                setNoteOpen(!noteOpen);
              }}
            >
              {noteOpen ? 'Hide the note' : 'Show the note'}
            </Button>
          ) : (
            action[step]
          )}
          {putAway}
        </div>
        {noteOpen && <SecurityNote />}
      </section>
    );
  }
  return (
    <section className="module commission" data-first={first || undefined} aria-labelledby={`${id}-title`}>
      <div className="commission-head">
        <h2 className="label" id={`${id}-title`}>
          {first ? 'NEXT STEP' : 'WHEN YOU HAVE TIME'}
        </h2>
        <span className="hint">{`${steps.filter((s) => s.done).length} of ${steps.length} done`}</span>
        <Button type="button" data-kind="plain" onClick={showHelp}>
          What do these words mean?
        </Button>
        <Button type="button" data-kind="plain" aria-expanded={open} onClick={() => setAsked(!open)}>
          {open ? 'Hide the steps' : 'Show the steps'}
        </Button>
        {putAway}
      </div>
      {next === null ? (
        <p className="hint">All steps done.</p>
      ) : (
        !open && (
          <div className="commission-next">
            <div className="commission-text">
              <h3 className="commission-title">{STEP_TEXT[next.id].title}</h3>
              <p className="hint">{STEP_TEXT[next.id].detail}</p>
            </div>
            {action[next.id]}
          </div>
        )
      )}
      <ol className="commission-steps" hidden={!open}>
        {steps.map((step) => (
          <li key={step.id} data-done={step.done || undefined}>
            <span className="led" data-on={step.done} style={step.done ? { '--led': 'var(--go)' } as CSSProperties : undefined} aria-hidden="true" />
            <div className="commission-text">
              <h3 className="commission-title">
                {STEP_TEXT[step.id].title}
                <span className="sr-only">{step.done ? ', done' : ', to do'}</span>
              </h3>
              {step.id === 'note' ? (
                <details
                  className="commission-note"
                  open={noteOpen}
                  onToggle={(e) => {
                    setNoteOpen(e.currentTarget.open);
                    if (e.currentTarget.open) addMark('note');
                  }}
                >
                  <Button asChild><summary data-kind="plain">
                    Show the note
                  </summary></Button>
                  {noteOpen && <SecurityNote />}
                </details>
              ) : (
                <p className="hint">{STEP_TEXT[step.id].detail}</p>
              )}
            </div>
            {step.id === 'note' ? null : action[step.id]}
          </li>
        ))}
      </ol>
      <p className="commission-extra" hidden={!open}>
        <Button asChild><a data-kind="plain" href={DOCS_URL} target="_blank" rel="noopener noreferrer">
          Read the docs
        </a></Button>
      </p>
      <p className="hint commission-extra" hidden={!open}>Away from this tab a lot? Settings can turn on notifications for messages to you, polls and hire requests.</p>
    </section>
  );
}
