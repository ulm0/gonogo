// The list page of the rooms supervisor (src/server/roomspage.ts): its scripts run here against a small stand-in for the DOM (no
// browser exists on this host), so the cards, the keys and the livery are tried as the page builds them. What a real browser draws
// (the look, the focus ring, the phone layout) is not covered here.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { isColour, LIVERY_NAMES } from '../src/shared/livery.js';
import { roomsPage } from '../src/server/roomspage.js';

class Node {
  className = '';
  dataset: Record<string, string> = {};
  children: Node[] = [];
  attrs: Record<string, string> = {};
  listeners: Record<string, Array<(e: unknown) => void>> = {};
  own = '';
  hidden = false;
  disabled = false;
  value = '';
  href = '';
  type = '';
  maxLength = 0;
  elements: Record<string, Node> = {};
  constructor(readonly tag: string) {}
  get childNodes(): Node[] {
    return this.children;
  }
  get textContent(): string {
    return this.own + this.children.map((c) => c.textContent).join('');
  }
  set textContent(text: string) {
    this.own = text;
    this.children = [];
  }
  append(...nodes: Node[]): void {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: Node[]): void {
    this.children = nodes;
    this.own = '';
  }
  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
  fire(type: string, event: unknown = {}): void {
    for (const fn of this.listeners[type] ?? []) fn(event);
  }
  all(): Node[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  contains(other: Node | null): boolean {
    return other !== null && (other === this || this.all().includes(other));
  }
  querySelector(selector: string): Node | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector: string): Node[] {
    const f = /^\[data-f="(.*)"\]$/.exec(selector);
    if (f !== null) return this.all().filter((n) => n.dataset.f === f[1]);
    const byClass = /^\.([\w-]+)$/.exec(selector);
    if (byClass !== null) return this.all().filter((n) => n.className.split(' ').includes(byClass[1] as string));
    const byName = /^\[name=(\w+)\]$/.exec(selector);
    if (byName !== null) return this.all().filter((n) => (n as Node & { name?: string }).name === byName[1]);
    if (selector === '[data-at]') return this.all().filter((n) => n.dataset.at !== undefined);
    return this.all().filter((n) => n.tag === selector);
  }
  focus(): void {
    doc.activeElement = this;
  }
  select(): void {}
  reset(): void {
    for (const e of Object.values(this.elements)) e.value = '';
  }
}

let doc: { activeElement: Node | null; title: string; referrer?: string; documentElement: Node & { style: { setProperty(n: string, v: string): void; props: Record<string, string> } } };
const make = (tag: string): Node => new Node(tag);

interface Call {
  method: string;
  url: string;
  body?: Record<string, unknown>;
}

function run(options: { token?: string; rooms: unknown[]; layout?: unknown; livery?: string; hash?: string; search?: string; referrer?: string; status?: number; respond?: (call: Call) => { status: number; body: unknown } | undefined }): { calls: Call[]; byId: Record<string, Node>; saved: Record<string, string>; replaced: string[]; urls: string[]; ctx: vm.Context; sent: Array<Record<string, string>>; root: Node & { style: { props: Record<string, string> } } } {
  const replaced: string[] = [];
  const urls: string[] = [];
  const sent: Array<Record<string, string>> = [];
  const calls: Call[] = [];
  const html = roomsPage(null, '1.2.3');
  const scripts = html.split('<script>').slice(1).map((part) => part.split('</script>')[0] ?? '');
  const byId: Record<string, Node> = {};
  for (const id of ['rooms', 'move', 'note', 'add', 'gate', 'sum', 'live', 'title', 'loading', 'new', 'cancel', 'dirnote', 'keysrow']) byId[id] = make(id === 'add' ? 'form' : 'div');
  byId.gate?.append(make('h2'), make('p'));
  byId.add?.elements && Object.assign(byId.add.elements, { id: make('input'), name: make('input'), dir: make('input'), from: make('select'), withKeys: Object.assign(make('input'), { checked: false }) });
  const root = Object.assign(make('html'), { style: { props: {} as Record<string, string>, setProperty(n: string, v: string) { this.props[n] = v; } } });
  doc = { activeElement: null, title: '', documentElement: root, referrer: options.referrer ?? 'http://127.0.0.1:7777/r/main/' } as typeof doc;
  const saved: Record<string, string> = {};
  if (options.livery !== undefined) saved['gonogo.livery'] = options.livery;
  if (options.token !== undefined) saved['gonogo.token'] = options.token;
  const context = {
    document: Object.assign(doc, { getElementById: (id: string) => byId[id] ?? null, createElement: make }),
    localStorage: { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) },
    location: { hash: options.hash ?? '', search: options.search ?? '', origin: 'http://127.0.0.1:7777', pathname: '/', replace: (to: string) => void replaced.push(to), assign: (to: string) => void replaced.push(`assign:${to}`) },
    history: { replaceState: (_s: unknown, _t: string, url: string) => void urls.push(url) },
    URLSearchParams,
    fetch: async (url: string, init: { headers?: Record<string, string>; method?: string; body?: string } = {}) => {
      sent.push(init.headers ?? {});
      const call: Call = { method: init.method ?? 'GET', url, ...(init.body === undefined ? {} : { body: JSON.parse(init.body) as Record<string, unknown> }) };
      calls.push(call);
      const custom = call.method === 'GET' && !call.url.includes('check-folder') ? undefined : options.respond?.(call);
      if (custom !== undefined) return { status: custom.status, ok: custom.status < 300, json: async () => custom.body };
      const status = options.status ?? 200;
      return { status, ok: status < 300, json: async () => ({ rooms: options.rooms, ...(options.layout === undefined ? {} : { layout: options.layout }) }) };
    },
    setInterval: () => 0,
    setTimeout: (fn: () => void) => globalThis.setTimeout(fn, 0),
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
    JSON,
    Number,
    String,
    Math,
    Date,
    Object,
    parseInt,
    encodeURIComponent,
  };
  vm.createContext(context);
  for (const script of scripts) vm.runInContext(script, context);
  return { calls, byId, saved, replaced, urls, ctx: context, sent, root };
}

const room = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({ id: 'main', name: 'Main', state: 'running', agents: 15, running: 15, needsYou: 0, working: 0, lastActivity: null, tabName: null, note: null, ...patch });
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 10));
const text = (n: Node | undefined): string => n?.textContent ?? '';

describe('the rooms list page script', () => {
  it('shows what the room costs today as an estimate, and nothing when it is zero or unknown', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room({ costToday: 2.5 }), room({ id: 'zero', name: 'Zero', costToday: 0 }), room({ id: 'unknown', name: 'Unknown', costToday: null })] });
    await settle();
    const [a, b, c] = (byId.rooms?.children ?? []) as [Node, Node, Node];
    expect(text(a)).toContain('about $2.50 today (estimate)');
    expect(text(b)).not.toContain('today (estimate)');
    expect(text(c)).not.toContain('today (estimate)');
  });

  it('draws a card for each room: name, state word, counts, last activity, tab name, and the keys', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room({ needsYou: 1, working: 3, lastActivity: Date.now() - 4 * 60_000, tabName: 'Ops' }), room({ id: 'ninah', name: 'ninah', state: 'running', agents: 2, running: 2 }), room({ id: 'old', name: 'Old', state: 'crashed', agents: null, note: 'gonogo: port in use' })] });
    await settle();
    const cards = byId.rooms?.children ?? [];
    expect(cards).toHaveLength(3);
    const [main, ninah, old] = cards as [Node, Node, Node];
    expect(main.dataset.kind).toBe('needs');
    expect(text(main)).toContain('Main');
    expect(text(main)).toContain('NEEDS YOU');
    expect(text(main)).toContain('15 of 15 agents running');
    expect(text(main)).toContain('1 need you · 3 working');
    expect(text(main)).toContain('last activity 4 min ago');
    expect(text(main)).toContain('tab: Ops');
    // today's estimate, said to be one, only when there is something
    expect(text(main)).not.toContain('today');
    expect(main.querySelector('[data-f="open:main"]')?.href).toBe('/r/main/');
    // main has no rename or remove
    expect(main.querySelector('[data-f="rename:main"]')).toBeNull();
    // a name that is the id shows once as the name and as r/<id>
    expect(ninah.dataset.kind).toBeUndefined();
    expect(text(ninah)).toContain('RUNNING');
    expect(text(ninah)).toContain('r/ninah');
    expect(ninah.querySelector('[data-f="rename:ninah"]')).not.toBeNull();
    // a crashed room: the reason is on the card, and OPEN is a disabled key, not a link
    expect(old.dataset.kind).toBe('crashed');
    expect(text(old)).toContain('gonogo: port in use');
    expect(old.querySelector('[data-f="open:old"]')?.disabled).toBe(true);
    expect(text(byId.sum)).toContain('3 rooms');
    expect(text(byId.sum)).toContain('1 need you');
    expect(doc.title).toBe('(1) rooms · gonogo');
  });

  it('a tap anywhere on a running room\'s card opens it, a tap on one of its own keys does not, and a stopped room\'s card does nothing', async () => {
    const { byId, replaced } = run({ token: 'a'.repeat(64), rooms: [room(), room({ id: 'ninah', name: 'ninah', state: 'running', agents: 2, running: 2 }), room({ id: 'old', name: 'Old', state: 'crashed', agents: null })] });
    await settle();
    const [main, ninah, old] = (byId.rooms?.children ?? []) as [Node, Node, Node];
    expect(ninah.className).toContain('rl-open');
    expect(old.className).not.toContain('rl-open');
    ninah.fire('click', { target: { closest: () => null } });
    expect(replaced).toEqual(['assign:/r/ninah/']);
    // the target is inside a key, a link or a field (RENAME, OPEN itself, the name box): the key does its own work
    main.fire('click', { target: { closest: () => ({}) } });
    old.fire('click', { target: { closest: () => null } });
    expect(replaced).toEqual(['assign:/r/ninah/']);
  });

  it('with only main, the empty state offers a new room', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room()] });
    await settle();
    const cards = byId.rooms?.children ?? [];
    expect(cards).toHaveLength(2);
    expect(text(cards[1])).toContain('Only main so far');
    expect(cards[1]?.dataset.kind).toBe('open');
    cards[1]?.querySelector('[data-f="empty-new"]')?.fire('click');
    expect(byId.add?.hidden).toBe(false);
  });

  it('REMOVE asks first, in the card, and says the folder stays; KEEP puts it away', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room(), room({ id: 'team', name: 'Team B' })] });
    await settle();
    const card = (): Node => (byId.rooms?.children ?? [])[1] as Node;
    card().querySelector('[data-f="remove:team"]')?.fire('click');
    expect(text(card())).toContain('Remove Team B? gonogo stops the room and its agents. Its folder stays on disk (rooms/team); nothing is deleted.');
    expect(doc.activeElement?.dataset.f).toBe('keep:team');
    card().querySelector('[data-f="keep:team"]')?.fire('click');
    expect(text(card())).not.toContain('nothing is deleted');
  });

  it('a tap on the card does not open the room in the middle of a remove or a rename: the half-done action is kept', async () => {
    const { byId, replaced } = run({ token: 'a'.repeat(64), rooms: [room(), room({ id: 'team', name: 'Team B', state: 'running', agents: 1, running: 1 })] });
    await settle();
    const card = (): Node => (byId.rooms?.children ?? [])[1] as Node;
    const tapCard = (): void => card().fire('click', { target: { closest: () => null } });
    // removing: a tap on the question (not on one of its keys) leaves it open
    card().querySelector('[data-f="remove:team"]')?.fire('click');
    tapCard();
    expect(replaced).toEqual([]);
    expect(text(card())).toContain('nothing is deleted');
    card().querySelector('[data-f="keep:team"]')?.fire('click');
    // renaming: the card is the form, and a tap on its label does not leave the page
    card().querySelector('[data-f="rename:team"]')?.fire('click');
    tapCard();
    expect(replaced).toEqual([]);
    // when nothing is half done a tap on the card opens the room
    card().querySelector('[data-f="cancel:team"]')?.fire('click');
    tapCard();
    expect(replaced).toEqual(['assign:/r/team/']);
  });

  it('without a token it asks anyway (the login cookie is the credential) and sends no Authorization', async () => {
    const { byId, sent, replaced } = run({ rooms: [room()] });
    await settle();
    expect(sent[0]).toEqual({});
    expect(replaced).toEqual([]);
    expect(byId.rooms?.children.length).toBeGreaterThan(0);
  });

  it('a 401 goes to the login page (with ?old=1 when the visit had the key of the first setup, so that the page can say why); nothing else is drawn', async () => {
    for (const token of [undefined, 'a'.repeat(64)]) {
      const { byId, replaced } = run({ rooms: [room()], status: 401, ...(token === undefined ? {} : { token }) });
      await settle();
      expect(replaced).toEqual([token === undefined ? '/login' : '/login?old=1']);
      expect(byId.rooms?.children).toHaveLength(0);
    }
  });

  const whole = (value: string | ((name: string) => string)): Record<string, string> => Object.fromEntries(LIVERY_NAMES.map((n) => [n, typeof value === 'string' ? value : value(n)]));
  const applied = (tokens: unknown, slug = 'night'): Record<string, string> => run({ rooms: [], livery: JSON.stringify({ slug, tokens }) }).root.style.props;

  it('puts a whole livery of the last visit on the page, scheme included', () => {
    const tokens = whole((n) => (n === '--body' ? '#101418' : '#e0e0e0'));
    const { root } = run({ rooms: [], livery: JSON.stringify({ slug: 'night', tokens }) });
    expect(root.style.props).toMatchObject({ '--body': '#101418', '--text': '#e0e0e0', 'color-scheme': 'dark' });
    expect(Object.keys(root.style.props)).toHaveLength(LIVERY_NAMES.length + 1);
    expect(root.dataset).toMatchObject({ scheme: 'dark', livery: 'night' });
    expect(applied(whole((n) => (n === '--body' ? 'rgb(250, 249, 246)' : '#222222')))['color-scheme']).toBe('light');
  });

  it('reads a dark --body written as rgb() as dark, with commas, with spaces and in percent', () => {
    for (const body of ['rgb(16, 20, 24)', 'rgb(16 20 24)', 'rgb(6%, 8%, 9%)', ' RGB( 16 , 20 , 24 ) ']) {
      const { root } = run({ rooms: [], livery: JSON.stringify({ slug: 'night', tokens: whole((n) => (n === '--body' ? body : '#e0e0e0')) }) });
      expect(root.style.props['color-scheme'], body).toBe('dark');
      expect(root.dataset.scheme, body).toBe('dark');
    }
  });

  it('applies nothing of a partial livery, one with an extra name or one bad value (the app\'s all-or-nothing rule)', () => {
    const tokens = whole('#223344');
    expect(applied({ '--body': '#101418', '--text': '#eeeeee' })).toEqual({});
    expect(applied({ ...tokens, '--evil': '#ffffff' })).toEqual({});
    expect(applied({ ...tokens, '--text': 'red' })).toEqual({});
    expect(applied({ ...tokens, '--text': 'url(https://x/y)' })).toEqual({});
    expect(applied({ ...tokens, '--text': '#fff;background:url(x)' })).toEqual({});
    const missing = { ...tokens } as Record<string, string>;
    delete missing['--lcd'];
    expect(applied(missing)).toEqual({});
    expect(applied([])).toEqual({});
    expect(applied(whole('#223344'), 'Bad Slug')).toEqual({});
  });

  it('accepts oklch, hsl and rgb in the forms of the app, and refuses what it refuses', () => {
    for (const ok of ['oklch(0.2 0.02 250)', 'oklch(20% 0.02 250deg)', 'hsl(210, 20%, 10%)', 'hsl(210 20% 10%)', 'rgb(16 20 24)', 'rgb(10%, 20%, 30%)', '#abc', ' #AABBCC ']) {
      expect(applied(whole(ok)), ok).not.toEqual({});
    }
    for (const bad of ['oklch(1.2 0 0)', 'oklch(0.2 -1 0)', 'oklch(0.2 0.02)', 'hsl(210, 120%, 10%)', 'rgb(300, 0, 0)', 'rgb(10%, 20, 30)', '#abcd', '#abcdef12', 'red', 'rgb(1,2,3);x', 'oklch(0.2 0.02 250)'.padEnd(70, ' ') + 'x', '']) {
      expect(applied(whole(bad)), bad).toEqual({});
    }
  });

  it('judges every value as isColour does, so the page and the app cannot drift apart', () => {
    const values = ['#fff', '#ffff', 'rgb(0,0,0)', 'rgb(255 255 255)', 'rgb(256,0,0)', 'rgb(50%,50%,50%)', 'rgb(1e2,0,0)', 'hsl(0,0%,0%)', 'hsl(360deg 100% 50%)', 'hsl(0 0 0)', 'hsl(-30, 50%, 50%)', 'oklch(0.5 0.1 120)', 'oklch(0.5 0.1 120deg)', 'oklch(50% 0.1 120)', 'oklch(0.5 0.1 120rad)', 'oklch(0.5, 0.1, 120)', 'RGB(0,0,0)', 'rgb( 0 , 0 , 0 )', 'rgb(0 0, 0)', 'rgba(0,0,0,1)', 'transparent', 'var(--x)', 'oklch(.5 .1 .5)', 'oklch(0.5 +0.1 -5)'];
    for (const value of values) expect(applied(whole(value)) !== undefined && Object.keys(applied(whole(value))).length > 0, value).toBe(isColour(value));
  });

  it('leaves the default livery and an unreadable one alone', () => {
    expect(applied(whole('#000000'), 'instrument')).toEqual({});
    expect(run({ rooms: [], livery: '{not json' }).root.style.props).toEqual({});
  });

  it('says how many need you only when the count changes', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room({ needsYou: 2 })] });
    await settle();
    expect(text(byId.live)).toBe('2 agents need you.');
    expect(byId.sum?.attrs.role).toBeUndefined();
  });
});

describe('the version on the rooms page', () => {
  it('sits in the top bar by the logo, as in a room, not in a corner', () => {
    const page = roomsPage(null, '9.9.9');
    const bar = page.slice(page.indexOf('<header class="topbar '), page.indexOf('</header>'));
    expect(bar).toMatch(/<span class="inline-flex [^"]*"><a class="version-mark [^"]*"/);
    expect(bar).toContain('>9.9.9</a>');
    expect(page).not.toContain('version-corner');
    expect(roomsPage(null, null)).not.toMatch(/<a class="version-mark/);
  });
});

describe('where room main keeps its files', () => {
  const text = (n: { all(): Array<{ textContent: string }> } & { textContent: string }): string => n.textContent;
  it('a move that was refused shows its reasons and the keys ABOVE the cards, in a box of its own, not inside main\'s card', async () => {
    const page = run({ rooms: [room()], layout: { main: '.', path: '/h', migration: { state: 'skipped', at: Date.now(), reasons: ['/h/cleanroom still holds rso: run git -C /r worktree remove /h/cleanroom/rso'] } } });
    await settle();
    const box = page.byId.move as Node;
    expect(text(box)).toContain('was not moved into rooms/main');
    expect(text(box)).toContain('git -C /r worktree remove /h/cleanroom/rso');
    for (const key of ['migrate:now', 'migrate:dry', 'migrate:dismiss']) expect(box.querySelector(`[data-f="${key}"]`), key).not.toBeNull();
    // not in the room's own card
    expect(text(page.byId.rooms as Node)).not.toContain('was not moved');
  });

  it('shows nothing for a home that keeps main in rooms/main with no note, and the removed worktrees after a move', async () => {
    const quiet = run({ rooms: [room()], layout: { main: 'rooms/main', path: '/h/rooms/main', migration: null } });
    await settle();
    expect(text(quiet.byId.move as Node)).toBe('');
    const done = run({ rooms: [room()], layout: { main: 'rooms/main', path: '/h/rooms/main', migration: { state: 'done', at: Date.now(), moved: 9, removed: ['/h/cleanroom/rso'] } } });
    await settle();
    expect(text(done.byId.move as Node)).toContain('Leftover worktrees removed first');
    expect(text(done.byId.move as Node)).toContain('/h/cleanroom/rso');
    expect((done.byId.move as Node).querySelector('[data-f="migrate:undo"]')).not.toBeNull();
  });
});

describe('stopping and starting rooms', () => {
  const rooms = [room(), room({ id: 'docs', name: 'Docs', autostart: true }), room({ id: 'old', name: 'Old', state: 'stopped', autostart: true, agents: null }), room({ id: 'idle', name: 'Idle', state: 'stopped', autostart: false, agents: null })];
  const cardOf = (byId: Record<string, Node>, id: string): Node => (byId.rooms?.children ?? []).find((c) => c.querySelector(`[data-f="open:${id}"]`) !== null) as Node;

  it('a running room has STOP, a stopped one START, and a stopped one that starts at boot says it stays down only until then', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms });
    await settle();
    expect(cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')).not.toBeNull();
    expect(cardOf(byId, 'docs').querySelector('[data-f="start:docs"]')).toBeNull();
    expect(cardOf(byId, 'old').querySelector('[data-f="start:old"]')).not.toBeNull();
    expect(cardOf(byId, 'old').querySelector('[data-f="stop:old"]')).toBeNull();
    expect(text(cardOf(byId, 'old'))).toContain('stopped until gonogo starts again');
    expect(text(cardOf(byId, 'idle'))).not.toContain('until gonogo starts again');
  });

  it('STOP asks first and says what stops; KEEP RUNNING puts it away and sends nothing', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms });
    await settle();
    cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')?.fire('click');
    const box = cardOf(byId, 'docs').querySelector('[data-f="keep-running:docs"]');
    expect(text(cardOf(byId, 'docs'))).toContain('Its agents stop with it, and the messages waiting for them are kept. It starts again when gonogo starts.');
    box?.fire('click');
    expect(cardOf(byId, 'docs').querySelector('[data-f="stop-go:docs"]')).toBeNull();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('stopping main says what else goes off with it', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms });
    await settle();
    cardOf(byId, 'main').querySelector('[data-f="stop:main"]')?.fire('click');
    expect(text(cardOf(byId, 'main'))).toContain('Telegram poll, phone approvals and webhooks');
  });

  it('the confirmed STOP posts to the room\'s stop route, START to its start route', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms, respond: () => ({ status: 200, body: {} }) });
    await settle();
    cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')?.fire('click');
    cardOf(byId, 'docs').querySelector('[data-f="stop-go:docs"]')?.fire('click');
    await settle();
    cardOf(byId, 'old').querySelector('[data-f="start:old"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/api/rooms/docs/stop', '/api/rooms/old/start']);
  });

  it('a room that does not answer: the 409 offers STOP ANYWAY, which sends force', async () => {
    const { byId, calls } = run({
      token: 'a'.repeat(64),
      rooms,
      respond: (call) => (call.url === '/api/rooms/docs/stop' && call.body?.force !== true ? { status: 409, body: { error: 'room "docs" did not answer whether it is busy: it may be hung; send {"force":true} to stop it anyway', needsForce: true } } : { status: 200, body: {} }),
    });
    await settle();
    cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')?.fire('click');
    cardOf(byId, 'docs').querySelector('[data-f="stop-go:docs"]')?.fire('click');
    await settle();
    expect(text(cardOf(byId, 'docs'))).toContain('The room didn\u2019t answer whether it\u2019s busy. Stop it anyway?');
    cardOf(byId, 'docs').querySelector('[data-f="force:docs"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{}, { force: true }]);
  });

  it('a refusal without needsForce is shown, not forced, whatever its words', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms, respond: () => ({ status: 409, body: { error: 'room "docs" did not answer: but the server did not ask for force' } }) });
    await settle();
    cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')?.fire('click');
    cardOf(byId, 'docs').querySelector('[data-f="stop-go:docs"]')?.fire('click');
    await settle();
    expect(text(byId.note)).toContain('the server did not ask for force');
    expect(cardOf(byId, 'docs').querySelector('[data-f="force:docs"]')).toBeNull();
  });

  it('a stop that needs the password asks for it and repeats the stop after it', async () => {
    let asked = 0;
    const { byId, calls } = run({
      token: 'a'.repeat(64),
      rooms,
      respond: (call) => {
        if (call.url === '/api/auth/stepup') return { status: 200, body: {} };
        if (call.url === '/api/rooms/docs/stop') return ++asked === 1 ? { status: 403, body: { error: 'confirm with your password', stepUp: true } } : { status: 200, body: {} };
        return undefined;
      },
    });
    await settle();
    cardOf(byId, 'docs').querySelector('[data-f="stop:docs"]')?.fire('click');
    cardOf(byId, 'docs').querySelector('[data-f="stop-go:docs"]')?.fire('click');
    await settle();
    const step = byId.move?.querySelector('[data-f="step:password"]');
    expect(step).not.toBeNull();
    (step as Node).value = 'pw';
    byId.move?.querySelector('[data-f="step:go"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/api/rooms/docs/stop', '/api/auth/stepup', '/api/rooms/docs/stop']);
  });

  it('STOP ALL says how many rooms stop, and what comes back as skipped is shown', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms, respond: (call) => (call.url === '/api/rooms/stop-all' ? { status: 200, body: { stopped: ['main'], skipped: [{ id: 'docs', why: 'room "docs" did not answer whether it is busy' }] } } : undefined) });
    await settle();
    byId.sum?.querySelector('[data-f="stop-all"]')?.fire('click');
    expect(text(byId.move)).toContain('Stop every room? 2 rooms and their agents stop, main last.');
    expect(text(byId.move)).toContain('skipped, not forced');
    byId.move?.querySelector('[data-f="stop-all-go"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/api/rooms/stop-all']);
    expect(text(byId.note)).toContain('Not done: docs (room "docs" did not answer whether it is busy)');
  });

  it('START ALL is there only when a room is stopped, and the boot key flips autostart', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms, respond: () => ({ status: 200, body: {} }) });
    await settle();
    expect(byId.sum?.querySelector('[data-f="start-all"]')).not.toBeNull();
    cardOf(byId, 'idle').querySelector('[data-f="boot:idle"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'PATCH')).toEqual([{ method: 'PATCH', url: '/api/rooms/idle', body: { autostart: true } }]);
    expect(cardOf(byId, 'main').querySelector('[data-f="boot:main"]')).toBeNull();
    const none = run({ token: 'a'.repeat(64), rooms: [room()] });
    await settle();
    expect(none.byId.sum?.querySelector('[data-f="start-all"]')).toBeNull();
  });
});

describe('an install with one room opens straight into it', () => {
  const main = (patch: Record<string, unknown> = {}): Record<string, unknown> => room(patch);

  it('goes to /r/main/ from the printed address or a typed one when main is the only room and it is up', async () => {
    const { replaced } = run({ token: 'a'.repeat(64), rooms: [main()], referrer: '' });
    await settle();
    expect(replaced).toEqual(['/r/main/']);
  });

  it('goes to /r/main/ right after the setup or the login form, as from a typed address (t115)', async () => {
    // the code page of a second factor is the answer to the login form's POST (/api/auth/login), and after a wrong code to /api/auth/second
    for (const referrer of ['http://127.0.0.1:7777/setup', 'http://127.0.0.1:7777/login', 'http://127.0.0.1:7777/login?old=1', 'http://127.0.0.1:7777/api/auth/login', 'http://127.0.0.1:7777/api/auth/second', 'http://127.0.0.1:7777/api/auth/setup']) {
      const { replaced } = run({ rooms: [main()], referrer });
      await settle();
      expect(replaced, referrer).toEqual(['/r/main/']);
    }
    // the ROOMS link of a room is a choice of the list: it stays
    const { replaced } = run({ rooms: [main()], referrer: 'http://127.0.0.1:7777/r/main/' });
    await settle();
    expect(replaced).toEqual([]);
  });

  it('decides on the first load only: a later poll that finds one room does not leave the list', async () => {
    const rooms = [main(), main({ id: 'two', name: 'Two' })];
    const { replaced, ctx } = run({ token: 'a'.repeat(64), rooms, referrer: '' });
    await settle();
    rooms.pop();
    await vm.runInContext('load()', ctx);
    expect(replaced).toEqual([]);
  });

  it('keeps ?list when it takes the token out of the address', () => {
    const { urls } = run({ rooms: [], hash: '#token=' + 'a'.repeat(64), search: '?list' });
    expect(urls).toEqual(['/?list']);
  });

  it('shows the list when the visit comes from a page of this site (the Rooms key of a room), or asks for it with ?list', async () => {
    const fromRoom = run({ token: 'a'.repeat(64), rooms: [main()], referrer: 'http://127.0.0.1:7777/r/main/' });
    await settle();
    expect(fromRoom.replaced).toEqual([]);
    expect(fromRoom.byId.rooms?.children).toHaveLength(2); // main's card and the one for a new room
    const asked = run({ token: 'a'.repeat(64), rooms: [main()], search: '?list', referrer: '' });
    await settle();
    expect(asked.replaced).toEqual([]);
  });

  it('shows the list from two rooms on, and when main is not running', async () => {
    const two = run({ token: 'a'.repeat(64), rooms: [main(), room({ id: 'docs', name: 'Docs' })], referrer: '' });
    await settle();
    expect(two.replaced).toEqual([]);
    const down = run({ token: 'a'.repeat(64), rooms: [main({ state: 'stopped', agents: null })], referrer: '' });
    await settle();
    expect(down.replaced).toEqual([]);
  });
});

describe('the scripts of the page', () => {
  it('hold no control character (the whole page is scanned) but a line break or a tab: the browser would change it, and the hash of the Content-Security-Policy would no longer fit the script (the page would not run)', () => {
    const html = roomsPage(null, '1.2.3');
    expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(html)).toBe(false);
  });
});

describe('the new-room form and its project folder', () => {
  const submit = async (byId: Record<string, Node>, values: { id: string; name?: string; dir?: string }): Promise<void> => {
    const form = byId.add as Node;
    form.elements.id!.value = values.id;
    form.elements.name!.value = values.name ?? '';
    form.elements.dir!.value = values.dir ?? '';
    form.fire('submit', { preventDefault() {} });
    await settle();
  };

  it('has an optional folder field, with its hint, in the form', () => {
    const html = roomsPage(null, '1.2.3');
    expect(html).toContain('Project folder (optional)');
    expect(html).toContain('name="dir"');
    expect(html).toContain('A folder asks for your password.');
  });

  it('posts the folder only when one is given', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms: [room()], respond: () => ({ status: 201, body: {} }) });
    await settle();
    await submit(byId, { id: 'plain' });
    await submit(byId, { id: 'docs', name: 'Docs', dir: '/home/me/docs' });
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ id: 'plain' }, { id: 'docs', name: 'Docs', dir: '/home/me/docs' }]);
  });

  it('a folder that needs the password asks for it in the same box as the other asks, and makes the room after it with the same body', async () => {
    let asked = 0;
    const { byId, calls } = run({
      token: 'a'.repeat(64),
      rooms: [room()],
      respond: (call) => {
        if (call.url === '/api/auth/stepup') return { status: 200, body: {} };
        if (call.url === '/api/rooms') return ++asked === 1 ? { status: 403, body: { error: 'confirm with your password', stepUp: true } } : { status: 201, body: {} };
        return undefined;
      },
    });
    await settle();
    await submit(byId, { id: 'docs', dir: '/home/me/docs' });
    const step = byId.move?.querySelector('[data-f="step:password"]');
    expect(step).not.toBeNull();
    (step as Node).value = 'pw';
    byId.move?.querySelector('[data-f="step:go"]')?.fire('click');
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => [c.url, c.body])).toEqual([
      ['/api/rooms', { id: 'docs', dir: '/home/me/docs' }],
      ['/api/auth/stepup', { password: 'pw' }],
      ['/api/rooms', { id: 'docs', dir: '/home/me/docs' }],
    ]);
  });

  it('while a folder is typed the server is asked, and its warning or its reason shows under the field; nothing blocks, and no answer says nothing', async () => {
    const answers: Record<string, { status: number; body: unknown }> = {
      '/broad': { status: 200, body: { ok: true, warning: 'Broad folder: agents can read everything under it.' } },
      '/nope': { status: 200, body: { ok: false, reason: '/nope does not exist on this computer', warning: null } },
      '/fine': { status: 200, body: { ok: true, warning: null } },
      '/old': { status: 404, body: { error: 'not found' } },
    };
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms: [room()], respond: (call) => (call.url.includes('check-folder') ? answers[decodeURIComponent(call.url.split('dir=')[1] ?? '')] : undefined) });
    await settle();
    const form = byId.add as Node;
    const type = async (value: string): Promise<void> => {
      form.elements.dir!.value = value;
      form.elements.dir!.fire('input');
      await new Promise((r) => setTimeout(r, 450));
    };
    await type('/broad');
    expect(calls.some((c) => c.url === '/api/rooms/check-folder?dir=%2Fbroad')).toBe(true);
    expect(byId.dirnote?.hidden).toBe(false);
    expect(text(byId.dirnote)).toBe('Broad folder: agents can read everything under it.');
    expect(byId.dirnote?.dataset.tone).toBe('amber');
    await type('/nope');
    expect(text(byId.dirnote)).toBe('/nope does not exist on this computer');
    expect(byId.dirnote?.className).toBe('error');
    await type('/fine');
    expect(byId.dirnote?.hidden).toBe(true);
    await type('/old');
    expect(byId.dirnote?.hidden).toBe(true);
    await type('');
    expect(byId.dirnote?.hidden).toBe(true);
  });

  it('has a Copy settings from list, nothing picked by default, and the keys tick hidden in the markup', () => {
    const html = roomsPage(null, '1.2.3');
    expect(html).toContain('Copy settings from');
    expect(html).toContain('name="from"');
    expect(html).toContain('<option value="">Nothing (start fresh)</option>');
    expect(html).toContain('<div id="keysrow" class="rl-field rl-wide" hidden>');
    expect(html).toContain('Also copy the API keys');
  });

  it('lists the rooms when the form opens; the keys tick shows only with a room picked, and the body carries from and withKeys only when chosen', async () => {
    const { byId, calls } = run({ token: 'a'.repeat(64), rooms: [room(), room({ id: 'team', name: 'Team B' })], respond: () => ({ status: 201, body: {} }) });
    await settle();
    const form = byId.add as Node;
    form.hidden = true;
    byId.new?.fire('click');
    const from = form.elements.from as Node;
    expect(from.children.map((o) => [o.value, o.textContent])).toEqual([['', 'Nothing (start fresh)'], ['main', 'Main \u00b7 r/main'], ['team', 'Team B \u00b7 r/team']]);
    expect(byId.keysrow?.hidden).toBe(true);
    from.value = 'team';
    from.fire('change');
    expect(byId.keysrow?.hidden).toBe(false);
    (form.elements.withKeys as Node & { checked: boolean }).checked = true;
    // back to nothing: the tick hides and is off
    from.value = '';
    from.fire('change');
    expect(byId.keysrow?.hidden).toBe(true);
    expect((form.elements.withKeys as Node & { checked: boolean }).checked).toBe(false);
    form.elements.id!.value = 'fresh';
    form.fire('submit', { preventDefault() {} });
    await settle();
    byId.new?.fire('click');
    from.value = 'team';
    from.fire('change');
    form.elements.id!.value = 'copy';
    form.fire('submit', { preventDefault() {} });
    await settle();
    byId.new?.fire('click');
    from.value = 'team';
    from.fire('change');
    (form.elements.withKeys as Node & { checked: boolean }).checked = true;
    form.elements.id!.value = 'keyed';
    form.fire('submit', { preventDefault() {} });
    await settle();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ id: 'fresh' }, { id: 'copy', from: 'team' }, { id: 'keyed', from: 'team', withKeys: true }]);
    expect(byId.keysrow?.hidden).toBe(true);
  });

  it('a refused folder is said in words and the form stays', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: [room()], respond: () => ({ status: 400, body: { error: '/nope does not exist on this computer' } }) });
    await settle();
    await submit(byId, { id: 'docs', dir: '/nope' });
    expect(text(byId.note)).toContain('/nope does not exist on this computer');
  });
});

/**
 * The page's own style sheet, read as rules: what one selector is given, outside a media rule or inside the phone's. Nothing is drawn on this host, so the
 * faults a ruler finds (0.29.0: the head keys touched, the Name field sat lower than ID, ADD ROOM was wider than CANCEL) are pinned here as the rules that
 * cure them; browser/roomslist.spec.ts measures the drawn page.
 */
function rulesOf(html: string, phone = false): (selector: string) => Record<string, string> {
  const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';
  const media = /@media \(max-width:699px\)\{((?:[^{}]*\{[^{}]*\})*)\}/;
  const part = phone ? (media.exec(css)?.[1] ?? '') : css.replace(media, '');
  const found = new Map<string, Record<string, string>>();
  for (const [, selectors, body] of part.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of (selectors as string).split(',')) {
      const rule = found.get(selector.trim()) ?? {};
      for (const line of (body as string).split(';')) if (line.includes(':')) rule[line.slice(0, line.indexOf(':')).trim()] = line.slice(line.indexOf(':') + 1).trim();
      found.set(selector.trim(), rule);
    }
  }
  return (selector) => found.get(selector) ?? {};
}

describe('the layout rules of the rooms list', () => {
  const html = roomsPage(null, '1.2.3');
  const rule = rulesOf(html);
  const phone = rulesOf(html, true);

  it('the count and the head keys are items of the head line, so its gap is between them: no key touches the next', () => {
    // #sum is filled by the script; as a box of its own its children had no gap at all
    expect(rule('#sum').display).toBe('contents');
    expect(rule('.rl-head').display).toBe('flex');
    const [, across] = (rule('.rl-head').gap ?? '').split(' ');
    expect(across).toBe('8px');
    // START ALL and STOP ALL wrap together, and stand as far apart as the count stands from them
    expect(rule('.rl-all')).toMatchObject({ display: 'flex', gap: across });
  });

  it('a field of the form starts at the top of its label, whatever its neighbour holds: ID (with a hint) and Name (without) put their inputs on one line', () => {
    expect(rule('.rl-fields label')).toMatchObject({ display: 'grid', 'align-content': 'start' });
  });

  it('Copy settings from and its keys tick take a line of their own, and a hidden one takes none', () => {
    expect(rule('.rl-fields .rl-wide')['flex-basis']).toBe('100%');
    expect(rule('.rl-fields>[hidden]').display).toBe('none');
    expect(rule('.rl-fields .rl-check')).toMatchObject({ display: 'flex', 'align-items': 'center' });
  });

  it('the two keys of the form and of a question share their row in halves, and no key grows more than its neighbour', () => {
    expect(rule('.rl-form .rl-keys [data-slot=button]').flex).toBe('1 1 0');
    expect(rule('.rl-confirm .rl-keys [data-slot=button]').flex).toBe('1 1 0');
    expect(html).not.toContain('flex-grow:2');
    // a phone stacks the form's two keys, each the whole width
    expect(phone('.rl-form .rl-keys [data-slot=button]').flex).toBe('1 1 100%');
  });

  it('the cards of one row share their lines (name, screen, foot, keys), and the keys of a card stand in two columns under OPEN', () => {
    expect(rule('.rl-cards')['align-items']).toBe('stretch');
    expect(rule('.rl-card')).toMatchObject({ display: 'grid', 'grid-template-rows': 'subgrid', 'grid-row': 'span 4' });
    expect(rule('.rl-acts>.rl-keys')).toMatchObject({ display: 'grid', 'grid-template-columns': '1fr 1fr' });
    expect(rule('.rl-acts>.rl-keys>:first-child')['grid-column']).toBe('1/-1');
    // a lone second key (STOP on the card of room main) takes the line too: no hole beside it
    expect(rule('.rl-acts>.rl-keys>:nth-child(even):last-child')['grid-column']).toBe('1/-1');
  });

  it('the state word of a card is never the part that gives way to a long name, and the path of main\'s files wraps instead of losing its end', () => {
    expect(rule('.rl-card .tile-state')).toMatchObject({ flex: 'none', 'white-space': 'nowrap' });
    expect(rule('.rl-card .tile-foot span')['overflow-wrap']).toBe('anywhere');
    expect(rule('.rl-card .tile-foot span')['text-overflow']).toBeUndefined();
  });

  it('the top bar is the column of the page: the same width and the same side padding, on a desktop and on a phone', () => {
    const side = (padding: string | undefined): string => (padding ?? '').split(' ')[1] ?? '';
    expect(rule('.topbar')['max-width']).toBe(rule('.rl-main')['max-width']);
    expect(rule('.topbar')).toMatchObject({ margin: '0 auto', 'box-sizing': 'border-box', 'padding-left': side(rule('.rl-main').padding), 'padding-right': side(rule('.rl-main').padding) });
    expect(side(phone('.rl-main').padding)).not.toBe('');
    expect(phone('.topbar')).toMatchObject({ 'padding-left': side(phone('.rl-main').padding), 'padding-right': side(phone('.rl-main').padding) });
  });

  it('says Rooms once, as the heading of the list', () => {
    expect(html.match(/>Rooms</g)).toHaveLength(1);
    expect(html).toContain('<h2 id="title" class="label" tabindex="-1">Rooms</h2>');
  });
});

describe('a card in the middle of something', () => {
  const two = [room(), room({ id: 'team', name: 'Team B', agents: 1, running: 1 })];
  const card = (byId: Record<string, Node>): Node => (byId.rooms?.children ?? [])[1] as Node;

  it('RENAME keeps the card as it is (light, name, state, screen, address) and puts a labelled field with SAVE and CANCEL where the keys were', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: two });
    await settle();
    card(byId).querySelector('[data-f="rename:team"]')?.fire('click');
    const now = card(byId);
    expect(now.querySelector('.tile-head')).not.toBeNull();
    expect(now.querySelector('.led')).not.toBeNull();
    expect(text(now.querySelector('.rl-name') ?? undefined)).toBe('Team B');
    expect(text(now)).toContain('RUNNING');
    expect(text(now)).toContain('r/team');
    const field = now.querySelector('[data-f="name:team"]') as Node;
    expect(field.value).toBe('Team B');
    expect(doc.activeElement).toBe(field);
    // the field has words over it, in a label of its own
    const label = now.querySelector('label') as Node;
    expect(text(label)).toBe('New name');
    expect(label.contains(field)).toBe(true);
    // the keys of the room are away while it is renamed
    for (const key of ['open:team', 'stop:team', 'remove:team']) expect(now.querySelector(`[data-f="${key}"]`), key).toBeNull();
    for (const key of ['save:team', 'cancel:team']) expect(now.querySelector(`[data-f="${key}"]`), key).not.toBeNull();
  });

  it('a tap on the STOP question (not on one of its keys) leaves it open, as with REMOVE', async () => {
    const { byId, replaced } = run({ token: 'a'.repeat(64), rooms: two });
    await settle();
    card(byId).querySelector('[data-f="stop:team"]')?.fire('click');
    card(byId).fire('click', { target: { closest: () => null } });
    expect(replaced).toEqual([]);
    expect(card(byId).querySelector('[data-f="stop-go:team"]')).not.toBeNull();
  });

  it('the password step has a label over each field and its two keys in one row', async () => {
    const { byId } = run({ token: 'a'.repeat(64), rooms: two, respond: (call) => (call.url === '/api/rooms/team/stop' ? { status: 403, body: { error: 'confirm with your password', stepUp: true, second: true } } : undefined) });
    await settle();
    card(byId).querySelector('[data-f="stop:team"]')?.fire('click');
    card(byId).querySelector('[data-f="stop-go:team"]')?.fire('click');
    await settle();
    const step = byId.move?.querySelector('.rl-step') as Node;
    expect(text(step)).toContain('confirm with your password');
    expect(step.querySelectorAll('label').map((l) => text(l))).toEqual(['Password', 'Code']);
    expect(step.querySelectorAll('label').every((l) => l.querySelector('input') !== null)).toBe(true);
    const row = step.querySelector('.rl-keys') as Node;
    expect(row.children.map((k) => k.dataset.f)).toEqual(['step:go', 'step:cancel']);
  });

  it('while the password is asked, the keys of the move are away: one pair of keys in the box, and they come back with CANCEL', async () => {
    const { byId } = run({ rooms: [room()], layout: { main: '.', path: '/h', migration: null }, respond: (call) => (call.url === '/api/rooms/main/migrate' ? { status: 403, body: { error: 'confirm with your password', stepUp: true } } : undefined) });
    await settle();
    const box = byId.move as Node;
    box.querySelector('[data-f="migrate:now"]')?.fire('click');
    await settle();
    expect(box.querySelector('[data-f="step:password"]')).not.toBeNull();
    expect(box.querySelector('[data-f="migrate:now"]')).toBeNull();
    box.querySelector('[data-f="step:cancel"]')?.fire('click');
    expect(box.querySelector('[data-f="step:password"]')).toBeNull();
    expect(box.querySelector('[data-f="migrate:now"]')).not.toBeNull();
  });

  it('no label of a key breaks in two: three keys that do not fit one row take a second one', () => {
    expect(rulesOf(roomsPage(null, '1.2.3'))('.rl-keys [data-slot=button]')['white-space']).toBe('nowrap');
  });

  it('a disabled key (OPEN of a stopped room) keeps its label on the line of the keys beside it', () => {
    // the class list of every key: a raised key that goes flat gets back as padding the 2 px its bottom edge loses
    expect(roomsPage(null, '1.2.3')).toContain('disabled:not-data-[kind=plain]:not-data-[kind=readout]:pb-0.5');
  });
});
