/**
 * Exposure rules (docs/expose-spec.md): what must be true before gonogo answers on a name that is not this machine's. Pure: the supervisor asks
 * at start and refuses to start with one message that says what to do first. A name is public or private only by the Director's own flags and
 * by the shape of the name (`hostClass`), never by what it resolves to or by anything a request says.
 */
import { hostClass } from './auth.js';
import type { AccountState } from './auth.js';
import { normalizeHost } from './hosts.js';

/** `--public-url`: where the page is for people outside. An origin only (no path, query, credentials); null when it is not one. */
export function parsePublicUrl(text: string): { origin: string; host: string } | string {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return `--public-url "${text.trim().slice(0, 80)}" is not a URL (use https://gonogo.example.com)`;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '--public-url must start with https:// (or http:// for a private name)';
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '' || !['', '/'].includes(url.pathname)) return '--public-url is an address only: no path, query, fragment or password';
  const host = normalizeHost(url.host);
  if (host === null) return '--public-url has no usable host name';
  return { origin: url.origin, host };
}

/** A start refused because of the settings (a flag, a name, a URL), not because of the machine (a lock, a port): under a service manager it is held, not retried (src/server/cli.ts, `gonogo service status`). */
export class StartRefused extends Error {}

export const START_REFUSED_FILE = 'start-refused.json';

/** What the start rules read: the names and the public URL. (What waits for the account is `NotReadyInput`.) */
export interface ExposureInput {
  /** Page hosts and hooks hosts, normalized. */
  pages: readonly string[];
  hooks: readonly string[];
  publicUrl: { origin: string; host: string } | null;
}

/** What `publicNotReady` reads: the page names, the login's state, and (outside a container) the address gonogo listens on. */
export interface NotReadyInput {
  pages: readonly string[];
  account: AccountState;
  mfa: boolean;
  /** The address gonogo listens on (`--host`). */
  bindHost: string;
  inContainer: boolean;
}

const LOOPBACK_BIND = ['127.0.0.1', '::1', 'localhost'];

/**
 * What a public page address still needs before gonogo answers on it, or null (nothing public, or all there). NOT a reason to refuse to start: on a first install the account and
 * the second factor can only be made in the running page, so the process runs and the public name is answered with a fixed "not ready" page until this is null (docs/expose-spec.md).
 */
export function publicNotReady(input: NotReadyInput): string | null {
  if (input.pages.some((name) => hostClass(name) === 'public')) {
    if (input.account !== 'account') return 'the login is not set up';
    if (!input.mfa) return 'the second factor (TOTP) is not on';
    return null;
  }
  // a bind other machines can reach (outside a container, where the wildcard is normal and the banner speaks) with no login: the internet's requests wait, the local network's setup works
  if (!input.inContainer && !LOOPBACK_BIND.includes(input.bindHost) && input.account !== 'account') return 'the login is not set up';
  return null;
}

/** The first reason gonogo must not start with these settings (one that cannot be fixed while it runs), or null. */
export function exposureProblem(input: ExposureInput): string | null {
  const publicPages = input.pages.filter((name) => hostClass(name) === 'public');
  for (const name of [...input.pages, ...input.hooks]) {
    if (hostClass(name) === 'loopback' && input.hooks.includes(name)) return `${name} is this machine: a hooks-only host must be a name other machines use`;
  }
  if (publicPages.length > 0) {
    // the account and the second factor are NOT a reason to refuse to start: on a first install they can only be made in the running page. Until they stand, the public name is not answered (publicNotReady).
    if (input.publicUrl === null || !input.publicUrl.origin.startsWith('https://')) return `${publicPages[0]} is a public page address: give its https address with --public-url https://${publicPages[0]} (gonogo does not guess from headers whether TLS happened).`;
  }
  if (input.publicUrl !== null) {
    if (hostClass(input.publicUrl.host) === 'public' && !input.publicUrl.origin.startsWith('https://')) return `--public-url ${input.publicUrl.origin} is a public name and must be https://`;
    if (hostClass(input.publicUrl.host) !== 'loopback' && !input.pages.includes(input.publicUrl.host) && !input.hooks.includes(input.publicUrl.host)) {
      return `--public-url names ${input.publicUrl.host}, which is not an allowed host: add --allow-host ${input.publicUrl.host} (or ${input.publicUrl.host}:hooks for a host that serves only the webhooks)`;
    }
  }
  return null;
}
