/**
 * Engine Bay, pi (docs/engine-bay-spec.md): pi 1.6 loads an extension given with `--extension`, so gonogo writes one into the agent's own
 * folder at every start. It gives pi what Claude Code gets from its settings and mcp.json, without touching ~/.pi or the project:
 *
 * - the gonogo MCP server and the agent's Payload servers (`pi.registerMcpServer`, for this session only),
 * - the hook events the hub reads (`UserPromptSubmit`, `PreToolUse`, `PostToolUse(Failure)`, `Stop`, `StopFailure`), posted to the same
 *   `/hook/<name>/<event>` URLs as Claude Code's http hooks, with the agent's token,
 * - a call that ends without reaching the gate (an unknown tool, bad arguments, a block by another extension), as a failed call,
 * - mail at the end of a turn: a Stop the hub answers with a block becomes pi's own continuation (`agent_before_settle`), the same as
 *   Claude Code's Stop block,
 * - the permission mode and the tool rules (toolgate.ts): a call the gate denies is blocked with the reason, one it asks about opens pi's own
 *   confirmation (Enter allows, Escape refuses: the page's GO / NO-GO and the phone press those) and tells the hub it needs the Director.
 *
 * - the direct line (pilink.ts): a GET that stays open, on which the hub hands over a pointer as a user message and answers one permission dialog; with
 *   the line down the hub types into the terminal,
 * - with the feature `pi-room`: a line with the agent's task and mail, /tasks, /inbox, /done and /log, and its tasks and the plan at the start of a turn.
 *
 * The extension reads its settings from the file named by GONOGO_PI_CONFIG (mode 0600: a Payload server's env and headers can hold a key) and the
 * token from GONOGO_TOKEN, which gonogo sets for every agent. It never throws into pi: a hub that does not answer lets pi go on.
 */
import { MCP_SERVER_NAME } from '../shared/protocol.js';
import type { McpServer } from '../shared/protocol.js';
import { HOOK_PATH_PREFIX, HOOK_TIMEOUT_S, MCP_PATH } from './constants.js';
import { GATE_SOURCE } from './toolgate.js';
import type { GatePolicy } from './toolgate.js';

export const PI_EXTENSION_FILE = 'gonogo-pi.ts';
export const PI_CONFIG_FILE = 'gonogo-pi.json';
export const PI_SESSIONS_DIR = 'pi-sessions';
export const PI_CONFIG_ENV = 'GONOGO_PI_CONFIG';

/** One server as pi's `mcpServers` entry: stdio is `command`/`args`/`env`, http is `url`/`headers`. pi has no SSE transport. */
export interface PiServer {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  exposure: 'direct';
}

export interface PiConfig {
  /** `<hub>/hook/<name>/`: the event name is added at the end. */
  hookUrl: string;
  mcpUrl: string;
  timeoutMs: number;
  servers: Record<string, PiServer>;
  policy: GatePolicy;
  /** The agent's model is one of the Claude subscription: its login is Claude Code's, not pi's. */
  claudeCode?: boolean;
  /** The panel, the commands and the context of each turn. */
  room?: boolean;
}

/**
 * The agent's servers in pi's shape. Every tool is `direct` (declared to the model like a built-in), as Claude Code declares every MCP tool.
 * An SSE server is left out (pi refuses the transport) and named in `skipped`.
 */
export function piServers(servers: Record<string, McpServer> | undefined): { servers: Record<string, PiServer>; skipped: string[] } {
  const out: Record<string, PiServer> = {};
  const skipped: string[] = [];
  for (const [name, server] of Object.entries(servers ?? {})) {
    if (name === MCP_SERVER_NAME) continue;
    if (server.type === 'sse') {
      skipped.push(name);
      continue;
    }
    if (server.type === 'http' || (server.type === undefined && server.url !== undefined && server.command === undefined)) {
      if (server.url === undefined) continue;
      out[name] = { url: server.url, ...(server.headers ? { headers: { ...server.headers } } : {}), exposure: 'direct' };
      continue;
    }
    if (server.command === undefined) continue;
    out[name] = { command: server.command, ...(server.args ? { args: [...server.args] } : {}), ...(server.env ? { env: { ...server.env } } : {}), exposure: 'direct' };
  }
  return { servers: out, skipped };
}

export function buildPiConfig(input: { hubUrl: string; name: string; servers?: Record<string, McpServer>; policy: GatePolicy; /** The agent's model is one of the Claude subscription (pipackages.ts). */ claudeCode?: boolean; room?: boolean }): { config: PiConfig; skipped: string[] } {
  const { servers, skipped } = piServers(input.servers);
  return {
    config: { hookUrl: `${input.hubUrl}${HOOK_PATH_PREFIX}${input.name}/`, mcpUrl: `${input.hubUrl}${MCP_PATH}`, timeoutMs: HOOK_TIMEOUT_S * 1000, servers, policy: input.policy, ...(input.claudeCode === true ? { claudeCode: true } : {}), ...(input.room === true ? { room: true } : {}) },
    skipped,
  };
}

/**
 * The extension itself. Plain TypeScript with no import but node's own: pi loads it with jiti, and the agent's folder has no node_modules.
 * Tool names are given as Claude Code's (bash is Bash), so the hub's "doing" line and its repeat and storm checks read them the same.
 */
export const PI_EXTENSION_SOURCE = `// Written by gonogo at every start of this agent: an edit is lost at the next start.
import { readFileSync } from "node:fs";

${GATE_SOURCE}

const TOOLS: Record<string, string> = { bash: "Bash", read: "Read", edit: "Edit", write: "Write", grep: "Grep", find: "Glob", ls: "LS", todo: "TodoWrite", web_fetch: "WebFetch", web_search: "WebSearch", list_mcp_resources: "ListMcpResourcesTool", list_mcp_resource_templates: "ListMcpResourcesTool", read_mcp_resource: "ReadMcpResourceTool" };

export default function gonogo(pi: any): void {
  let config: { hookUrl: string; mcpUrl: string; timeoutMs: number; servers: Record<string, unknown>; policy: any; claudeCode?: boolean; room?: boolean };
  try {
    config = JSON.parse(readFileSync(process.env.${PI_CONFIG_ENV} ?? "", "utf8"));
  } catch (error) {
    console.error("gonogo: no settings for this agent, so it runs without gonogo: " + String(error));
    return;
  }
  const token = process.env.GONOGO_TOKEN ?? "";
  for (const [name, server] of Object.entries(config.servers ?? {})) {
    try {
      pi.registerMcpServer(name, server);
    } catch (error) {
      console.error("gonogo: the MCP server " + name + " was not added: " + String(error));
    }
  }
  pi.registerMcpServer("${MCP_SERVER_NAME}", {
    url: config.mcpUrl,
    headers: { Authorization: "Bearer " + token },
    exposure: "direct",
    description: "gonogo: your team's messages, roster, tasks, votes and log",
  });

  // Propellant: each reply's usage waits here and goes with the next tool or end-of-turn hook
  const usage: Array<Record<string, unknown>> = [];
  const post = async (event: string, body: Record<string, unknown>): Promise<{ decision?: string; reason?: string }> => {
    if (usage.length > 0 && (event === "Stop" || event === "StopFailure" || event === "PostToolUse" || event === "PostToolUseFailure")) body = { ...body, usage: usage.splice(0, 100) };
    try {
      const response = await fetch(config.hookUrl + event, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      return response.ok ? await response.json() : {};
    } catch {
      return {};
    }
  };
  const tool = (name: unknown): string => (typeof name === "string" ? (TOOLS[name] ?? name) : String(name));
  const callOf = (name: string, input: any) => ({
    tool: name,
    command: typeof input?.command === "string" ? input.command : undefined,
    path: typeof input?.path === "string" ? input.path : undefined,
    url: typeof input?.url === "string" ? input.url : undefined,
  });
  const decide = (name: string, input: unknown): { permission: string; reason: string } => {
    try {
      const call = callOf(name, input);
      const answer = gateDecision(config.policy, call);
      // a rule with pi's own name for a web tool still counts, unless WebFetch or WebSearch is stricter
      const own = name === "WebFetch" ? "web_fetch" : name === "WebSearch" ? "web_search" : null;
      if (own !== null && answer.permission !== "deny") {
        const named = gateDecision(config.policy, { ...call, tool: own });
        if (named.permission === "deny" || (/rule /.test(named.reason) && !/^the rule /.test(answer.reason))) return named;
      }
      // older pi (1.6) opens "@x" as "x", newer pi as it is written: the stricter answer holds
      if (!call.path?.startsWith("@")) return answer;
      const other = gateDecision(config.policy, { ...call, path: call.path.slice(1) });
      return other.permission === "deny" || answer.permission === "allow" ? other : answer;
    } catch (error) {
      return { permission: "ask", reason: "the gate failed: " + String(error) };
    }
  };
  const short = (input: unknown): string => {
    const text = JSON.stringify(input ?? {});
    return text.length > 300 ? text.slice(0, 300) + "..." : text;
  };

  // the direct line: the hub hands over mail and answers dialogs here instead of typing them. A dialog is answered by its call, and only from here
  const headers = { Authorization: "Bearer " + token };
  const asked = new Map<string, (go: boolean, reason: string) => void>();
  const allowed = new Set<string>();
  let line: AbortController | null = null;
  let mail: string[] = [];
  const deliver = (ctx: any): void => {
    // a message that starts a run is confirmed by before_agent_start; one queued into a run is not, so it waits for the end of it
    if (mail.length === 0) return;
    // a compaction ends with no agent_settled
    if (!ctx.isIdle()) setTimeout(() => deliver(ctx), 500).unref();
    else pi.sendUserMessage(mail.splice(0).join("\\n"));
  };
  const heard = (event: any, ctx: any): void => {
    if (event.t === "mail" && typeof event.text === "string") {
      mail.push(event.text);
      deliver(ctx);
    } else if (event.t === "answer") {
      asked.get(event.call)?.(event.go === true, typeof event.reason === "string" ? event.reason : "");
    } else if (event.t === "panel" && Array.isArray(event.rows) && ctx.hasUI) {
      ctx.ui.setWidget("gonogo", event.rows.length > 0 ? event.rows : undefined);
    }
  };
  const listen = async (ctx: any): Promise<void> => {
    const mine = new AbortController();
    line = mine;
    while (!mine.signal.aborted) {
      const one = new AbortController();
      const end = (): void => one.abort();
      mine.signal.addEventListener("abort", end);
      // the hub writes every 15 s: silence is a connection that is gone
      let quiet = setTimeout(end, 45_000);
      let wait = 1_000;
      try {
        const response = await fetch(config.hookUrl + "Link", { headers, signal: one.signal });
        // a gonogo without the line (an older one took over), or a token that is no longer good
        if (!response.ok || response.body === null) wait = 30_000;
        else {
          let rest = "";
          const text = new TextDecoder();
          for await (const chunk of response.body as any) {
            clearTimeout(quiet);
            quiet = setTimeout(end, 45_000);
            const rows = (rest + text.decode(chunk, { stream: true })).split("\\n");
            rest = rows.pop() ?? "";
            for (const row of rows) {
              try {
                heard(JSON.parse(row), ctx);
              } catch (error) {
                console.error("gonogo: " + String(error));
              }
            }
          }
        }
      } catch {
        // the hub is away: again in a moment
      }
      clearTimeout(quiet);
      // the hub still has what was not handed over, and sends it again its own way
      mail = [];
      mine.signal.removeEventListener("abort", end);
      if (!mine.signal.aborted) await new Promise<void>((done) => { setTimeout(done, wait).unref(); });
    }
  };
  pi.on("agent_settled", async (_event: any, ctx: any) => deliver(ctx));
  pi.on("session_shutdown", async () => line?.abort());

  const room = async (command: string, args = ""): Promise<string | null> => {
    try {
      const response = await fetch(config.hookUrl + "Room", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ command, args }), signal: AbortSignal.timeout(config.timeoutMs) });
      const answer: any = response.ok ? await response.json() : null;
      return typeof answer?.text === "string" ? answer.text : null;
    } catch {
      return null;
    }
  };
  if (config.room === true) {
    const commands: Array<[string, string]> = [["tasks", "gonogo: the open tasks of the room"], ["inbox", "gonogo: the messages waiting for this agent"], ["done", "gonogo: mark this agent's task done: /done [t12] [note]"], ["log", "gonogo: search the Shared notes: /log <words>"]];
    for (const [name, description] of commands) {
      pi.registerCommand(name, { description, handler: async (args: string, ctx: any) => ctx.ui.notify((await room(name, args)) ?? "gonogo does not answer", "info") });
    }
  }
  // the tasks and the plan go to the model when they are not what it was told last; a compaction forgets them
  let told = "";
  pi.on("session_compact", async () => {
    told = "";
  });

  // what the agent said last goes with its end-of-turn hook, as Claude Code's Stop has it
  let said = "";
  pi.on("message_end", async (event: any) => {
    const m = event?.message;
    if (m?.role === "assistant") said = (Array.isArray(m.content) ? m.content : []).filter((b: any) => b?.type === "text" && typeof b.text === "string").map((b: any) => b.text).join("\\n");
    const u = m?.usage;
    if (m?.role !== "assistant" || u === undefined || u === null) return;
    const id = typeof m.responseId === "string" && m.responseId !== "" ? m.responseId : String(m.timestamp ?? Date.now()) + ":" + String(m.model ?? "");
    usage.push({ id, at: typeof m.timestamp === "number" ? m.timestamp : Date.now(), model: typeof m.model === "string" ? m.model : null, provider: typeof m.provider === "string" ? m.provider : null, i: u.input, cw: u.cacheWrite, o: u.output, cr: u.cacheRead });
    if (usage.length > 500) usage.splice(0, usage.length - 500);
  });

  // Plan quota: a claude.ai subscription's unified windows, from Anthropic's response headers (utilization 0 to 1, reset in epoch seconds),
  // sent as Claude Code's status line sends them, at most every 30 s. An API key's per-minute limits are not a plan and are not sent.
  let quotaAt = 0;
  pi.on("after_provider_response", async (event: any) => {
    const h = event?.headers ?? {};
    const window = (name: string): Record<string, number> | undefined => {
      const used = Number(h["anthropic-ratelimit-unified-" + name + "-utilization"]);
      const reset = Number(h["anthropic-ratelimit-unified-" + name + "-reset"]);
      return Number.isFinite(used) && Number.isFinite(reset) && reset > 0 ? { used_percentage: used * 100, resets_at: reset } : undefined;
    };
    const five = window("5h");
    const seven = window("7d");
    if ((five === undefined && seven === undefined) || Date.now() - quotaAt < 30_000) return;
    quotaAt = Date.now();
    void post("StatusLine", { rate_limits: { ...(five ? { five_hour: five } : {}), ...(seven ? { seven_day: seven } : {}) } });
  });

  // the hub holds a new agent in "starting" until a hook proves it is up
  pi.on("session_start", async (_event: any, ctx: any) => {
    line?.abort();
    if (ctx?.isIdle !== undefined) void listen(ctx);
    await post("Notification", { notification_type: "session_start" });
    // no provider signed in and no key: every prompt would fail, so the Director is asked first (as gonogo does for a Claude Code without a login)
    let usable = 1;
    try {
      const found = await ctx?.modelRegistry?.getAvailable?.();
      // a model of the Claude subscription: another provider's login is of no use to it
      if (Array.isArray(found)) usable = (config.claudeCode === true ? found.filter((m: any) => m?.provider === "claude-code") : found).length;
    } catch {
      usable = 1;
    }
    if (usable === 0 && config.claudeCode === true) await post("Notification", { notification_type: "agent_needs_input", message: "Claude Code has no login this agent can use: run claude auth login in a terminal of this machine, or set CLAUDE_CODE_OAUTH_TOKEN (from claude setup-token) in its Edit form, which is what a sandbox needs. Then restart the agent" });
    else if (usable === 0) await post("Notification", { notification_type: "agent_needs_input", message: "pi has no model it can use: sign in with /login in its console, or set a provider's key in its Edit form" });
  });
  pi.on("before_agent_start", async (event: any, ctx: any) => {
    said = "";
    if (event.messageType !== "user") return;
    let session: string | undefined;
    try {
      session = ctx?.sessionManager?.getSessionId?.();
    } catch {
      session = undefined;
    }
    await post("UserPromptSubmit", { prompt: typeof event.prompt === "string" ? event.prompt : "", ...(typeof session === "string" ? { session_id: session } : {}) });
    if (config.room !== true) return;
    const now = await room("context");
    if (now === null || now === told) return;
    told = now;
    return { message: { customType: "gonogo", content: now === "" ? "gonogo: you have no open task now, and the room has no plan." : now, display: false } };
  });
  // a call that never ran still ends: the hub gets it as a failed call. One in here at its end had no tool_result: it did not reach the gate (no such tool,
  // bad arguments, blocked by an extension before this one), or it passed the gate (gated) and an extension after this one blocked it
  const open = new Map<string, { input: unknown; gated: boolean }>();
  pi.on("tool_execution_start", async (event: any) => {
    open.set(event.toolCallId, { input: event.args, gated: false });
  });
  pi.on("tool_execution_end", async (event: any) => {
    const call = open.get(event.toolCallId);
    open.delete(event.toolCallId);
    allowed.delete(event.toolCallId);
    if (call === undefined || event.isError !== true) return;
    const body = { tool_name: tool(event.toolName), tool_input: call.input, tool_use_id: event.toolCallId };
    if (!call.gated) await post("PreToolUse", body);
    await post("PostToolUseFailure", body);
  });
  pi.on("tool_call", async (event: any, ctx: any) => {
    const name = tool(event.toolName);
    const call = open.get(event.toolCallId);
    if (call !== undefined) call.gated = true;
    const answer = decide(name, event.input);
    // calls run side by side: the id says which one a result belongs to
    await post("PreToolUse", { tool_name: name, tool_input: event.input, tool_use_id: event.toolCallId });
    if (answer.permission === "deny") {
      open.delete(event.toolCallId);
      await post("PostToolUseFailure", { tool_name: name, tool_input: event.input, tool_use_id: event.toolCallId });
      return { block: true, reason: "gonogo: " + answer.reason };
    }
    if (answer.permission === "allow") return undefined;
    // open before the hub hears of it: its answer can come at once
    const dialog = new AbortController();
    let answered: { go: boolean; reason: string } | null = null;
    asked.set(event.toolCallId, (go, reason) => {
      answered = { go, reason };
      dialog.abort();
    });
    await post("PermissionRequest", { tool_name: name, tool_input: event.input, tool_use_id: event.toolCallId });
    let yes = false;
    try {
      if (answered === null && ctx?.hasUI === true) yes = (await ctx.ui.confirm("gonogo: allow " + name + "?", short(event.input), { signal: dialog.signal })) === true;
    } finally {
      asked.delete(event.toolCallId);
    }
    const remote = answered as { go: boolean; reason: string } | null;
    if (remote !== null) yes = remote.go;
    await post("Notification", { notification_type: "permission_answered" });
    if (yes) {
      allowed.add(event.toolCallId);
      return undefined;
    }
    // his no is not a failure of the agent, as in Claude Code
    open.delete(event.toolCallId);
    return { block: true, reason: "The Director did not allow this call (" + answer.reason + ")." + (remote !== null && remote.reason !== "" ? " The reason given: " + remote.reason : "") };
  });
  pi.on("tool_result", async (event: any) => {
    open.delete(event.toolCallId);
    const byDirector = allowed.delete(event.toolCallId);
    await post(event.isError ? "PostToolUseFailure" : "PostToolUse", { tool_name: tool(event.toolName), tool_input: event.input, tool_use_id: event.toolCallId });
    // the agent cannot see a dialog: without this it does not know that it was one
    if (byDirector && Array.isArray(event.content)) return { content: [...event.content, { type: "text", text: "[gonogo: this call waited for the Director, who allowed it]" }], ...(event.structuredContent === undefined ? {} : { structuredContent: event.structuredContent }) };
    return undefined;
  });
  // the end of a turn: mail the hub hands over continues the run, as a Stop block does in Claude Code
  pi.on("agent_before_settle", async (event: any) => {
    if (event.continue === true) return undefined;
    if (event.outcome !== "completed") {
      await post("StopFailure", { error: String(event.outcome) });
      return undefined;
    }
    const reply = await post("Stop", said === "" ? {} : { last_assistant_message: said });
    if (reply.decision !== "block" || typeof reply.reason !== "string" || reply.reason === "") return undefined;
    return {
      entries: [...(event.entries ?? []), { type: "custom_message", customType: "gonogo", content: reply.reason, display: true }],
      continue: true,
    };
  });
}
`;
