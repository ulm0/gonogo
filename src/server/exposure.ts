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

export interface ExposureInput {
  /** Page hosts and hooks hosts, normalized. */
  pages: readonly string[];
  hooks: readonly string[];
  /** The address gonogo listens on (`--host`). */
  bindHost: string;
  /** The front port, for the address in the message (0: any, the port gonogo prints). */
  port: number;
  inContainer: boolean;
  publicUrl: { origin: string; host: string } | null;
  account: AccountState;
  mfa: boolean;
  /** In a container: who can reach the published ports (docker inspect). Not given: the old rule, the wildcard bind is normal in a container. */
  containerExposure?: { kind: 'local' | 'host' | 'wide' | 'unknown'; bindings?: string[] };
}

const LOOPBACK_BIND = ['127.0.0.1', '::1', 'localhost'];

/** The way out of a refusal: start on this machine alone, make the account and the second factor, then put the option back. */
function wayOut(input: ExposureInput, drop: string): string {
  // inside a container --host 127.0.0.1 would make gonogo unreachable through the published port (the healthcheck, inside, would still say healthy)
  if (input.inContainer) {
    return `To fix it: start gonogo without ${drop}: keep the image's --host 0.0.0.0, drop GONOGO_ALLOWED_HOSTS once, and open http://127.0.0.1:<the published port>/ on the host (the port you gave -p, the same as in the compose file). Make the account, turn on the second factor (Flight Rules, LOGIN), then add the option back.`;
  }
  const open = `http://127.0.0.1:${input.port === 0 ? '<the port gonogo prints>' : input.port}/`;
  return `To fix it: start gonogo without ${drop} (and with --host 127.0.0.1), open ${open}, make the account and turn on the second factor (Flight Rules, LOGIN), then add the option back.`;
}

/** The first reason gonogo must not start with these settings, or null. */
export function exposureProblem(input: ExposureInput): string | null {
  const publicPages = input.pages.filter((name) => hostClass(name) === 'public');
  for (const name of [...input.pages, ...input.hooks]) {
    if (hostClass(name) === 'loopback' && input.hooks.includes(name)) return `${name} is this machine: a hooks-only host must be a name other machines use`;
  }
  if (publicPages.length > 0) {
    const drop = `--allow-host ${publicPages[0]}`;
    if (input.account !== 'account') return `${publicPages[0]} is a public page address, but the login is not set up. ${wayOut(input, drop)}`;
    if (!input.mfa) return `${publicPages[0]} is a public page address, and a public login needs the second factor (TOTP), which is not on. ${wayOut(input, drop)}`;
    if (input.publicUrl === null || !input.publicUrl.origin.startsWith('https://')) return `${publicPages[0]} is a public page address: give its https address with --public-url https://${publicPages[0]} (gonogo does not guess from headers whether TLS happened).`;
  }
  if (input.publicUrl !== null) {
    if (hostClass(input.publicUrl.host) === 'public' && !input.publicUrl.origin.startsWith('https://')) return `--public-url ${input.publicUrl.origin} is a public name and must be https://`;
    if (hostClass(input.publicUrl.host) !== 'loopback' && !input.pages.includes(input.publicUrl.host) && !input.hooks.includes(input.publicUrl.host)) {
      return `--public-url names ${input.publicUrl.host}, which is not an allowed host: add --allow-host ${input.publicUrl.host} (or ${input.publicUrl.host}:hooks for a host that serves only the webhooks)`;
    }
  }
  // a bind that other machines can reach, outside a container (where the wildcard bind is normal), needs the login
  if (!input.inContainer && !LOOPBACK_BIND.includes(input.bindHost) && input.account !== 'account') {
    return `gonogo would listen on ${input.bindHost}, which other machines can reach, and the login is not set up. ${wayOut({ ...input, inContainer: false }, `--host ${input.bindHost}`)}`;
  }
  // in a container the wildcard bind is normal, but published to every interface (or not knowable) it is as open as outside one
  const seen = input.containerExposure;
  if (input.inContainer && seen !== undefined && input.account !== 'account' && !LOOPBACK_BIND.includes(input.bindHost)) {
    if (seen.kind === 'unknown') {
      return `gonogo listens on ${input.bindHost} in this container and cannot tell who reaches its published ports (no Docker socket, or nothing published), and the login is not set up. To fix it, either mount the Docker socket (-v /var/run/docker.sock:/var/run/docker.sock) so gonogo can read its own port bindings, or, if the ports are published on 127.0.0.1 only (or only a proxy of yours reaches them), say so: set GONOGO_PUBLISHED=local. gonogo logs it at start.`;
    }
    const open = seen.kind === 'wide' || (seen.kind === 'host' && !LOOPBACK_BIND.includes(input.bindHost));
    if (open) {
      const why = seen.kind === 'wide' ? `its published ports are open to other machines (${(seen.bindings ?? []).join(', ')})` : `it shares the host's network`;
      return `gonogo listens on ${input.bindHost} in this container, ${why}, and the login is not set up. To fix it, either set up the login (start it once with the port published on 127.0.0.1 only, open http://127.0.0.1:<the published port>/ and make the account and the second factor), or publish the port on 127.0.0.1 only (-p 127.0.0.1:${input.port === 0 ? '7777' : input.port}:${input.port === 0 ? '7777' : input.port}, or the same in compose).`;
    }
  }
  return null;
}
