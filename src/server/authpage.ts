/**
 * The login, setup and "not set up" pages of the supervisor (docs/login-spec.md). Plain forms posted to `/api/auth/...`: they work with no
 * script; the login and setup forms load one small file of the server's own (FORM_SCRIPT). Dressed with the built client's stylesheet when there is one.
 * Login, setup and the second factor also put on the look of the last visit, as the rooms list does: one inline script in the head (THEME), which the
 * policy allows by its hash alone. The pages that answer a terminal and the three notices carry no script at all.
 */
import { createHash } from 'node:crypto';
import { BUTTON_CLASS, INPUT_CLASS, MARK_CLASS, MARK_NAME_CLASS } from '../shared/controls.js';
import { LIVERY } from './roomspage.js';

const STYLE = `
body{margin:0;background:var(--body,#e4e2dc);color:var(--text,#1b1b1a);font:15px/1.4 var(--font-ui,system-ui,sans-serif)}
.lg-main{max-width:460px;margin:8vh auto 0;padding:0 16px;display:grid;gap:12px}
.lg-form{display:grid;gap:12px;padding:16px}
.lg-form label{display:grid;gap:4px}
.lg-form label+.hint[id]{margin-top:-8px}
.lg-form p{margin:0}
.lg-form code{overflow-wrap:anywhere}
.lg-warn{padding:10px 12px;margin:0}
.hint.lg-warn{padding:0}
.lg-main h1{margin:0;padding-left:17px}
@media (prefers-color-scheme:dark){body{background:var(--body,#16171a);color:var(--text,#e8e6e1)}}
`;

/**
 * The look of the page, set before it is drawn: the one of the last visit, by the rule and the script of the rooms list (roomspage.ts LIVERY). A browser
 * that has kept none (a new one: the app keeps its look, the default too, from the first visit on) follows its dark preference with the dark look that
 * ships, which tokens.css draws from the attribute alone.
 */
const THEME = `${LIVERY}try{if(!localStorage.getItem('gonogo.livery')&&matchMedia('(prefers-color-scheme:dark)').matches){const d=document.documentElement.dataset;d.livery='night-shift';d.scheme='dark'}}catch{}
`;
/**
 * The kinds that put the look on. authhttp.ts sends exactly these with a `script-src`; on the others the policy allows no script.
 * shortcut: the terminal sign-in pages and the three notices stay in the light look whatever is stored, give their policy a script hash when somebody asks for them dark.
 */
const THEMED: readonly AuthPageKind[] = ['login', 'second', 'setup'];

const hash = (text: string): string => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The same strict policy as the room pages (docs/login-spec.md, threat model 3): nothing but the page's own files, no frame. `form`: its one script file and the inline one of the look (by its hash), which may call nothing; `connect`: the passkey script too, which calls this server. */
export const authPageHeaders = (script: 'none' | 'form' | 'connect' = 'none'): Record<string, string> => ({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `default-src 'none'; ${script === 'none' ? '' : `script-src ${hash(THEME)} 'self'; ${script === 'connect' ? "connect-src 'self'; " : ''}`}style-src 'self' ${hash(STYLE)}; font-src 'self' data:; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  // not no-referrer: under it a browser sends `Origin: null` on a same-origin POST, and the Origin check refuses the form
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
});

export type AuthPageKind = 'login' | 'setup' | 'unset' | 'damaged' | 'locked' | 'second' | 'device' | 'deviceDetails' | 'deviceDone';

export type AuthPageExtra = Omit<AuthPageInput, 'kind' | 'stylesheet'>;
export interface AuthPageInput {
  kind: AuthPageKind;
  stylesheet: string | null;
  /** What went wrong, in words the Director can act on; never the reason a login failed beyond "wrong name or password". */
  message?: string;
  /** The login page: why the person is here, when nothing went wrong. */
  note?: string;
  user?: string;
  /** The page of a room the login goes on to, already checked (authhttp.ts `roomPage`). */
  next?: string | undefined;
  /** The setup page: the file of the setup token, for a reader who may know the path; whether an old browser token works too; the token to keep in its field. */
  tokenFile?: string;
  oldToken?: boolean;
  token?: string;
  /** The device-login pages: whether the session must confirm its password (and a code) first, and what the terminal said about itself. */
  stepUp?: { code: boolean };
  device?: { code: string; label: string; address: string; agent: string; asked: string; far: boolean; again: boolean };
  /** The pages' own line after an approval or a denial. */
  done?: string;
  /** Offer a passkey: the page loads /login/passkey.js (the one script it may load) and shows its button. */
  passkey?: boolean;
  /** The single-use token of a login that waits for its second factor. */
  pending?: string;
  /** Whether the connection is plain http to a private name (the page says so: a LAN sniffer sees the password). */
  plain?: boolean;
}

const LOCAL_NOTE = 'Opened over plain http: on a shared network anyone listening can read the password and the session. Use this address only on a network you trust, or put https in front of it.';

export function authPage(input: AuthPageInput): string {
  const head =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>gonogo</title>` +
    `${input.stylesheet === null ? '' : `<link rel="stylesheet" href="/rooms/assets/${esc(input.stylesheet)}">`}<style>${STYLE}</style>${THEMED.includes(input.kind) ? `<script>${THEME}</script>` : ''}</head><body><main class="lg-main">` +
    `<h1 class="${MARK_CLASS}"><img class="${MARK_NAME_CLASS}" src="/rooms/lockup.svg" alt="gonogo" height="28"></h1>`;
  const tail = `</main></body></html>`;
  const error = input.message === undefined ? '' : `<p class="error lg-warn" role="alert">${esc(input.message)}</p>`;
  const next = input.next === undefined ? '' : `<input type="hidden" name="next" value="${esc(input.next)}">`;
  const formScript = '<script src="/login/form.js" defer></script>';
  const plain = input.plain === true ? `<p class="hint">${esc(LOCAL_NOTE)}</p>` : '';
  if (input.kind === 'unset') {
    return `${head}<section class="module lg-form"><h2 class="label">Login is not set up</h2><p>Open gonogo from this machine or from your local network to create the account. It is not offered on a public address.</p>${error}</section>${tail}`;
  }
  if (input.kind === 'damaged') {
    return `${head}<section class="module lg-form"><h2 class="label">The account file is damaged</h2><p>Page logins are refused until it is made again. On the machine gonogo runs on, run <code>gonogo auth reset</code>, then set the account up again.</p>${error}</section>${tail}`;
  }
  if (input.kind === 'locked') {
    return `${head}<section class="module lg-form"><h2 class="label">Remote logins are paused</h2><p>gonogo saw its account file change outside gonogo. Remote logins stay refused until you confirm on the machine gonogo runs on (the account block in Settings, or <code>gonogo auth confirm</code>).</p>${error}</section>${tail}`;
  }
  if (input.kind === 'device') {
    return (
      `${head}<form class="module lg-form" method="post" action="/login/device" autocomplete="off"><h2 class="label">Sign in a terminal</h2>` +
      `<p>Type the code your terminal shows. <strong>A link or a message cannot carry it</strong>: if somebody else is asking you for this code, do not give it.</p>` +
      `<label><span class="label">Code</span><input class="${INPUT_CLASS}" data-slot="input" name="code" autocomplete="off" required maxlength="12" spellcheck="false" autocapitalize="characters" autofocus></label>` +
      (input.stepUp === undefined ? '' : `<p class="hint">It is more than five minutes since you gave your password: give it again.</p><label><span class="label">Password</span><input class="${INPUT_CLASS}" data-slot="input" name="password" type="password" autocomplete="current-password" required maxlength="256"></label>${input.stepUp.code ? `<label><span class="label">Code from your authenticator</span><input class="${INPUT_CLASS}" data-slot="input" name="totp" autocomplete="one-time-code" required maxlength="20" spellcheck="false"></label>` : ''}`) +
      `${error}<button class="${BUTTON_CLASS}" data-slot="button" data-kind="primary" type="submit">FIND IT</button></form>${tail}`
    );
  }
  if (input.kind === 'deviceDetails' && input.device !== undefined) {
    const d = input.device;
    const warn = d.far ? `<p class="error lg-warn" role="alert">${d.again ? 'This is the second look: approve only if you are sure.' : 'This terminal is on a different network than this browser.'} A terminal on another network is the usual sign of somebody else asking.</p>` : '';
    const buttons = `<input type="hidden" name="code" value="${esc(d.code)}"><button class="${BUTTON_CLASS}" data-slot="button" data-kind="primary" type="submit" name="action" value="approve">${d.far && d.again ? 'APPROVE ANYWAY' : 'APPROVE'}</button> <button class="${BUTTON_CLASS}" data-slot="button" type="submit" name="action" value="deny">DENY</button>${d.far && d.again ? '<input type="hidden" name="again" value="1">' : ''}`;
    return (
      `${head}<form class="module lg-form" method="post" action="/login/device/decide"><h2 class="label">A terminal asks to sign in</h2>` +
      `<table class="fuel-table"><tbody><tr><th scope="row">Name it gave</th><td>${esc(d.label || '(none)')}</td></tr><tr><th scope="row">Address</th><td>${esc(d.address)}</td></tr><tr><th scope="row">Program</th><td>${esc(d.agent || '(none)')}</td></tr><tr><th scope="row">Asked</th><td>${esc(d.asked)}</td></tr></tbody></table>` +
      `<p>The name and the program are what the terminal says about itself: nothing checked them.</p>` +
      `<p><strong>Approve only if you started this on your own terminal just now.</strong> A terminal session can type into every agent's terminal: it is as strong as this browser session.</p>` +
      `${warn}${error}${buttons}</form>${tail}`
    );
  }
  if (input.kind === 'deviceDone') {
    return `${head}<section class="module lg-form"><h2 class="label">${esc(input.done ?? 'Done')}</h2><p>You can close this page and go back to your terminal.</p></section>${tail}`;
  }
  if (input.kind === 'second') {
    return (
      `${head}<form class="module lg-form" method="post" action="/api/auth/second" autocomplete="off"><h2 class="label">Second factor</h2>` +
      `<p>Give the six-digit code of your authenticator, or one of your recovery codes.</p>` +
      `<input type="hidden" name="pending" value="${esc(input.pending ?? '')}">${next}` +
      `<label><span class="label">Code</span><input class="${INPUT_CLASS}" data-slot="input" name="code" inputmode="text" autocomplete="one-time-code" required maxlength="20" autofocus spellcheck="false"></label>` +
      `${error}${plain}<button class="${BUTTON_CLASS}" data-slot="button" data-kind="primary" type="submit">CONTINUE</button></form>${formScript}${tail}`
    );
  }
  if (input.kind === 'setup') {
    return (
      `${head}<form class="module lg-form" method="post" action="/api/auth/setup" autocomplete="on"><h2 class="label">Set up the login</h2>` +
      `<p>One account, for you. <strong>A logged-in session can run anything on this machine</strong>: it can type into every agent's terminal. Use a long password and keep this page off the internet unless you need it there.</p>` +
      `<p class="hint">Agents ask you before they change a file or run a command, until you change that.</p>` +
      `<label><span class="label">Setup token</span><input class="${INPUT_CLASS}" data-slot="input" name="token" type="password"${input.token === undefined ? '' : ` value="${esc(input.token)}"`} autocomplete="off" required spellcheck="false" aria-describedby="t"></label>` +
      `<p id="t" class="hint">The link gonogo printed when it started fills this in. The token is also in the file ${input.tokenFile === undefined ? "<code>setup-token</code> in gonogo's home folder, on the computer it runs on (<code>~/.gonogo</code>, in Docker <code>/state/gonogo</code>)" : `<code>${esc(input.tokenFile)}</code>`}. It works once, for one hour.${input.oldToken === true ? ' The old browser token of this install works here too.' : ''}</p>` +
      `<label><span class="label">Name</span><input class="${INPUT_CLASS}" data-slot="input" name="user" value="${esc(input.user ?? 'director')}" autocomplete="username" required maxlength="64"></label>` +
      `<label><span class="label">Password (12 characters or more)</span><input class="${INPUT_CLASS}" data-slot="input" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>` +
      `${error}${plain}<button class="${BUTTON_CLASS}" data-slot="button" data-kind="primary" type="submit">CREATE ACCOUNT</button></form>${formScript}${tail}`
    );
  }
  return (
    `${head}<form class="module lg-form" method="post" action="/api/auth/login" autocomplete="on"><h2 class="label">Log in</h2>${input.note === undefined ? '' : `<p class="hint lg-warn" role="status">${esc(input.note)}</p>`}${next}` +
    `<label><span class="label">Name</span><input class="${INPUT_CLASS}" data-slot="input" name="user" value="${esc(input.user ?? 'director')}" autocomplete="username" required maxlength="64"></label>` +
    `<label><span class="label">Password</span><input class="${INPUT_CLASS}" data-slot="input" name="password" type="password" autocomplete="current-password" required maxlength="256" autofocus></label>` +
    `${error}${plain}<button class="${BUTTON_CLASS}" data-slot="button" data-kind="primary" type="submit">LOG IN</button>${input.passkey === true ? `<button class="${BUTTON_CLASS}" data-slot="button" type="button" id="pk" hidden>LOG IN WITH A PASSKEY</button><p id="pkmsg" class="error lg-warn" role="alert" hidden></p>` : ''}<p class="hint">Lost your password? On the computer gonogo runs on, run <code>gonogo auth reset</code>, then set the login up again. It ends every session and API key.</p></form>${formScript}${input.passkey === true ? '<script src="/login/passkey.js" defer></script>' : ''}${tail}`
  );
}

/**
 * The script of the setup and login forms. The setup link carries its token after the #, which a browser never sends: it goes into the field and off the
 * address at once. The address of a view (`#/comms/inbox`) goes on with the form, and a browser keeps it through the redirect after the login. The server
 * is told nothing new and checks everything as before.
 */
export const FORM_SCRIPT = `(function(){
var f=document.querySelector('form');
if(!f)return;
var go=f.getAttribute('action');
function read(){
var h=location.hash;
if(h.indexOf('#token=')!==0){f.setAttribute('action',/^#\\/[a-z]+(\\/[A-Za-z0-9._-]{1,64})?$/.test(h)?go+h:go);return}
history.replaceState(null,'',location.pathname+location.search);
var t=f.elements.namedItem('token'),v=h.slice(7);
if(!t||!/^[0-9a-f]{64}$/i.test(v))return;
t.value=v;
document.getElementById('t').textContent='The link you opened filled this in. It works once, for one hour.';
f.elements.namedItem('password').focus();
}
read();
addEventListener('hashchange',read);
})();
`;
/**
 * The script of the login page: one button, no library. It asks for the options, has the authenticator sign them, and posts the answer; the server
 * checks everything. base64url to bytes and back is all it does besides.
 */
export const PASSKEY_SCRIPT = `(function(){
var b=document.getElementById('pk');
if(!b||!window.PublicKeyCredential||!navigator.credentials)return;
b.hidden=false;
var m=document.getElementById('pkmsg');
function say(t){m.textContent=t;m.hidden=false}
function dec(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var r=atob(s),u=new Uint8Array(r.length);for(var i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u.buffer}
function enc(a){var u=new Uint8Array(a),s='';for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}
function post(p,x){return fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x||{}),credentials:'same-origin'})}
b.addEventListener('click',function(){
m.hidden=true;b.disabled=true;
post('/api/auth/passkey/options').then(function(r){if(!r.ok)throw new Error('No passkey is set up for this address.');return r.json()}).then(function(o){
o.challenge=dec(o.challenge);(o.allowCredentials||[]).forEach(function(c){c.id=dec(c.id)});
return navigator.credentials.get({publicKey:o})}).then(function(c){
var r=c.response;
return post('/api/auth/passkey/login',{id:c.id,rawId:enc(c.rawId),type:c.type,clientExtensionResults:c.getClientExtensionResults(),authenticatorAttachment:c.authenticatorAttachment||undefined,response:{clientDataJSON:enc(r.clientDataJSON),authenticatorData:enc(r.authenticatorData),signature:enc(r.signature),userHandle:r.userHandle?enc(r.userHandle):undefined}})}).then(function(r){
if(r.ok){var n=document.querySelector('input[name=next]');location.assign((n?n.value:'/')+(/^#\\/[a-z]+(\\/[A-Za-z0-9._-]{1,64})?$/.test(location.hash)?location.hash:''));return}
say(r.status===423?'Remote logins are paused. Confirm on the machine gonogo runs on.':'That passkey was not accepted.');b.disabled=false}).catch(function(e){say(e&&e.name==='NotAllowedError'?'The passkey was not given.':(e&&e.message)||'The passkey did not work.');b.disabled=false})});
})();
`;
