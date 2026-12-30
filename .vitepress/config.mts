import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';
import tailwindcss from '@tailwindcss/vite';
import { BUILTIN_LIVERIES, schemeOf } from '../src/shared/livery.ts';
import { ogHead } from './og.ts';

// The livery of the site, before the first paint: the one chosen here before (theme/LiverySwitch.vue keeps it), else the one
// that matches the system's light or dark. `dark` is the class VitePress reads (logo, code), set for a livery with a dark body.
const liveries = BUILTIN_LIVERIES.map((l) => l.slug);
const darkLiveries = BUILTIN_LIVERIES.filter((l) => schemeOf(l.tokens) === 'dark').map((l) => l.slug);
const liveryScript = `(() => {
  const all = ${JSON.stringify(liveries)}, dark = ${JSON.stringify(darkLiveries)}, d = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { const s = localStorage.getItem('gonogo.docs.livery'); return all.includes(s) ? s : null; } catch { return null; } };
  const put = (s) => { d.dataset.livery = s; d.classList.toggle('dark', dark.includes(s)); };
  put(saved() ?? (system.matches ? 'night-shift' : 'instrument'));
  system.addEventListener('change', (e) => { if (!saved()) put(e.matches ? 'night-shift' : 'instrument'); });
})();`;

// The site is built from docs/ in place; the design notes there (specs, contract, backlog, facts) stay out of it.
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

const SITE_DESCRIPTION = 'Self-hosted mission control for AI coding agents, in a browser tab.';

export default defineConfig({
  title: 'gonogo',
  description: SITE_DESCRIPTION,
  base: '/',
  srcDir: 'docs',
  srcExclude: [
    '*-spec.md',
    'contract.md',
    'backlog.md',
    'scaffold-notes.md',
    'themes.md',
    'design/**',
    'facts/**',
    'superpowers/**',
    // internal notes and reviews, not pages for a reader
    'kimchi-review.md',
    'heuristics-review.md',
    'multivac-fit.md',
    'first-run-audit.md',
    'comms-analysis.md',
    'telegram-capture.md',
    'ui-library-assessment.md',
  ],
  // The logo and the favicon are served from docs/brand as they are, not copied.
  // tailwindcss: shadcn.css (the shadcn aliases of the Livery tokens) is built here as in the app
  vite: {
    publicDir: 'brand',
    plugins: [tailwindcss()],
    define: { __GONOGO_VERSION__: JSON.stringify(version) },
    // The logo's link with the version link beside it, not inside it (theme/NavBarTitle.vue).
    resolve: { alias: [{ find: /^.*\/VPNavBarTitle\.vue$/, replacement: fileURLToPath(new URL('./theme/NavBarTitle.vue', import.meta.url)) }] },
  },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['script', {}, liveryScript],
  ],
  // Link previews (WhatsApp, LinkedIn, Slack): Open Graph and Twitter tags with absolute addresses, on every page (og.ts).
  transformHead: ({ pageData }) => ogHead(pageData, SITE_DESCRIPTION),
  // The livery key (theme/LiverySwitch.vue) replaces the light/dark switch.
  appearance: false,
  // One dark theme: every code block is an LCD, a dark screen in every livery. Its high-contrast colours stay above 6:1 on all four.
  markdown: {
    theme: 'github-dark-high-contrast',
    // %VERSION% in a page is this build's package.json version (a command that names the exact release: docs/guide/getting-started.md).
    config: (md) => {
      md.core.ruler.push('gonogo-version', (state) => {
        for (const t of state.tokens) {
          if (t.type === 'fence') t.content = t.content.replaceAll('%VERSION%', version);
          for (const c of t.children ?? []) c.content = c.content.replaceAll('%VERSION%', version);
        }
      });
      // In a table a short code (a flag, a name) keeps to one line (custom.css); one over 48 characters (a JSON shape) may wrap.
      md.core.ruler.push('gonogo-long-code', (state) => {
        for (const t of state.tokens) for (const c of t.children ?? []) if (c.type === 'code_inline' && c.content.length > 48) c.attrJoin('class', 'code-long');
      });
    },
  },
  lastUpdated: false,
  themeConfig: {
    // The app's top bar: the two keys and the dot-matrix word, no text title (custom.css turns it on a dark livery, as the app does).
    logo: { src: '/lockup.svg', alt: 'gonogo' },
    siteTitle: false,
    // A key is lit on every page of its section, not only on the page it links to (/features/expose is a Guide page).
    nav: [
      { text: 'Guide', link: '/guide/getting-started', activeMatch: '^/(guide/|expose/|https|features/expose)' },
      { text: 'Features', link: '/features/', activeMatch: '^/features/(?!expose)' },
      { text: 'Reference', link: '/reference/configuration', activeMatch: '^/(reference/|design-system|contributing)' },
    ],
    // A feature's label is its name and what it is, the plain half taken from the page's own title. The groups fold; the one
    // with the page you are on opens by itself. docs/features/index.md draws the same groups from this list.
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'The room', link: '/guide/the-room' },
          { text: 'Glossary', link: '/guide/glossary' },
          { text: 'Running in Docker', link: '/guide/docker' },
          { text: 'Run it as a service', link: '/guide/service' },
          {
            text: 'Expose it safely',
            collapsed: true,
            items: [
              { text: 'Overview (HTTPS)', link: '/https' },
              { text: 'Print the config, then check', link: '/features/expose' },
              { text: 'Tailscale Serve', link: '/expose/tailscale' },
              { text: 'Cloudflare tunnel', link: '/expose/cloudflare' },
              { text: 'Caddy', link: '/expose/caddy' },
              { text: 'Tailscale Funnel', link: '/expose/funnel' },
              { text: 'ngrok', link: '/expose/ngrok' },
            ],
          },
        ],
      },
      {
        text: 'Features',
        items: [
          { text: 'Overview', link: '/features/' },
          {
            text: 'Run agents',
            collapsed: true,
            items: [
              { text: 'Engine · which AI program an agent runs', link: '/features/engine-bay' },
              { text: 'pi extras · safety net, todo list, Claude plan', link: '/features/pi-extras' },
              { text: 'Engine switch', link: '/features/engine-switch' },
              { text: 'Engine updates from the page', link: '/features/engine-updates' },
              { text: 'Tools and skills per agent', link: '/features/payload' },
              { text: 'Registry · MCP and skills to pick from', link: '/features/registry' },
              { text: 'Global MCP servers', link: '/features/global-mcp' },
              { text: 'Environment variables for agents', link: '/features/room-keys' },
              { text: 'Subagents', link: '/features/subagents' },
              { text: 'Worktrees', link: '/features/worktrees' },
              { text: 'Start again after a restart', link: '/features/autostart' },
            ],
          },
          {
            text: 'Coordinate',
            collapsed: true,
            items: [
              { text: 'Tasks', link: '/features/flight-plan' },
              { text: 'Missions · named goals', link: '/features/missions' },
              { text: 'Plan · the one plan of the room', link: '/features/plot-board' },
              { text: 'Messages · inbox and all messages', link: '/features/comms' },
              { text: 'Inbox', link: '/features/downlink' },
              { text: 'Threads', link: '/features/party-line' },
              { text: 'Hire requests', link: '/features/relief' },
              { text: 'Stress test · break it before it ships', link: '/features/static-fire' },
              { text: 'Linked servers · another gonogo', link: '/features/docking' },
            ],
          },
          {
            text: 'Memory',
            collapsed: true,
            items: [
              { text: 'Shared notes', link: '/features/mission-log' },
              { text: 'Graph · the notes as a map', link: '/features/star-chart' },
              { text: "Memory · condense an agent's notes", link: '/features/mass-budget' },
              { text: 'Knowledge · accepted claims', link: '/features/knowledge' },
              { text: 'Knowledge anchors', link: '/features/knowledge-anchors' },
              { text: 'Search by meaning', link: '/features/semantic-search' },
            ],
          },
          {
            text: 'Review the work',
            collapsed: true,
            items: [
              { text: 'Tool calls · what an agent did', link: '/features/telemetry' },
              { text: 'Files of an agent', link: '/features/hangar' },
              { text: 'Git of an agent', link: '/features/recorder' },
              { text: 'Review · notes on a diff', link: '/features/review' },
              { text: "Audit log · the room's record", link: '/features/black-box' },
              { text: 'Co-author line', link: '/features/coauthor' },
            ],
          },
          {
            text: 'Budgets and safety',
            collapsed: true,
            items: [
              { text: 'Budget · tokens and dollars', link: '/features/propellant' },
              { text: 'Cost', link: '/features/cost' },
              { text: 'Plan quota', link: '/features/quota' },
              { text: 'Auto-stop · stops a loop or a used-up budget', link: '/features/redline' },
              { text: 'Hold · stop one agent', link: '/features/hold' },
              { text: 'Sandbox · a container per agent', link: '/features/clean-room' },
              { text: 'Sandbox API key', link: '/features/egress' },
              { text: 'Tool permissions', link: '/features/permissions' },
              { text: 'Instructions for agents and AGENTS.md', link: '/features/door' },
              { text: 'Login', link: '/features/login' },
            ],
          },
          {
            text: 'Schedules and integrations',
            collapsed: true,
            items: [
              { text: 'Schedules', link: '/features/launch-window' },
              { text: 'History of triggers', link: '/features/triggers' },
              { text: 'Webhooks', link: '/features/uplink' },
              { text: 'Chat integrations · Slack, GitHub, Linear, Telegram', link: '/features/relay' },
              { text: 'Auto-review of pull requests', link: '/features/auto-review' },
              { text: 'A GitHub login per room', link: '/features/github-login' },
            ],
          },
          {
            text: 'Phone and terminal',
            collapsed: true,
            items: [
              { text: 'The phone app', link: '/features/mobile' },
              { text: 'Phone approvals', link: '/features/phone-approvals' },
              { text: 'Notifications', link: '/features/notifications' },
              { text: 'gonogo tui · the room in a terminal', link: '/features/tui' },
            ],
          },
          {
            text: 'Operate',
            collapsed: true,
            items: [
              { text: 'Simple room · the first screen', link: '/features/simple-room' },
              { text: 'Rooms', link: '/features/rooms' },
              { text: 'Settings and Get started', link: '/features/flight-rules' },
              { text: 'Feature toggles', link: '/features/features' },
              { text: 'Jump to · the command bar', link: '/features/patch-panel' },
              { text: 'Room editor', link: '/features/room-editor' },
              { text: 'Theme', link: '/features/livery' },
              { text: 'Live reload', link: '/features/live-reload' },
              { text: 'Update from the page', link: '/features/update' },
              { text: 'Update notice · a newer gonogo', link: '/features/rollout' },
            ],
          },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Configuration', link: '/reference/configuration' },
          { text: 'Security', link: '/reference/security' },
          { text: 'Troubleshooting', link: '/reference/troubleshooting' },
          { text: 'What was not verified', link: '/reference/not-verified' },
          { text: 'Design system', link: '/design-system' },
          { text: 'Contributing', link: '/contributing' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/ulm0/gonogo' }],
    editLink: { pattern: 'https://github.com/ulm0/gonogo/edit/main/docs/:path' },
    search: { provider: 'local' },
    outline: [2, 3],
    footer: { message: 'MIT License' },
  },
});
