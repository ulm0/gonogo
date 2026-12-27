/**
 * Settings (docs/shell-spec.md): the list of the groups at the side, one column of rows, and "Find a setting". Every group and row is a line of
 * the one table (settingsIndex.ts); this file gives each row what it is now and its block. A group is drawn the first time it is shown, and then
 * stays in the page, hidden: what was typed in one of its rows is still there when the person comes back to it. Get started, the checklist of
 * an empty room, is here too: it uses the same keys.
 */
import { createElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import * as api from './api.js';
import { showBrief } from './Brief.js';
import { DOCS_URL } from '../shared/protocol.js';
import { AccountApiKeys } from './AccountApiKeys.js';
import { AccountPasskeys } from './AccountPasskeys.js';
import { AccountPassword } from './AccountPassword.js';
import { AccountSecondFactor } from './AccountSecondFactor.js';
import { AccountSessions } from './AccountSessions.js';
import { useAccountValues } from './AccountShared.js';
import { autoReviewText, globalMcpText, holdText, modelText, permissionsText, serversText, startupText, variablesText } from './agentRowText.js';
import { ModelDefaultsBlock, PermissionModeSelect, SandboxEngineSelect, SandboxTypeSelect } from './ModelDefaults.js';
import { useModelDefaults } from './models.js';
import { FeaturesBlock } from './Features.js';
import { PayloadDefaultsBlock } from './PayloadDefaults.js';
import { SkillsBlock } from './SkillsBlock.js';
import { KnowledgeBlock } from './Knowledge.js';
import { SemanticBlock } from './Semantic.js';
import { RitualTemplateBlock, RoomRulesBlock } from './RoomRules.js';
import { RoomKeysBlock } from './RoomKeys.js';
import { PermissionDefaultsBlock } from './PermissionDefaults.js';
import { ReliefRulesBlock } from './ReliefRules.js';
import { CoauthorForm, HoldKeys, StartupBlock, SubagentsForm } from './StartupRules.js';
import { EgressSwitch } from './EgressRules.js';
import { GlobalMcpBlock } from './GlobalMcp.js';
import { AutoReviewBlock } from './AutoReview.js';
import { AutoUpdateBlock } from './AutoUpdateRules.js';
import { EnginesBlock, engineSummary } from './EngineUpdates.js';
import { VersionCheckBlock } from './CheckNow.js';
import { PushBlock } from './PushBlock.js';
import { usePushStatus } from './push-browser.js';
import { TabNameBlock } from './TabName.js';
import { onHold } from './room.js';
import { useAgentList, usePhone } from './RoomView.js';
import { pageHost, securityNote, unaskedAgents } from './securityNote.js';
import { briefedBoss, commissioningSteps, loadMarks, nextStep, saveMarks, showCommissioning, VIEW_NAMES } from './shell.js';
import type { Mark, Step } from './shell.js';
import { openConsole, setRulesGroup, showLivery, showRoom, useFeature, useStore } from './store.js';
import { MaxQ, Propellant } from './WallView.js';
import { focusRow, Row, said, useValue } from './Row.js';
import { RoomViewKeys } from './RoomViewKeys.js';
import { DockingPanel } from './DockingPanel.js';
import { SchedulesBlock } from './LaunchWindow.js';
import { RelayPanel } from './RelayPanel.js';
import { UplinkPanel } from './UplinkPanel.js';
import { ProjectFolderBlock } from './ProjectFolder.js';
import { rowText as folderRowText } from './projectFolderModel.js';
import { BUDGET_ROW, openRules, takeRulesTarget } from './rulesTarget.js';
import { showHelp } from './help.js';
import { RuntimeSettingsBlock } from './RuntimeSettings.js';
import { rowText as runtimeText } from './runtimeSettingsModel.js';
import { AgentsBlock, GetStartedBlock, NotifyBlock, PhoneApprovalsBlock, ReloadBlock, ThemeBlock } from './settingsBlocks.js';
import { agentsNow, atOnceNow, autoUpdateNow, autoUpdateRow, budgetNow, chatNow, featuresNow, getStartedNow, instructionsNow, knowledgeNow, linkedNow, pushNow, schedulesNow, tabNameNow, templateNow, themeNow, versionNow, webhooksNow } from './settingsBlocksModel.js';
import { GROUPS, groupById, SCOPE_TEXT, searchSettings, shownGroup } from './settingsIndex.js';
import type { GroupId, SettingId, SettingsGroup } from './settingsIndex.js';
import { hireText, semanticText, skillsText } from './settingsRows.js';
import { BackToRoom } from './BackToRoom.js';
import './loop.css';
import './rules.css';
import { Button } from '@/ui/button.js';
import { Input } from '@/ui/input.js';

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

/*
 * The rows of each group, in the order of the table. A value is asked for when its group is first shown, again when its row closes and after a
 * save in it (`useValue` of Row.tsx); a value the page already has (the store) follows by itself.
 */

function RoomRows(): ReactElement {
  const livery = useStore((s) => s.livery);
  const tabName = useStore((s) => s.tabName);
  const off = useStore((s) => s.features);
  const current = useMarks();
  const [folder, askFolder] = useValue(() => api.projectFolder().then(folderRowText));
  const [rules, askRules] = useValue(() => api.rulesView().then((r) => instructionsNow(r.text)));
  const [template, askTemplate] = useValue(() => api.ritualTemplate().then((r) => templateNow(r.text)), useFeature('missions'));
  const [startup, askStartup] = useValue(() => api.startupSettings().then(startupText));
  return (
    <>
      <Row id="project-folder" now={folder} onClose={askFolder}><ProjectFolderBlock onChanged={askFolder} /></Row>
      <Row id="room-view" inline><RoomViewKeys /></Row>
      <Row id="theme" now={themeNow(livery)} inline><ThemeBlock /></Row>
      <Row id="tab-name" now={tabNameNow(tabName)}><TabNameBlock /></Row>
      <Row id="room-rules" now={rules} onClose={askRules}><RoomRulesBlock /></Row>
      <Row id="ritual-template" now={template} onClose={askTemplate}><RitualTemplateBlock /></Row>
      <Row id="startup" now={startup} onClose={askStartup}><StartupBlock onSaved={askStartup} /></Row>
      <Row id="get-started" now={getStartedNow(current)} inline><GetStartedBlock marks={current} onShowAgain={() => setMarks(new Set())} /></Row>
      <Row id="features" now={featuresNow(off)}><FeaturesBlock /></Row>
    </>
  );
}

function AgentsRows(): ReactElement {
  const list = useAgentList();
  // the one copy of the defaults that the block and the two selects share: no request of its own
  const defaults = useModelDefaults();
  const [perms, askPerms] = useValue(() => api.permissionDefaults().then((p) => permissionsText(p.permissions)));
  // one answer for two rows: the servers and the skills
  const [payload, askPayload] = useValue(() => api.payloadDefaults());
  const [global, askGlobal] = useValue(() => api.globalMcp().then(globalMcpText));
  const [keys, askKeys] = useValue(() => api.roomKeys().then(variablesText));
  const [review, askReview] = useValue(() => api.getAutoReview().then(autoReviewText));
  const [hires, askHires] = useValue(() => api.reliefView().then((v) => hireText(v.rules)), useFeature('relief'));
  return (
    <>
      <Row id="agents" now={agentsNow(list.length)}><AgentsBlock /></Row>
      <Row id="model" now={defaults === null ? null : modelText(defaults)}><ModelDefaultsBlock /></Row>
      <Row id="permission-mode" inline><PermissionModeSelect /></Row>
      <Row id="tool-permissions" now={perms} onClose={askPerms}><PermissionDefaultsBlock onSaved={askPerms} /></Row>
      <Row id="payload" now={said(payload, (p) => serversText(p.mcpServers.length))} onClose={askPayload}><PayloadDefaultsBlock onSaved={askPayload} /></Row>
      <Row id="global-mcp" now={global} onClose={askGlobal}><GlobalMcpBlock onSaved={askGlobal} /></Row>
      <Row id="skills" now={said(payload, (p) => skillsText(p.skills.length))} onClose={askPayload}><SkillsBlock onSaved={askPayload} /></Row>
      <Row id="subagents" inline><SubagentsForm /></Row>
      <Row id="coauthor" inline><CoauthorForm /></Row>
      <Row id="room-keys" now={keys} onClose={askKeys}><RoomKeysBlock onSaved={askKeys} /></Row>
      <Row id="auto-review" now={review} onClose={askReview}><AutoReviewBlock onSaved={askReview} /></Row>
      <Row id="relief" now={hires} onClose={askHires}><ReliefRulesBlock onSaved={askHires} /></Row>
      <Row id="hold" now={holdText(list.filter(onHold).length)} inline><HoldKeys /></Row>
    </>
  );
}

function SandboxRows(): ReactElement {
  const [image, askImage] = useValue(() => api.runtimeSettings().then((rows) => runtimeText(rows, 'sandbox-image')));
  return (
    <>
      <Row id="sandbox-type" inline><SandboxTypeSelect /></Row>
      <Row id="sandbox-engine" inline><SandboxEngineSelect /></Row>
      <Row id="sandbox-image" now={image} onClose={askImage}><RuntimeSettingsBlock row="sandbox-image" onSaved={askImage} /></Row>
      {/* the switch says where the key is: a value beside it would say it twice */}
      <Row id="sandbox-key" inline><EgressSwitch /></Row>
    </>
  );
}

function SpendingRows(): ReactElement {
  const propellant = useStore((s) => s.propellant);
  const limit = useStore((s) => s.governor.limit);
  const [hops, askHops] = useValue(() => api.runtimeSettings().then((rows) => runtimeText(rows, 'hops')));
  return (
    <>
      <Row id="budget" now={budgetNow(propellant)}><Propellant /></Row>
      {/* the keys are the limit of this room; the setting under them is the one for every room that has none of its own */}
      <Row id="maxq" now={atOnceNow(limit)}>
        <MaxQ />
        <RuntimeSettingsBlock row="maxq" />
      </Row>
      <Row id="hops" now={hops} onClose={askHops}><RuntimeSettingsBlock row="hops" onSaved={askHops} /></Row>
    </>
  );
}

function NotificationsRows(): ReactElement {
  const push = usePushStatus();
  return (
    <>
      {/* the switch says on or off, and the line under it why: a value beside them would say it a third time */}
      <Row id="notify" inline><NotifyBlock /></Row>
      <Row id="push" now={pushNow(push.status, push.view.devices.length)}><PushBlock /></Row>
      <Row id="phone-approvals" inline><PhoneApprovalsBlock /></Row>
    </>
  );
}

function ConnectionsRows(): ReactElement {
  const uplinks = useStore((s) => s.uplinks);
  const docks = useStore((s) => s.docking.docks);
  const schedules = useStore((s) => s.schedules);
  // a service is connected by a target of the chat integrations or by a webhook of its kind: the webhooks are the page's own, the targets are asked for
  const [relay, askRelay] = useValue(() => api.getRelay(), useFeature('relay'));
  return (
    <>
      <Row id="chat" now={said(relay, (view) => chatNow(view, uplinks))} onClose={askRelay}><RelayPanel /></Row>
      <Row id="webhooks" now={webhooksNow(uplinks)}><UplinkPanel /></Row>
      <Row id="docking" now={linkedNow(docks)}><DockingPanel serverName={<RuntimeSettingsBlock row="docking" />} /></Row>
      <Row id="schedules" now={schedulesNow(schedules)}><SchedulesBlock /></Row>
    </>
  );
}

function KnowledgeRows(): ReactElement {
  const [know, askKnow] = useValue(() => api.knowledge().then(knowledgeNow), useFeature('knowledge-anchors'));
  const [semantic, askSemantic] = useValue(() => api.getSemantic().then(semanticText), useFeature('semantic-search'));
  return (
    <>
      <Row id="knowledge" now={know} onClose={askKnow}><KnowledgeBlock /></Row>
      <Row id="semantic" now={semantic} onClose={askSemantic}><SemanticBlock /></Row>
    </>
  );
}

function AccountRows(): ReactElement {
  // the same answer the five blocks draw: one request, and each line follows a change made in any of them
  const now = useAccountValues();
  return (
    <>
      <Row id="password" now={now?.password ?? null}><AccountPassword /></Row>
      <Row id="second-factor" now={now?.['second-factor'] ?? null}><AccountSecondFactor /></Row>
      <Row id="passkeys" now={now?.passkeys ?? null}><AccountPasskeys /></Row>
      <Row id="sessions" now={now?.sessions ?? null}><AccountSessions /></Row>
      <Row id="api-keys" now={now?.['api-keys'] ?? null}><AccountApiKeys /></Row>
    </>
  );
}

function SystemRows(): ReactElement {
  const version = useStore((s) => s.info?.version ?? '');
  const rollout = useStore((s) => s.rollout);
  const engines = useStore((s) => s.engineUpdates);
  const dockingOn = useFeature('docking');
  const maxqOn = useFeature('maxq');
  // false: the route is not there (404), which is what a room other than main answers; any other failure stays 'unknown'
  const [auto, askAuto] = useValue(() => api.autoUpdate().catch((e: api.ApiFailure) => (e.status === 404 ? false : Promise.reject(e))));
  const [advanced, askAdvanced] = useValue(() => api.runtimeSettings().then((rows) => runtimeText(rows, 'advanced')));
  // while it is asked for, the row is already the kind it will be (the engine updates are for the same installs): the keyboard and the mark of a search stay on it
  const autoWhy = auto === 'unknown' || (auto === null && engines !== null) ? null : autoUpdateRow(auto === null || auto === false ? null : auto).why;
  return (
    <>
      <Row id="version" now={versionNow(version, rollout)}>
        <VersionCheckBlock>
          <RuntimeSettingsBlock row="version" />
        </VersionCheckBlock>
      </Row>
      <Row id="auto-update" now={auto === false ? 'not available here' : said(auto, autoUpdateNow)} why={autoWhy} onClose={askAuto}><AutoUpdateBlock /></Row>
      <Row id="engines" now={engines === null ? 'not available here' : engineSummary(engines)} why={engines === null ? 'Only for the Docker install, in the main room.' : null}>
        {engines !== null && <EnginesBlock view={engines} />}
      </Row>
      <Row id="reload" inline><ReloadBlock /></Row>
      <Row id="advanced" now={advanced} onClose={askAdvanced}>
        <RuntimeSettingsBlock row="advanced" onSaved={askAdvanced} />
        {/* the setting of a row whose feature is off has no other place: the name of this server is also the name in the tab */}
        {!dockingOn && <RuntimeSettingsBlock row="docking" />}
        {!maxqOn && <RuntimeSettingsBlock row="maxq" />}
      </Row>
    </>
  );
}

const ROWS: Readonly<Record<GroupId, () => ReactElement>> = {
  room: RoomRows,
  agents: AgentsRows,
  sandbox: SandboxRows,
  spending: SpendingRows,
  notifications: NotificationsRows,
  connections: ConnectionsRows,
  knowledge: KnowledgeRows,
  account: AccountRows,
  system: SystemRows,
};

/** One group: its title, what it applies to, and its rows once it was shown. One component for good: one defined inside FlightRules would be a new type at every render, and React would rebuild every block in it each time a value arrives. */
function Group({ group, open, back, children }: { group: SettingsGroup; open: boolean; back: (() => void) | null; children: ReactNode }): ReactElement {
  const seen = useRef(false);
  if (open) seen.current = true;
  return (
    <section className="lay-group" id={`set-g-${group.id}`} aria-labelledby={`set-t-${group.id}`} hidden={!open}>
      {back !== null && (
        <Button type="button" className="lay-group-back" data-kind="plain" onClick={() => back()}>
          <HugeiconsIcon icon={ArrowLeft01Icon} className="size-3.5" aria-hidden="true" />
          All settings
        </Button>
      )}
      <h2 className="lay-group-title" id={`set-t-${group.id}`} tabIndex={-1}>{group.name}</h2>
      <p className="hint lay-group-scope">{SCOPE_TEXT[group.scope]}</p>
      {seen.current && <div className="lay-group-body">{children}</div>}
    </section>
  );
}

export function FlightRules(): ReactElement {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement | null>(null);
  const phone = usePhone();
  // in the store, so that it is in the address: a reload opens the same group
  const open = shownGroup(useStore((s) => s.rulesGroup), phone);
  const [find, setFind] = useState('');
  const finding = find.trim() !== '';
  const found = searchSettings(find);
  // a key elsewhere (the linked-servers chip, Get started, Jump to) or a result of the search asks for one row: its group is shown already, the row opens
  const asks = useStore((s) => s.rulesAsked);
  useLayoutEffect(() => {
    const wanted = takeRulesTarget();
    if (wanted === null) return;
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`.lay-row[data-row="${wanted.row}"]`);
      if (row === null) return;
      if (row instanceof HTMLDetailsElement) row.open = true;
      focusRow(row);
      // the block of a row is drawn, and often filled, after the row opened: while the row is marked it is kept in view as it grows, so that its fields are seen too
      const grows = new ResizeObserver(() => row.scrollIntoView({ block: 'nearest' }));
      grows.observe(row);
      // why this row and no other: it is marked for a moment
      row.dataset.asked = '';
      setTimeout(() => {
        delete row.dataset.asked;
        grows.disconnect();
      }, 2000);
    });
  }, [asks]);
  // a group or a row that something else opened (Jump to, the menu, a chip, the browser's Back) is not left behind the results of an old search; a layout effect, so that the rows are shown again before the row above is looked for
  useLayoutEffect(() => setFind(''), [open, asks]);
  const title = (id: GroupId): void => {
    requestAnimationFrame(() => {
      const h2 = document.getElementById(`set-t-${id}`);
      h2?.scrollIntoView({ block: 'nearest' });
      // on a phone the group is a screen of its own: the keyboard and a screen reader start at its title
      if (phone) h2?.focus();
    });
  };
  const go = (id: GroupId): void => {
    setFind('');
    setRulesGroup(id);
    title(id);
  };
  const back = (): void => {
    setRulesGroup('');
    requestAnimationFrame(() => heading.current?.focus());
  };
  const pick = (id: SettingId): void => {
    setFind('');
    openRules(id);
  };
  // The page replaces the room: the keyboard starts at its title.
  useEffect(() => heading.current?.focus(), []);
  // Escape: the results go with the text, so the keyboard goes back to the field, or to the title of the group where a phone then draws no field
  const leave = (): void => {
    setFind('');
    requestAnimationFrame(() => (document.querySelector<HTMLElement>('.lay-find-setting') ?? document.getElementById(`set-t-${open}`))?.focus());
  };
  // a phone shows the list of groups alone, then one group alone
  const list = !phone || open === null;
  return (
    <section className="rules lay-rules" aria-labelledby={titleId} data-screen={open === null ? 'list' : 'group'}>
      {/* the head has the two columns of the page: the title over the list of groups, the key and the field over the rows, so every edge is one of three lines */}
      <header className="loop-head lay-rules-head">
        <h1 id={titleId} ref={heading} tabIndex={-1} className="disp loop-title rules-title">
          {VIEW_NAMES.rules}
        </h1>
        <div className="lay-rules-tools">
          {/* "Room" is a group of the list and its title here: the key says where it goes in full */}
          <BackToRoom text="Back to the room" />
          {/* with text in it the field stays, on a phone's group screen too: it is the way out of the results */}
          {(list || finding) && (
            <Input
              type="search"
              className="lay-find-setting"
              aria-label="Find a setting"
              placeholder="Find a setting"
              autoComplete="off"
              value={find}
              onChange={(e) => (e.target.value === '' && !list ? leave() : setFind(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && found[0] !== undefined) pick(found[0].id);
                if (e.key === 'Escape') leave();
              }}
            />
          )}
        </div>
      </header>
      <div className="lay-cols">
        {list && (
          <nav className="lay-group-nav" aria-label="Groups of settings" hidden={phone && finding}>
            {GROUPS.map((g) => (
              <a
                key={g.id}
                aria-current={!finding && open === g.id ? 'true' : undefined}
                href={`#/rules/${g.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(g.id);
                }}
              >
                <span className="lay-group-name">{g.name}</span>
                <span className="hint lay-group-holds">{g.holds}</span>
              </a>
            ))}
          </nav>
        )}
        {finding && (
          <div className="lay-found" onKeyDown={(e) => e.key === 'Escape' && leave()}>
            <p className="sr-only" role="status">
              {found.length === 1 ? '1 setting found' : `${found.length} settings found`}
            </p>
            {found.length === 0 ? (
              <p className="hint">Nothing matches "{find.trim()}". Try another word, or ask in Help.</p>
            ) : (
              <ul aria-label="Settings found">
                {found.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#/rules/${s.group}`}
                      onClick={(e) => {
                        e.preventDefault();
                        pick(s.id);
                      }}
                    >
                      <span className="lay-found-name">{s.name}</span>
                      <span className="hint lay-found-group">{groupById(s.group).name}</span>
                      <span className="hint lay-found-about">{s.about}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="lay-cols-rows" hidden={finding}>
          {GROUPS.map((g) => (
            <Group key={g.id} group={g} open={open === g.id} back={phone ? back : null}>
              {createElement(ROWS[g.id])}
            </Group>
          ))}
        </div>
      </div>
    </section>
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
    host: pageHost(location.hostname, status?.host ?? ''),
    https: location.protocol === 'https:',
    unasked: unaskedAgents(list),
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
          requestAnimationFrame(() => showBrief());
        }}
      >
        Open the box
      </Button>
    ),
    propellant: (
      <Button type="button" data-kind="plain" aria-label="Settings, to set the budget" onClick={() => openRules(BUDGET_ROW)}>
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
          {first ? 'Next step' : 'When you have time'}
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
