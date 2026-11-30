// Heuristics rows 1 and 19: the gateway NAT is public, and a trusted proxy is one private address.
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createAuthHttp } from '../src/server/authhttp.js';
import { containerExposure, defaultGateway, loopbackOnlyBindings } from '../src/server/gateway.js';
import { trustedProxyProblem } from '../src/server/hosts.js';

const ROUTE = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT\neth0\t00000000\t010011AC\t0003\t0\t0\t0\t00000000\t0\t0\t0\neth0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0\n';

describe('row 1: the container gateway', () => {
  it('reads the default gateway from /proc/net/route', () => {
    expect(defaultGateway(ROUTE)).toBe('172.17.0.1');
    expect(defaultGateway('Iface\tDestination\tGateway\tFlags\n')).toBeNull();
    expect(defaultGateway('')).toBeNull();
    // a default route with no gateway (a point-to-point link) names nobody
    expect(defaultGateway('h\neth0\t00000000\t00000000\t0001\n')).toBeNull();
  });

  it('only published ports that are all on loopback make the gateway the host', () => {
    const bind = (...ips: string[]) => ({ HostConfig: { PortBindings: { '7777/tcp': ips.map((HostIp) => ({ HostIp })) } } });
    expect(loopbackOnlyBindings(bind('127.0.0.1'))).toBe(true);
    expect(loopbackOnlyBindings(bind('127.0.0.1', '::1'))).toBe(true);
    expect(loopbackOnlyBindings(bind(''))).toBe(false);
    expect(loopbackOnlyBindings(bind('127.0.0.1', '0.0.0.0'))).toBe(false);
    expect(loopbackOnlyBindings({ HostConfig: { PortBindings: {} } })).toBe(false);
    expect(loopbackOnlyBindings(null)).toBe(false);
  });

  const http = (natGateway: string | null, trustedProxies: string[] = [], natPublic = false) => {
    const warned: string[] = [];
    const h = createAuthHttp({ auth: {} as never, legacyToken: () => null, hostOk: () => true, stylesheet: null, local: new WeakSet<IncomingMessage>(), trustedProxies, natGateway, natPublic, log: { warn: (m: string) => void warned.push(m), error() {}, info() {}, debug() {}, child() { return this; } } as never });
    return { h, warned };
  };
  const req = (host: string, address: string, headers: Record<string, string> = {}): IncomingMessage => ({ headers: { host, ...headers }, socket: { remoteAddress: address } }) as unknown as IncomingMessage;

  it('a peer equal to the gateway is what its address says (the LAN), and is marked natted so the banner can say so', () => {
    const { h } = http('172.17.0.1');
    const who = h.whoOf(req('192.168.1.5:7777', '172.17.0.1'));
    expect(who.cls).toBe('private');
    expect(who.natted).toBe(true);
    expect(h.whoOf(req('192.168.1.5:7777', '172.17.0.7')).natted).toBeUndefined();
  });
  it('a public name or a public URL makes the gateway peer public: it cannot be told from the internet', () => {
    const { h: withUrl } = http('172.17.0.1', [], true);
    expect(withUrl.whoOf(req('192.168.1.5:7777', '172.17.0.1')).cls).toBe('public');
    const { h } = http('172.17.0.1');
    expect(h.whoOf(req('gonogo.example.com', '172.17.0.1')).cls).toBe('public');
  });
  it('a trusted proxy that is the gateway is believed, not NAT', () => {
    const { h } = http('172.17.0.1', ['172.17.0.1']);
    const who = h.whoOf(req('nas.local', '172.17.0.1', { 'x-forwarded-for': '192.168.1.9' }));
    expect(who.cls).toBe('private');
    expect(who.natted).toBeUndefined();
  });
  it('with no gateway (loopback-only ports, or not a container) nothing is natted', () => {
    const { h } = http(null);
    expect(h.whoOf(req('localhost:7777', '172.17.0.1')).natted).toBeUndefined();
  });
});

describe('row 19: the trusted proxy', () => {
  it('refuses a range, a name and a public address; accepts one private or loopback address', () => {
    for (const bad of ['10.0.0.0/8', '172.16.0.0/12', 'proxy.example.com', '8.8.8.8', '2001:4860:4860::8888']) expect(trustedProxyProblem(bad), bad).not.toBeNull();
    for (const good of ['127.0.0.1', '::1', '10.0.0.2', '172.17.0.1', '192.168.1.1', 'fd00::2', '100.64.0.5']) expect(trustedProxyProblem(good), good).toBeNull();
  });
  it('warns once per proxy that sends no forwarding header, naming it', () => {
    const { h, warned } = (() => {
      const warned: string[] = [];
      const h = createAuthHttp({ auth: {} as never, legacyToken: () => null, hostOk: () => true, stylesheet: null, local: new WeakSet<IncomingMessage>(), trustedProxies: ['10.0.0.2'], log: { warn: (m: string) => void warned.push(m), error() {}, info() {}, debug() {}, child() { return this; } } as never });
      return { h, warned };
    })();
    const bare = { headers: { host: 'nas.local' }, socket: { remoteAddress: '10.0.0.2' } } as unknown as IncomingMessage;
    h.whoOf(bare);
    h.whoOf(bare);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain('10.0.0.2');
    h.whoOf({ headers: { host: 'nas.local', 'x-forwarded-for': '192.168.1.9' }, socket: { remoteAddress: '10.0.0.2' } } as unknown as IncomingMessage);
    expect(warned).toHaveLength(1);
  });
  it('the proxy is named in who: client <ip> via proxy <peer>', () => {
    const h = createAuthHttp({ auth: {} as never, legacyToken: () => null, hostOk: () => true, stylesheet: null, local: new WeakSet<IncomingMessage>(), trustedProxies: ['10.0.0.2'] });
    const who = h.whoOf({ headers: { host: 'nas.local', 'x-forwarded-for': '192.168.1.9' }, socket: { remoteAddress: '10.0.0.2' } } as unknown as IncomingMessage);
    expect(who.address).toBe('192.168.1.9');
    expect(who.proxy).toBe('10.0.0.2');
  });
});

describe('row 2: containerExposure reads docker inspect (a warning, never a refusal)', () => {
  const bind = (...ips: string[]) => ({ HostConfig: { NetworkMode: 'bridge', PortBindings: { '7777/tcp': ips.map((HostIp) => ({ HostIp })) } } });
  it('loopback only is local; an empty HostIp or 0.0.0.0 is wide (every interface)', () => {
    expect(containerExposure(bind('127.0.0.1'))).toEqual({ kind: 'local' });
    expect(containerExposure(bind(''))).toEqual({ kind: 'wide', bindings: ['0.0.0.0:7777/tcp'] });
    expect(containerExposure(bind('127.0.0.1', '0.0.0.0'))).toMatchObject({ kind: 'wide' });
  });
  it('host network has no bindings to read; a failed inspect or nothing published is unknown, never local', () => {
    expect(containerExposure({ HostConfig: { NetworkMode: 'host' } })).toEqual({ kind: 'host' });
    expect(containerExposure(null)).toMatchObject({ kind: 'unknown' });
    expect(containerExposure({ HostConfig: { PortBindings: {} } })).toMatchObject({ kind: 'unknown' });
    expect(containerExposure({})).toMatchObject({ kind: 'unknown' });
  });
});
