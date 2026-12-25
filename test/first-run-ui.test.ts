/** The first screens of a new install (docs/first-run-audit.md, points 3, 4 and 11): the setup step, the old address after the setup, the glossary. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { goesToLogin, loginAddress } from '../src/client/base.js';
import { glossaryOf } from '../src/client/help.js';

const read = (file: string): string => readFileSync(file, 'utf8');

describe('the first step: no login yet', () => {
  const strip = read('src/client/SetupStrip.tsx');
  const app = read('src/client/App.tsx');

  it('says there is no login, who can use the install meanwhile, where the setup token is, and leads to /setup', () => {
    expect(strip).toContain('Step one: set up your login.');
    expect(strip).toContain('anyone who has this address can use gonogo');
    expect(strip).toContain('<code>setup-token</code>');
    expect(strip).toMatch(/href="\/setup"/);
    expect(strip).toContain('Agents ask you before they change a file or run a command, until you change that.');
  });

  it('shows only when the server says there is no account, and says nothing when it cannot be read', () => {
    expect(strip).toContain("status.state !== 'account'");
    expect(strip).toMatch(/\(\) => undefined/);
  });

  it('is the first thing under the top bar of the room', () => {
    expect(app.indexOf('<SetupStrip />')).toBeGreaterThan(app.indexOf('<TopBar'));
    expect(app.indexOf('<SetupStrip />')).toBeLessThan(app.indexOf('<GoneStrip />'));
  });
});

describe('the address of the first setup, after the setup', () => {
  it('says that link was for the first setup and asks to sign in, instead of a bare refusal', () => {
    const app = read('src/client/App.tsx');
    expect(app).toContain('api.hadSetupLink()');
    expect(app).toContain('This link was for the first setup.');
    expect(app).toContain('SIGN IN');
    expect(read('src/client/api.ts')).toMatch(/openedWithKey = token !== null;/);
  });
});

describe('a tab that is not signed in', () => {
  it('goes to the login by itself, but not again within a minute (a login that sends it back is not a loop), and is not a red NO-GO', () => {
    expect(goesToLogin(null, 1_000_000)).toBe(true);
    expect(goesToLogin('999000', 1_000_000)).toBe(false);
    expect(goesToLogin('900000', 1_000_000)).toBe(true);
    expect(goesToLogin('junk', 1_000_000)).toBe(true);
    const app = read('src/client/App.tsx');
    const unauthorized = app.slice(app.indexOf('function Unauthorized'), app.indexOf('function Standby'));
    expect(unauthorized).toContain('location.replace(loginAddress(BASE, location.hash))');
    expect(unauthorized).not.toContain('NO-GO');
    expect(unauthorized).not.toContain('data-tone="nogo"');
  });
});

describe('the way back after a login', () => {
  it('names the room and carries the view, so a link to a view opens that view', () => {
    expect(loginAddress('/r/main', '#/comms/inbox')).toBe('/login?next=/r/main/#/comms/inbox');
    expect(loginAddress('/r/main', '')).toBe('/login?next=/r/main/');
    expect(loginAddress('', '#/plan')).toBe('/login#/plan');
    // a key is never carried
    expect(loginAddress('/r/main', `#token=${'a'.repeat(64)}`)).toBe('/login?next=/r/main/');
  });
});

describe('the glossary', () => {
  it('is opened from the Commissioning card, in the app, and has the words of the first screens', () => {
    expect(read('src/client/Rules.tsx')).toMatch(/onClick=\{showHelp\}>\s*What do these words mean\?/);
    const first = glossaryOf(read('docs/guide/glossary.md'))[0]?.words.map((w) => w.word);
    expect(first).toEqual(expect.arrayContaining(['Room', 'Agent', 'Console', 'FLIGHT', 'Brief', 'Inbox', 'Settings', 'Budget', 'Theme']));
  });
});

describe('the Commissioning card, as a newcomer meets it', () => {
  const rules = read('src/client/Rules.tsx');

  it('has a step that briefs FLIGHT, with the box it points to and where the answer shows', () => {
    expect(rules).toContain("brief: { title: 'Brief FLIGHT'");
    expect(rules).toContain('The answer shows in FLIGHT');
    // the box of the room, or the dialog when the room shows none
    expect(rules).toContain('requestAnimationFrame(() => showBrief())');
  });

  it('shows one line, the next step, on every width, and a key opens the steps', () => {
    expect(rules).toContain('const open = asked ?? false;');
    expect(rules).toContain('const next = nextStep(steps);');
    expect(rules).toContain("{first ? 'Next step' : 'When you have time'}");
    expect(rules).toContain('All steps done.');
    expect(rules).toMatch(/aria-expanded=\{open\} onClick=\{\(\) => setAsked\(!open\)\}/);
    expect(rules).toContain('<ol className="commission-steps" hidden={!open}>');
  });

  it('waits behind the login strip until FLIGHT has its first brief: one thing to do at a time', () => {
    expect(rules).toContain('data-first={first || undefined}');
    expect(read('src/client/rules.css')).toMatch(/\.setup-strip ~ \* \.commission\[data-first\] \{\s*display: none;/);
  });

  it('has a security note of what applies now, from what the server says about the login', () => {
    expect(rules).toContain('securityNote({');
    expect(rules).toContain('api.authStatus()');
    expect(rules).not.toContain('is the password of this room');
  });

  it('has the security note and the docs as keys, not as bare text', () => {
    expect(rules).toMatch(/<Button asChild><summary data-kind="plain">\s*Show the note\s*<\/summary>/);
    expect(rules).toMatch(/<Button asChild><a data-kind="plain" href=\{DOCS_URL\}[^>]*>\s*Read the docs\s*<\/a>/);
  });
});
