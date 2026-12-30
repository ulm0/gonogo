import { randomBytes, randomUUID } from 'node:crypto';
import { accessSync, constants as fsConstants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import { stat } from 'node:fs/promises';
import { homedir, hostname, networkInterfaces, userInfo } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_URL, PROTOCOL_VERSION } from '../shared/protocol.js';
import { MAX_AGENTS, providerInfo, reportsSpend } from '../shared/protocol.js';
import type { AuditRecord, DownlinkNotify, Hub, HubIo, InstallKind, Logger, ServerInfo, Task, TerminalHost } from '../shared/protocol.js';
import {
  AGENTS_FILE,
  CLAUDE_BIN,
  DEFAULT_HOME_DIRNAME,
  DEFAULT_HOST,
  DEFAULT_MAX_HOPS,
  DEFAULT_PORT,
  DOWNLINK_HISTORY,
  MAX_HOPS_LIMIT,
  MAX_WORKING_ENV,
  REDLINE_ENV,
  ROSTER_ROLE_CHARS,
  SHUTDOWN_MAX_MS,
  STATION_ENV,
  TRANSIENT_ERROR_CODES,
  TRANSIENT_ERROR_PREFIXES,
  createLogger,
  setLogLevel,
  nullLogger,
  AGENTS_DIR,
  KNOWLEDGE_DIR,
  KNOWLEDGE_PROPOSALS_DIR,
  REPLACED_EXIT,
} from './constants.js';
import type { LogLevel } from './constants.js';
import { createSettings, globalSetting } from './settings.js';
import { checkFolder, createProjectFolder } from './projectfolder.js';
import type { SettingKey } from './settings.js';
import { createRitualTemplate } from './ritual.js';
import { audited, RITUAL_TEMPLATE_AUDIT, AUTOUPDATE_AUDIT, ENGINE_UPDATES_AUDIT, FEATURES_AUDIT, COAUTHOR_AUDIT, EGRESS_AUDIT, AUTO_REVIEW_AUDIT, GLOBAL_MCP_AUDIT, RULES_AUDIT, SUBAGENTS_AUDIT, STARTUP_AUDIT, PERMISSIONS_AUDIT, PAYLOAD_DEFAULTS_AUDIT, ROOM_KEYS_AUDIT, BOARD_AUDIT, DOCKING_AUDIT, HUB_AUDIT, LIVERIES_AUDIT, MISSIONS_AUDIT, pollText, PRICES_AUDIT, PROPELLANT_AUDIT, RELAY_AUDIT, RELIEF_AUDIT, REVIEW_AUDIT, ROOM_AUDIT, SCHEDULES_AUDIT, PAGE_MODE_AUDIT, TABNAME_AUDIT, TASKS_AUDIT, tripText, UPLINKS_AUDIT } from './audited.js';
import { createBlackBox } from './blackbox.js';
import { createBoard } from './board.js';
import { createDocking, lanAddresses, pinStationName, stationName } from './docking.js';
import { createDownlink } from './downlink.js';
import { createHub } from './hub.js';
import { createHangar, createRoots } from './hangar.js';
import { createRecorder } from './recorder.js';
import { createAnchorEngine } from './anchorengine.js';
import { createKnowledge } from './knowledge.js';
import { createManagedOllama } from './ollama.js';
import { createSemantic, SEMANTIC_DIR } from './semantic.js';
import { createProposalStore } from './knowledgeproposals.js';
import { createKnowledgeStore } from './knowledgestore.js';
import { parseLegs } from './knowledgeparse.js';
import { createSafeGit } from './safegit.js';
import { checkCleanRoom, cleanRoomFlavors } from './cleanroom.js';
import { checkWorktree, removeWorktree, worktreeBranch, worktreePath, worktreeStatus } from './worktree.js';
import { acquireSupervisorLock, openHome } from './home.js';
import { createLauncher, parseAgentCmd } from './launcher.js';
import { createTerminalHost } from './terminal.js';
import { createRemoteTerminalHost } from './remoteterminal.js';
import type { RemoteTerminalHost } from './remoteterminal.js';
import { runDir } from './ptyhost.js';
import { TOKENS_FILE } from './ptyhostproto.js';
import { createHoldStore, relaunch, requestReload, rotateDirectorToken, runPtyHost, spawnHostProcess } from './reload.js';
import { createWebServer } from './web.js';
import { createReported } from './reported.js';
import { createPropellant, reportedUsage } from './propellant.js';
import { createQuota } from './quota.js';
import { captureFetch, parseCaptureEnv } from './telegramcapture.js';
import { createTelegramPoll } from './telegrampoll.js';
import { createRouter, directorMessage, offerOverSocket, takeOffer } from './telegramroute.js';
import { createPrices } from './prices.js';
import { createTelemetry } from './telemetry.js';
import { createFeatureStore } from './features.js';
import { toolsOff } from '../shared/features.js';
import { pushEventOfHub, pushKindOf, pushLineOf } from './push.js';
import type { PushEvent } from './push.js';
import { createRelay } from './relay.js';
import { createSchedules } from './schedules.js';
import { createLiveries } from './livery.js';
import { createPhone } from './phone.js';
import type { Phone } from './phone.js';
import { createRelief } from './relief.js';
import { createReliefRules } from './reliefrules.js';
import { createCrewLedger } from './crewledger.js';
import { AUTOSCALE_TICK_MS, createAutoscale } from './autoscale.js';
import { createMassBudget } from './massbudget.js';
import { createAnchorChecker, knowledgeLine } from './anchors.js';
import { createMissionLog } from './missionlog.js';
import { createMissions } from './missions.js';
import { createReview } from './review.js';
import { createRoomLayout } from './roomlayout.js';
import { createPageMode } from './pagemode.js';
import { createTabName } from './tabname.js';
import { createPiLinks, piPanel, piRoom } from './pilink.js';
import type { PiRoomDeps } from './pilink.js';
import { createTasks } from './tasks.js';
import { createTriggers } from './triggers.js';
import { createTelegramFiles } from './telegramfiles.js';
import { createUplinks } from './uplinks.js';
import { checkEngines, formatDoctor, installedProviders, onPath } from './providers.js';
import { isMusl, MUSL_DOCTOR_LINE, ptySpawnTest } from './libc.js';
import { takeHandover } from './handover.js';
import { createEngineModelLists } from './enginemodels.js';
import { claudeCodeExtension, PI_CLAUDE_CODE, PI_OWN_EXTENSIONS } from './pipackages.js';
import { createClearance } from './clearance.js';
import { createRoomKeys } from './roomkeys.js';
import { createModelDefaults } from './models.js';
import { createPayloadDefaults } from './payloaddefaults.js';
import { createPermissionDefaults } from './permissions.js';
import { createRunState } from './runstate.js';
import { createAnswers } from './answers.js';
import { createStartupStore } from './startup.js';
import { createSubagentStore } from './subagents.js';
import { createCoauthorStore, doctorLine, gitVersion } from './coauthor.js';
import { createRules } from './rules.js';
import { createEgress } from './egress.js';
import { createAutoReview, ghLister } from './autoreview.js';
import { createReviewRunner, ghReview } from './reviewjobs.js';
import type { ReviewRunner } from './reviewjobs.js';
import { createGlobalMcpStore, globalView, readGlobalMcp } from './globalmcp.js';
import { createEgressSettings } from './egresssettings.js';
import { runKnowledgeCli } from './knowledgecli.js';
import { doorTable } from './door.js';
import { isIP } from 'node:net';
import { splitAllowed, trustedProxyProblem } from './hosts.js';
import { StartRefused, START_REFUSED_FILE } from './exposure.js';
import { parsePublicUrl } from './exposure.js';
import { MANAGERS, realHost, serviceControl, serviceInstall, serviceStatus, serviceUninstall, type Manager, type ServiceOptions } from './service.js';
import { createEngineUpdates, pruneLinks } from './engineupdate.js';
import { cachedLatest, createRollout, installKind, installNote, isNewer, updateCheckOff, updateCommand, updateText } from './rollout.js';
import { verifyImage } from './attest.js';
import { createAutoUpdater, createAutoUpdateStore } from './autoupdate.js';
import type { AutoUpdater } from './autoupdate.js';
import { createUpdater } from './updater.js';
import { migrate, planMigration } from './mainmigrate.js';
import { addRoomWith } from './roomcopy.js';
import { loadRooms, mainLayout, MAIN_ROOM, recordedMainHome, NO_SUPERVISOR_HINT, removeRoom, roomHome, supervisorRunning } from './rooms.js';
import { hostClass, isLocalClass, takenAsRead } from './auth.js';
import { authCommand } from './authcli.js';
import { exposeCommand } from './exposecli.js';
import { startSupervisor } from './supervisor.js';
import type { Supervisor } from './supervisor.js';
import { dockerUpdateStatus, followResult, readResult, settleResult, viewOfResult, socketCall, SOCKET_PATH, STABLE_VERSION, swap, writeResult } from './dockerupdate.js';
import type { Updater } from './updater.js';
import type { WebServer } from './web.js';

/** The longest an agent's start waits for the checks behind its Knowledge line; and the least time between two rechecks at an agent's Stop. */
const KNOWLEDGE_START_MS = 3000;
const KNOWLEDGE_STOP_MS = 60_000;

type Env = Record<string, string | undefined>;

export interface StartOptions {
  /** Default env GONOGO_HOST or DEFAULT_HOST; "localhost" and "" mean 127.0.0.1. */
  host?: string;
  /** Default env GONOGO_PORT or DEFAULT_PORT; 0 = any. */
  port?: number;
  /** Default env GONOGO_HOME or ~/.gonogo. */
  home?: string;
  /** Default: env GONOGO_SEED_CLAUDE is "1" or "true". */
  seed?: boolean;
  /** Default parseAgentCmd(env.GONOGO_AGENT_CMD). */
  agentCmd?: string[] | null;
  /** The boss's directory. Default process.cwd(). */
  cwd?: string;
  /** Default env GONOGO_MAX_HOPS, else DEFAULT_MAX_HOPS (1..MAX_HOPS_LIMIT, else warn and default). */
  maxHops?: number;
  /** Max Q at start. Default env GONOGO_MAX_WORKING (1..MAX_AGENTS, else warn and off). */
  maxWorking?: number;
  /** Default: the split of env GONOGO_ALLOWED_HOSTS on ",". */
  allowedHosts?: string[];
  /** Addresses of reverse proxies whose X-Forwarded-For is believed (the login's failure buckets use the client address). Default: the split of env GONOGO_TRUSTED_PROXY on ","; none. */
  trustedProxies?: string[];
  /** Where the page is for people outside (docs/expose-spec.md): an https address for a public name. Default env GONOGO_PUBLIC_URL; none. */
  publicUrl?: string;
  /** The header that carries the client address from a trusted proxy: x-forwarded-for (default) or cf-connecting-ip. Default env GONOGO_CLIENT_IP_HEADER. */
  clientIpHeader?: string;
  /** Default: dist/client when it has index.html, else null. */
  staticDir?: string | null;
  /** Default process.env; the base of the claude children's environment too. */
  env?: Env;
  /** Default nullLogger. */
  log?: Logger;
  /** Default true; ignored (no check) when agentCmd is set. */
  checkClaude?: boolean;
  /** What Relay posts with and Docking calls with. Default the global fetch; a test hands in a fake, so that nothing leaves the machine. */
  fetch?: typeof fetch;
  /** Rollout, the daily check for a newer gonogo. Default false here, so that a test never reaches the registry: `main` turns it on unless GONOGO_UPDATE_CHECK=0 or --no-update-check. */
  updateCheck?: boolean;
  /** Telegram inbound by long polling. Default false here, so that a test never reaches Telegram; `main` turns it on. */
  telegramPoll?: boolean;
  /** Live reload (opt-in for one release): the ptys live in a separate `gonogo ptyhost` process, so `gonogo reload` leaves the agents running. Default env GONOGO_PTY_HOST is "1" or "true". */
  ptyHost?: boolean;
  /** [node, entry] that starts the pty host, default the entry this process was started with. A test hands in its own. */
  ptyHostCommand?: string[];
  /** How this process ends after another gonogo took its pty host over (REPLACED_EXIT), default process.exit. A test hands in its own. */
  replacedExit?: (code: number) => void;
  /** A room of the rooms supervisor: shut down gracefully when stdin ends, so a supervisor that is killed leaves no room running. */
  exitWithStdin?: boolean;
  /** This process is a room of the supervisor (`gonogo __room`): its browser token is `run/room-token`, new at each start, and it asks for the port it had. */
  roomChild?: boolean;
  /** A room of the supervisor: asks it over the pipe it holds whether another room is busy (a poll or Static fire open), for the Docker update. */
  askBusy?: (idle?: boolean) => Promise<{ busy: string | null; room: string | null }>;
}

export interface Running {
  /** The printed URL, with the #token fragment. */
  url: string;
  /** The bound address. */
  host: string;
  port: number;
  browserToken: string;
  home: string;
  /** A login alert of the supervisor (docs/login-spec.md R4): the Director's inbox, the phone and Relay, as a `security` event. */
  alert(text: string): void;
  /** The open pages hear it (the room's Downlink), and nothing else: no Relay, no phone, no Black Box. */
  notice(text: string): void;
  /** Idempotent graceful shutdown. */
  stop(): Promise<void>;
  /** Live reload: ends this server and leaves the agents running in the pty host (a hold stays saved). Only with ptyHost; else it stops. */
  release(): Promise<void>;
}

/* ---------------------------------------------------------------- arguments */

export const USAGE = `Usage: gonogo [options]
       gonogo doctor
       gonogo update
       gonogo reload
       gonogo service install [--no-start] [--home <dir>] [--host <addr>] [--port <n>] [--no-pty-host] [--allow-host <names>] [--trusted-proxy <ips>] [--public-url <url>] [--client-ip-header <h>] | uninstall | start | stop | restart | status
       gonogo tui [--room <id>] [--url <address>] [--token <token>] [--home <dir>]
       gonogo rooms add <id> [--name <text>] [--dir <project folder>] [--from <room id> [--with-keys]] | list | remove <id> [--home <dir>]
      gonogo rooms migrate-main [--dry-run | --undo] [--home <dir>]
       gonogo token rotate [--home <dir>]
       gonogo knowledge list | export | import <file> | alias | move | keep  (your claims about a repository: docs/features/knowledge.md)
       gonogo auth reset | status | key add|list|revoke | confirm [--home <dir>]
       gonogo expose <tailscale|cloudflare|caddy|funnel|ngrok> --public-url https://<name> [--write]  |  gonogo expose check

Run mission control for Claude Code agents from a browser tab: one front port, one process per room (room "main" is the home itself).

Commands:
  doctor                list the agent CLIs on the PATH with their versions, and the install command of each missing one
  rooms                 add, list or remove rooms (the page's room list does the same); add --from <room id> copies that room's settings once (--with-keys: its keys too); "gonogo rooms" alone is "gonogo", kept for one release
  token rotate          make a new Director token (the old one stops working; not once a login account exists)
  auth                  the login account: reset it, make API keys, confirm after a tamper alarm (gonogo auth --help)
  expose                print (or write) the config that publishes gonogo through a tunnel or proxy, and check the public address (docs: Expose); it runs nothing
  reload                hand over to the installed gonogo without stopping the agents (needs --pty-host; not in Docker)
  service               run gonogo under systemd (a user unit), launchd or OpenRC: install writes the file and starts it (--no-start only writes it); start, stop, restart, status, uninstall (docs: Run it as a service)
  tui                   a terminal client of a running gonogo: the room, the inbox, go and no-go, and a console (gonogo tui --help)
  update                print the command that updates gonogo the way it was installed (it never runs it)

Options:
  --port <n>            the front port (default ${DEFAULT_PORT}; env GONOGO_PORT)
  --host <addr>         the front port's bind address (default ${DEFAULT_HOST}; env GONOGO_HOST)
  --home <dir>          state directory (default ~/${DEFAULT_HOME_DIRNAME}; env GONOGO_HOME)
  --pty-host            keep the agents in a separate process so that gonogo reload does not stop them (env GONOGO_PTY_HOST=1)
  --seed-claude         record Claude's folder trust and skip its startup dialogs (env GONOGO_SEED_CLAUDE=1)
  --trusted-proxy <ip>  believe X-Forwarded-For from this reverse proxy's address; repeatable (env GONOGO_TRUSTED_PROXY, comma list)
  --allow-host <name>   accept this Host name too, for a reverse proxy; repeatable (env GONOGO_ALLOWED_HOSTS, comma list).
                        "name:hooks" serves only the webhooks and linked servers (/uplink, /dock) there: no page, no login
  --public-url <url>    the address other machines reach this gonogo by: its page, or for a name:hooks host its webhooks; https for a public name (env GONOGO_PUBLIC_URL)
  --client-ip-header <h>  x-forwarded-for (default) or cf-connecting-ip: the header a trusted proxy puts the client address in (env GONOGO_CLIENT_IP_HEADER)
  --no-update-check     do not ask the npm registry once a day whether a newer gonogo exists (env GONOGO_UPDATE_CHECK=0)
  -h, --help            show this help
  -v, --version         show the version

Docs: ${DOCS_URL}

Environment:
  GONOGO_MAX_HOPS         hop cap for messages between agents (default ${DEFAULT_MAX_HOPS})
  GONOGO_MAX_WORKING      agents at once: at most this many agents work at the same time, 1 to ${MAX_AGENTS} (default off)
  GONOGO_STATION          this server's name for linked servers (default: the host name)
  GONOGO_AGENT_CMD        command that replaces claude
  GONOGO_CLEANROOM_IMAGE  Docker image of an agent in a sandbox (default ghcr.io/ulm0/gonogo)
  GONOGO_LOG_LEVEL        debug, info, warn or error (default info)
  GONOGO_SCRUB_ENV        extra variables to keep out of the agents (comma list; a name ending in _ is a prefix)
  GONOGO_UPDATE_CHECK     0, off, false or no: do not check for a newer gonogo (default on)
`;

export type ParsedArgs =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'doctor'; all?: boolean }
  | { kind: 'update' }
  | { kind: 'reload'; home?: string }
  | { kind: 'service'; action: 'install' | 'uninstall' | 'start' | 'stop' | 'restart' | 'status'; options: ServiceOptions }
  | { kind: 'ptyhost'; home: string }
  | { kind: 'room'; options: StartOptions }
  | { kind: 'token'; home?: string }
  | { kind: 'auth'; args: string[]; home?: string }
  | { kind: 'expose'; args: string[]; home?: string }
  | { kind: 'knowledge'; args: string[]; home?: string }
  | { kind: 'rooms'; action: 'add' | 'list' | 'remove'; id?: string; name?: string; dir?: string; from?: string; withKeys?: true; home?: string }
  | { kind: 'migrate-main'; mode: 'move' | 'dry-run' | 'undo'; home?: string }
  | { kind: 'selfupdate'; target: string; expect: string; home: string; image: string }
  | { kind: 'run'; options: StartOptions }
  | { kind: 'error'; message: string };

const VALUE_FLAGS = ['--port', '--host', '--home', '--allow-host', '--trusted-proxy', '--public-url', '--client-ip-header'];
export const CLIENT_IP_HEADERS = ['x-forwarded-for', 'cf-connecting-ip'] as const;

function parsePort(value: string, label: string): number {
  const port = /^\d{1,5}$/.test(value) ? Number(value) : -1;
  if (port < 0 || port > 65535) throw new Error(`invalid ${label} "${value}" (use a number from 0 to 65535)`);
  return port;
}

/**
 * The install type for `gonogo service`: only the official image (GONOGO_INSTALL=docker) is refused as a container. Another container
 * that runs its own OpenRC or systemd (an Alpine or LXC image) is a machine like any other, though it has /.dockerenv.
 */
function serviceInstallKind(env: Env): InstallKind {
  const found = installInfo(env);
  if (found.kind !== 'docker' || env.GONOGO_INSTALL === 'docker') return found.kind;
  return installKind({ file: fileURLToPath(import.meta.url), docker: false, clone: existsSync(fileURLToPath(new URL('../../.git', import.meta.url))) });
}

/** A flag value that may be one entry or a comma list (like the environment variables): the entries, trimmed, none empty. */
const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');

/** `gonogo service install|uninstall|status` and the few flags of the unit it writes. */
function parseService(rest: readonly string[]): ParsedArgs {
  const action = rest[0];
  if (action !== 'install' && action !== 'uninstall' && action !== 'start' && action !== 'stop' && action !== 'restart' && action !== 'status') return { kind: 'error', message: 'service needs install, uninstall, start, stop, restart or status' };
  const options: ServiceOptions = {};
  for (let i = 1; i < rest.length; i += 1) {
    const flag = rest[i] ?? '';
    if (flag === '--now') return { kind: 'error', message: '--now is gone: service install starts the service; add --no-start to only write the file' };
    if (flag === '--no-start' || flag === '--pty-host' || flag === '--no-pty-host') {
      if (flag === '--no-start') options.noStart = true;
      // --pty-host is the default now (t188); it is still accepted, and the last of the two wins
      else options.ptyHost = flag === '--pty-host';
      continue;
    }
    if (!['--home', '--host', '--port', '--manager', '--user', '--allow-host', '--trusted-proxy', '--public-url', '--client-ip-header'].includes(flag)) return { kind: 'error', message: `unknown option ${flag} for service ${action}` };
    const value = rest[i + 1];
    if (value === undefined || value === '' || value.startsWith('-')) return { kind: 'error', message: `${flag} needs a value` };
    i += 1;
    try {
      if (flag === '--home') options.home = value;
      else if (flag === '--host') options.host = value;
      else if (flag === '--user') options.user = value;
      else if (flag === '--port') options.port = parsePort(value, 'port');
      // the network flags are checked as the server checks them, so a unit that could not start is never written
      else if (flag === '--allow-host') {
        const names = splitList(value);
        const checked = splitAllowed(names);
        if (typeof checked === 'string') return { kind: 'error', message: `--allow-host: ${checked}` };
        options.allowedHosts = [...(options.allowedHosts ?? []), ...names];
      } else if (flag === '--trusted-proxy') {
        for (const address of splitList(value)) {
          const problem = trustedProxyProblem(address);
          if (problem !== null) return { kind: 'error', message: `--trusted-proxy ${problem}` };
        }
        options.trustedProxies = [...(options.trustedProxies ?? []), ...splitList(value)];
      } else if (flag === '--public-url') {
        const parsed = parsePublicUrl(value);
        if (typeof parsed === 'string') return { kind: 'error', message: parsed };
        options.publicUrl = value.trim();
      } else if (flag === '--client-ip-header') {
        if (!(CLIENT_IP_HEADERS as readonly string[]).includes(value.trim().toLowerCase())) return { kind: 'error', message: `--client-ip-header is ${CLIENT_IP_HEADERS.join(' or ')}` };
        options.clientIpHeader = value.trim().toLowerCase();
      }
      else if ((MANAGERS as readonly string[]).includes(value)) options.manager = value as Manager;
      else return { kind: 'error', message: `--manager is ${MANAGERS.join(', ')}` };
    } catch (e) {
      return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
    }
  }
  if (action !== 'install' && (options.host !== undefined || options.port !== undefined || options.ptyHost !== undefined || options.noStart === true || options.allowedHosts !== undefined || options.trustedProxies !== undefined || options.publicUrl !== undefined || options.clientIpHeader !== undefined)) return { kind: 'error', message: `service ${action} takes only --home, --manager and --user` };
  return { kind: 'service', action, options };
}

/** Flags only; the environment fallbacks are applied by startGonogo, so a flag always wins. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' };
  if (argv.includes('--version') || argv.includes('-v')) return { kind: 'version' };
  if (argv[0] === 'doctor' && argv.length === 2 && argv[1] === '--all') return { kind: 'doctor', all: true };
  if (argv[0] === 'doctor' || argv[0] === 'update') return argv.length === 1 ? { kind: argv[0] } : { kind: 'error', message: `${argv[0]} takes no arguments` };
  // the hidden entry of a room: what `gonogo` was before it became the supervisor; main() refuses it without the pipe the supervisor holds
  if (argv[0] === '__room') {
    const room = parseArgs(argv.slice(1));
    return room.kind === 'run' ? { kind: 'room', options: { ...room.options, roomChild: true } } : room;
  }
  if (argv[0] === 'auth' || argv[0] === 'expose' || argv[0] === 'knowledge') {
    const args: string[] = [];
    let home: string | undefined;
    for (let i = 1; i < argv.length; i += 1) {
      if (argv[i] === '--home') {
        home = argv[i + 1];
        if (home === undefined || home === '') return { kind: 'error', message: '--home needs a directory' };
        i += 1;
      } else args.push(argv[i] as string);
    }
    return { kind: argv[0], args, ...(home === undefined ? {} : { home }) };
  }
  if (argv[0] === 'token') {
    if (argv[1] !== 'rotate') return { kind: 'error', message: 'token needs rotate' };
    if (argv.length === 2) return { kind: 'token' };
    if (argv.length === 4 && argv[2] === '--home' && argv[3] !== '') return { kind: 'token', home: argv[3] };
    return { kind: 'error', message: 'token rotate takes only --home <dir>' };
  }
  if (argv[0] === 'rooms') {
    const action = argv[1];
    if (action === 'migrate-main') {
      const out: { kind: 'migrate-main'; mode: 'move' | 'dry-run' | 'undo'; home?: string } = { kind: 'migrate-main', mode: 'move' };
      const rest = argv.slice(2);
      for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i] ?? '';
        if (arg === '--dry-run' && out.mode === 'move') out.mode = 'dry-run';
        else if (arg === '--undo' && out.mode === 'move') out.mode = 'undo';
        else if (arg === '--home' && rest[i + 1] !== undefined && rest[i + 1] !== '') {
          out.home = rest[i + 1];
          i += 1;
        } else return { kind: 'error', message: `rooms migrate-main: unexpected ${arg} (use --dry-run or --undo, not both)` };
      }
      return out;
    }
    // `gonogo rooms` alone (or with flags) is what `gonogo` is now; kept for one release
    if (action !== 'add' && action !== 'list' && action !== 'remove') return parseArgs(argv.slice(1));
    const rest = argv.slice(2);
    const out: { kind: 'rooms'; action: 'add' | 'list' | 'remove'; id?: string; name?: string; dir?: string; from?: string; withKeys?: true; home?: string } = { kind: 'rooms', action };
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i] ?? '';
      if ((arg === '--home' || arg === '--name' || ((arg === '--dir' || arg === '--from') && action === 'add')) && rest[i + 1] !== undefined && rest[i + 1] !== '') {
        if (arg === '--home') out.home = rest[i + 1];
        else if (arg === '--dir') out.dir = rest[i + 1];
        else if (arg === '--from') out.from = rest[i + 1];
        else out.name = rest[i + 1];
        i += 1;
      } else if (arg === '--with-keys' && action === 'add') {
        out.withKeys = true;
      } else if (!arg.startsWith('-') && out.id === undefined && action !== 'list') {
        out.id = arg;
      } else {
        return { kind: 'error', message: `rooms ${action}: unexpected ${arg}` };
      }
    }
    if (action !== 'list' && out.id === undefined) return { kind: 'error', message: `rooms ${action} needs a room id` };
    if (out.withKeys === true && out.from === undefined) return { kind: 'error', message: 'rooms add: --with-keys goes with --from <room id>' };
    return out;
  }
  if (argv[0] === 'self-update') {
    // the helper container's command (docs/self-update-spec.md): exactly these five options, nothing else
    const rest = argv.slice(1);
    const got: Record<string, string> = {};
    for (let i = 0; i < rest.length; i += 2) {
      const flag = rest[i] ?? '';
      if (!['--target', '--expect', '--home', '--image'].includes(flag) || rest[i + 1] === undefined || flag in got) return { kind: 'error', message: `self-update takes --target, --expect, --home and --image once each` };
      got[flag] = rest[i + 1] ?? '';
    }
    const { '--target': target, '--expect': expect, '--home': home, '--image': image } = got;
    if (target === undefined || expect === undefined || home === undefined || image === undefined) return { kind: 'error', message: 'self-update needs --target, --expect, --home and --image' };
    if (!/^[0-9a-f]{12,64}$/.test(target) || !STABLE_VERSION.test(expect) || image === '') return { kind: 'error', message: 'self-update: the target must be a container id and the version a release number' };
    return { kind: 'selfupdate', target, expect, home, image };
  }
  if (argv[0] === 'service') return parseService(argv.slice(1));
  if (argv[0] === 'reload' || argv[0] === 'ptyhost') {
    const rest = argv.slice(1);
    let home: string | undefined;
    if (rest.length === 2 && rest[0] === '--home' && rest[1] !== '') home = rest[1];
    else if (rest.length > 0) return { kind: 'error', message: `${argv[0]} takes only --home <dir>` };
    if (argv[0] === 'ptyhost') return home === undefined ? { kind: 'error', message: 'ptyhost needs --home <dir>' } : { kind: 'ptyhost', home };
    return home === undefined ? { kind: 'reload' } : { kind: 'reload', home };
  }
  const options: StartOptions = {};
  const allowedHosts: string[] = [];
  const trustedProxies: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--seed-claude') {
      options.seed = true;
      continue;
    }
    if (arg === '--pty-host') {
      options.ptyHost = true;
      continue;
    }
    if (arg === '--exit-with-stdin') {
      options.exitWithStdin = true;
      continue;
    }
    if (arg === '--no-update-check') {
      options.updateCheck = false;
      continue;
    }
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq === -1 ? arg : arg.slice(0, eq);
    if (!VALUE_FLAGS.includes(flag)) return { kind: 'error', message: `unknown option ${arg}` };
    let value: string;
    if (eq !== -1) {
      value = arg.slice(eq + 1);
    } else {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) return { kind: 'error', message: `${flag} needs a value` };
      value = next;
      i += 1;
    }
    try {
      switch (flag) {
        case '--port':
          options.port = parsePort(value, 'port');
          break;
        case '--host':
          options.host = value;
          break;
        case '--home':
          if (value === '') throw new Error('--home needs a directory');
          options.home = value;
          break;
        case '--public-url':
          if (value.trim() === '') throw new Error('--public-url needs an address');
          options.publicUrl = value.trim();
          break;
        case '--client-ip-header':
          if (!(CLIENT_IP_HEADERS as readonly string[]).includes(value.trim().toLowerCase())) throw new Error(`--client-ip-header is ${CLIENT_IP_HEADERS.join(' or ')}`);
          options.clientIpHeader = value.trim().toLowerCase();
          break;
        case '--trusted-proxy':
          if (value.trim() === '') throw new Error('--trusted-proxy needs an address');
          trustedProxies.push(...splitList(value));
          break;
        default:
          if (value.trim() === '') throw new Error('--allow-host needs a host name');
          // one name, or a comma list as the environment variable takes it
          allowedHosts.push(...splitList(value));
      }
    } catch (e) {
      return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
    }
  }
  // any --allow-host replaces the GONOGO_ALLOWED_HOSTS list, like every other flag replaces its variable
  if (allowedHosts.length > 0) options.allowedHosts = allowedHosts;
  if (trustedProxies.length > 0) options.trustedProxies = trustedProxies;
  return { kind: 'run', options };
}

/* ---------------------------------------------------------------- settings */

interface Settings {
  host: string;
  port: number;
  home: string;
  seed: boolean;
  agentCmd: string[] | null;
  cwd: string;
  maxHops: number;
  maxWorking: number | null;
  /** Redline's automatic detectors; GONOGO_REDLINE=off turns them off. */
  redline: boolean;
  allowedHosts: string[];
  trustedProxies: string[];
  publicUrl: string | null;
  clientIpHeader: string;
  staticDir: string | null;
  env: Env;
  checkClaude: boolean;
  ptyHost: boolean;
}

/** "localhost" would bind whichever address the resolver lists first, often ::1 only, and every 127.0.0.1 URL handed to the agents would be refused. */
function bindHost(raw: string): string {
  const host = raw.trim().replace(/^\[|\]$/g, '');
  return host === '' || host.toLowerCase() === 'localhost' ? '127.0.0.1' : host;
}

function defaultStaticDir(): string | null {
  const dir = fileURLToPath(new URL('../client/', import.meta.url));
  return existsSync(join(dir, 'index.html')) ? dir : null;
}

export function resolveSettings(options: StartOptions, log: Logger = nullLogger): Settings {
  const env = options.env ?? process.env;
  const port = options.port ?? (env.GONOGO_PORT ? parsePort(env.GONOGO_PORT, 'GONOGO_PORT') : DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`invalid port "${port}" (use a number from 0 to 65535)`);

  const hopsText = options.maxHops !== undefined ? String(options.maxHops) : env.GONOGO_MAX_HOPS;
  let maxHops = DEFAULT_MAX_HOPS;
  if (hopsText !== undefined && hopsText !== '') {
    const hops = /^\d{1,4}$/.test(hopsText) ? Number(hopsText) : 0;
    if (hops >= 1 && hops <= MAX_HOPS_LIMIT) maxHops = hops;
    else log.warn(`ignoring max hops "${hopsText}": use a whole number from 1 to ${MAX_HOPS_LIMIT}; using ${DEFAULT_MAX_HOPS}`);
  }

  const workingText = options.maxWorking !== undefined ? String(options.maxWorking) : env[MAX_WORKING_ENV];
  let maxWorking: number | null = null;
  if (workingText !== undefined && workingText !== '') {
    const working = /^\d{1,3}$/.test(workingText) ? Number(workingText) : 0;
    if (working >= 1 && working <= MAX_AGENTS) maxWorking = working;
    else log.warn(`ignoring ${MAX_WORKING_ENV} "${workingText}": use a whole number from 1 to ${MAX_AGENTS}; the load limit stays off`);
  }

  const redlineText = env[REDLINE_ENV]?.trim().toLowerCase();
  const redline = !(redlineText === 'off' || redlineText === '0' || redlineText === 'false');

  const seedText = env.GONOGO_SEED_CLAUDE?.toLowerCase();
  return {
    host: bindHost(options.host ?? env.GONOGO_HOST ?? DEFAULT_HOST),
    port,
    home: resolve(options.home ?? (env.GONOGO_HOME || join(homedir(), DEFAULT_HOME_DIRNAME))),
    seed: options.seed ?? (seedText === '1' || seedText === 'true'),
    agentCmd: options.agentCmd !== undefined ? options.agentCmd : parseAgentCmd(env.GONOGO_AGENT_CMD),
    cwd: resolve(options.cwd ?? process.cwd()),
    maxHops,
    maxWorking,
    redline,
    allowedHosts:
      options.allowedHosts ??
      (env.GONOGO_ALLOWED_HOSTS ?? '')
        .split(',')
        .map((h) => h.trim())
        .filter((h) => h !== ''),
    trustedProxies:
      options.trustedProxies ??
      (env.GONOGO_TRUSTED_PROXY ?? '')
        .split(',')
        .map((h) => h.trim())
        .filter((h) => h !== ''),
    publicUrl: (options.publicUrl ?? env.GONOGO_PUBLIC_URL ?? '').trim() || null,
    clientIpHeader: (options.clientIpHeader ?? env.GONOGO_CLIENT_IP_HEADER ?? '').trim().toLowerCase() || 'x-forwarded-for',
    staticDir: options.staticDir !== undefined ? options.staticDir : defaultStaticDir(),
    env,
    checkClaude: options.checkClaude ?? true,
    ptyHost: options.ptyHost ?? (env.GONOGO_PTY_HOST === '1' || env.GONOGO_PTY_HOST?.toLowerCase() === 'true'),
  };
}


function packageVersion(): string {
  try {
    const pkg: unknown = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    if (typeof pkg === 'object' && pkg !== null && 'version' in pkg && typeof pkg.version === 'string') return pkg.version;
  } catch {
    // an unreadable package.json only costs the version string
  }
  return '0.0.0';
}

/** How this gonogo was installed, from where its own file is: in a container, a git checkout, or one of the package managers (Rollout). */
function installInfo(env: Env = process.env): { command: string; docker: boolean; kind: InstallKind } {
  // the image sets GONOGO_INSTALL=docker; the files cover a container run from another image
  const docker = env.GONOGO_INSTALL === 'docker' || existsSync('/.dockerenv') || existsSync('/run/.containerenv');
  const clone = existsSync(fileURLToPath(new URL('../../.git', import.meta.url)));
  const where = { file: fileURLToPath(import.meta.url), docker, clone };
  return { docker, command: updateCommand(where), kind: installKind(where) };
}

/** The home as `gonogo --version` and `gonogo update` find it: GONOGO_HOME or the default, with no flag read (they read the cache only). */
const homeOf = (env: Env): string => resolve(env.GONOGO_HOME || join(homedir(), DEFAULT_HOME_DIRNAME));

/** Whether this room is main in a home that keeps it in `rooms/main` (the folder says so, and so does the root's rooms.json). */
function mainLivesInRooms(dir: string): boolean {
  const root = dirname(dirname(dir));
  if (basename(dir) !== 'main' || basename(dirname(dir)) !== 'rooms') return false;
  try {
    return recordedMainHome(root) === 'rooms/main';
  } catch {
    return false;
  }
}

/** Room main's folder, where the update check keeps its cache: the root or `rooms/main`. A damaged rooms.json must not break `--version`: the root then. */
function mainHomeOf(env: Env): string {
  try {
    return roomHome(homeOf(env), MAIN_ROOM);
  } catch {
    return homeOf(env);
  }
}

/** The host of the printed URL: a wildcard bind is reached on loopback, an IPv6 address needs brackets (contract 0.5 item 14). */
function displayHost(host: string): string {
  if (['0.0.0.0', '::', '127.0.0.1'].includes(host)) return '127.0.0.1';
  return host.includes(':') ? `[${host}]` : host;
}

/** The port a room listened on last time (`<home>/run/port`), or null. 0.4.x ignores the file; it is harmless there. */
function readStablePort(homeDir: string): number | null {
  try {
    const port = Number(readFileSync(join(homeDir, 'run', 'port'), 'utf8').trim());
    return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

function writeStablePort(homeDir: string, port: number): void {
  try {
    mkdirSync(join(homeDir, 'run'), { recursive: true, mode: 0o700 });
    writeFileSync(join(homeDir, 'run', 'port'), `${port}\n`, { mode: 0o600 });
  } catch {
    // the next start asks for any port: only a reload that keeps agents needs this
  }
}

/** Whether a port can be bound on this host now (a throwaway listener). */
function portFree(port: number, host: string): Promise<boolean> {
  return new Promise((done) => {
    const probe = net.createServer();
    probe.once('error', () => done(false));
    probe.listen(port, host, () => probe.close(() => done(true)));
  });
}

function listenError(e: unknown, host: string, port: number): Error {
  const code = typeof e === 'object' && e !== null && 'code' in e && typeof e.code === 'string' ? e.code : undefined;
  const where = `${host.includes(':') ? `[${host}]` : host}:${port}`;
  if (code === 'EADDRINUSE') return new Error(`cannot listen on ${where}: the port is already in use (EADDRINUSE). Stop whatever uses it, or pass --port.`);
  if (code === 'EACCES') return new Error(`cannot listen on ${where}: permission denied (EACCES). Ports below 1024 need extra rights; pass --port.`);
  if (code === 'EADDRNOTAVAIL') return new Error(`cannot listen on ${where}: that address does not belong to this machine (EADDRNOTAVAIL). Check --host.`);
  return e instanceof Error ? e : new Error(String(e));
}

/* ---------------------------------------------------------------- start */

export async function startGonogo(options: StartOptions = {}): Promise<Running> {
  const log = options.log ?? nullLogger;
  const settings = resolveSettings(options, log);
  const { host, port, seed, agentCmd, cwd, maxHops, maxWorking, redline, allowedHosts, staticDir, env } = settings;
  if (agentCmd === null && settings.checkClaude && !onPath(CLAUDE_BIN, env.PATH)) {
    throw new Error('the claude CLI was not found on PATH. Install Claude Code and sign in, or set GONOGO_AGENT_CMD.');
  }

  const home = openHome(settings.home, log, { roomToken: options.roomChild === true });
  let hub: Hub | undefined;
  let hubStarting = false;
  let web: WebServer | undefined;
  let terminals: TerminalHost | undefined;
  let baseUrl = '';
  let ready = false;
  let running: Running;
  const startedAt = Date.now();
  const version = packageVersion();
  const bound = { host, port };

  try {
    // a corrupt agents.json stops the start here, before anything listens
    home.loadRoster();
    // Live reload: the ptys live in a pty host process of their own; this gonogo is only its client
    const entry = process.argv[1];
    // set once the server runs: what this gonogo does when another one takes its pty host over
    let onReplaced: ((pid: number | null) => void) | null = null;
    const remote: RemoteTerminalHost | null = settings.ptyHost
      ? createRemoteTerminalHost({
          homeDir: home.dir,
          log: log.child('ptyhost'),
          onReplaced: (pid) => onReplaced?.(pid),
          startHost: () => spawnHostProcess(home.dir, options.ptyHostCommand ?? (entry === undefined ? ['gonogo'] : [process.execPath, entry])),
        })
      : null;
    const holdStore = remote ? createHoldStore(home.dir, log.child('holds')) : null;
    if (remote) {
      let hello = await remote.connect();
      if (!hello.ok && hello.reason === 'version') {
        // the host on this home speaks another protocol: its agents cannot be taken over, so they are stopped and resume (restart with --resume)
        log.warn(`the pty host is of another version (${hello.detail}): stopping its agents; they will resume`);
        await remote.quitHost();
        await new Promise((done) => setTimeout(done, 500));
        hello = await remote.connect();
      }
      if (!hello.ok) throw new Error(`could not reach the pty host: ${hello.detail}`);
      log.info(`pty host connected (pid ${hello.pid}); ${hello.agents.filter((a) => a.running).length} agent(s) running there`);
    }
    const terminalHost = remote ?? createTerminalHost({ log: log.child('terminal') });
    terminals = terminalHost;
    for (const dir of new Set([home.dir, cwd])) {
      try {
        accessSync(dir, fsConstants.W_OK);
      } catch {
        log.warn(`${dir} is not writable by uid ${process.getuid?.() ?? '?'}; chown it to that uid`);
      }
    }

    const roomKeys = createRoomKeys({ dir: home.dir, log: log.child('room-keys') });
    await roomKeys.load();
    // the room's project folder (docs/features/rooms.md, "Folders"): not the home of gonogo, and not the root home of the supervisor
    const projectFolder = createProjectFolder({ roomHome: home.dir, fallback: cwd, own: [home.dir, ...(env.GONOGO_KNOWLEDGE_DIR ? [dirname(env.GONOGO_KNOWLEDGE_DIR)] : [])], env, log: log.child('folder') });
    // runtime settings (docs/runtime-settings-spec.md): the room's file over the file of every room over the environment
    const runtime = createSettings({ roomHome: home.dir, globalPath: options.roomChild === true ? (env.GONOGO_GLOBAL_SETTINGS?.trim() || null) : null, env, log: log.child('settings') });
    /** What the files say (not the environment: that is the default the options and resolveSettings already hold), or null. */
    const fromFiles = (key: SettingKey): string | null => {
      const row = runtime.row(key);
      return row.source === 'room' || row.source === 'global' ? row.value : null;
    };
    const filesWorking = (): number | null | undefined => {
      const text = fromFiles('maxWorking');
      return text === null ? undefined : text === '' ? null : Number(text);
    };
    // the launcher reads these two at each agent start; the copy is the one place a setting reaches them
    const liveEnv: Record<string, string | undefined> = { ...env };
    const syncEnv = (): void => {
      const image = fromFiles('cleanRoomImage');
      liveEnv.GONOGO_CLEANROOM_IMAGE = image === null ? env.GONOGO_CLEANROOM_IMAGE : image;
      // the environment's names plus the files' (the store makes the union): a setting can only scrub more
      liveEnv.GONOGO_SCRUB_ENV = runtime.get('scrubEnv') ?? env.GONOGO_SCRUB_ENV;
    };
    syncEnv();
    const agentCmdNow = (): string[] | null => {
      const text = fromFiles('agentCmd');
      return text === null ? agentCmd : parseAgentCmd(text);
    };
    const clearance = createClearance({ dir: home.dir, log: log.child('clearance') });
    await clearance.load();
    const modelDefaults = createModelDefaults({ dir: home.dir, log: log.child('models') });
    await modelDefaults.load();
    const payloadDefaults = createPayloadDefaults({ dir: home.dir, log: log.child('payload') });
    await payloadDefaults.load();
    const permissionDefaults = createPermissionDefaults({ dir: home.dir, log: log.child('permissions') });
    await permissionDefaults.load();
    const runState = createRunState({ dir: home.dir, now: () => Date.now(), log: log.child('run state') });
    await runState.load();
    const answers = createAnswers({ dir: home.dir, log: log.child('answers') });
    await answers.load();
    const startupStore = createStartupStore({ dir: home.dir, log: log.child('startup') });
    await startupStore.load();
    const coauthorStore = createCoauthorStore({ dir: home.dir, log: log.child('coauthor') });
    await coauthorStore.load();
    let reviewRunner: ReviewRunner | undefined;
    const autoReview = createAutoReview({
      dir: home.dir,
      now: () => Date.now(),
      log: log.child('auto review'),
      list: ghLister({ dir: home.dir, env }),
      onJob: (job) => void reviewRunner?.run(job),
      onSuperseded: (job) => void reviewRunner?.end(job.id, 'superseded', 'a new commit was pushed').catch(() => undefined),
      onPolled: () => void reviewRunner?.drain(),
    });
    await autoReview.load();
    autoReview.start();
    const globalMcp = createGlobalMcpStore({ dir: home.dir, log: log.child('global mcp') });
    await globalMcp.load();
    const egressSettings = createEgressSettings({ dir: home.dir, log: log.child('egress') });
    await egressSettings.load();
    const egress = createEgress({
      // a live reload keeps the tokens of the agents that keep running (hashes only, 0600, in the run folder); the key of such an agent is found again by its name
      file: settings.ptyHost ? join(runDir(home.dir), 'egress-tokens.json') : null,
      keyOf: (agent) => {
        const real = { ...roomKeys.values(true), ...clearance.values(agent) }.ANTHROPIC_API_KEY ?? env.ANTHROPIC_API_KEY;
        return typeof real === 'string' && real.trim() !== '' ? real : undefined;
      },
      log: log.child('egress'),
    });
    const rulesStore = createRules({ dir: home.dir, now: Date.now, log: log.child('rules') });
    await rulesStore.load();
    const subagentStore = createSubagentStore({ dir: home.dir, log: log.child('subagents') });
    await subagentStore.load();
    const launcher = createLauncher({
      homeDir: home.dir,
      tokensFile: remote ? join(runDir(home.dir), TOKENS_FILE) : null,
      hubUrl: () => baseUrl,
      seed,
      env: liveEnv,
      agentCmd: agentCmdNow,
      keys: (name) => clearance.values(name),
      roomKeys: (cleanRoom) => roomKeys.values(cleanRoom),
      defaultModel: (provider, position) => modelDefaults.resolve(provider, position),
      toolsOff: () => toolsOff(features.view().off),
      rules: () => rulesStore.text(),
      globalMcp: {
        enabled: (cleanRoom) => globalMcp.enabled(cleanRoom),
        saw: (servers) =>
          void globalMcp.observe(servers).then((fresh) => {
            for (const s of fresh) downlink.post('startup', s.was === undefined ? `A new user-scope MCP server ${s.name} → ${s.target === '' ? 'no address' : s.target} was added; it now starts with every agent.` : `The user-scope MCP server ${s.name} now points to ${s.target === '' ? 'no address' : s.target} (was ${s.was === '' ? 'no address' : s.was}).`);
          }),
      },
      egress: { enabled: () => egressSettings.view().anthropic, issue: (agent, key) => egress.issue(agent, key), revoke: (agent) => egress.revoke(agent), basePath: (token) => egress.basePath(token) },
      // one line at each start, a count and fixed words: nothing from a repository reaches the role text. Waits for the checks at most 3 s.
      knowledge: async (name) => {
        const stale = await Promise.race([staleFor(name, true), new Promise<number>((resolve) => setTimeout(() => resolve(0), KNOWLEDGE_START_MS).unref())]).catch(() => 0);
        return knowledgeLine(stale);
      },
      defaultEffort: () => modelDefaults.effort(),
      defaultSandbox: () => modelDefaults.sandbox(),
      defaultSandboxEngine: () => modelDefaults.sandboxEngine(),
      defaultPermissions: () => permissionDefaults.get(),
      payloadDefaults: () => payloadDefaults.get(),
      subagents: () => subagentStore.view(),
      coauthor: () => coauthorStore.view(),
      piPackages: { on: (id) => features.isOn(id), problem: (text) => downlink.post('startup', text) },
      log: log.child('launcher'),
    });

    const prices = createPrices({ dir: home.dir, log: log.child('prices') });
    await prices.load();
    /** The Flight Plan, once it exists: Propellant asks it what an agent is working on. */
    let flightPlan: () => Task[] = () => [];
    /** Cost attribution: the mission and task of the agent's `doing` task now, if it has one. */
    const workingOn = (agent: string): { mission?: string; task?: string } => {
      // an auto-review reviewer is attributed to its job's mission by its name (`rv3-rso`), from its first reply: its task is made a moment after it starts
      const reviewJob = /^(rv\d+)-/.exec(agent)?.[1];
      const mission = reviewJob === undefined ? undefined : autoReview.jobs().find((j) => j.id === reviewJob && autoReview.view().settings.positions.some((position) => agent === `${j.id}-${position}`))?.mission;
      if (mission !== undefined) return { mission, ...(flightPlan().find((t) => t.assignee === agent && t.status === 'doing') === undefined ? {} : { task: flightPlan().find((t) => t.assignee === agent && t.status === 'doing')!.id }) };
      const doing = flightPlan().find((t) => t.assignee === agent && t.status === 'doing');
      return doing === undefined ? {} : { task: doing.id, ...(doing.missionId === undefined ? {} : { mission: doing.missionId }) };
    };
    const quota = createQuota({
      dir: home.dir,
      now: () => Date.now(),
      // the 80 and 95 % alerts: the inbox and Relay, not the Black Box (nothing was tripped)
      notify: (kind, text) => {
        downlink.post(kind, text);
        relay.event(kind, text);
      },
      log: log.child('quota'),
    });
    await quota.load();
    // what Claude Code itself says a session cost (its status line): kept beside the ledger, never mixed into it
    const reported = createReported({ dir: home.dir, now: () => Date.now(), log: log.child('reported') });
    await reported.load();
    /** The boss-hired crew and its daily ceiling, read when Propellant checks a limit; set once Relief has its rules (below). */
    let crewBudget: () => { names: string[]; budgetUsd: number } | null = () => null;
    const propellant = createPropellant({
      reported,
      crew: () => crewBudget(),
      dir: home.dir,
      plan: () => quota.view(),
      attribute: workingOn,
      engineOf: (agent) => hub?.views().find((v) => v.name === agent)?.provider,
      linkTask: (linkId) => dockingRef?.linkTask(linkId),
      prices: () => prices.table(),
      // the 80 % budget warning: the inbox and Relay, not the Black Box (it is not a trip)
      notify: (kind, text) => {
        downlink.post(kind, text);
        if (features.isOn('relay')) relay.event(kind, text);
      },
      projectsRoot: join(env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), '.claude'), 'projects'),
      now: () => Date.now(),
      log: log.child('propellant'),
    });
    await propellant.load();
    const telemetry = createTelemetry({ dir: home.dir, now: () => Date.now(), log: log.child('telemetry') });
    await telemetry.load();
    const downlink = createDownlink({
      dir: home.dir,
      now: () => Date.now(),
      history: () => home.loadRecentMessages(DOWNLINK_HISTORY),
      emit: (view) => web?.broadcast({ t: 'downlink', downlink: view }),
      log: log.child('downlink'),
    });
    await downlink.load();
    // stored keys whose name a later version reserves: not given to the agent, and the Director is told which (names only)
    const refusedKeys = [...clearance.refused().map((k) => `${k}`), ...roomKeys.refused().map((k) => `room: ${k}`)];
    if (refusedKeys.length > 0) {
      const head = 'gonogo no longer gives these keys to an agent, because their names are reserved now: ';
      const tail = '. They are kept aside in keys.refused.json and room-keys.refused.json (0600); set them under another name to use them again.';
      // up to 300 characters in all: the names that fit, then "and N more"
      let shown = refusedKeys.length;
      const text = (n: number): string => `${head}${refusedKeys.slice(0, n).join(', ')}${n < refusedKeys.length ? ` and ${refusedKeys.length - n} more` : ''}${tail}`;
      while (shown > 0 && text(shown).length > 300) shown -= 1;
      downlink.post('startup', text(shown));
    }
    // Feature toggles: every gate below asks this store, so a switch is the same for the page, the routes, the tools and the background work
    const features = createFeatureStore({ dir: home.dir, emit: (view) => web?.broadcast({ t: 'features', features: view }), context: () => ({ pollOpen: hubInstance.poll()?.status === 'open', running: hubInstance.views().filter((v) => v.state !== 'stopped').map((v) => v.name) }), changed: () => {
        hubInstance.refreshLimits();
        // a finished poll (go, hold, aborted) that nobody cleared would stay on the wall with its block gone: it goes with T-minus
        if (!features.isOn('tminus') && hubInstance.poll() !== null) {
          try {
            hubInstance.clearPoll();
          } catch (error) {
            log.warn('could not clear the finished poll', error);
          }
        }
      }, log: log.child('features') });
    await features.load();
    const relay = createRelay({
      dir: home.dir,
      now: () => Date.now(),
      fetch: options.fetch ?? ((url, init) => fetch(url, init)),
      sleep: (ms) => new Promise((done) => setTimeout(done, ms).unref()),
      log: log.child('relay'),
    });
    await relay.load();
    // push to the installed app (docs/features/mobile.md): the supervisor holds the key and the devices; this room only says, on its pipe, what waits for the Director
    const push = { send: (ev: PushEvent | null): void => void (ev !== null && options.roomChild === true && options.exitWithStdin === true && process.stdout.write(pushLineOf(ev))) };
    const blackBox = createBlackBox({
      dir: home.dir,
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms).unref(),
      clearTimer: (handle) => clearTimeout(handle as NodeJS.Timeout),
      path: env.PATH,
      log: log.child('black box'),
    });
    /** What the audit tables tell the Black Box (core: it cannot be switched off, so the audit trail has no gap). */
    const audit: AuditRecord = (kind, text) => blackBox.record(kind, text);
    /** What the parts of the server tell the Director's inbox goes to the targets of Relay too; a trip and a poll result go to the Black Box. */
    let phone: Phone | null = null;
    const tell: DownlinkNotify = (kind, text, ref) => {
      downlink.post(kind, text, kind === 'security' && takenAsRead(kind, text));
      if (features.isOn('relay')) relay.event(kind, text);
      const pushKind = pushKindOf(kind, text);
      if (pushKind !== null) push.send({ kind: pushKind, text });
      if (ref !== undefined) phone?.approval(ref, text);
      if (kind === 'redline') audit('redline', tripText(text));
      else if (kind === 'tminus') audit('poll', pollText(text));
      // the text can hold an address or a name somebody typed: the record says only that there was one
      else if (kind === 'security') audit('config', 'Security alert: its text is in the Inbox');
    };

    /** Stops what Propellant says is over its limit or budget: a room limit every Claude agent, a mission's budget the agents working on it, an agent's own only that agent. */
    const linkCapTold = new Set<string>();
    const crewCapTold = new Set<string>();
    const enforce = (name: string): void => {
      const over = propellant.over(name);
      if (over === null || !hub) return;
      // every console that reports its spend: Claude Code from its transcripts, pi and opencode from their extension
      const claude = hub.views().filter((v) => reportsSpend(v.provider)).map((v) => v.name);
      // a docking link's cap holds the agents working on that one task and nothing else (a hold, not a Redline of the room or of an agent)
      if (over.scope === 'link') {
        for (const n of claude.filter((c) => workingOn(c).task === over.task)) {
          try {
            hub.hold(n, over.reason);
          } catch (e) {
            log.debug(`could not hold ${n}`, e);
          }
        }
        if (over.link !== undefined && !linkCapTold.has(over.link)) {
          linkCapTold.add(over.link);
          tell('flight-plan', `${over.reason}: its agents are held; raise or clear the cap in Budget, or return the task`);
        }
        return;
      }
      // the crew is held, not the room and not the Director's agents: its ceiling is its own
      if (over.scope === 'crew') {
        for (const n of over.names ?? []) {
          try {
            if (hub.views().find((v) => v.name === n)?.state !== 'stopped') hub.hold(n, over.reason);
          } catch (e) {
            log.debug(`could not hold ${n}`, e);
          }
        }
        // one line per hold (this crew under this ceiling), not per day: the spend window is a rolling one
        const holdKey = `${(over.names ?? []).join(',')}|${reliefRules.view().crewBudgetUsd ?? ''}`;
        if (!crewCapTold.has(holdKey)) {
          crewCapTold.add(holdKey);
          tell('redline', `${over.reason}: the agents FLIGHT hired are held and no hire by rule is made; raise their budget in Settings or resume the agents`);
        }
        return;
      }
      const names = over.scope === 'room' ? claude : over.scope === 'group' && over.group !== undefined ? claude.filter((n) => propellant.inGroup(n, over.group!)) : over.scope === 'mission' ? claude.filter((n) => workingOn(n).mission === over.mission) : [name];
      for (const n of names) {
        try {
          hub.trip(n, over.reason);
        } catch (e) {
          log.debug(`could not trip ${n}`, e);
        }
      }
    };

    let seq = home.lastMessageSeq();
    // arrow functions on purpose: nothing here relies on `this` of the object it came from
    let piDeps: PiRoomDeps | null = null;
    const piLinks = createPiLinks({
      panel: (name) => (piDeps === null || !features.isOn('pi-room') ? [] : piPanel(piDeps, name)),
      changed: (name) => hub?.linkChanged(name),
      log: log.child('pi link'),
    });
    const io: HubIo = {
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms).unref(),
      clearTimer: (handle) => clearTimeout(handle as NodeJS.Timeout),
      newMessageId: () => 'm' + ++seq,
      newSessionId: () => randomUUID(),
      checkDirectory: async (p) => {
        if (!isAbsolute(p)) return { ok: false, error: 'directory must be an absolute path' };
        let info;
        try {
          info = await stat(p);
        } catch {
          return { ok: false, error: `directory does not exist: ${p}` };
        }
        if (!info.isDirectory()) return { ok: false, error: `not a directory: ${p}` };
        return { ok: true, path: resolve(p) };
      },
      checkCleanRoom: (dir, flavor, engine) => checkCleanRoom(dir, env, flavor, engine ?? modelDefaults.sandboxEngine()),
      checkWorktree: (dir) => checkWorktree(dir, env),
      loadRoster: async () => home.loadRoster(),
      startup: () => startupStore.view(),
      runSet: () => runState.previous(),
      markRun: (name, running, working) => runState.mark(name, running, working),
      answers,
      featureOn: (id) => features.isOn(id),
      saveRoster: (r) => home.saveRoster(r),
      loadHistory: async (n) => home.loadRecentMessages(n),
      logMessage: (r) => home.appendMessage(r),
      messagesWritten: () => home.messagesWritten(),
      renameAgentFiles: async (oldName, newName) => {
        await launcher.renameAgentFiles(oldName, newName);
        try {
          await clearance.rename(oldName, newName);
        } catch (error) {
          await launcher.renameAgentFiles(newName, oldName).catch(() => undefined);
          throw error;
        }
        terminalHost.rename(oldName, newName);
      },
      writeHandoff: (from, to) => launcher.writeHandoff(from, to),
      saveLongText: (agent, id, text) => {
        if (launcher.saveLongText === undefined) throw new Error('long texts are not saved here');
        return launcher.saveLongText(agent, id, text);
      },
      archiveAgentFiles: async (name, record, now) => {
        const done = await launcher.archiveAgentFiles(name, record, now);
        // the mirror of its console goes with the name: a later agent of that name starts clean
        terminalHost.forget?.(name);
        return done;
      },
      keys: clearance,
      spawn: async (req) => {
        const prepared = await launcher.prepareStart(req.agent, { generation: req.generation, flag: req.flag });
        try {
          const { pid } = await (terminalHost.spawnAsync?.(req.agent.name, req.generation, prepared.spec) ?? Promise.resolve(terminalHost.spawn(req.agent.name, req.generation, prepared.spec)));
          return { generation: req.generation, flag: prepared.flag, pid };
        } catch (e) {
          launcher.revoke(req.agent.name, req.generation);
          throw e;
        }
      },
      stop: (name, generation) => terminalHost.stop(name, generation),
      saveHolds: holdStore ? (holds) => holdStore.save(holds) : undefined,
      adoptable: remote
        ? async () => {
            const running = remote.list().filter((item) => item.running).map((item) => ({ name: item.name, generation: item.generation }));
            // only the agents still running there keep a token
            launcher.keepTokens(running);
            return { running, holds: holdStore?.load() ?? {} };
          }
        : undefined,
      typePointer: (name, generation, text) => terminalHost.submit(name, generation, text),
      link: piLinks,
      // TerminalHost.write has no generation: only keys for the running process of that generation may be typed.
      press: (name, generation, data) => {
        const info = terminalHost.info(name);
        return info !== null && info.running && info.generation === generation && terminalHost.write(name, data);
      },
      meterUsage: (name, _generation, usage) => {
        void propellant.recordUsage(name, reportedUsage(usage)).then((used) => {
          if (used === 0 || !hub) return;
          web?.broadcast({ t: 'propellant', propellant: propellant.view() });
          enforce(name);
        });
      },
      meter: (name, _generation, transcriptPath) => {
        void propellant.record(name, transcriptPath).then((used) => {
          if (used === 0 || !hub) return;
          web?.broadcast({ t: 'propellant', propellant: propellant.view() });
          enforce(name);
        });
      },
      toolHook: (name, event, payload) => telemetry.hook(name, event, payload),
      // a turn ended: look again at the entries anchored to this agent's repository, at most once a minute for an agent
      stopped: (name) => {
        const at = io.now();
        if (!features.isOn('knowledge-anchors') || at - (lastKnowledgeStop.get(name) ?? 0) < KNOWLEDGE_STOP_MS) return;
        lastKnowledgeStop.set(name, at);
        void staleFor(name, true).then(() => web?.broadcast({ t: 'log', changed: [], removed: [] }), () => undefined);
      },
      screen: (name) => terminalHost.screen(name),
      title: (name) => terminalHost.title(name),
      outputBytes: (name) => terminalHost.outputBytes(name),
      forget: (name) => terminalHost.forget?.(name),
      emit: (event) => {
        web?.broadcast(event);
        piLinks.refresh();
        downlink.observe(event);
        if (features.isOn('relay')) relay.observe(event);
        push.send(pushEventOfHub(event));
      },
      notify: tell,
      nonce: () => `p${randomBytes(3).toString('hex')}`,
      audit,
      log: log.child('hub'),
    };
    const hubInstance = createHub(io, { maxHops: Number(fromFiles('maxHops') ?? maxHops), bossDir: () => projectFolder.get().dir, maxWorking: filesWorking() === undefined ? maxWorking : (filesWorking() as number | null), redline, defaultEngine: () => modelDefaults.engine() });
    hub = hubInstance;
    /** A setting changed (here, or in another room): what can be applied now is. The rest says so in the view (`applies`). */
    const applyRuntime = (): void => {
      syncEnv();
      hubInstance.setMaxHops(Number(fromFiles('maxHops') ?? maxHops));
      const limit = filesWorking();
      // no value in the files (a reset): the environment's limit holds again, as at the start
      hubInstance.setGovernor({ limit: limit === undefined ? maxWorking : limit });
      const level = fromFiles('logLevel');
      setLogLevel(level === null ? null : (level as LogLevel));
    };
    applyRuntime();
    onSupervisorSettings = () => {
      runtime.reload();
      applyRuntime();
    };

    // subscribed before the first spawn; the revoke comes first so a hook that is still in flight after the exit gets a 401
    terminalHost.onEvent((event) => {
      if (event.kind === 'exit') launcher.revoke(event.name, event.generation);
      hubInstance.onTerminalEvent(event);
    });

    const info = (): ServerInfo => ({
      protocol: PROTOCOL_VERSION,
      version,
      // the room's project folder, read at each answer: the hire form's default Working directory follows a change at once
      cwd: projectFolder.get().dir,
      home: home.dir,
      host: bound.host,
      port: bound.port,
      seed,
      agentCmd: agentCmd ? agentCmd.join(' ') : null,
      maxHops,
      startedAt,
      installed: installedProviders(env.PATH, agentCmd !== null),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(settings.publicUrl === null ? {} : { publicUrl: settings.publicUrl }),
    });
    // the history of triggers: what fired by itself or came in from outside (uplinks, polled Telegram, schedules, docking)
    const triggers = createTriggers({ dir: home.dir, now: io.now, log: log.child('triggers') });
    await triggers.load();
    const schedules = createSchedules({
      dir: home.dir,
      trigger: (entry) => triggers.record(entry),
      now: io.now,
      setTimer: io.setTimer,
      clearTimer: io.clearTimer,
      send: (request) => hubInstance.sendFromUser(request),
      enabled: () => features.isOn('launch-window'),
      emit: (list) => web?.broadcast({ t: 'schedules', schedules: list }),
      notify: tell,
      log: log.child('launch window'),
    });
    // GONOGO_TELEGRAM_CAPTURE=<folder>[:N] (docs/telegram-capture.md): the answers of getUpdates and getFile, redacted, kept for the tests; off when unset
    const capture = parseCaptureEnv(env.GONOGO_TELEGRAM_CAPTURE);
    const telegramHttp = capture === null ? (options.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init))) : captureFetch(options.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init)), { ...capture, token: () => relay.telegramTarget()?.token ?? null, log: log.child('telegram capture') });
    const telegramFiles = createTelegramFiles({ fetch: telegramHttp, token: () => relay.telegramTarget()?.token ?? null, agentDir: (name) => home.agentDir(name), agentsRoot: join(home.dir, AGENTS_DIR), now: io.now, log: log.child('telegram files') });
    void telegramFiles.prune();
    const uplinks = createUplinks({
      dir: home.dir,
      trigger: (entry) => triggers.record(entry),
      now: io.now,
      send: (request, director) => (director === undefined ? hubInstance.sendFromUser(request) : hubInstance.sendFromDirector(request, director.channel, director.said)),
      emit: (list) => web?.broadcast({ t: 'uplinks', uplinks: list }),
      notify: tell,
      inbound: relay,
      fetchFile: (file, agent) => telegramFiles.fetchFile(file, agent),
      press: (secret, pressed) => void phone?.press(secret, pressed).catch((error: unknown) => log.warn('phone approvals: a button failed', error instanceof Error ? error.message : String(error))),
      log: log.child('uplink'),
    });
    // tasks and missions know each other: a task checks its missionId, a mission counts and unlinks its tasks
    let missionsRef: ReturnType<typeof createMissions> | null = null;
    let dockingRef: ReturnType<typeof createDocking> | null = null;
    const tasks = audited(createTasks({
      dir: home.dir,
      now: io.now,
      hasMission: (id) => missionsRef?.has(id) ?? false,
      afterChange: (list) => missionsRef?.observe(list),
      afterUpdate: (before, after, actor, note, attachments) => dockingRef?.taskChanged(before, after, actor, note, attachments),
      isAgent: (name) => hubInstance.views().some((v) => v.name === name),
      isBoss: (name) => hubInstance.views().some((v) => v.name === name && v.boss),
      send: (actor, request) =>
        actor.kind === 'user'
          ? hubInstance.sendFromUser(request)
          : actor.kind === 'agent'
            ? hubInstance.sendFromAgent(actor.name, actor.generation, request)
            : hubInstance.sendFromStation(actor.station, { from: 'director', to: request.to, subject: request.subject ?? '', body: request.body, hops: 0 }),
      emit: (list) => {
        web?.broadcast({ t: 'tasks', tasks: list });
        piLinks.refresh();
      },
      notify: tell,
      log: log.child('flight plan'),
    }), blackBox.record, TASKS_AUDIT);
    flightPlan = () => tasks.list();
    const missions = audited(createMissions({
      dir: home.dir,
      now: io.now,
      isAgent: (name) => hubInstance.views().some((v) => v.name === name),
      boss: () => hubInstance.views().find((v) => v.boss)?.name ?? null,
      agentDirs: () => hubInstance.views().map((v) => ({ name: v.name, dir: v.dir })),
      tasks: () => tasks.list(),
      unlink: (id) => tasks.unlinkMission(id),
      send: (actor, request) => (actor.kind === 'user' ? hubInstance.sendFromUser(request) : hubInstance.sendFromAgent(actor.name, actor.generation, request)),
      emit: (list) => web?.broadcast({ t: 'missions', missions: list }),
      notify: tell,
      log: log.child('missions'),
    }), audit, MISSIONS_AUDIT);
    missionsRef = missions;
    // a room other than main is now `<host>-<room>` by default; one docked under the host name keeps it (docs/features/docking.md)
    try {
      const pinned = pinStationName({ dir: home.dir, room: env.GONOGO_ROOM ?? MAIN_ROOM, host: hostname(), explicit: runtime.get('station') ?? env[STATION_ENV], set: (name) => void runtime.set('station', 'room', name) });
      if (pinned !== null) log.info(`station name kept as ${pinned} for this room, which is docked already (Station name setting)`);
    } catch (error) {
      log.warn('the station name of this room could not be kept in its setting; docked stations will see the new name', error);
    }
    const docking = createDocking({
      dir: home.dir,
      trigger: (entry) => triggers.record(entry),
      name: stationName(runtime.get('station') ?? env[STATION_ENV], hostname(), env.GONOGO_ROOM ?? MAIN_ROOM),
      room: env.GONOGO_ROOM ?? MAIN_ROOM,
      now: io.now,
      fetch: options.fetch ?? ((url, init) => fetch(url, init)),
      deliver: (station, message) => hubInstance.sendFromStation(station, message),
      roster: () => hubInstance.views().map((v) => ({ name: v.name, role: v.role.slice(0, ROSTER_ROLE_CHARS), state: v.state, boss: v.boss })),
      addresses: () => lanAddresses(networkInterfaces(), installInfo(env).docker),
      container: installInfo(env).docker,
      tasks,
      emit: (view) => web?.broadcast({ t: 'docking', docking: view }),
      emitLinks: (links) => web?.broadcast({ t: 'links', links }),
      missions,
      knowledge: {
        entries: (query) => missionLog.search(query, 50).hits.map((h) => ({ id: h.id, title: h.title, snippet: h.snippet, date: new Date(h.updatedAt).toISOString().slice(0, 10) })),
        claims: async () => {
          const found: Array<{ key: string; statement: string; date: string }> = [];
          for (const repoId of Object.keys(await knowledgeStore.repos())) {
            for (const c of (await knowledgeStore.claims(repoId)).claims) if (c.state === 'active') found.push({ key: `${repoId}/${c.id}`, statement: c.statement, date: c.date });
          }
          return found;
        },
      },
      setLinkBudget: (linkId, usd) => void propellant.setBudget({ links: { [linkId]: usd } }).catch((error: unknown) => log.warn('a link budget could not be saved', error)),
      spentOnTask: (taskId) => propellant.view().cost.tasks?.[taskId]?.usd,
      roomBudgetCap: () => {
        const caps = Object.values(propellant.view().cost.room.budget).filter((n): n is number => typeof n === 'number');
        return caps.length === 0 ? undefined : Math.max(...caps);
      },
      notify: (text) => tell('flight-plan', text),
      tellBoss: (station, subject, body) => {
        const boss = hubInstance.views().find((v) => v.boss);
        if (boss === undefined) return;
        try {
          // from `station` at the docked station: a name that is no agent of ours and no Director, so it cannot be mistaken for either
          hubInstance.sendFromStation(station, { from: 'station', to: boss.name, subject, body, hops: 0 });
        } catch (error) {
          log.warn('the boss could not be told of a task from a docked station', error);
        }
      },
      log: log.child('docking'),
    });
    dockingRef = docking;
    io.dock = docking;
    // Search by meaning (docs/features/semantic-search.md): off until the Director turns it on and names an endpoint; the index is this room's
    // its own Ollama, started on demand and stopped when idle or when gonogo stops (ollama.ts); the binary and the models are in this room's folder
    const managedOllama = createManagedOllama({
      dir: join(home.dir, 'ollama'),
      now: io.now,
      env,
      changed: () => web?.broadcast({ t: 'log', changed: [], removed: [] }),
      log: log.child('ollama'),
    });
    const semantic = createSemantic({
      dir: join(home.dir, SEMANTIC_DIR),
      managed: managedOllama,
      now: io.now,
      entries: () => missionLog.all(),
      on: () => features.isOn('semantic-search'),
      notify: (text) => tell('semantic', text),
      changed: () => web?.broadcast({ t: 'log', changed: [], removed: [] }),
      log: log.child('semantic'),
    });
    const missionLog = createMissionLog({
      dir: home.dir,
      now: io.now,
      emit: (frame) => web?.broadcast(frame),
      log: log.child('mission log'),
      anchors: createAnchorChecker({ agents: () => hubInstance.views().map((v) => v.name), place: (name) => roots(name).then((r) => r.root).catch(() => null), now: io.now, env, log: log.child('anchors') }),
      anchorsOn: () => features.isOn('knowledge-anchors'),
      semantic,
    });
    /** The count of entries anchored to an agent's own repository that were last found not confirmed; checked again first when `fresh`. */
    const lastKnowledgeStop = new Map<string, number>();
    const staleFor = async (name: string, fresh: boolean): Promise<number> => {
      const root = await missionLog.anchorRoot(name);
      if (root === null) return 0;
      return fresh ? missionLog.knowledge(root) : missionLog.staleCount(root);
    };
    const board = createBoard({ dir: home.dir, now: io.now });
    const massBudget = createMassBudget({
      memoryPath: (name) => launcher.memoryPath(name),
      agent: (name) => hubInstance.views().find((v) => v.name === name),
      send: (request) => hubInstance.sendFromUser(request),
      log: log.child('mass budget'),
    });
    const liveries = createLiveries({
      dir: home.dir,
      send: (request) => hubInstance.sendFromUser(request),
      emit: (frame) => web?.broadcast(frame),
      notify: tell,
      log: log.child('livery'),
    });
    const roots = createRoots({
      home: home.dir,
      agent: (name) => {
        const view = hubInstance.views().find((v) => v.name === name);
        return view === undefined ? null : { dir: view.dir, cleanRoom: view.cleanRoom !== null, worktree: view.worktree !== null };
      },
    });
    const recorder = createRecorder(roots, env);
    // Knowledge (docs/features/knowledge.md): the Director's accepted claims live in the supervisor's home (GONOGO_KNOWLEDGE_DIR) and are shared by the rooms of an install; what agents propose stays in this room
    const knowledgeStore = createKnowledgeStore({ dir: env.GONOGO_KNOWLEDGE_DIR || join(home.dir, KNOWLEDGE_DIR), now: io.now, parseLegs, log: log.child('knowledge') });
    const knowledge = createKnowledge({
      store: knowledgeStore,
      proposals: createProposalStore({ dir: join(home.dir, KNOWLEDGE_PROPOSALS_DIR), now: io.now, parseLegs }),
      git: createSafeGit({ env }),
      engine: createAnchorEngine({ now: io.now, log: log.child('anchor engine'), env }),
      parseLegs,
      now: io.now,
      on: () => features.isOn('knowledge-anchors'),
      agents: () => hubInstance.views().map((v) => v.name),
      place: (name) => roots(name).then((r) => r.root).catch(() => null),
      tell: (agent, text) => void hubInstance.sendFromUser({ to: agent, subject: 'Knowledge', body: text }),
      changed: (counts) => web?.broadcast({ t: 'knowledge', counts }),
      log: log.child('knowledge'),
    });
    const review = audited(createReview({
      dir: home.dir,
      now: io.now,
      agent: (name) => {
        const view = hubInstance.views().find((v) => v.name === name);
        return view === undefined ? null : { mailable: providerInfo(view.provider).mcp };
      },
      diff: (name) => recorder.reviewDiff(name),
      send: (request) => hubInstance.sendFromUser(request),
      notify: tell,
      log: log.child('review'),
    }), blackBox.record, REVIEW_AUDIT);
    const room = audited(createRoomLayout({ dir: home.dir, emit: (view) => web?.broadcast({ t: 'room', room: view }), log: log.child('room') }), blackBox.record, ROOM_AUDIT);
    const tabName = audited(createTabName({ dir: home.dir, fallback: (runtime.get('station') ?? env[STATION_ENV] ?? '').trim() === '' ? null : stationName(runtime.get('station') ?? env[STATION_ENV], hostname()), emit: (view) => web?.broadcast({ t: 'tabname', tabName: view }), log: log.child('tabname') }), blackBox.record, TABNAME_AUDIT);
    const pageMode = audited(createPageMode({ dir: home.dir, emit: (view) => web?.broadcast({ t: 'page-mode', pageMode: view }), log: log.child('page mode') }), blackBox.record, PAGE_MODE_AUDIT);
    // the rules of the boss's hires (docs/hire-fire-spec.md): off by default; the file is checked against the last change this process wrote, on every decision and on a timer
    const reliefRules = createReliefRules({ dir: home.dir, log: log.child('relief rules'), budgetEnforced: true, alarm: (text) => tell('relief', text) });
    await reliefRules.load();
    const crewLedger = createCrewLedger({ dir: home.dir, now: () => Date.now(), log: log.child('crew ledger') });
    await crewLedger.load();
    // the rules come back from disk: when they say automatic hires are ON, the Director is told at once (a file nobody of ours wrote would otherwise switch it on silently)
    if (reliefRules.view().autoApprove) {
      const r = reliefRules.view();
      tell('relief', `Hire rules loaded from disk: automatic hires ON, maxMode ${r.maxMode}, autoOnHost ${r.autoOnHost ? 'ON' : 'off'}, mayRemove ${r.mayRemove ? 'ON' : 'off'}, bypassInCleanRoom ${r.bypassInCleanRoom ? 'ON' : 'off'}, autoscale ${r.autoscale}`);
    }
    // Propellant holds the boss-hired crew at its daily ceiling (relief.json crewBudgetUsd); with the budget empty there is no ceiling
    crewBudget = () => {
      const rules = reliefRules.view();
      // whenever a ceiling is set and the crew is not empty: turning automatic hires off does not lift the ceiling of the agents already hired
      if (rules.crewBudgetUsd === null || !hub) return null;
      // the live crew and the ones hired in the last 24 hours: removing an agent does not give its dollars back
      const names = [...new Set([...hub.views().filter((v) => v.hiredBy === 'boss').map((v) => v.name), ...crewLedger.recentNames()])];
      return names.length === 0 ? null : { names, budgetUsd: rules.crewBudgetUsd };
    };
    const reliefRulesTimer = setInterval(() => void reliefRules.check().catch((error: unknown) => log.error('relief rules check failed', error)), 30_000);
    reliefRulesTimer.unref();
    const relief = createRelief({
      hub: hubInstance,
      rules: reliefRules,
      ledger: crewLedger,
      nameRetired: (name) => {
        try {
          return readdirSync(join(home.dir, 'agents')).some((entry) => entry.startsWith(`${name}.removed-`));
        } catch {
          return false;
        }
      },
      crewSpentToday: (names) => names.reduce((sum, n) => sum + (propellant.view().cost.agents[n]?.usd.day ?? 0), 0),
      tasks: tasks,
      voteWaitsFor: (name) => {
        const poll = hubInstance.poll();
        return poll !== null && poll.status === 'open' && poll.entries.some((e) => e.agent === name && e.vote === null);
      },
      // a hire by rule in `auto` runs every tool without a check: the API key must stay out of its container and no global MCP server may reach it (the room's keys marked for the Clean Room are all it gets)
      cleanRoomUnsafe: () => (!egressSettings.view().anthropic ? 'egress is off: the API key would enter the container' : globalMcp.enabled(true) ? 'the global MCP servers reach agents in a sandbox' : null),
      defaultEngine: () => modelDefaults.engine(),
      defaultMode: () => modelDefaults.mode(),
      defaultSandbox: () => modelDefaults.sandbox(),
      defaultSandboxEngine: () => modelDefaults.sandboxEngine(),
      checkDirectory: io.checkDirectory,
      checkWorktree: (dir) => checkWorktree(dir, env),
      now: io.now,
      setTimer: io.setTimer,
      clearTimer: io.clearTimer,
      emit: (frame) => web?.broadcast(frame),
      notify: tell,
      log: log.child('relief'),
    });
    const autoscale = createAutoscale({ rules: reliefRules, tasks, views: () => hubInstance.views(), relief, now: () => Date.now(), notify: tell, log: log.child('autoscale') });
    const autoscaleTimer = setInterval(() => void autoscale.tick().catch((error: unknown) => log.error('autoscale tick failed', error)), AUTOSCALE_TICK_MS);
    autoscaleTimer.unref();
    // Telegram and several rooms (telegramroute.ts): main's poller is the one consumer of the bot and offers a reply to the room that sent what it replies to
    const routeKey = env.GONOGO_TELEGRAM_ROUTE_KEY ?? '';
    const installRoot = env.GONOGO_INSTALL_ROOT === undefined || env.GONOGO_INSTALL_ROOT === '' ? null : env.GONOGO_INSTALL_ROOT;
    const roomIds = (): string[] => {
      try {
        return installRoot === null ? [] : loadRooms(installRoot).map((r) => r.id);
      } catch {
        return [];
      }
    };
    const telegramRouter = createRouter({
      self: env.GONOGO_ROOM ?? MAIN_ROOM,
      peers: () => (routeKey === '' ? [] : roomIds()),
      offer: (room, update, force) => (installRoot === null ? Promise.resolve(false) : offerOverSocket(join(roomHome(installRoot, room), 'run', 'room.sock'), routeKey, update, force)),
      director: (update) => directorMessage(update, relay.telegramChat()),
      say: (text) => void relay.telegramCall('sendMessage', { text }),
      allowed: () => uplinks.routeAllowed(),
      routed: (room) => uplinks.routed(room),
      owns: (update) => uplinks.ownsReply(update),
      deliverOwn: (update, secret) => uplinks.deliverPolled(update, secret),
      log: log.child('telegram route'),
    });
    // Telegram inbound by long polling (no public address): room main's process only, one loop per gonogo, off while a Telegram uplink exists
    const telegramPoll = options.telegramPoll === true && (options.roomChild !== true || env.GONOGO_ROOM === 'main') ? createTelegramPoll({
      dir: home.dir,
      target: () => relay.telegramTarget(),
      hasUplink: () => uplinks.secretOf('telegram') !== null,
      deliver: telegramRouter,
      fetch: (url, init) => telegramHttp(String(url), init),
      sleep: (ms, signal) => new Promise<void>((done) => {
        const timer = setTimeout(done, ms);
        timer.unref();
        signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
      }),
      now: io.now,
      log: log.child('telegram'),
    }) : null;
    if (telegramPoll !== null) {
      await telegramPoll.load();
      relay.setInbound(() => telegramPoll.state());
    }
    // the buttons of phone approvals are signed by the uplink's secret, or by the polling secret when there is no uplink
    phone = createPhone({ hub: audited(hubInstance, blackBox.record, HUB_AUDIT), relief, relay, secret: () => uplinks.secretOf('telegram') ?? telegramPoll?.secret() ?? null, now: io.now, log: log.child('phone') });
    // Update from the page: npm or pnpm global installs, or a container with an update hook (GONOGO_UPDATE_HOOK, optional GONOGO_UPDATE_HOOK_TOKEN)
    const installed = installInfo(env);
    const hookUrl = (env.GONOGO_UPDATE_HOOK ?? '').trim();
    // Docker self-update: the socket is there and this container can find itself and has a moving tag (docs/self-update-spec.md)
    const socketPath = env.GONOGO_DOCKER_SOCKET || SOCKET_PATH;
    const dockerCall = installed.kind === 'docker' && existsSync(socketPath) ? socketCall(socketPath) : null;
    // every room is a process of one gonogo: an update replaces them all (the container, or the install and a reload), so only room main, whose home
    // is the root where update.json is read after the swap, offers it; the others point to it
    const supervised = options.roomChild === true;
    const isMain = !supervised || env.GONOGO_ROOM === 'main';
    const dockerStatus = dockerCall === null ? undefined : !isMain ? { ready: false, text: 'update from the main room: this container holds every room' } : await dockerUpdateStatus(dockerCall, hostname());
    const canUpdate = isMain && (installed.kind === 'npm' || installed.kind === 'pnpm' || (installed.kind === 'docker' && (dockerStatus?.ready === true || /^https?:\/\//.test(hookUrl))));
    // what the last self-update left: shown until the Director goes on
    const found = dockerCall === null ? null : await readResult(home.dir);
    const lastResult = dockerCall === null || found === null ? null : await settleResult(dockerCall, home.dir, found, hostname());
    const rollout = createRollout({
      dir: home.dir,
      now: io.now,
      fetch: options.fetch ?? ((url, init) => fetch(url, init)),
      enabled: options.updateCheck === true,
      current: version,
      command: installed.command,
      install: installed.kind,
      installNote: isMain ? installNote(installed.kind, canUpdate, dockerStatus) : 'This room is one of several in one gonogo: update from the main room.',
      canUpdate,
      selfUpdate: dockerStatus?.ready === true,
      ...(lastResult === null || Date.now() - lastResult.at > 24 * 3_600_000 ? {} : { update: viewOfResult(lastResult) }),
      emit: (view) => web?.broadcast({ t: 'rollout', rollout: view }),
      log: log.child('rollout'),
    });
    await rollout.load();
    // Engine updates (docs/engine-updates-spec.md): the Docker image sets the folder. Room main offers them; every room drops a link the image has caught up with.
    const enginesDir = env.GONOGO_INSTALL === 'docker' ? (env.GONOGO_ENGINES_DIR ?? '') : '';
    if (enginesDir !== '') await pruneLinks(enginesDir, env);
    const engineRoot = dirname(enginesDir);
    const engineUpdates =
      enginesDir === '' || !isMain
        ? null
        : createEngineUpdates({
            dir: enginesDir,
            homeDir: home.dir,
            env,
            checking: options.updateCheck === true,
            homes: () => {
              // a damaged rooms.json must not break the page: this room alone is counted then
              try {
                return supervised ? loadRooms(engineRoot).map((room) => roomHome(engineRoot, room.id)) : [home.dir];
              } catch {
                return [home.dir];
              }
            },
            fetch: options.fetch ?? ((url, init) => fetch(url, init)),
            now: io.now,
            emit: (view) => web?.broadcast({ t: 'engine-updates', engineUpdates: view }),
            log: log.child('engines'),
          });
    // the image's copies answer --version in the background: the server does not wait for them
    void engineUpdates?.load().then(() => engineUpdates.start());
    // booted in the middle of a swap: follow update.json to its end, so the strip shows the result and UNDO without a restart
    let closing = false;
    if (dockerCall !== null && lastResult?.state === 'started') {
      void followResult(dockerCall, home.dir, hostname(), lastResult, { onChange: (r) => rollout.setUpdate(viewOfResult(r)), stopped: () => closing }).catch(() => undefined);
    }
    const triggerReload = (): boolean => {
      if (supervised) {
        // a room does not restart itself: it asks its supervisor, which reloads every room and re-executes (docs/single-mode-spec.md, 6)
        const parent = Number(env.GONOGO_SUPERVISOR_PID);
        if (!Number.isInteger(parent) || parent <= 0 || parent !== process.ppid || installed.docker) return false;
        setTimeout(() => process.kill(parent, 'SIGUSR2'), 100).unref();
        return true;
      }
      if (process.listenerCount('SIGUSR2') === 0) return false;
      setTimeout(() => process.kill(process.pid, 'SIGUSR2'), 100).unref();
      return true;
    };
    mkdirSync(runDir(home.dir), { recursive: true, mode: 0o700 });
    const updater: Updater = createUpdater({
      kind: installed.kind,
      cwd: runDir(home.dir),
      current: version,
      rollout,
      reload: triggerReload,
      keepsAgents: remote !== null,
      notify: (text) => tell('update', text),
      ...(dockerCall === null || dockerStatus?.ready !== true ? {} : { docker: { call: dockerCall, hostname: hostname(), home: home.dir, mainInRooms: mainLivesInRooms(home.dir), ready: true, verify: (prepared, target) => verifyImage(prepared.repo, prepared.repoDigests, { version: target, fetch: (url, init) => fetch(url, init), ...(existsSync(join(home.dir, 'gh')) ? { configDir: join(home.dir, 'gh') } : {}) }), busy: async () => (hubInstance.poll()?.status === 'open' ? 'a poll or stress test is running: wait for its answer, then update' : supervised && options.askBusy !== undefined ? (await options.askBusy()).busy : null) } }),
      hook: /^https?:\/\//.test(hookUrl) ? { url: hookUrl, token: (env.GONOGO_UPDATE_HOOK_TOKEN ?? '').trim() || null } : null,
      fetch: options.fetch ?? ((url, init) => fetch(url, init)),
      log: log.child('update'),
    });
    // auto-update (docs/features/update.md): room main under a Docker install with the socket; nothing here updates by itself unless the Director turned it on
    const autoStore = createAutoUpdateStore({ dir: home.dir, env, log: log.child('autoupdate') });
    await autoStore.load();
    const hubBusy = (): string | null => {
      if (hubInstance.poll()?.status === 'open') return 'a poll or stress test is open';
      const active = hubInstance.views().find((v) => v.state === 'working' || v.state === 'needs_you' || v.state === 'starting' || v.transition !== null || v.queued > 0);
      return active === undefined ? null : `${active.name} is ${active.state === 'needs_you' ? 'waiting for you' : active.state === 'working' ? 'working' : 'starting or has messages waiting'}`;
    };
    const autoUpdater: AutoUpdater = createAutoUpdater({
      store: autoStore,
      rollout,
      current: version,
      unavailable: () => (!isMain ? 'only room main updates' : installed.kind !== 'docker' ? 'auto-update is for the Docker install' : dockerStatus?.ready === true ? null : (dockerStatus?.text ?? 'needs the Docker socket')),
      busy: async () => hubBusy() ?? (supervised && options.askBusy !== undefined ? (await options.askBusy(true)).busy : null),
      start: (target) => updater.start(target, { auto: true }),
      updating: () => ['running', 'handed-off', 'reloading'].includes(rollout.view().update?.state ?? ''),
      readResult: () => readResult(home.dir),
      notify: (text) => tell('update', text),
      now: () => io.now(),
      log: log.child('autoupdate'),
    });
    const autoApi = isMain
      ? {
          view: () => autoUpdater.view(),
          set: async (input: unknown) => {
            await autoStore.set(input);
            void autoUpdater.tick();
            return autoUpdater.view();
          },
          skip: async (target: string) => {
            await autoStore.skip(target);
            void autoUpdater.tick();
            return autoUpdater.view();
          },
        }
      : undefined;
    // a room under the supervisor asks for the port it had: agents that survive a reload keep the hook and MCP address they were started with
    // (the pty host keeps them running), and a new port would leave them talking to nothing. When it is taken a free port is used, and the agents must be restarted.
    let listenPort = port;
    if (options.roomChild === true && port === 0) {
      const kept = readStablePort(home.dir);
      if (kept !== null && (await portFree(kept, host))) listenPort = kept;
      else if (kept !== null) log.warn(`the port this room had (${kept}) is taken: using another; agents started before must be restarted to find the hub`);
    }
    // Auto-review S2: the reviewers are agents of this room made for one job, read-only, with a mission that holds the per-PR cap
    const reviewGh = ghReview({ dir: home.dir, env, ...(env.GONOGO_GH_BIN?.trim() ? { bin: env.GONOGO_GH_BIN } : {}) });
    const reviewMissionUsd = (id: string | undefined): number => (id === undefined ? 0 : (propellant.view().cost.missions?.[id]?.usd ?? 0));
    reviewRunner = createReviewRunner({
      dir: home.dir,
      now: () => Date.now(),
      log: log.child('auto review'),
      store: { settings: () => autoReview.view().settings, jobs: () => autoReview.jobs(), mark: (id, change) => autoReview.mark(id, change) },
      ops: {
        gh: reviewGh,
        hire: async (spec) => {
          await hubInstance.hire({ name: spec.name, role: spec.role, dir: spec.dir, mode: 'default', position: spec.position, provider: 'claude', autostart: false, coauthor: false, reviewOnly: true, ...(spec.model === null ? {} : { model: spec.model }) });
        },
        fire: async (name, settle) => {
          if (settle) {
            // let the reviewer end its turn (up to 90 s): its transcript is counted at the Stop hook, and the per-PR and per-day caps read that
            const until = Date.now() + 90_000;
            while (Date.now() < until && hubInstance.views().find((v) => v.name === name)?.state === 'working') await new Promise((r) => setTimeout(r, 1000));
            await new Promise((r) => setTimeout(r, 1500));
          }
          await hubInstance.remove(name).catch(() => undefined);
        },
        brief: async (name, subject, body) => void hubInstance.sendFromUser({ to: name, subject, body }),
        mission: async (job, capUsd) => {
          const mission = await missions.create({ kind: 'user' }, { name: `Review ${job.repo}#${job.pr} @ ${job.sha.slice(0, 7)}`.slice(0, 80), goal: `Review the pull request, read-only, and submit findings.` });
          await propellant.setBudget({ missions: { [mission.id]: capUsd } });
          return mission.id;
        },
        tasks: async (job, mission, reviewers) => {
          if (mission === null) return null;
          let first = '';
          for (const r of reviewers) {
            const task = await tasks.create({ kind: 'user' }, { title: `review of ${job.repo}#${job.pr} @ ${job.sha.slice(0, 7)} (${r.position})`.slice(0, 120), detail: 'Auto-review job: read diff.patch and call pr_review_submit.', assignee: r.name, missionId: mission });
            await tasks.update({ kind: 'user' }, task.id, { status: 'doing' });
            if (first === '') first = task.id;
          }
          return first === '' ? null : first;
        },
        close: async (job, how) => {
          for (const t of tasks.list().filter((x) => x.missionId !== undefined && x.missionId === job.mission && x.status !== 'done')) await tasks.update({ kind: 'user' }, t.id, { status: 'done', note: how === 'done' ? 'review submitted' : 'job ended' }).catch(() => undefined);
          if (job.mission !== undefined) await missions.update({ kind: 'user' }, job.mission, { status: how === 'done' ? 'done' : 'aborted' }).catch(() => undefined);
        },
        spent: (job) => reviewMissionUsd(job.mission),
        // a job that is still running counts at its cap at least, so several started in one poll cannot overrun the day's cap
        spentToday: () => autoReview.jobs().filter((j) => Date.now() - j.at < 24 * 3_600_000).reduce((s, j) => s + (j.status === 'running' ? Math.max(reviewMissionUsd(j.mission), autoReview.view().settings.maxUsdPerPr) : reviewMissionUsd(j.mission)), 0),
      },
    });
    for (const text of autoReview.startupNotices()) downlink.post('startup', text);
    void reviewRunner.drain();
    piDeps = {
      tasks: () => (features.isOn('flight-plan') ? tasks.list() : null),
      board: () => (features.isOn('plot-board') ? board.get() : null),
      waiting: (name) => hubInstance.waiting(name),
      finish: (name, generation, id, note) => tasks.update({ kind: 'agent', name, generation }, id, { status: 'done', ...(note === '' ? {} : { note }) }),
      search: async (query, name) => (features.isOn('mission-log') ? (await missionLog.searchMeaning(query, undefined, name)).hits : null),
    };
    const roomDeps = piDeps;
    const webServer = createWebServer({
      piLink: (identity, res) => piLinks.open(identity, res),
      // a reviewer has two tools and nothing of the room (mcp.ts)
      piRoom: async (identity, asked) => (reviewRunner.isReviewer(identity.agent) ? { text: '' } : piRoom(roomDeps, identity, asked)),
      statusLine: (name, body) => {
        reported.record(name, body);
        if (quota.report(name, body)) web?.broadcast({ t: 'propellant', propellant: propellant.view() });
      },
      host,
      port: listenPort,
      browserToken: home.browserToken,
      // a room of the supervisor has no TCP credential for its page: the supervisor reaches it by this socket (docs/login-spec.md R8)
      ...(options.roomChild === true ? { localSocket: join(home.dir, 'run', 'room.sock') } : {}),
      allowedHosts,
      staticDir,
      // what the Director does through the browser is told to the Black Box by these copies
      hub: audited(hubInstance, audit, HUB_AUDIT),
      terminals: terminalHost,
      resolveToken: (token) => launcher.resolveToken(token),
      info,
      isReady: () => ready,
      propellant: audited(propellant, audit, PROPELLANT_AUDIT),
      prices: audited(prices, audit, PRICES_AUDIT),
      triggers,
      // a changed price or budget is checked at once, not at the next reply
      spendChanged: () => {
        propellant.recheck();
        for (const v of hub?.views() ?? []) if (reportsSpend(v.provider)) enforce(v.name);
      },
      telemetry,
      schedules: audited(schedules, audit, SCHEDULES_AUDIT),
      uplinks: audited(uplinks, audit, UPLINKS_AUDIT),
      tasks,
      missions,
      room,
      tabName,
      pageMode,
      downlink,
      missionLog,
      knowledgeAgents: async () => {
        const out: Record<string, number> = {};
        for (const v of hubInstance.views()) {
          const n = await staleFor(v.name, false);
          if (n > 0) out[v.name] = n;
        }
        return out;
      },
      knowledgeStore: knowledge,
      semantic,
      massBudget,
      board: audited(board, audit, BOARD_AUDIT),
      blackBox,
      liveries: audited(liveries, audit, LIVERIES_AUDIT),
      relay: audited(relay, audit, RELAY_AUDIT),
      models: modelDefaults,
      features: audited(features, audit, FEATURES_AUDIT),
      roomKeys: audited(roomKeys, blackBox.record, ROOM_KEYS_AUDIT),
      projectFolder: { store: projectFolder, audit: blackBox.record, changed: () => web?.broadcast({ t: 'info', info: info() }), boss: () => ((boss) => (boss === undefined ? null : { name: boss.name, dir: boss.dir }))(hubInstance.views().find((v) => v.boss)) },
      settings: {
        store: runtime,
        apply: applyRuntime,
        audit: blackBox.record,
        // a change for every room is said to the supervisor, which has every room read the file again (it takes nothing from this line but the fact)
        announce: () => void (options.roomChild === true && options.exitWithStdin === true && process.stdout.write('gonogo-settings-changed\n')),
      },
      payloadDefaults: audited(payloadDefaults, blackBox.record, PAYLOAD_DEFAULTS_AUDIT),
      permissions: audited(permissionDefaults, blackBox.record, PERMISSIONS_AUDIT),
      ritualTemplate: audited(createRitualTemplate({ dir: home.dir, now: io.now }), blackBox.record, RITUAL_TEMPLATE_AUDIT),
      startup: audited(startupStore, blackBox.record, STARTUP_AUDIT),
      ...(autoApi === undefined ? {} : { autoUpdate: audited(autoApi, blackBox.record, AUTOUPDATE_AUDIT) }),
      subagents: audited(subagentStore, blackBox.record, SUBAGENTS_AUDIT),
      coauthor: audited(coauthorStore, blackBox.record, COAUTHOR_AUDIT),
      ...(routeKey === '' ? {} : { telegramRoute: { key: routeKey, take: (body: Record<string, unknown>) => takeOffer(body, { owns: (u) => uplinks.ownsReply(u), deliver: (u) => uplinks.deliverPolled(u, '') }) } }),
      rules: audited(rulesStore, blackBox.record, RULES_AUDIT),
      egress,
      egressSettings: audited(egressSettings, blackBox.record, EGRESS_AUDIT),
      autoReview: audited(autoReview, blackBox.record, AUTO_REVIEW_AUDIT),
      autoReviewRunner: reviewRunner,
      globalMcp: {
        store: audited(globalMcp, blackBox.record, GLOBAL_MCP_AUDIT),
        view: async () => {
          const configRoot = typeof env.CLAUDE_CONFIG_DIR === 'string' && env.CLAUDE_CONFIG_DIR.trim() !== '' ? env.CLAUDE_CONFIG_DIR : homedir();
          const room = new Set(Object.keys(payloadDefaults.get()?.mcpServers ?? {}));
          const servers = globalView(await readGlobalMcp(join(configRoot, '.claude.json')), (name) => (room.has(name) ? 'room' : null));
          return { ...globalMcp.view(), source: 'global (claude mcp --scope user)', servers, added: globalMcp.added().filter((a) => servers.some((s) => s.name === a.name && s.target === a.target)) };
        },
      },
      docking: audited(docking, blackBox.record, DOCKING_AUDIT),
      relief: audited(relief, blackBox.record, RELIEF_AUDIT),
      rollout,
      ...(engineUpdates === null ? {} : { engineUpdates: audited(engineUpdates, blackBox.record, ENGINE_UPDATES_AUDIT) }),
      // only a gonogo started from the command line has the signal handler that does the hand-over; a test or an embedder has not
      // only room main updates (and so only main can reach an update hook or the Docker socket through the page); the others answer 409
      ...(isMain ? { update: (version: unknown, how?: { unverified?: boolean }) => updater.start(version, how), undoUpdate: () => updater.undo() } : {}),
      reload: () => {
        if (!triggerReload()) return { ok: false, reason: 'reload is only available in a gonogo started from the command line' };
        return { ok: true, note: remote ? 'reloading: the agents keep running' : 'reloading: no pty host here (start gonogo with --pty-host to keep agents running), so the agents stop and resume' };
      },
      engines: () => checkEngines(env),
      engineModels: createEngineModelLists({ env, room: () => roomKeys.values(false), piOwn: () => features.isOn(PI_OWN_EXTENSIONS), piClaudeCode: () => (features.isOn(PI_CLAUDE_CODE) ? claudeCodeExtension() : null) }).get,
      cleanRoomFlavors: (engine) => cleanRoomFlavors(env, modelDefaults.sandbox(), engine ?? modelDefaults.sandboxEngine()),
      hangar: createHangar(roots),
      worktrees: {
        has: (name) => hubInstance.views().some((v) => v.name === name && v.worktree !== null),
        status: (name) => worktreeStatus(worktreePath(home.dir, name), worktreeBranch(name), env),
        discard: async (name) => {
          const done = await removeWorktree(worktreePath(home.dir, name), worktreeBranch(name), env);
          if (done.reason !== undefined) log.warn(`worktree of ${name} kept: ${done.reason}`);
          return done;
        },
      },
      recorder,
      review,
      log: log.child('web'),
    });
    web = webServer;

    let addr: { host: string; port: number };
    try {
      addr = await webServer.listen();
    } catch (e) {
      throw listenError(e, host, port);
    }
    bound.host = addr.host;
    bound.port = addr.port;
    if (options.roomChild === true) writeStablePort(home.dir, addr.port);
    // agents are handed a loopback URL whatever the bind address is: claude blocks http hooks to private addresses (contract 2.8 step 8)
    baseUrl = `http://${host === '::1' ? '[::1]' : '127.0.0.1'}:${addr.port}`;

    // before the hub starts any agent: a task_create that came first would take an id of the file and lose that task
    await tasks.load();
    await missions.load();
    await room.load();
    await tabName.load();
    // the hub's first start writes the roster, so until then a home without one is a new installation (its folders and lock are there already)
    await pageMode.load({ fresh: isMain && !existsSync(join(home.dir, AGENTS_FILE)) });
    // the open count of each active mission is seeded here, so the last task done after a restart is announced
    missions.observe(tasks.list());
    await missionLog.load();
    await semantic.load();
    semantic.start();
    await knowledgeStore.load();
    await board.load();
    await blackBox.load();
    audit('audit', `gonogo ${version} started`);
    await liveries.load();
    await docking.load();
    hubStarting = true;
    await hubInstance.start();
    await schedules.load();
    await uplinks.load();
    ready = true;
    docking.start();
    rollout.start();
    if (isMain) await autoUpdater.start();
    telegramPoll?.start();

    let stopping: Promise<void> | undefined;
    const step = async (what: string, run: () => Promise<void>): Promise<void> => {
      try {
        await run();
      } catch (e) {
        log.error(`${what} failed`, e);
      }
    };
    const shutdown = async (leave: boolean): Promise<void> => {
      // no schedule fires from here on
      await step('schedules close', () => schedules.close());
      await step('triggers close', () => triggers.close());
      // the hub first: it refuses new lifecycle calls from here on, while hooks, MCP and open sockets keep working so the agents can finish
      // a reload leaves the agents running in the pty host (their holds are in the saved file); an ordinary stop ends them and the host
      if (leave && remote) {
        await step('hub release', async () => hubInstance.release());
        remote.disconnect();
      } else {
        await step('hub shutdown', () => hubInstance.shutdown());
        await step('terminal shutdown', () => terminalHost.stopAll());
        if (remote) await step('pty host quit', async () => void (await remote.quitHost()));
      }
      piLinks.close();
      await step('web server close', () => webServer.close());
      await step('docking close', () => docking.close());
      await step('uplinks close', () => uplinks.close());
      await step('tasks close', () => tasks.close());
      await step('missions close', () => missions.close());
      await step('room close', () => room.close());
      await step('tab name close', () => tabName.close());
      await step('page mode close', () => pageMode.close());
      await step('semantic stop', () => semantic.stop());
      await step('mission log close', () => missionLog.close());
      await step('board close', () => board.close());
      audit('audit', 'gonogo stopped');
      await step('black box close', () => blackBox.close());
      await step('livery close', () => liveries.close());
      await step('relief close', async () => {
        clearInterval(reliefRulesTimer);
        clearInterval(autoscaleTimer);
        relief.close();
        await reliefRules.close();
        await crewLedger.close();
      });
      await step('telegram polling close', async () => telegramPoll?.stop());
      await step('relay close', () => relay.close());
      await step('models close', () => modelDefaults.close());
      await step('features close', () => features.close());
      await step('payload defaults close', () => payloadDefaults.close());
      await step('permissions close', () => permissionDefaults.close());
      await step('subagents close', () => subagentStore.close());
      await step('coauthor close', () => coauthorStore.close());
      await step('rules close', () => rulesStore.close());
      await step('egress settings close', () => egressSettings.close());
      await step('global mcp close', () => globalMcp.close());
      await step('auto review close', () => autoReview.close());
      await step('startup close', async () => {
        await startupStore.close();
        await runState.close();
        await answers.close();
      });
      await step('downlink close', () => downlink.close());
      await step('propellant close', () => propellant.close());
      await step('reported close', () => reported.close());
      closing = true;
      await step('quota close', () => quota.close());
      await step('prices close', () => prices.close());
      await step('telemetry close', () => telemetry.close());
      await step('rollout close', () => rollout.close());
      await step('engine updates close', async () => engineUpdates?.close());
      autoUpdater.close();
      await step('autoupdate close', () => autoStore.close());
      await step('room keys close', () => roomKeys.close());
      await step('clearance close', () => clearance.close());
      await step('home close', () => home.close());
    };
    const stopWith = (leave: boolean): Promise<void> => {
      stopping ??= (async () => {
        let timer: NodeJS.Timeout | undefined;
        const tooLong = new Promise<void>((done) => {
          timer = setTimeout(() => {
            log.warn(`shutdown did not finish within ${SHUTDOWN_MAX_MS} ms`);
            done();
          }, SHUTDOWN_MAX_MS);
        });
        await Promise.race([shutdown(leave), tooLong]);
        clearTimeout(timer);
      })();
      return stopping;
    };
    const stop = (): Promise<void> => stopWith(false);
    // a reload or a stop hands the host over on purpose (stopping is set first). Anything else is a second gonogo on this home: this one says so where the
    // Director looks (the inbox, the log, the supervisor's note of the room), leaves the agents to the other one, and exits with a code that is not restarted
    onReplaced = (pid) => {
      if (stopping !== undefined) return;
      const who = pid === null ? 'another gonogo' : `another gonogo (pid ${pid})`;
      const line = `${who} took over this room's agents in the pty host; this gonogo (pid ${process.pid}) stops. Two gonogo processes ran on one home: check the service and any gonogo started by hand.`;
      log.error(line);
      downlink.post('startup', line[0]?.toUpperCase() + line.slice(1));
      void stopWith(true).finally(() => {
        process.stderr.write(`gonogo: ${line}\n`);
        (options.replacedExit ?? exit)(REPLACED_EXIT);
      });
    };
    const release = async (): Promise<void> => {
      // fails closed: a hold that is not on disk would be released by the new server
      if (remote !== null) hubInstance.saveHoldsNow();
      await stopWith(remote !== null);
    };

    log.info(`listening on ${addr.host.includes(':') ? `[${addr.host}]` : addr.host}:${addr.port}, home ${home.dir}`);
    running = {
      url: `http://${displayHost(host)}:${addr.port}/${options.roomChild === true ? '' : `#token=${home.browserToken}`}`,
      host: addr.host,
      port: addr.port,
      browserToken: home.browserToken,
      home: home.dir,
      alert: (text) => tell('security', text.slice(0, 300)),
      notice: (text) => downlink.post('notice', text.slice(0, 300), takenAsRead('notice', text)),
      stop,
      release,
    };
  } catch (e) {
    // a failed start leaves no listening port, no process and no lock
    const quietly = async (what: string, run: () => Promise<void> | undefined): Promise<void> => {
      try {
        await run();
      } catch (err) {
        log.error(`${what} failed`, err);
      }
    };
    // with a pty host, a failed start leaves the agents running there (they may be ones a reload meant to keep)
    const leave = terminals !== undefined && 'disconnect' in terminals;
    if (hubStarting) await quietly('hub shutdown', async () => (leave ? hub?.release() : hub?.shutdown()));
    await quietly('web server close', () => web?.close());
    await quietly('terminal shutdown', async () => (leave ? (terminals as RemoteTerminalHost).disconnect() : terminals?.stopAll()));
    await quietly('home close', () => home.close());
    throw e;
  }
  return running;
}

/* ---------------------------------------------------------------- the CLI */

/** An error a client or a vanished terminal can cause: logged, never fatal (contract 2.8). */
export function isTransientError(e: unknown): boolean {
  if (typeof e !== 'object' || e === null || !('code' in e) || typeof e.code !== 'string') return false;
  const code = e.code;
  return (TRANSIENT_ERROR_CODES as readonly string[]).includes(code) || TRANSIENT_ERROR_PREFIXES.some((p) => code.startsWith(p));
}

function exit(code: number): void {
  process.exit(code);
}

let streamsGuarded = false;

/** A closed terminal or pipe must not end the agents: the logger and the fatal handler write to these same streams. */
function guardStreams(): void {
  if (streamsGuarded) return;
  streamsGuarded = true;
  process.stdout.on('error', () => undefined);
  process.stderr.on('error', () => undefined);
}

function logLevel(value: string | undefined): LogLevel {
  return value === 'debug' || value === 'info' || value === 'warn' || value === 'error' ? value : 'info';
}

/**
 * `gonogo rooms migrate-main`: moves room main of an old home into rooms/main (`--undo`: back; `--dry-run`: only says what would move). Moving needs
 * the supervisor lock, so gonogo must be stopped; the page's MIGRATE NOW and UNDO do the same at the next start.
 */
async function runMigrateMainCommand(parsed: Extract<ParsedArgs, { kind: 'migrate-main' }>, env: Env): Promise<void> {
  const root = parsed.home === undefined ? homeOf(env) : resolve(parsed.home);
  const direction = mainLayout(root) === '.' ? 'forward' : 'undo';
  if (parsed.mode === 'dry-run') {
    const plan = await planMigration(root, direction, { running: false });
    process.stdout.write(`${direction === 'forward' ? 'would move' : 'would move back'} ${plan.entries.length} of room main's files from ${plan.from} to ${plan.to}\n`);
    for (const name of plan.entries) process.stdout.write(`  ${name}\n`);
    if (plan.removes.length > 0) process.stdout.write(`first it removes these leftover worktrees (clean, branch merged; git worktree remove, the branches are kept):\n${plan.removes.map((p) => `  ${p}`).join('\n')}\n`);
    if (plan.stays.length > 0) process.stdout.write(`stay where they are (not main's, or not known): ${plan.stays.join(', ')}\n`);
    if (plan.problems.length > 0) process.stdout.write(`it would NOT be done now:\n${plan.problems.map((p) => `  - ${p}`).join('\n')}\n`);
    else process.stdout.write('nothing stops it. Stop gonogo, then run it without --dry-run (or press MIGRATE NOW on the rooms page).\n');
    exit(plan.problems.length > 0 ? 1 : 0);
    return;
  }
  const want = parsed.mode === 'undo' ? 'undo' : 'forward';
  if (want !== direction) {
    process.stderr.write(want === 'undo' ? 'gonogo rooms migrate-main: room main is at the root of this home, there is nothing to undo\n' : 'gonogo rooms migrate-main: room main already lives in rooms/main\n');
    exit(1);
    return;
  }
  let release: () => void;
  try {
    release = acquireSupervisorLock(root);
  } catch (error) {
    process.stderr.write(`gonogo rooms migrate-main: gonogo is running for this home (${error instanceof Error ? error.message : String(error)}). Stop it first, or press ${want === 'undo' ? 'UNDO' : 'MIGRATE NOW'} on the rooms page: it is done at the next start.\n`);
    exit(1);
    return;
  }
  try {
    const result = await migrate(root, want);
    if (result.ok) process.stdout.write(`moved ${result.moved} of room main's files ${want === 'undo' ? `back to ${root}` : `into ${join(root, 'rooms', 'main')}`}. Nothing else was touched.\n`);
    else process.stderr.write(`not moved; the home is as it was:\n${result.problems.map((p) => `  - ${p}`).join('\n')}\n`);
    exit(result.ok ? 0 : 1);
  } finally {
    release();
  }
}

/** `gonogo rooms add|list|remove`: edits rooms.json. */
async function runRoomsCommand(parsed: Extract<ParsedArgs, { kind: 'rooms' }>, env: Env): Promise<void> {
  const root = parsed.home === undefined ? homeOf(env) : resolve(parsed.home);
  if (parsed.action === 'add') {
    // a folder that is not one adds nothing
    let folder: string | null = null;
    if (parsed.dir !== undefined) {
      try {
        folder = checkFolder(resolve(parsed.dir));
      } catch (error) {
        process.stderr.write(`gonogo: --dir: ${error instanceof Error ? error.message : String(error)}\n`);
        exit(2);
        return;
      }
    }
    // with a folder or a copy: the room is listed as not starting, gets its files, and only then starts with gonogo, so that the poll of a running supervisor cannot launch it without
    const { room, copy } = addRoomWith(root, parsed.id, parsed.name, { folder, from: parsed.from, withKeys: parsed.withKeys });
    if (copy !== null) process.stdout.write(`copied from room ${String(parsed.from)}: ${copy.copied.join(', ') || 'nothing (it has no settings files yet)'}${copy.skipped.length > 0 ? `\nskipped (links or not regular files): ${copy.skipped.join(', ')}` : ''}\n`);
    process.stdout.write(`added room ${room.id} (${room.name}). A running gonogo starts it within 2 seconds; its files will be in ${roomHome(root, room.id)}\n`);
  } else if (parsed.action === 'remove') {
    removeRoom(root, parsed.id);
    process.stdout.write(`took room ${parsed.id} off the list. Its folder ${roomHome(root, parsed.id as string)} stays; delete it yourself if you want it gone.\n`);
  } else {
    for (const room of loadRooms(root)) process.stdout.write(`${room.id}\t${room.name}\t${roomHome(root, room.id)}\n`);
  }
  // a change that nothing reads is the commonest mistake: nothing acts on rooms.json unless gonogo runs
  if (parsed.action !== 'list' && !(await supervisorRunning(root))) process.stdout.write(`${NO_SUPERVISOR_HINT}\n`);
  exit(0);
}

/** The arguments a room is started with beyond its own (the front port's flags that rooms inherit). */
export function roomArgsOf(options: StartOptions, publicUrl: string | null = null): string[] {
  return [...(publicUrl === null ? [] : ['--public-url', publicUrl]),...(options.ptyHost === true ? ['--pty-host'] : []), ...(options.updateCheck === false ? ['--no-update-check'] : []), ...(options.seed === true ? ['--seed-claude'] : [])];
}

/** The address of the `gonogo ready:` line: the public URL when there is one (the token stays in the fragment), else the address gonogo listens on. */
export function readyUrl(url: string, publicUrl: string | null): string {
  if (publicUrl === null) return url;
  const at = url.indexOf('#');
  return `${publicUrl.replace(/\/+$/, '')}/${at === -1 ? '' : url.slice(at)}`;
}

/**
 * What a start prints on stdout. The first start of an install has a setup token: then there is one link to open, the setup link, with the token after the # (a browser does not send that
 * part, the page puts it in its field), and the ready line has no key in it. Later starts print the address that opens the room, as long as no login exists.
 * Setup is refused on a public address, so its link is never that one: it is the address gonogo listens on.
 */
export function firstLines(url: string, publicUrl: string | null, setupToken: string | null): string {
  const shown = readyUrl(url, publicUrl);
  if (setupToken === null) return `gonogo ready: ${shown}\n`;
  const here = publicUrl !== null && isLocalClass(hostClass(new URL(publicUrl).host)) ? shown : url;
  const base = (address: string): string => address.split('#')[0] as string;
  return `gonogo ready: ${base(shown)}\ngonogo setup: open this link first, it makes your login (it works once, for one hour): ${base(here)}setup#token=${setupToken}\n`;
}

/**
 * In a container the listening address is the container's own: what to do to reach it from another device. One line, on stderr (stdout keeps its one `gonogo ready:` line for
 * scripts). The container cannot see the LAN address of the host (only its own 172.x, which would not work), so the address is a placeholder; the port is the one the HOST
 * publishes (GONOGO_PUBLISHED_PORT, set by compose), else the one gonogo listens on.
 */
export function containerHint(port: number, publicUrl: string | null, env: Env = {}): string {
  if (publicUrl !== null) return `gonogo: in a container: open ${publicUrl.replace(/\/+$/, '')} from any device (a name needs GONOGO_ALLOWED_HOSTS).\n`;
  const published = /^\d{1,5}$/.test(env.GONOGO_PUBLISHED_PORT ?? '') ? env.GONOGO_PUBLISHED_PORT : String(port);
  return `gonogo: in a container, 127.0.0.1 is the container's own: open http://<this machine's address>:${published} from any device on your network (a name instead of an address needs GONOGO_ALLOWED_HOSTS).\n`;
}

/** Writes why the settings were refused where `gonogo service status` looks (and says it in the log). */
export function recordRefusal(home: string, reason: string, log: Logger): void {
  log.error(`gonogo does not start: ${reason}`);
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(join(home, START_REFUSED_FILE), `${JSON.stringify({ at: new Date().toISOString(), reason: reason.slice(0, 2000) })}\n`, { mode: 0o600 });
  } catch (error) {
    log.warn(`could not write ${START_REFUSED_FILE}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * The settings were refused and a service manager started this process (GONOGO_SERVICE): it stays up and does nothing, so the manager does not start it again every few seconds. The reason
 * is in the log and in `<home>/start-refused.json`, which `gonogo service status` prints; a new `gonogo service install` (or a restart) replaces this process. Nothing is held: no lock, no port.
 */
function holdRefused(home: string, reason: string, log: Logger): Promise<void> {
  recordRefusal(home, reason, log);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => exit(0));
  return new Promise<void>(() => setInterval(() => undefined, 1 << 30));
}

/** `gonogo`: the supervisor. The front port, the room list and one `gonogo __room` process per room. */
async function runSupervisor(parsed: Extract<ParsedArgs, { kind: 'run' }>, env: Env): Promise<void> {
  const settings = resolveSettings(parsed.options);
  const level = logLevel(env.GONOGO_LOG_LEVEL);
  const log = createLogger({ level });
  // started by a reload: the old supervisor may still hold the port for a moment
  const reloaded = env.GONOGO_RELOADED === '1';
  let supervisor: Supervisor | undefined;
  for (let attempt = 0; ; attempt += 1) {
    try {
      supervisor = await startSupervisor({
        home: settings.home,
        host: settings.host,
        port: settings.port,
        allowedHosts: settings.allowedHosts,
        trustedProxies: settings.trustedProxies,
        ...(settings.publicUrl === null ? {} : { publicUrl: settings.publicUrl }),
        clientIpHeader: settings.clientIpHeader,
        inContainer: installInfo(env).docker,
        command: [process.execPath, process.argv[1] ?? 'gonogo'],
        roomArgs: roomArgsOf(parsed.options, settings.publicUrl),
        staticDir: settings.staticDir,
        version: packageVersion(),
        env,
        log,
      });
      break;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (reloaded && attempt < 20 && /another gonogo supervisor is using|EADDRINUSE/.test(message)) {
        await new Promise((done) => setTimeout(done, 500));
        continue;
      }
      // a refusal because of the settings, under a service manager: retrying changes nothing and each retry costs the agents a restart, so it is said (log, `gonogo service status`) and held
      if (e instanceof StartRefused && (env.GONOGO_SERVICE ?? '') !== '') return holdRefused(settings.home, message, log);
      throw e;
    }
  }
  try {
    rmSync(join(settings.home, START_REFUSED_FILE), { force: true });
  } catch {
    // a read-only home would have failed earlier
  }
  const running = supervisor;
  let ending = false;
  const stop = (): void => {
    if (ending) return exit(130);
    ending = true;
    // gonogo service install over this one left a marker for this pid: the manager's SIGTERM is a handover, as a reload, not a stop of the agents
    if (takeHandover(settings.home, process.pid)) {
      log.info('reinstall: every room hands its agents to its pty host; the new gonogo takes them over');
      void running
        .reload()
        .then(() => running.stop())
        .then(() => exit(0))
        .catch((error: unknown) => {
          log.error('the handover failed; leaving', error);
          exit(1);
        });
      return;
    }
    process.stdout.write('Stopping...\n');
    void running.stop().finally(() => exit(0));
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
  // gonogo reload: every room hands its agents to its pty host and exits; this process lets go of the port and starts the installed gonogo again
  process.on('SIGUSR2', () => {
    if (ending) return;
    ending = true;
    log.info('reloading: every room hands over, then this supervisor starts again');
    void running
      .reload()
      .then(() => running.stop())
      .then(() => {
        // under a service manager (gonogo service install) the manager starts the next gonogo: starting one here would leave two
        if (process.env.GONOGO_SERVICE === undefined || process.env.GONOGO_SERVICE === '') relaunch(process.argv.slice(2), process.argv[1]);
        exit(0);
      })
      .catch((error: unknown) => {
        // nothing else is left to serve the port: leave non-zero so the service manager starts gonogo again
        log.error('the reload failed; leaving', error);
        exit(1);
      });
  });
  // announced when main answers (or after 30 s): scripts that read this line and call /api at once must find the room there
  await running.whenReady(30_000);
  // the address people are given: the public one when the Director named it, not the loopback address the server listens on (in a container that one is misleading)
  // the setup token is printed once, when it is made: single use, one hour, answered on this machine or the local network only (docs/login-spec.md R1, R3)
  process.stdout.write(firstLines(running.url, settings.publicUrl, running.setupToken));
  if (installInfo(env).docker) process.stderr.write(containerHint(running.port, settings.publicUrl, env));
  log.info(`docs: ${DOCS_URL}`);
}

function installProcessHandlers(running: Running, log: Logger, argv: string[] = [], entry?: string, supervised = false): void {
  let signalled = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    if (signalled) {
      // Ctrl+C reaches every process of the terminal, and then the supervisor asks its rooms to stop as well: that is one stop, and leaving in the middle of it would skip the agents
      if (supervised && signal === 'SIGTERM') return;
      exit(130);
      return;
    }
    signalled = true;
    log.info(`${signal} received; stopping`);
    void running
      .stop()
      .catch((e: unknown) => log.error('stop failed', e))
      .finally(() => exit(0));
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, onSignal);

  // gonogo reload: this server lets go of the home and the port (the agents keep running in the pty host, or resume when there is none),
  // then the installed gonogo starts with the same arguments
  let reloading = false;
  process.on('SIGUSR2', () => {
    if (reloading || signalled) return;
    reloading = true;
    log.info(supervised ? 'reloading: handing the agents to their pty host, then leaving for the supervisor to start again' : 'reloading: handing over to a new gonogo');
    void running
      .release()
      .then(
        () => {
          // a room under the supervisor does not start itself again: it exits 75 and the supervisor, which asked, starts it at once
          if (supervised) return exit(75);
          relaunch(argv, entry);
          exit(0);
        },
        (e: unknown) => {
          // nothing was let go of: this server goes on
          reloading = false;
          log.error('reload refused', e);
        },
      );
  });

  // the last resort, not the policy: every agent dies with the server
  let failing = false;
  const onFatal = (what: string, error: unknown): void => {
    if (isTransientError(error)) {
      log.warn(`${what} ignored: a client or a terminal caused it`, error);
      return;
    }
    log.error(`${what}; stopping`, error);
    if (failing) return;
    failing = true;
    void running
      .stop()
      .catch((e: unknown) => log.error('stop failed', e))
      .finally(() => exit(1));
  };
  process.on('uncaughtException', (error) => onFatal('uncaught exception', error));
  process.on('unhandledRejection', (reason) => onFatal('unhandled rejection', reason));
}

export async function main(argv: string[], env: Env = process.env): Promise<void> {
  guardStreams();

  // `gonogo tui` is a client of a server that runs already: it starts nothing here
  if (argv[0] === 'tui') {
    const { tuiMain } = await import('./tui-cli.js');
    exit(await tuiMain(argv.slice(1), env));
    return;
  }

  const parsed = parseArgs(argv);
  if (parsed.kind === 'help') {
    process.stdout.write(USAGE);
    exit(0);
    return;
  }
  if (parsed.kind === 'version') {
    process.stdout.write(`gonogo ${packageVersion()}\n`);
    // From the file the last check left, never from the network; nothing when the check is off.
    const latest = updateCheckOff(env.GONOGO_UPDATE_CHECK) || argv.includes('--no-update-check') ? null : cachedLatest(mainHomeOf(env));
    if (latest !== null && isNewer(latest, packageVersion())) process.stdout.write(`${latest} is out. To update, run: gonogo update\n`);
    exit(0);
    return;
  }
  if (parsed.kind === 'doctor') {
    const checks = await checkEngines(env);
    const { kind } = installInfo(env);
    process.stdout.write(formatDoctor(checks, env.GONOGO_AGENT_CMD?.trim() || null, kind === 'brew' ? `gonogo itself: ${installNote(kind, false)}` : null, parsed.all === true).replace('\ndoctor never runs', `\n${doctorLine(await gitVersion(env))}${isMusl() ? `\n${MUSL_DOCTOR_LINE}\n    spawn test (/bin/true in a pty, in a child process): ${ptySpawnTest().text}` : ''}\n\n${doorTable(parsed.all === true ? undefined : new Set(checks.filter((c) => c.path !== null).map((c) => c.provider)))}\n\ndoctor never runs`));
    // Docker self-update: only in gonogo's own image (it sets GONOGO_INSTALL), not an npm install that happens to run in a container
    if (env.GONOGO_INSTALL === 'docker') {
      const socket = env.GONOGO_DOCKER_SOCKET || SOCKET_PATH;
      const status = existsSync(socket) ? await dockerUpdateStatus(socketCall(socket), hostname()) : { ready: false, text: 'needs the Docker socket (mount /var/run/docker.sock)' };
      process.stdout.write(`${status.ready ? 'ok' : '--'}  Docker self-update  ${status.text}\n`);
    }
    // the same refusal as the start: no claude and nothing in its place
    exit(checks.find((c) => c.provider === 'claude')?.path === null && !env.GONOGO_AGENT_CMD?.trim() ? 1 : 0);
    return;
  }
  if (parsed.kind === 'update') {
    const current = packageVersion();
    const latest = cachedLatest(mainHomeOf(env));
    const { command, docker } = installInfo();
    process.stdout.write(updateText(command, docker, { current, latest, newer: latest !== null && isNewer(latest, current) }));
    exit(0);
    return;
  }
  if (parsed.kind === 'migrate-main') {
    try {
      await runMigrateMainCommand(parsed, env);
    } catch (e) {
      process.stderr.write(`gonogo rooms migrate-main: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'rooms') {
    try {
      await runRoomsCommand(parsed, env);
    } catch (e) {
      process.stderr.write(`gonogo rooms: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'auth') {
    const io = {
      out: (text: string) => void process.stdout.write(text),
      err: (text: string) => void process.stderr.write(text),
      readLine: () => new Promise<string>((done) => { let text = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => { text += String(c); if (text.includes('\n')) done(text.split('\n')[0] ?? ''); }); process.stdin.on('end', () => done(text.split('\n')[0] ?? '')); }),
    };
    exit(await authCommand(parsed.args, parsed.home === undefined ? homeOf(env) : resolve(parsed.home), io));
    return;
  }
  if (parsed.kind === 'expose') {
    // prints (and with --write, writes files); runs no tunnel and no installer
    exit(await exposeCommand(parsed.args, parsed.home === undefined ? homeOf(env) : resolve(parsed.home), env, { out: (t) => void process.stdout.write(t), err: (t) => void process.stderr.write(t) }));
    return;
  }
  if (parsed.kind === 'knowledge') {
    // export, import, alias, move, keep: the Director's own commands on the store's folder; no route, no key
    const root = parsed.home === undefined ? homeOf(env) : resolve(parsed.home);
    exit(await runKnowledgeCli(parsed.args, { dir: env.GONOGO_KNOWLEDGE_DIR || join(root, 'knowledge'), now: Date.now, io: { out: (t) => void process.stdout.write(t), err: (t) => void process.stderr.write(t) } }));
    return;
  }
  if (parsed.kind === 'token') {
    try {
      process.stdout.write(`${rotateDirectorToken(parsed.home === undefined ? homeOf(env) : resolve(parsed.home))}\n`);
      exit(0);
    } catch (e) {
      process.stderr.write(`gonogo token: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'run') {
    try {
      await runSupervisor(parsed, env);
    } catch (e) {
      process.stderr.write(`gonogo: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'selfupdate') {
    // runs in the helper container: recreates the target from the new image, rolls back when it is not healthy, leaves the result for the new gonogo
    const home = resolve(parsed.home);
    const result = await swap(socketCall(env.GONOGO_DOCKER_SOCKET || SOCKET_PATH), { target: parsed.target, image: parsed.image, expect: parsed.expect, home, record: (r) => writeResult(home, r) });
    await writeResult(home, result).catch((e: unknown) => process.stderr.write(`gonogo self-update: could not write the result: ${e instanceof Error ? e.message : String(e)}\n`));
    process.stdout.write(`gonogo self-update: ${result.state}: ${result.note}\n`);
    exit(result.state === 'ok' ? 0 : 1);
    return;
  }
  if (parsed.kind === 'ptyhost') {
    try {
      await runPtyHost(resolve(parsed.home), createLogger({ level: logLevel(env.GONOGO_LOG_LEVEL) }));
    } catch (e) {
      process.stderr.write(`gonogo ptyhost: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'service') {
    try {
      const info = userInfo();
      const host = realHost(serviceInstallKind(env), process.argv[1], env, { username: info.username, homedir: info.homedir, gid: info.gid });
      const { action } = parsed;
      const result = action === 'install' ? serviceInstall(host, parsed.options) : action === 'uninstall' ? serviceUninstall(host, parsed.options) : action === 'status' ? serviceStatus(host, parsed.options) : serviceControl(host, action, parsed.options);
      process.stdout.write(`${result.lines.join('\n')}\n`);
      exit(result.code);
    } catch (e) {
      process.stderr.write(`gonogo service: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'reload') {
    try {
      process.stdout.write(`${requestReload(parsed.home === undefined ? homeOf(env) : resolve(parsed.home), installInfo(env).docker)}\n`);
      exit(0);
    } catch (e) {
      process.stderr.write(`gonogo reload: ${e instanceof Error ? e.message : String(e)}\n`);
      exit(1);
    }
    return;
  }
  if (parsed.kind === 'error') {
    process.stderr.write(`gonogo: ${parsed.message}\n\n${USAGE}`);
    exit(2);
    return;
  }

  // from here on: `gonogo __room`, one room of the supervisor
  if (parsed.options.exitWithStdin !== true || process.stdin.isTTY === true) {
    process.stderr.write('gonogo: __room is internal: run "gonogo"\n');
    exit(2);
    return;
  }
  await runRoom(parsed.options, env);
}

/**
 * The one question a room may put to its supervisor, over the pipes they already share (no route, no port): the room writes the line
 * `gonogo-ask busy` on stdout, the supervisor answers one line `gonogo-answer busy {"busy":<text|null>,"room":<id|null>}` on stdin. One answer per
 * question; a second question while one is out waits for it. No answer in 5 s is "busy", so an update never goes ahead on a guess.
 */
export function createPipeAnswers(write: (line: string) => void, timeoutMs = 5000, onAlert: (text: string) => void = () => undefined, onNotice: (text: string) => void = () => undefined, onSettings: () => void = () => undefined) {
  let waiting: Array<(answer: { busy: string | null; room: string | null }) => void> = [];
  let buffer = '';
  const none = { busy: 'the supervisor did not answer whether another room is busy: try again', room: null };
  return {
    feed(text: string): void {
      buffer += text;
      let at: number;
      while ((at = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, at).trim();
        buffer = buffer.slice(at + 1);
        if (line === 'gonogo-settings') {
          onSettings();
          continue;
        }
        const notice = /^gonogo-notice (".*")$/.exec(line);
        if (notice !== null) {
          try {
            const text: unknown = JSON.parse(notice[1] as string);
            if (typeof text === 'string') onNotice(text);
          } catch {
            // not a line of ours
          }
          continue;
        }
        const alert = /^gonogo-alert (".*")$/.exec(line);
        if (alert !== null) {
          try {
            const text: unknown = JSON.parse(alert[1] as string);
            if (typeof text === 'string') onAlert(text);
          } catch {
            // not a line of ours
          }
          continue;
        }
        const match = /^gonogo-answer busy (\{.*\})$/.exec(line);
        // only a line of the shape of an answer takes the place of a question: other output of the supervisor is ignored
        if (match === null) continue;
        const next = waiting.shift();
        if (next === undefined) continue;
        try {
          const body = JSON.parse(match[1] as string) as { busy?: unknown; room?: unknown };
          next({ busy: typeof body.busy === 'string' ? body.busy.slice(0, 300) : null, room: typeof body.room === 'string' ? body.room.slice(0, 40) : null });
        } catch {
          next(none);
        }
      }
    },
    /** `idle`: the stricter question of auto-update (any agent working, starting or waiting for the Director in another room), where `busy` only asks for an open poll. */
    ask(idle = false): Promise<{ busy: string | null; room: string | null }> {
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting = waiting.filter((w) => w !== done);
          resolve(none);
        }, timeoutMs);
        const done = (answer: { busy: string | null; room: string | null }): void => {
          clearTimeout(timer);
          resolve(answer);
        };
        waiting.push(done);
        write(idle ? 'gonogo-ask idle\n' : 'gonogo-ask busy\n');
      });
    },
  };
}
let onSupervisorAlert: (text: string) => void = () => undefined;
let onSupervisorNotice: (text: string) => void = () => undefined;
let onSupervisorSettings: () => void = () => undefined;
const pipeAnswers = createPipeAnswers((line) => process.stdout.write(line), 5000, (text) => onSupervisorAlert(text), (text) => onSupervisorNotice(text), () => onSupervisorSettings());

/** One room: what `gonogo` was before it became the supervisor. `gonogo __room` runs it; the tests run it directly with fakes. */
export async function runRoom(options: StartOptions, env: Env): Promise<void> {
  const level = logLevel(env.GONOGO_LOG_LEVEL);
  const log = createLogger({ level });
  // shortcut: a signal during the start-up (about a second) takes Node's default and ends the process at once; the ptys hang up on their children and the next start replaces the stale lock
  let running: Running;
  // started by a reload: the old gonogo may still hold the home and the port for a moment
  const reloaded = env.GONOGO_RELOADED === '1';
  delete process.env.GONOGO_RELOADED;
  const askBusy = options.roomChild === true && options.exitWithStdin === true ? (idle?: boolean) => pipeAnswers.ask(idle === true) : undefined;
  for (let attempt = 0; ; attempt += 1) {
    try {
      running = await startGonogo({ ...options, ...(askBusy === undefined ? {} : { askBusy }), telegramPoll: true, updateCheck: options.updateCheck ?? !updateCheckOff(options.roomChild === true ? globalSetting(env.GONOGO_GLOBAL_SETTINGS?.trim() || null, 'updateCheck', env) ?? undefined : env.GONOGO_UPDATE_CHECK), env: reloaded ? { ...env, GONOGO_RELOADED: undefined } : env, log });
      break;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (reloaded && attempt < 20 && /another gonogo is using|EADDRINUSE/.test(message)) {
        await new Promise((done) => setTimeout(done, 500));
        continue;
      }
      process.stderr.write(`gonogo: ${message}\n`);
      if (level === 'debug' && e instanceof Error && e.stack) process.stderr.write(e.stack + '\n');
      exit(1);
      return;
    }
  }
  onSupervisorAlert = (text) => running.alert(text);
  onSupervisorNotice = (text) => running.notice(text);
  installProcessHandlers(running, log, process.argv.slice(2), process.argv[1], options.roomChild === true);
  if (options.exitWithStdin === true) {
    // the supervisor holds the other end of this pipe: when it dies, for any reason, this ends and the room stops as for SIGTERM
    process.stdin.on('end', () => process.kill(process.pid, 'SIGTERM'));
    process.stdin.on('data', (chunk) => pipeAnswers.feed(String(chunk)));
    process.stdin.on('error', () => process.kill(process.pid, 'SIGTERM'));
    process.stdin.resume();
  }
  process.stdout.write(`gonogo ready: ${running.url}\n`);
  // a log line (stderr, GONOGO_LOG_LEVEL): stdout holds the one `gonogo ready:` line that scripts parse
  log.info(`docs: ${DOCS_URL}`);
}
