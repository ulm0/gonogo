// Row 1 of docs/heuristics-review.md: behind a Docker bridge every internet peer is the bridge's gateway (NAT), so its address says nothing about the client.
import { readFileSync } from 'node:fs';

/** The default gateway from the text of /proc/net/route (little-endian hex), or null. */
export function defaultGateway(route: string): string | null {
  for (const line of route.split('\n').slice(1)) {
    const [, destination, gateway, flags] = line.trim().split(/\s+/);
    if (destination !== '00000000' || gateway === undefined || !/^[0-9A-F]{8}$/i.test(gateway) || (Number.parseInt(flags ?? '0', 16) & 2) === 0) continue;
    const n = Number.parseInt(gateway, 16);
    return gateway === '00000000' ? null : [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255].join('.');
  }
  return null;
}

/** True when `docker inspect` of this container lists published ports and every one is on loopback: only the host can reach them, so a gateway peer is the host. */
export function loopbackOnlyBindings(inspect: unknown): boolean {
  const ports = (inspect as { HostConfig?: { PortBindings?: Record<string, Array<{ HostIp?: unknown }> | null> } } | null)?.HostConfig?.PortBindings;
  const bindings = Object.values(ports ?? {}).flatMap((list) => list ?? []);
  // an empty HostIp is every interface; nothing published (or a failed inspect) proves nothing
  return bindings.length > 0 && bindings.every((b) => b.HostIp === '127.0.0.1' || b.HostIp === '::1');
}

/** The container's gateway peer, read from /proc; null when there is none or it is unreadable. */
export function readGateway(file = '/proc/net/route'): string | null {
  try {
    return defaultGateway(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
