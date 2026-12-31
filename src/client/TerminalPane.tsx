import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { AgentView, SizeFrame, SnapshotFrame } from '../shared/protocol.js';
import { RECONNECT_SERVER_GONE_AFTER, RESIZE_DEBOUNCE_MS } from '../shared/protocol.js';
import * as api from './api.js';
import { currentEntry, xtermTheme } from './look.js';
import { store, useStore } from './store.js';
import { findLine, lastAnswer, newlineFor, optionKey, lineAround, linksIn, loginOnScreen, osc52Text } from './terminalText.js';
import type { Row } from './terminalText.js';
import { copyText } from './uplink.js';
import type { ClientState } from './store.js';
import { SERVER_GONE_TEXT } from './wording.js';
import { Button } from '@/ui/button.js';

const MONO_FONT = '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
/** xterm measures its character cell after open(); if that is not done yet, look again a few times before attaching without a size. */
const MEASURE_RETRIES = 10;
const MEASURE_RETRY_MS = 50;
/** Far beyond the server's MAX_COLS and MAX_ROWS: only a broken frame is refused. */
const MAX_SANE_DIMENSION = 1000;
/** xterm's own test for macOS (macOptionIsMeta applies only there). */
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
/** An agent may put text on the clipboard (OSC 52) only this long after a key the Director pressed in its terminal (Claude's "c to copy") or text selected there with the mouse (pi, opencode), never on its own. */
const COPY_AFTER_KEY_MS = 5000;
/** How long the line that says what was copied stays. */
const TOAST_MS = 4000;
/** How far around a row a link may run on (rows a URL wraps over). */
const LINK_REACH_ROWS = 40;

export interface PaneTarget {
  agent: AgentView | null;
  connection: ClientState['connection'];
}

/** What the toolbar of the console (TerminalBar.tsx) does to the screen: text out of the buffer, the size of the letters, a search, the bottom. */
export interface PaneTools {
  /** The text of the selection, the visible screen, the whole scrollback, or what came after the last line the Director typed. */
  text(mode: 'selection' | 'screen' | 'all' | 'last' | 'tail'): string;
  fontSize(delta: number): number;
  /** Selects and scrolls to the next (or previous) line holding the text; false when there is none. */
  find(query: string, backwards: boolean): boolean;
  latest(): void;
  /** True while the view is at the bottom. */
  atBottom(): boolean;
  refit(): void;
}

export interface PaneController extends PaneTools {
  update(target: PaneTarget): void;
  claimSize(): void;
  dispose(): void;
}

const sane = (cols: number, rows: number): boolean =>
  Number.isInteger(cols) &&
  Number.isInteger(rows) &&
  cols >= 1 &&
  rows >= 1 &&
  cols <= MAX_SANE_DIMENSION &&
  rows <= MAX_SANE_DIMENSION;

/** xterm swallows Tab, so this is the keyboard way out of the terminal: back to the tile of the console, its name in the rail or its line in Simple. A page with none of them (a layout without the agents, a phone's console, FLIGHT alone in Simple) still lets go: to the first key of the panel. */
function focusSelectedTile(): void {
  (document.querySelector<HTMLElement>('.room-tile[data-selected="true"], .lay-rail-key[aria-current="true"], .simple-agent[aria-current="true"]') ?? document.querySelector<HTMLElement>('.phone-back, .simple-console [data-terminal-key]') ?? document.querySelector<HTMLElement>('.simple-console [aria-expanded], .panel-actions [data-slot=button]'))?.focus();
}

/** The LCD of the livery that is on (--lcd, --lcd-text): the screen of the terminal. */
const liveryTheme = (): ReturnType<typeof xtermTheme> => xtermTheme(currentEntry(store.getState().livery).tokens);

/**
 * Everything imperative about the one xterm of the page: attach and re-attach, snapshot, output, input and the size
 * rules of contract 8.4. React only passes the selected agent and the connection in, and shows what is around it.
 * Exported so that those rules can be driven without a browser (a fake host, terminal and api).
 */
export function createPaneController(host: HTMLElement, onSizeHint: (show: boolean) => void, onToast: (text: string | null) => void, onLogin: (shown: boolean) => void): PaneController {
  const term = new Terminal({
    cursorBlink: true,
    fontFamily: MONO_FONT,
    fontSize: 13,
    scrollback: 2000,
    macOptionIsMeta: true,
    // the Mac's Shift+drag: selects here while the agent has the mouse
    macOptionClickForcesSelection: true,
    theme: liveryTheme(),
  });
  // a livery chosen on any device repaints the screen in place
  let livery = store.getState().livery;
  const stopLivery = store.subscribe(() => {
    const next = store.getState().livery;
    if (next === livery) return;
    livery = next;
    term.options.theme = liveryTheme();
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(host);
  // Chrome flags a form field with neither id nor name (an issue in DevTools on every page load).
  term.textarea?.setAttribute('name', 'terminal-input');
  // The web font may arrive after xterm measured its character cell: set the family again (xterm ignores the same value) so that it measures again, then fit.
  void document.fonts.load('13px "Geist Mono"').then(() => {
    if (disposed) return;
    term.options.fontFamily = 'monospace';
    term.options.fontFamily = MONO_FONT;
    refit();
    sync();
  });

  let target: PaneTarget = { agent: null, connection: 'connecting' };
  /** What the last applied snapshot said: which agent, which process generation, and whether it was running. */
  let snapshot: { name: string; generation: number; running: boolean } | null = null;
  /** The attach that has been sent and not answered yet. */
  let pending: { name: string; generation: number } | null = null;
  /** The size the pty is known to have, or that this window asked for: a resize is sent only when the xterm differs from it. */
  let lastSent: { cols: number; rows: number } | null = null;
  /** The agent whose screen the xterm holds (it is cleared when another agent is attached, not on a re-attach). */
  let shown: string | null = null;
  let measureTries = 0;
  let measureTimer: ReturnType<typeof setTimeout> | undefined;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  /** Never fit or send for a hidden page or an unsized host: it proposes a tiny grid and every resize repaints claude. */
  const visible = (): boolean => document.visibilityState === 'visible' && host.clientWidth > 0 && host.clientHeight > 0;

  /** The screen is of the selected agent, that process runs and the socket is open: input and sizes may go out. */
  const live = (): boolean =>
    snapshot !== null &&
    snapshot.running &&
    target.connection === 'open' &&
    target.agent !== null &&
    target.agent.name === snapshot.name &&
    target.agent.state !== 'stopped';

  function updateHint(): void {
    if (!live()) {
      onSizeHint(false);
      return;
    }
    const proposed = fit.proposeDimensions();
    onSizeHint(proposed !== undefined && (proposed.cols !== term.cols || proposed.rows !== term.rows));
  }

  function sendSize(): void {
    if (snapshot === null || !live() || !visible()) return;
    if (lastSent !== null && lastSent.cols === term.cols && lastSent.rows === term.rows) return;
    lastSent = { cols: term.cols, rows: term.rows };
    api.resize(snapshot.name, term.cols, term.rows);
  }

  function refit(): void {
    if (!visible()) return;
    // A stopped agent keeps the size of its last screen: fitting it would only reflow what the process drew.
    if (live()) {
      fit.fit();
      sendSize();
    }
    updateHint();
  }

  function attachTo(agent: AgentView): void {
    const dimensions = fit.proposeDimensions();
    if (dimensions === undefined && measureTries < MEASURE_RETRIES) {
      measureTries += 1;
      clearTimeout(measureTimer);
      measureTimer = setTimeout(sync, MEASURE_RETRY_MS);
      return;
    }
    measureTries = 0;
    if (!api.attach(agent.name, dimensions)) return;
    pending = { name: agent.name, generation: agent.generation };
    if (shown !== agent.name) {
      shown = agent.name;
      term.reset();
      onSizeHint(false);
    }
  }

  /** Contract 8.4 "Attach": decides, from the agent and the last snapshot, whether to ask for a screen again. */
  function sync(): void {
    if (disposed) return;
    const agent = target.agent;
    if (agent === null) {
      if (shown !== null) {
        shown = null;
        term.reset();
      }
      if (snapshot !== null || pending !== null) {
        snapshot = null;
        pending = null;
        api.detach();
      }
      onSizeHint(false);
      return;
    }
    if (target.connection !== 'open' || !visible()) return;
    const stale =
      snapshot === null ||
      snapshot.name !== agent.name ||
      snapshot.generation !== agent.generation ||
      (!snapshot.running && agent.state !== 'stopped');
    const inFlight = pending !== null && pending.name === agent.name && pending.generation === agent.generation;
    if (stale && !inFlight) attachTo(agent);
  }

  function onSnapshot(frame: SnapshotFrame): void {
    pending = null;
    if (disposed || !sane(frame.cols, frame.rows)) return;
    snapshot = { name: frame.agent, generation: frame.generation, running: frame.running };
    // The pty is the truth for its size: remember it first, so that the resize the snapshot causes is not sent back.
    lastSent = { cols: frame.cols, rows: frame.rows };
    term.reset();
    term.resize(frame.cols, frame.rows);
    term.write(frame.data, () => {
      if (disposed) return;
      updateHint();
    });
    updateHint();
  }

  function onSize(frame: SizeFrame): void {
    if (snapshot === null || frame.agent !== snapshot.name || !sane(frame.cols, frame.rows)) return;
    if (frame.cols !== term.cols || frame.rows !== term.rows) {
      // No window fits itself back in answer to this (two windows would fight over the pty for ever): only a hint.
      lastSent = { cols: frame.cols, rows: frame.rows };
      term.resize(frame.cols, frame.rows);
    }
    updateHint();
  }

  function sendInput(data: string, binary: boolean): void {
    if (snapshot !== null && live()) api.input(snapshot.name, data, binary);
  }

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const toast = (text: string): void => {
    clearTimeout(toastTimer);
    onToast(text);
    toastTimer = setTimeout(() => onToast(null), TOAST_MS);
  };
  // what was copied, so a line that hides a second one (a URL, then a command) is seen: control characters drawn, and the size of a longer text
  const preview = (text: string): string => {
    const shown = text.replace(/\n/g, '⏎').replace(/\t/g, '⇥');
    const lines = text.split('\n').length;
    const head = shown.length > 60 ? `${shown.slice(0, 57)}...` : shown;
    return lines > 1 || text.length > 60 ? `${text.length} characters, ${lines} ${lines === 1 ? 'line' : 'lines'}: ${head}` : head;
  };
  // OSC 52: the agent asks to put text on the clipboard. Taken only right after a key in this terminal, and always said; a read (?) is never answered.
  const osc52 = term.parser.registerOscHandler(52, (data) => {
    const text = osc52Text(data);
    if (text === null) return true;
    if (Date.now() - lastKeyAt > COPY_AFTER_KEY_MS || !document.hasFocus()) {
      toast('Not copied: the agent asked to copy without a key or a selection from you just before.');
      return true;
    }
    void copyText(text).then((ok) => {
      picked = text;
      if (ok) toast(`Copied: ${preview(text)}`);
      else toast(MAC ? 'Not copied yet: press ⌘C.' : 'Not copied: this browser refused the clipboard. Select the text with Shift and the mouse, or use COPY.');
    });
    return true;
  });
  /** What the agent asked to copy last, until the next key or press: ⌘C and Copy of the browser's menu take it (Ctrl+C is the agent's). xterm knows nothing of a selection the agent draws. */
  let picked: string | null = null;
  const copied = (event: ClipboardEvent): void => {
    if (picked === null || term.hasSelection()) return;
    event.clipboardData?.setData('text/plain', picked);
    event.preventDefault();
    toast(`Copied: ${preview(picked)}`);
  };
  // after xterm's own listener, which fills its textarea for the browser's menu: with nothing selected in it, Copy would be grey
  const menu = (): void => {
    if (picked === null || term.hasSelection() || !term.textarea) return;
    term.textarea.value = picked;
    term.textarea.select();
  };
  host.addEventListener('contextmenu', menu);
  host.addEventListener('copy', copied);

  /** Rows of the buffer from `from` up to `to`, as they are drawn (untrimmed, so a full row is seen as full). */
  const rowsOf = (from: number, to: number): Row[] => {
    const out: Row[] = [];
    for (let y = from; y < to; y += 1) {
      const line = term.buffer.active.getLine(y);
      out.push({ text: line?.translateToString(false) ?? '', wrapped: line?.isWrapped ?? false });
    }
    return out;
  };
  // Links: http(s) URLs in the text, one that wraps over rows too (xterm's own links need OSC 8, which claude's login URL does not use).
  const links = term.registerLinkProvider({
    provideLinks(y, callback) {
      const at = y - 1;
      const from = Math.max(0, at - LINK_REACH_ROWS);
      const rows = rowsOf(from, Math.min(term.buffer.active.length, at + LINK_REACH_ROWS + 1));
      const { first, last } = lineAround(rows, at - from, term.cols);
      const found = linksIn(rows, first, last).filter((l) => l.start.row <= at - from && l.end.row >= at - from);
      callback(
        found.map((l) => ({
          text: l.url,
          range: { start: { x: l.start.col + 1, y: from + l.start.row + 1 }, end: { x: l.end.col + 1, y: from + l.end.row + 1 } },
          activate: () => void window.open(l.url, '_blank', 'noopener,noreferrer'),
        })),
      );
    },
  });
  // A login URL on screen: the page says that EXPAND shows it whole (it wraps over many rows in a small console).
  let loginShown = false;
  let loginTimer: ReturnType<typeof setTimeout> | undefined;
  // at most every 200 ms, also while output keeps coming (a debounce would wait for the agent to go quiet)
  const scanLogin = (): void => {
    if (loginTimer !== undefined) return;
    loginTimer = setTimeout(() => {
      loginTimer = undefined;
      if (disposed) return;
      const buffer = term.buffer.active;
      const shown = loginOnScreen(rowsOf(buffer.viewportY, buffer.viewportY + term.rows), term.cols);
      if (shown !== loginShown) {
        loginShown = shown;
        onLogin(shown);
      }
    }, 200);
  };

  /** When the Director last pressed a key, pasted or selected with the mouse in this terminal. Not onData: xterm answers queries in the output (ESC [6n) through it too, with no key pressed. */
  let lastKeyAt = 0;
  const pasted = (): void => {
    lastKeyAt = Date.now();
  };
  term.textarea?.addEventListener('paste', pasted);
  // An agent that has the mouse draws the selection itself and asks to copy when the button goes up. A plain click selects nothing and does not count.
  let pressedAt: { x: number; y: number } | null = null;
  const pressed = (event: MouseEvent): void => {
    pressedAt = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    if (event.button === 0) picked = null;
    // a right click takes the word under it on a Mac, which would replace what the agent selected
    term.options.rightClickSelectsWord = MAC && picked === null;
  };
  const released = (event: MouseEvent): void => {
    if (pressedAt !== null && (event.detail > 1 || Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) > 4)) lastKeyAt = Date.now();
    pressedAt = null;
  };
  host.addEventListener('mousedown', pressed, true);
  document.addEventListener('mouseup', released, true);
  term.attachCustomKeyEventHandler((event) => {
    if (event.type === 'keydown') {
      lastKeyAt = Date.now();
      if (!event.metaKey) picked = null;
    }
    if (event.isComposing) return true;
    // a character the Mac layout types with Option (@, ~, [ on Spanish) is sent as typed, not as Meta (optionKey)
    const option = optionKey(event, MAC);
    if (option !== null) {
      if ('send' in option && event.type === 'keydown') {
        event.preventDefault();
        sendInput(option.send, false);
      }
      // a dead key: xterm keeps its hands off and the browser composes it into the textarea, which xterm reads
      return false;
    }
    if (event.altKey && event.shiftKey && event.code === 'KeyT') {
      if (event.type === 'keydown') {
        event.preventDefault();
        focusSelectedTile();
      }
      return false;
    }
    if (event.key === 'Enter' && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // xterm would send a bare CR, which submits the prompt: each engine gets its own new-line key (newlineFor)
      if (event.type === 'keydown') {
        event.preventDefault();
        sendInput(newlineFor(target.agent?.provider), false);
      }
      return false;
    }
    return true;
  });

  const subscriptions = [
    term.onData((data) => sendInput(data, false)),
    term.onBinary((data) => sendInput(data, true)),
    term.onResize(() => {
      sendSize();
      updateHint();
      scanLogin();
    }),
    term.onWriteParsed(scanLogin),
    term.onScroll(scanLogin),
    osc52,
    links,
  ];
  const stopListening = api.onTerminal({
    snapshot: onSnapshot,
    output: (bytes) => term.write(bytes),
    size: onSize,
    error: (frame) => {
      // The attach was refused: let the next frame of the agent try again.
      if (frame.ref === 'attach') pending = null;
    },
  });

  const observer = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      refit();
      sync();
    }, RESIZE_DEBOUNCE_MS);
  });
  // The wrapper, not the host: the host grows scrollbars while this window shows another window's size, a scrollbar
  // shrinks the content box that an observer reports, and this window would then fit itself back on its own.
  observer.observe(host.parentElement ?? host);
  const onVisibility = (): void => {
    if (document.visibilityState !== 'visible') return;
    refit();
    sync();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const lines = (from: number, to: number): string[] => {
    const out: string[] = [];
    for (let y = from; y < to; y += 1) out.push(term.buffer.active.getLine(y)?.translateToString(true) ?? '');
    return out;
  };
  let findAt = -1;
  return {
    text(mode) {
      const buffer = term.buffer.active;
      if (mode === 'selection') return term.getSelection();
      if (mode === 'screen') return lines(buffer.viewportY, buffer.viewportY + term.rows).join('\n').trimEnd();
      const all = lines(0, buffer.length);
      if (mode === 'tail') return all.slice(-300).join('\n').trimEnd();
      if (mode === 'all') return all.join('\n').trimEnd();
      return lastAnswer(all);
    },
    fontSize(delta) {
      const next = Math.min(24, Math.max(9, (term.options.fontSize ?? 13) + delta));
      term.options.fontSize = next;
      refit();
      return next;
    },
    find(query, backwards) {
      const buffer = term.buffer.active;
      const hit = findLine(lines(0, buffer.length), query, findAt, backwards);
      if (hit === null) return false;
      findAt = hit.line;
      term.select(hit.column, hit.line, query.length);
      term.scrollToLine(Math.max(0, hit.line - Math.floor(term.rows / 2)));
      return true;
    },
    latest() {
      term.scrollToBottom();
    },
    atBottom() {
      const buffer = term.buffer.active;
      return buffer.viewportY >= buffer.baseY;
    },
    refit() {
      refit();
    },
    update(next) {
      target = next;
      if (next.connection !== 'open') {
        // The server dropped this socket's attachment with the socket; the screen stays, frozen, until the next snapshot.
        pending = null;
        snapshot = null;
        onSizeHint(false);
      }
      sync();
    },
    claimSize() {
      if (!live() || !visible()) return;
      fit.fit();
      sendSize();
      updateHint();
      term.focus();
    },
    dispose() {
      disposed = true;
      clearTimeout(measureTimer);
      clearTimeout(resizeTimer);
      clearTimeout(toastTimer);
      clearTimeout(loginTimer);
      term.textarea?.removeEventListener('paste', pasted);
      host.removeEventListener('copy', copied);
      host.removeEventListener('contextmenu', menu);
      host.removeEventListener('mousedown', pressed, true);
      document.removeEventListener('mouseup', released, true);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      stopListening();
      stopLivery();
      for (const subscription of subscriptions) subscription.dispose();
      api.detach();
      fit.dispose();
      term.dispose();
    },
  };
}

/** The terminal that is on the page now (there is one), for the toolbar of the prototype layout. */
export const panes: { current: PaneController | null } = { current: null };

export function TerminalPane({ agent }: { agent: AgentView | null }): ReactElement {
  const connection = useStore((s) => s.connection);
  const failedAttempts = useStore((s) => s.failedAttempts);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controller = useRef<PaneController | null>(null);
  const [sizeHint, setSizeHint] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [login, setLogin] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return undefined;
    const created = createPaneController(host, setSizeHint, setToast, setLogin);
    controller.current = created;
    panes.current = created;
    return () => {
      created.dispose();
      controller.current = null;
      if (panes.current === created) panes.current = null;
    };
  }, []);

  // Runs on every frame of the agent (a new object each time): the controller decides whether a new attach is due.
  useEffect(() => {
    controller.current?.update({ agent, connection });
  }, [agent, connection]);

  const frozen = connection !== 'open';
  const stopped = agent !== null && agent.state === 'stopped';
  // What the console panel does not say already: the state of the agent is in its header and its foot.
  let notice: string | null = null;
  if (connection === 'reconnecting') notice = failedAttempts >= RECONNECT_SERVER_GONE_AFTER ? SERVER_GONE_TEXT : 'Reconnecting...';
  else if (connection === 'connecting') notice = 'Connecting...';

  return (
    <div className="pane">
      {(notice !== null || sizeHint || toast !== null || login) && (
        <div className="pane-status">
          <div className="pane-notice" role="status" title={notice ?? undefined}>
            {notice ?? toast ?? (login ? 'A login URL is on screen: click or tap it to open it, or press EXPAND to see the whole URL.' : null)}
          </div>
          {sizeHint && (
            <Button type="button" data-kind="quiet" onClick={() => controller.current?.claimSize()}>
              Size set by another window. Click to use this window's size.
            </Button>
          )}
        </div>
      )}
      <div className="term-wrap">
        <div
          ref={hostRef}
          id="terminal-panel"
          className="term-host"
          role="region"
          aria-label={agent !== null ? `Terminal of ${agent.name}` : 'Terminal'}
          aria-describedby={agent !== null ? 'terminal-keys' : undefined}
          data-dim={frozen || stopped}
          data-scroll={sizeHint || stopped}
        />
        {agent === null && connection !== 'connecting' && <p className="pane-empty">Pick an agent in the room</p>}
      </div>
      {agent !== null && (
        <p id="terminal-keys" className="pane-hint">
          While you are in the terminal, every key goes to the agent, Ctrl+K and Ctrl+B too. Alt+Shift+T takes you back to the room.
        </p>
      )}
    </div>
  );
}
