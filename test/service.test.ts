import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/server/cli.js';
import { HANDOVER_FILE, takeHandover } from '../src/server/handover.js';
import { recordRefusal } from '../src/server/cli.js';
import { detectManager, stableBrewPath, flagsArgv, flagsText, renderLaunchd, renderOpenrc, renderSystemd, resolveSpec, serviceControl, serviceInstall, serviceStatus, serviceUninstall, systemdWord, xmlText, type Ran, type ServiceHost } from '../src/server/service.js';

type Call = [string, string[]];

interface Fake {
  host: ServiceHost;
  calls: Call[];
  root: string;
  /** Ports something listens on. */
  busy: Set<number>;
}

/** A machine in a temp folder: `answers` maps "file arg arg" to what that command prints; anything else exits 1. */
function fake(over: Partial<ServiceHost> = {}, answers: Record<string, Partial<Ran>> = {}): Fake {
  const root = mkdtempSync(join(tmpdir(), 'gonogo-service-'));
  const calls: Call[] = [];
  const busy = new Set<number>();
  const host: ServiceHost = {
    platform: 'linux',
    uid: 1000,
    user: 'ana',
    group: 'ana',
    userHome: join(root, 'home', 'ana'),
    env: { PATH: '/usr/local/bin:/usr/bin', HOME: join(root, 'home', 'ana') },
    node: '/opt/node/bin/node',
    entry: '/usr/local/bin/gonogo',
    kind: 'npm',
    run(file, args) {
      calls.push([file, args]);
      const a = answers[`${file} ${args.join(' ')}`];
      return { code: 1, stdout: '', stderr: '', ...a };
    },
    openrcRun: join(root, 'openrc-run'),
    initDir: join(root, 'etc-init.d'),
    systemdRunDir: join(root, 'run-systemd'),
    portInUse: (_host, port) => busy.has(port),
    ...over,
  };
  mkdirSync(host.userHome, { recursive: true });
  return { host, calls, root, busy };
}
const cmds = (calls: Call[]): string[] => calls.map(([f, a]) => `${f} ${a.join(' ')}`);
const SYSTEMD_OK = { 'systemctl --user show-environment': { code: 0 } };
/** systemd answers, the install commands succeed, lingering is already on. */
const SYSTEMD_UP = {
  ...SYSTEMD_OK,
  'systemctl --user daemon-reload': { code: 0 },
  'systemctl --user enable gonogo.service': { code: 0 },
  'systemctl --user restart gonogo.service': { code: 0 },
  'loginctl show-user ana --property=Linger --value': { code: 0, stdout: 'yes\n' },
};
const text = (r: { lines: string[] }): string => r.lines.join('\n');

describe('gonogo service: the arguments', () => {
  it('takes an action and the few flags of the unit', () => {
    expect(parseArgs(['service', 'install', '--no-start', '--port', '7000', '--host', '0.0.0.0', '--home', '/h', '--pty-host'])).toEqual({ kind: 'service', action: 'install', options: { noStart: true, port: 7000, host: '0.0.0.0', home: '/h', ptyHost: true } });
    expect(parseArgs(['service', 'status'])).toEqual({ kind: 'service', action: 'status', options: {} });
    expect(parseArgs(['service', 'uninstall', '--manager', 'openrc'])).toEqual({ kind: 'service', action: 'uninstall', options: { manager: 'openrc' } });
    for (const action of ['start', 'stop', 'restart']) expect(parseArgs(['service', action])).toEqual({ kind: 'service', action, options: {} });
  });

  it('refuses what it does not know, and says what replaced --now', () => {
    for (const argv of [['service'], ['service', 'enable'], ['service', 'install', '--port'], ['service', 'install', '--port', 'x'], ['service', 'install', '--manager', 'runit'], ['service', 'install', '--bogus'], ['service', 'status', '--no-start'], ['service', 'uninstall', '--port', '1'], ['service', 'start', '--pty-host']]) {
      expect(parseArgs(argv).kind, argv.join(' ')).toBe('error');
    }
    expect(parseArgs(['service', 'install', '--now'])).toMatchObject({ kind: 'error', message: expect.stringMatching(/--no-start/) });
  });

  it('--no-pty-host opts out of the default; --pty-host is still taken; the last of the two wins; both are install-only', () => {
    expect(parseArgs(['service', 'install', '--no-pty-host'])).toEqual({ kind: 'service', action: 'install', options: { ptyHost: false } });
    expect(parseArgs(['service', 'install', '--pty-host'])).toEqual({ kind: 'service', action: 'install', options: { ptyHost: true } });
    expect(parseArgs(['service', 'install', '--pty-host', '--no-pty-host'])).toMatchObject({ options: { ptyHost: false } });
    expect(parseArgs(['service', 'start', '--no-pty-host'])).toMatchObject({ kind: 'error' });
  });

  it('prints the flags back as they were given, quoted when needed', () => {
    // --pty-host is the default (t188): only the opt-out is printed back
    expect(flagsText({ home: '/h/with space', port: 7000, ptyHost: true, noStart: true, user: 'ana' })).toBe("--home '/h/with space' --port 7000 --no-start --user ana");
    expect(flagsText({ ptyHost: false })).toBe('--no-pty-host');
    expect(flagsText({})).toBe('');
  });
});

describe('gonogo service: the network flags (--allow-host, --trusted-proxy, --public-url, --client-ip-header)', () => {
  const NET = ['service', 'install', '--host', '0.0.0.0', '--allow-host', '192.168.86.173,shitmini,shitmini.local', '--allow-host', 'dock.example.com:hooks', '--trusted-proxy', '10.0.0.2, ::1', '--public-url', 'https://gonogo.example.com', '--client-ip-header', 'CF-Connecting-IP'];

  it('takes a comma list as typed and a repeated flag, validated as the server validates them', () => {
    expect(parseArgs(NET)).toEqual({ kind: 'service', action: 'install', options: { host: '0.0.0.0', allowedHosts: ['192.168.86.173', 'shitmini', 'shitmini.local', 'dock.example.com:hooks'], trustedProxies: ['10.0.0.2', '::1'], publicUrl: 'https://gonogo.example.com', clientIpHeader: 'cf-connecting-ip' } });
  });

  it('refuses a bad host, proxy, address or header, and the flags on any action but install; nothing is written', () => {
    const msg = (argv: string[]): string => {
      const parsed = parseArgs(argv);
      return parsed.kind === 'error' ? parsed.message : parsed.kind;
    };
    expect(msg(['service', 'install', '--allow-host', 'a b'])).toMatch(/--allow-host: "a b" is not a host name/);
    expect(msg(['service', 'install', '--allow-host', 'ok.example.com,bad/host'])).toMatch(/not a host name/);
    expect(msg(['service', 'install', '--trusted-proxy', 'proxy.local'])).toMatch(/--trusted-proxy "proxy.local" is not an IP address/);
    expect(msg(['service', 'install', '--trusted-proxy', '10.0.0.0/8'])).toMatch(/--trusted-proxy "10.0.0.0\/8" is not an IP address/);
    expect(msg(['service', 'install', '--trusted-proxy', '8.8.8.8'])).toMatch(/--trusted-proxy "8.8.8.8" is a public address/);
    expect(msg(['service', 'install', '--public-url', 'gonogo.example.com'])).toMatch(/--public-url/);
    expect(msg(['service', 'install', '--public-url', 'https://x.example.com/path'])).toMatch(/address only/);
    expect(msg(['service', 'install', '--client-ip-header', 'x-real-ip'])).toMatch(/--client-ip-header is x-forwarded-for or cf-connecting-ip/);
    expect(msg(['service', 'install', '--allow-host'])).toMatch(/needs a value/);
    expect(msg(['service', 'status', '--allow-host', 'a.example.com'])).toMatch(/service status takes only/);
    expect(msg(['service', 'uninstall', '--public-url', 'https://a.example.com'])).toMatch(/service uninstall takes only/);
  });

  it('the server takes the same comma list on its own flag', () => {
    expect(parseArgs(['--allow-host', 'a.example.com, b.example.com', '--trusted-proxy', '10.0.0.2,10.0.0.3'])).toMatchObject({ kind: 'run', options: { allowedHosts: ['a.example.com', 'b.example.com'], trustedProxies: ['10.0.0.2', '10.0.0.3'] } });
  });

  it('are written as arguments of the program, one flag one value each, and printed in the sudo command', () => {
    const { host } = fake();
    const parsed = parseArgs(NET);
    if (parsed.kind !== 'service') throw new Error('not a service');
    const spec = resolveSpec(host, parsed.options);
    expect(spec.argv.slice(2)).toEqual(['--home', join(host.userHome, '.gonogo'), '--host', '0.0.0.0', '--pty-host', '--allow-host', '192.168.86.173', '--allow-host', 'shitmini', '--allow-host', 'shitmini.local', '--allow-host', 'dock.example.com:hooks', '--trusted-proxy', '10.0.0.2', '--trusted-proxy', '::1', '--public-url', 'https://gonogo.example.com', '--client-ip-header', 'cf-connecting-ip']);
    expect(flagsText(parsed.options)).toBe('--host 0.0.0.0 --allow-host 192.168.86.173 --allow-host shitmini --allow-host shitmini.local --allow-host dock.example.com:hooks --trusted-proxy 10.0.0.2 --trusted-proxy ::1 --public-url https://gonogo.example.com --client-ip-header cf-connecting-ip');
  });

  it('the generated systemd unit, launchd plist and OpenRC script each carry them; a value that would end a line is refused', () => {
    const { host } = fake();
    const options = { allowedHosts: ['shitmini.local', '192.168.86.173'], trustedProxies: ['10.0.0.2'], publicUrl: 'https://g.example.com', clientIpHeader: 'x-forwarded-for' };
    const spec = resolveSpec(host, options);
    expect(renderSystemd(spec)).toContain('--allow-host shitmini.local --allow-host 192.168.86.173 --trusted-proxy 10.0.0.2 --public-url https://g.example.com --client-ip-header x-forwarded-for\n');
    const plist = renderLaunchd(spec, '/log');
    for (const word of ['--allow-host', 'shitmini.local', '192.168.86.173', '--trusted-proxy', '10.0.0.2', '--public-url', 'https://g.example.com', '--client-ip-header', 'x-forwarded-for']) expect(plist).toContain(`<string>${word}</string>`);
    expect(renderOpenrc(spec, 'ana', 'users')).toContain('--allow-host shitmini.local --allow-host 192.168.86.173 --trusted-proxy 10.0.0.2 --public-url https://g.example.com --client-ip-header x-forwarded-for');
    expect(() => resolveSpec(host, { allowedHosts: ['a.example.com\n--host\n0.0.0.0'] })).toThrow(/control character/);
  });

  it('a reinstall replaces them: the file is written again from the flags given now', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 3 } });
    const unit = join(host.userHome, '.config/systemd/user/gonogo.service');
    serviceInstall(host, { allowedHosts: ['old.example.com'] });
    expect(readFileSync(unit, 'utf8')).toContain('--allow-host old.example.com');
    serviceInstall(host, { allowedHosts: ['new.example.com'] });
    const now = readFileSync(unit, 'utf8');
    expect(now).toContain('--allow-host new.example.com');
    expect(now).not.toContain('old.example.com');
  });
});

describe('gonogo service: the files', () => {
  const spec = { argv: ['/opt/node/bin/node', '/usr/local/bin/gonogo', '--home', '/home/ana/.gonogo', '--pty-host'], path: '/opt/node/bin:/usr/bin', home: '/home/ana/.gonogo', cwd: '/home/ana' };

  it('a systemd unit restarts on any exit, keeps the pty host alive, runs in the home, and pins node, the entry and PATH', () => {
    const unit = renderSystemd(spec);
    expect(unit).toContain('ExecStart=/opt/node/bin/node /usr/local/bin/gonogo --home /home/ana/.gonogo --pty-host\n');
    expect(unit).toContain('WorkingDirectory=/home/ana\n');
    expect(unit).toContain('Environment="PATH=/opt/node/bin:/usr/bin"');
    expect(unit).toContain('Environment=GONOGO_SERVICE=systemd');
    expect(unit).toMatch(/^Restart=always$/m);
    expect(unit).toMatch(/^KillMode=process$/m);
    expect(unit).toContain('WantedBy=default.target');
    expect(unit).not.toMatch(/^User=/m);
  });

  it('quotes a word for systemd: % and $ are doubled, a space or quote puts it in quotes', () => {
    expect(systemdWord('/a/b-c_1.js')).toBe('/a/b-c_1.js');
    expect(systemdWord('/a b/%h/$x')).toBe('"/a b/%%h/$$x"');
    expect(systemdWord('/a"b')).toBe('"/a\\"b"');
    expect(systemdWord('/p%h')).toBe('"/p%%h"');
  });

  it('a launchd plist keeps the process group, restarts, logs, runs in the home, and escapes XML', () => {
    const plist = renderLaunchd({ ...spec, argv: [...spec.argv, '--host', 'a&b<c>'] }, '/home/ana/Library/Logs/gonogo.log');
    expect(plist).toContain('<key>Label</key>\n  <string>com.ulm0.gonogo</string>');
    expect(plist).toContain('<key>WorkingDirectory</key>\n  <string>/home/ana</string>');
    expect(plist).toContain('<key>RunAtLoad</key>\n  <true/>');
    expect(plist).toContain('<key>KeepAlive</key>\n  <true/>');
    expect(plist).toContain('<key>AbandonProcessGroup</key>\n  <true/>');
    expect(plist).toContain('<string>a&amp;b&lt;c&gt;</string>');
    expect(plist).toContain('<string>/home/ana/Library/Logs/gonogo.log</string>');
    expect(xmlText(`"'`)).toBe('&quot;&apos;');
  });

  it('an OpenRC script runs as the user in their home under supervise-daemon, never as root', () => {
    const rc = renderOpenrc(spec, 'ana', 'users');
    expect(rc).toMatch(/^#!\/sbin\/openrc-run$/m);
    expect(rc).toContain("command='/opt/node/bin/node'");
    expect(rc).toContain("command_args='/usr/local/bin/gonogo --home /home/ana/.gonogo --pty-host'");
    expect(rc).toContain("command_user='ana:users'");
    expect(rc).toContain("directory='/home/ana'");
    expect(rc).toContain('supervisor="supervise-daemon"');
    expect(rc).toContain("export HOME='/home/ana'");
    expect(rc).toContain("export PATH=\"$PATH:\"'/opt/node/bin:/usr/bin'");
    expect(rc).toContain('export GONOGO_SERVICE=openrc');
  });
});

describe('gonogo service: what the unit runs', () => {
  it('defaults the home to ~/.gonogo as an absolute path, runs in the user home, and pins only the flags given', () => {
    const { host } = fake();
    const spec = resolveSpec(host, {});
    // the pty host is on by default (t188)
    expect(spec.argv).toEqual(['/opt/node/bin/node', '/usr/local/bin/gonogo', '--home', join(host.userHome, '.gonogo'), '--pty-host']);
    expect(resolveSpec(host, { ptyHost: false }).argv).toEqual(['/opt/node/bin/node', '/usr/local/bin/gonogo', '--home', join(host.userHome, '.gonogo')]);
    expect(spec.cwd).toBe(host.userHome);
    expect(resolveSpec(host, { home: 'rel/h', host: '0.0.0.0', port: 8080, ptyHost: true }).argv.slice(2)).toEqual(['--home', join(process.cwd(), 'rel/h'), '--host', '0.0.0.0', '--port', '8080', '--pty-host']);
  });

  it('captures PATH with the folder of node first and no repeats', () => {
    const { host } = fake({ env: { PATH: '/usr/bin:/opt/node/bin:/usr/bin' } });
    expect(resolveSpec(host, {}).path).toBe('/opt/node/bin:/usr/bin');
  });

  it('refuses a container, a dlx run, an entry it cannot place and a control character', () => {
    expect(() => resolveSpec(fake({ kind: 'docker' }).host, {})).toThrow(/container/);
    expect(() => resolveSpec(fake({ kind: 'dlx' }).host, {})).toThrow(/dlx/);
    expect(() => resolveSpec(fake({ entry: undefined }).host, {})).toThrow(/where the gonogo command is/);
    expect(() => resolveSpec(fake().host, { host: 'a\nExecStartPre=/bin/evil' })).toThrow(/control character/);
    expect(() => resolveSpec(fake({ env: { PATH: '/a\n/b' } }).host, {})).toThrow(/control character/);
  });

  it("pnpm's versioned folder is replaced by an update: it needs the pnpm shim, which is then the program", () => {
    const { host, root } = fake({ entry: '/home/ana/.local/share/pnpm/global/5/.pnpm/@ulm0+gonogo@0.12.0/node_modules/@ulm0/gonogo/bin/gonogo.js', kind: 'pnpm' });
    expect(() => resolveSpec(host, {})).toThrow(/pnpm shim/);
    const shim = join(root, 'pnpm-home', 'gonogo');
    mkdirSync(join(root, 'pnpm-home'));
    writeFileSync(shim, '#!/bin/sh\n');
    expect(resolveSpec({ ...host, env: { ...host.env, PNPM_HOME: join(root, 'pnpm-home') } }, {}).argv[0]).toBe(shim);
  });
});

describe('gonogo service: choosing the manager', () => {
  it('launchd on macOS; systemd when the user manager answers; OpenRC when only openrc-run exists; else none', () => {
    expect(detectManager(fake({ platform: 'darwin' }).host)).toBe('launchd');
    expect(detectManager(fake({}, SYSTEMD_OK).host)).toBe('systemd');
    const rc = fake();
    writeFileSync(rc.host.openrcRun, '#!/bin/sh\n');
    expect(detectManager(rc.host)).toBe('openrc');
    expect(detectManager(fake().host)).toBeNull();
    expect(detectManager(fake({ platform: 'win32' }).host)).toBeNull();
  });

  it('root has no user manager: systemd is the one that runs the machine', () => {
    const f = fake({ uid: 0, user: 'root' });
    expect(detectManager(f.host)).toBeNull();
    mkdirSync(f.host.systemdRunDir);
    expect(detectManager(f.host)).toBe('systemd');
  });

  it('says so, and writes nothing, when there is none', () => {
    const { host, calls } = fake();
    const r = serviceInstall(host, {});
    expect(r.code).toBe(1);
    expect(text(r)).toMatch(/no service manager found/);
    expect(calls.every(([f]) => f === 'systemctl')).toBe(true);
  });
});

describe('gonogo service install, uninstall, start, stop, restart, status: systemd', () => {
  const unitPath = (host: ServiceHost): string => join(host.userHome, '.config/systemd/user/gonogo.service');

  it('install writes the unit, reloads, enables and starts it, with no reboot', () => {
    const { host, calls } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 3 } });
    const r = serviceInstall(host, { port: 7777, ptyHost: true });
    expect(r.code).toBe(0);
    expect(readFileSync(unitPath(host), 'utf8')).toContain('--port 7777 --pty-host');
    expect(statSync(unitPath(host)).mode & 0o777).toBe(0o644);
    expect(cmds(calls)).toEqual(['systemctl --user show-environment', 'systemctl --user daemon-reload', 'systemctl --user is-active gonogo.service', 'systemctl --user enable gonogo.service', 'systemctl --user restart gonogo.service', 'loginctl show-user ana --property=Linger --value']);
    expect(text(r)).toContain('enabled and started.');
    expect(text(r)).toContain('lingering is on');
    expect(text(r)).not.toContain('tip:');
  });

  it('install --no-start only writes the file and says how to start it', () => {
    const { host, calls } = fake({}, SYSTEMD_UP);
    const r = serviceInstall(host, { noStart: true });
    expect(text(r)).toContain('systemctl --user daemon-reload && systemctl --user enable --now gonogo.service');
    expect(cmds(calls)).toEqual(['systemctl --user show-environment']);
    expect(existsSync(unitPath(host))).toBe(true);
  });

  it('a second install rewrites the unit and restarts the running service', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 0, stdout: 'active\n' } });
    serviceInstall(host, {});
    const again = serviceInstall(host, { port: 7001 });
    expect(again.lines[0]).toMatch(/^replaced /);
    expect(text(again)).toContain('restarted.');
    expect(readFileSync(unitPath(host), 'utf8')).toContain('--port 7001');
  });

  it('refuses to start beside a gonogo that holds the port, but keeps the file for service start', () => {
    const { host, calls, busy } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 3 } });
    busy.add(7777);
    const r = serviceInstall(host, {});
    expect(r.code).toBe(1);
    expect(text(r)).toContain('already listening on port 7777');
    expect(text(r)).toContain('stop the running gonogo first (Ctrl+C), then run gonogo service start');
    expect(existsSync(unitPath(host))).toBe(true);
    expect(cmds(calls).some((c) => c.includes('restart') || c.includes('enable'))).toBe(false);
    // and service start refuses the same way
    expect(serviceControl(host, 'start', {}).code).toBe(1);
  });

  it('a running service holding its own port is not a foreground gonogo', () => {
    const { host, busy } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 0 } });
    busy.add(7777);
    expect(serviceInstall(host, {}).code).toBe(0);
  });

  it('a failing command is reported with its first error line', () => {
    const bad = fake({}, { ...SYSTEMD_UP, 'systemctl --user restart gonogo.service': { code: 5, stderr: 'Failed to connect to bus\nmore' } });
    const r = serviceInstall(bad.host, {});
    expect(r.code).toBe(1);
    expect(r.lines.at(-1)).toBe('systemctl --user restart gonogo.service failed (exit 5): Failed to connect to bus');
  });

  it('where polkit refuses lingering it says: This needs root: run sudo gonogo service install with the flags', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'loginctl show-user ana --property=Linger --value': { code: 0, stdout: 'no\n' }, 'loginctl enable-linger ana': { code: 1, stderr: 'Interactive authentication required.' } });
    const r = serviceInstall(host, { port: 7000, ptyHost: true });
    expect(r.code).toBe(0);
    expect(text(r)).toContain('This needs root: run `sudo gonogo service install --port 7000`');
    expect(text(r)).toContain('never as root');
    const ok = fake({}, { ...SYSTEMD_UP, 'loginctl show-user ana --property=Linger --value': { code: 0, stdout: 'no\n' }, 'loginctl enable-linger ana': { code: 0 } });
    expect(text(serviceInstall(ok.host, {}))).toContain('lingering turned on');
  });

  it('as root through sudo it turns lingering on for SUDO_USER and runs the install as that user with their HOME and PATH', () => {
    const { host, calls } = fake({ uid: 0, user: 'root', group: 'root' }, { 'id -u ana': { code: 0, stdout: '1000\n' }, 'loginctl enable-linger ana': { code: 0 }, 'runuser -u ana -- sh -lc printf %s "$PATH"': { code: 0, stdout: '/home/ana/.local/bin:/usr/bin' }, 'runuser -u ana -- env HOME=/home/ana USER=ana LOGNAME=ana PATH=/home/ana/.local/bin:/usr/bin XDG_RUNTIME_DIR=/run/user/1000 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus /opt/node/bin/node /usr/local/bin/gonogo service install --port 7000': { code: 0, stdout: 'enabled and started.\n' } });
    mkdirSync(host.systemdRunDir);
    host.env.SUDO_USER = 'ana';
    const r = serviceInstall(host, { port: 7000 });
    expect(r.code).toBe(0);
    expect(text(r)).toContain('lingering turned on for ana');
    expect(text(r)).toContain('enabled and started.');
    expect(cmds(calls).some((c) => c.startsWith('runuser -u ana -- env HOME=/home/ana'))).toBe(true);
    expect(existsSync(join(host.userHome, '.config'))).toBe(false);
  });

  it('as root with nobody to run as it refuses', () => {
    const { host } = fake({ uid: 0, user: 'root' });
    mkdirSync(host.systemdRunDir);
    expect(() => serviceInstall(host, {})).toThrow(/--user/);
  });

  it('runs with --pty-host by default and --no-pty-host leaves it out; over an install without it, it says the agents restart once', () => {
    const f = fake({}, SYSTEMD_UP);
    const first = serviceInstall(f.host, { ptyHost: false });
    expect(readFileSync(unitPath(f.host), 'utf8')).not.toContain('--pty-host');
    expect(text(first)).not.toContain('restart once');
    expect(text(first)).not.toContain('tip:');
    // the next install, with the default, moves the agents to a pty host: once
    const moved = serviceInstall(f.host, {});
    expect(readFileSync(unitPath(f.host), 'utf8')).toContain('--pty-host');
    expect(text(moved)).toContain('the agents restart once: the running install had no pty host');
    // what it exposes is said too, with the way back (RSO)
    expect(text(moved)).toContain('any agent outside a Clean Room can type into the other agents through it');
    expect(text(moved)).toContain('gonogo service install --no-pty-host turns it off');
    // and after that, nothing to say
    expect(text(serviceInstall(f.host, {}))).not.toContain('restart once');
  });

  it('install over a running pty-host install hands the agents over: the marker names the running supervisor, the restart reads it, the new gonogo answers', () => {
    const run = (healthy: boolean, reads: boolean) => {
      const f = fake({}, SYSTEMD_UP);
      serviceInstall(f.host, {}); // the running install, with its pty host
      const home = join(f.host.userHome, '.gonogo');
      let seen: unknown = null;
      const base = f.host.run;
      // the running supervisor: pid 777, which reads the marker when the restart's SIGTERM reaches it
      Object.assign(f.host, {
        lockHolder: () => 777,
        healthy: () => healthy,
        sleep: () => undefined,
        run: (file: string, args: string[]) => {
          if (file === 'systemctl' && args.includes('restart')) {
            seen = JSON.parse(readFileSync(join(home, HANDOVER_FILE), 'utf8'));
            if (reads) takeHandover(home, 777);
          }
          return base(file, args);
        },
      });
      f.host.env.HOME = f.host.userHome;
      return { r: serviceInstall(f.host, {}), seen, home };
    };
    const ok = run(true, true);
    expect(ok.seen).toMatchObject({ pid: 777 });
    expect(text(ok.r)).toContain('the running agents were handed over to the new gonogo and kept running');
    expect(existsSync(join(ok.home, HANDOVER_FILE))).toBe(false);
    // the new gonogo never answers: the agents wait in their pty host, and the output says what to do
    expect(text(run(false, true).r)).toContain('did not answer on 127.0.0.1:7777 within 60 s');
    // nobody read the marker: it is removed, and the output says the agents went as on any restart
    const unread = run(true, false);
    expect(text(unread.r)).toContain('did not take the handover');
    expect(existsSync(join(unread.home, HANDOVER_FILE))).toBe(false);
  });

  it('no handover over an install without a pty host (the agents restart once), with --no-pty-host, or when nothing runs', () => {
    for (const [first, second, holder] of [[{ ptyHost: false }, {}, 777], [{}, { ptyHost: false }, 777], [{}, {}, null]] as const) {
      const f = fake({}, SYSTEMD_UP);
      serviceInstall(f.host, first);
      Object.assign(f.host, { lockHolder: () => holder, healthy: () => true });
      const r = serviceInstall(f.host, second);
      expect(text(r)).not.toContain('handed over');
      expect(existsSync(join(f.host.userHome, '.gonogo', HANDOVER_FILE))).toBe(false);
    }
  });

  it('start, stop and restart are thin wrappers; not installed says so', () => {
    const f = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 3 }, 'systemctl --user start gonogo.service': { code: 0 }, 'systemctl --user stop gonogo.service': { code: 0 }, 'systemctl --user restart gonogo.service': { code: 0 } });
    expect(serviceControl(f.host, 'start', {}).code).toBe(4);
    serviceInstall(f.host, { noStart: true });
    f.calls.length = 0;
    expect(serviceControl(f.host, 'start', {}).lines).toEqual(['started (systemd).']);
    expect(serviceControl(f.host, 'stop', {}).lines).toEqual(['stopped (systemd).']);
    expect(serviceControl(f.host, 'restart', {}).lines).toEqual(['restarted (systemd).']);
    expect(cmds(f.calls).filter((c) => /start|stop|restart/.test(c) && c.includes('gonogo.service')).slice(-3)).toEqual(['systemctl --user start gonogo.service', 'systemctl --user stop gonogo.service', 'systemctl --user restart gonogo.service']);
  });

  it('uninstall stops it, removes the file and reloads; a second one says there is nothing', () => {
    const { host, calls } = fake({}, SYSTEMD_UP);
    serviceInstall(host, {});
    calls.length = 0;
    expect(serviceUninstall(host, {}).lines[0]).toBe(`stopped and removed ${unitPath(host)}`);
    expect(existsSync(unitPath(host))).toBe(false);
    expect(cmds(calls)).toEqual(['systemctl --user show-environment', 'systemctl --user disable --now gonogo.service', 'systemctl --user daemon-reload']);
    expect(serviceUninstall(host, {}).lines[0]).toMatch(/nothing to remove/);
  });

  it('status: 4 not installed, 3 installed but not active, 0 active', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 3, stdout: 'inactive\n' }, 'systemctl --user is-enabled gonogo.service': { code: 0, stdout: 'enabled\n' } });
    expect(serviceStatus(host, {}).code).toBe(4);
    serviceInstall(host, { noStart: true });
    const idle = serviceStatus(host, {});
    expect(idle.code).toBe(3);
    expect(idle.lines).toContain('enabled: enabled');
    expect(idle.lines.at(-1)).toBe('active: no (inactive)');
    const up = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 0, stdout: 'active\n' } });
    serviceInstall(up.host, {});
    expect(serviceStatus(up.host, {}).code).toBe(0);
  });
});

describe('gonogo service: a start refused because of the settings (t191)', () => {
  it('status prints why, and says the service is held; a good start removes the file', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 0, stdout: 'active\n' } });
    serviceInstall(host, {});
    const home = join(host.userHome, '.gonogo');
    expect(serviceStatus(host, {}).lines.join('\n')).not.toContain('refused to start');
    recordRefusal(home, 'gonogo.example.com is a public page address: give its https address with --public-url\u0007 https://gonogo.example.com', { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } } as never);
    const text = serviceStatus(host, {}).lines.join('\n');
    expect(text).toContain('refused to start: gonogo.example.com is a public page address: give its https address with --public-url  https://gonogo.example.com');
    expect(text).toMatch(/since: \d{4}-\d\d-\d\dT/);
    expect(text).toContain('the service is held, not restarting: fix the flags, then run gonogo service install again.');
    expect(statSync(join(home, 'start-refused.json')).mode & 0o777).toBe(0o600);
  });
  it('a file that is not ours says nothing', () => {
    const { host } = fake({}, { ...SYSTEMD_UP, 'systemctl --user is-active gonogo.service': { code: 0, stdout: 'active\n' } });
    serviceInstall(host, {});
    mkdirSync(join(host.userHome, '.gonogo'), { recursive: true });
    writeFileSync(join(host.userHome, '.gonogo', 'start-refused.json'), '{"reason": 1}');
    expect(serviceStatus(host, {}).lines.join('\n')).not.toContain('refused to start');
  });
});

describe('gonogo service: launchd', () => {
  const launchd = (answers: Record<string, Partial<Ran>> = {}): Fake => {
    const f = fake({ platform: 'darwin' }, answers);
    f.host.run = (file, args) => {
      f.calls.push([file, args]);
      const a = answers[`${file} ${args.join(' ')}`];
      return { code: a === undefined && file === 'launchctl' && args[0] === 'print' ? 1 : 0, stdout: '', stderr: '', ...a };
    };
    return f;
  };

  it('install writes the plist and the log folder, then boots out, bootstraps and kickstarts it', () => {
    const f = launchd();
    const path = join(f.host.userHome, 'Library/LaunchAgents/com.ulm0.gonogo.plist');
    const r = serviceInstall(f.host, {});
    expect(readFileSync(path, 'utf8')).toContain(join(f.host.userHome, 'Library/Logs/gonogo.log'));
    expect(cmds(f.calls).filter((c) => !c.includes(' print '))).toEqual(['launchctl bootout gui/1000/com.ulm0.gonogo', `launchctl bootstrap gui/1000 ${path}`, 'launchctl kickstart gui/1000/com.ulm0.gonogo']);
    expect(text(r)).toContain('loaded and started');
  });

  it('--no-start only writes it; launchd never needs root', () => {
    const f = launchd();
    expect(text(serviceInstall(f.host, { noStart: true }))).toMatch(/launchctl bootstrap gui\/1000 /);
    expect(f.calls.some(([, a]) => a[0] === 'bootstrap')).toBe(false);
    const root = launchd();
    root.host.uid = 0;
    expect(text(serviceInstall(root.host, {}))).toMatch(/needs no root/);
  });

  it('status reads the state from launchctl print; uninstall boots out and removes the file; stop boots out', () => {
    const f = launchd({ 'launchctl print gui/1000/com.ulm0.gonogo': { code: 0, stdout: '\tstate = running\n' } });
    serviceInstall(f.host, {});
    expect(serviceStatus(f.host, {})).toMatchObject({ code: 0 });
    // this fake never unloads (print always says running): the stop waited the whole time and says so
    expect(serviceControl(f.host, 'stop', {}).lines.at(-1)).toMatch(/launchd has not unloaded the job after 105 s \(loaded\)/);
    // this fake says "running" to every print: the uninstall waited, said so, and removed the file
    expect(serviceUninstall(f.host, {}).lines.some((l) => /^stopped and removed /.test(l))).toBe(true);
    expect(serviceStatus(f.host, {}).code).toBe(4);
  });
});

describe('gonogo service: launchd, "Bootstrap failed: 5: Input/output error"', () => {
  const LABEL = 'gui/1000/com.ulm0.gonogo';
  /** A machine where launchctl print says "loaded" for `loadedPolls` calls after the bootout (it unloads asynchronously), then "not found". */
  function slow(opts: { loadedPolls: number; bootstrap?: Array<Partial<Ran>>; disabled?: boolean; state?: string }): Fake & { slept: number[] } {
    const f = fake({ platform: 'darwin' });
    const slept: number[] = [];
    let polls = 0;
    let booted = false;
    const bootstraps = [...(opts.bootstrap ?? [])];
    f.host.sleep = (ms) => void slept.push(ms);
    f.host.run = (file, args) => {
      f.calls.push([file, args]);
      if (file !== 'launchctl') return { code: 1, stdout: '', stderr: '' };
      if (args[0] === 'bootout') {
        booted = true;
        polls = 0;
        return { code: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'print') {
        if (!booted) return { code: 1, stdout: '', stderr: '' };
        polls += 1;
        return polls <= opts.loadedPolls ? { code: 0, stdout: `\tstate = ${opts.state ?? 'running'}\n`, stderr: '' } : { code: 113, stdout: '', stderr: 'Could not find service' };
      }
      if (args[0] === 'print-disabled') return { code: 0, stdout: opts.disabled === true ? `disabled services = {\n\t"com.ulm0.gonogo" => disabled\n}\n` : 'disabled services = {\n}\n', stderr: '' };
      if (args[0] === 'bootstrap') return { code: 0, stdout: '', stderr: '', ...(bootstraps.shift() ?? {}) };
      return { code: 0, stdout: '', stderr: '' };
    };
    return Object.assign(f, { slept });
  }
  /** The launchctl verbs from the bootout on (an install looks at the state first). */
  const names = (f: Fake): string[] => {
    const all = f.calls.filter(([file]) => file === 'launchctl').map(([, a]) => a[0] ?? '');
    return all.slice(all.indexOf('bootout'));
  };

  it('waits until launchd has finished unloading before it bootstraps, on install, restart and start', () => {
    for (const run of [(f: Fake) => serviceInstall(f.host, {}), (f: Fake) => serviceControl(f.host, 'restart', {}), (f: Fake) => serviceControl(f.host, 'start', {})]) {
      const f = slow({ loadedPolls: 3 });
      if (run.toString().includes('serviceControl')) serviceInstall(f.host, { noStart: true });
      f.calls.length = 0;
      const r = run(f);
      expect(r.code).toBe(0);
      expect(names(f)).toEqual(['bootout', 'print', 'print', 'print', 'print', 'bootstrap', 'kickstart']);
      expect(f.slept).toEqual([200, 200, 200]);
    }
  });

  it('a job that is still loaded, and not stopping, after the whole wait (ExitTimeOut and a margin) is restarted in place, not bootstrapped', () => {
    const f = slow({ loadedPolls: 10_000 });
    const r = serviceInstall(f.host, {});
    expect(r.code).toBe(0);
    // 105 s of 200 ms polls; the wait is said once, after 10 s
    expect(names(f).filter((n) => n === 'print')).toHaveLength(525);
    expect(f.slept).toHaveLength(525);
    expect(r.lines.filter((l) => l.startsWith('waiting for the running gonogo to stop'))).toHaveLength(1);
    expect(f.calls.filter(([, a]) => a[0] === 'bootstrap')).toEqual([]);
    expect(f.calls.at(-1)).toEqual(['launchctl', ['kickstart', '-k', LABEL]]);
    expect(text(r)).toContain('restarting it in place');
    const again = slow({ loadedPolls: 10_000 });
    serviceInstall(again.host, { noStart: true });
    expect(serviceControl(again.host, 'restart', {}).code).toBe(0);
    expect(again.calls.at(-1)).toEqual(['launchctl', ['kickstart', '-k', LABEL]]);
  });

  it('a job that launchd is still stopping (SIGTERMed: gonogo stopping its agents) is never kickstarted: exit 37 is EALREADY; it says to run again', () => {
    const f = slow({ loadedPolls: 10_000, state: 'SIGTERMed' });
    const r = serviceInstall(f.host, {});
    expect(r.code).toBe(1);
    expect(f.calls.some(([, a]) => a[0] === 'kickstart')).toBe(false);
    expect(f.calls.some(([, a]) => a[0] === 'bootstrap')).toBe(false);
    expect(text(r)).toContain('launchd is still stopping the running gonogo after 105 s');
    // stopping for a while (a real Mac: about 20 s with real agents), then gone: loaded and started, no error
    const later = slow({ loadedPolls: 100, state: 'SIGTERMed' });
    const ok = serviceInstall(later.host, {});
    expect(ok.code).toBe(0);
    expect(names(later)).toEqual([...['bootout'], ...Array(101).fill('print'), 'bootstrap', 'kickstart']);
  });

  it('stop waits for the unload; a start right after a stop that has not finished waits for it and loads the job, never kickstarts the stopping one', () => {
    const f = slow({ loadedPolls: 20, state: 'SIGTERMed' });
    serviceInstall(f.host, { noStart: true });
    f.calls.length = 0;
    expect(serviceControl(f.host, 'stop', {})).toEqual({ code: 0, lines: ['stopped (launchd).'] });
    expect(names(f).filter((n) => n === 'print')).toHaveLength(21);
    // a start that finds the job still stopping (CI on a real Mac: the start came while the stop was finishing)
    const g = slow({ loadedPolls: 20, state: 'SIGTERMed' });
    serviceInstall(g.host, { noStart: true });
    g.host.run('launchctl', ['bootout', LABEL]); // a stop that returned before the job was gone
    g.calls.length = 0;
    const r = serviceControl(g.host, 'start', {});
    expect(r.code).toBe(0);
    const verbs = g.calls.filter(([file]) => file === 'launchctl').map(([, a]) => a[0]);
    expect(verbs.indexOf('kickstart')).toBeGreaterThan(verbs.indexOf('bootstrap'));
    expect(verbs).toContain('bootout');
    expect(verbs.indexOf('bootstrap')).toBeGreaterThan(verbs.indexOf('bootout'));
  });

  it('uninstall waits for the unload too, so that an install right after does not meet a job that is still stopping', () => {
    const f = slow({ loadedPolls: 30, state: 'SIGTERMed' });
    serviceInstall(f.host, { noStart: true });
    f.calls.length = 0;
    const r = serviceUninstall(f.host, {});
    expect(r.code).toBe(0);
    expect(names(f).filter((n) => n === 'print')).toHaveLength(31);
  });

  it('exit 5 from a disabled label: it is enabled once and bootstrapped again, and the output says so', () => {
    const f = slow({ loadedPolls: 0, bootstrap: [{ code: 5, stderr: 'Bootstrap failed: 5: Input/output error' }], disabled: true });
    const r = serviceInstall(f.host, {});
    expect(r.code).toBe(0);
    expect(names(f)).toEqual(['bootout', 'print', 'bootstrap', 'print-disabled', 'enable', 'bootstrap', 'kickstart']);
    expect(f.calls.find(([, a]) => a[0] === 'enable')?.[1]).toEqual(['enable', LABEL]);
    expect(text(r)).toContain('had com.ulm0.gonogo disabled');
  });

  it('exit 5 for any other reason fails once and says what to check, with the port and the log of this install', () => {
    const f = slow({ loadedPolls: 0, bootstrap: [{ code: 5, stderr: 'Bootstrap failed: 5: Input/output error' }, { code: 5, stderr: 'Bootstrap failed: 5: Input/output error' }] });
    const r = serviceInstall(f.host, { port: 7777 });
    expect(r.code).toBe(1);
    expect(f.calls.filter(([, a]) => a[0] === 'bootstrap')).toHaveLength(1);
    const out = text(r);
    expect(out).toMatch(/launchctl bootstrap gui\/1000 .* failed \(exit 5\): Bootstrap failed: 5: Input\/output error/);
    expect(out).toContain('plutil -lint ');
    expect(out).toContain('launchctl print-disabled gui/1000');
    expect(out).toContain('lsof -iTCP:7777 -sTCP:LISTEN');
    expect(out).toContain('Library/Logs/gonogo.log');
    // a restart of the installed file says the same
    const g = slow({ loadedPolls: 0, bootstrap: [{ code: 5 }, { code: 5 }] });
    serviceInstall(g.host, { port: 7778, noStart: true });
    const again = serviceControl(g.host, 'restart', {});
    expect(again.code).toBe(1);
    expect(text(again)).toContain('lsof -iTCP:7778 -sTCP:LISTEN');
  });

  it('a bootstrap that fails for another reason prints only the failure, as before', () => {
    const f = slow({ loadedPolls: 0, bootstrap: [{ code: 1, stderr: 'nope' }] });
    const r = serviceInstall(f.host, {});
    expect(r.code).toBe(1);
    expect(text(r)).not.toContain('plutil');
  });
});

describe('gonogo service: launchd, after a Homebrew upgrade and a gonogo outside launchd', () => {
  const LABEL = 'gui/1000/com.ulm0.gonogo';
  const plist = (f: Fake): string => join(f.host.userHome, 'Library/LaunchAgents/com.ulm0.gonogo.plist');

  it('writes the stable Homebrew names, not the versioned Cellar folders a brew upgrade removes', () => {
    const present = new Set(['/opt/homebrew/bin/node', '/opt/homebrew/bin/gonogo', '/opt/homebrew/opt/node@22/bin/node']);
    const base = { platform: 'darwin' as const, exists: (p: string) => present.has(p) };
    const a = fake({ ...base, node: '/opt/homebrew/Cellar/node/26.13.1_4/bin/node', entry: '/opt/homebrew/Cellar/gonogo/0.22.0/bin/gonogo' });
    const spec = resolveSpec(a.host, {});
    expect(spec.argv.slice(0, 2)).toEqual(['/opt/homebrew/bin/node', '/opt/homebrew/bin/gonogo']);
    expect(spec.path.split(':')[0]).toBe('/opt/homebrew/bin');
    const keg = fake({ ...base, node: '/opt/homebrew/Cellar/node@22/22.1.0/bin/node' });
    expect(resolveSpec(keg.host, {}).argv[0]).toBe('/opt/homebrew/opt/node@22/bin/node');
    // no stable name there, or not a Cellar path: unchanged
    const none = fake({ platform: 'darwin', exists: () => false, node: '/opt/homebrew/Cellar/node/26.13.1_4/bin/node' });
    expect(resolveSpec(none.host, {}).argv[0]).toBe('/opt/homebrew/Cellar/node/26.13.1_4/bin/node');
    expect(stableBrewPath('/usr/local/bin/node', () => true)).toBe('/usr/local/bin/node');
    expect(stableBrewPath('/usr/local/Cellar/node/22.1.0/bin/node', (p) => p === '/usr/local/bin/node')).toBe('/usr/local/bin/node');
  });

  /** A loaded job (print answers with the given state) on a machine where launchctl otherwise says yes. */
  function loaded(state: 'running' | 'waiting' | null, extra: Partial<ServiceHost> = {}): Fake {
    const f = fake({ platform: 'darwin', ...extra });
    f.host.run = (file, args) => {
      f.calls.push([file, args]);
      if (file === 'launchctl' && args[0] === 'print') return state === null ? { code: 113, stdout: '', stderr: '' } : { code: 0, stdout: `\tstate = ${state}\n`, stderr: '' };
      return { code: 0, stdout: '', stderr: '' };
    };
    return f;
  }
  const verbs = (f: Fake): string[] => f.calls.filter(([file]) => file === 'launchctl').map(([, a]) => a[0] ?? '');

  it('start on a job that is already running says so and loads nothing; loaded but not running it is kickstarted, never bootstrapped', () => {
    const running = loaded('running');
    serviceInstall(running.host, { noStart: true });
    running.calls.length = 0;
    expect(serviceControl(running.host, 'start', {})).toEqual({ code: 0, lines: ['already running (launchd).'] });
    expect(verbs(running).filter((v) => v !== 'print')).toEqual([]);
    const idle = loaded('waiting');
    serviceInstall(idle.host, { noStart: true });
    idle.calls.length = 0;
    expect(serviceControl(idle.host, 'start', {}).lines).toEqual(['started (launchd).']);
    expect(verbs(idle).filter((v) => v !== 'print')).toEqual(['kickstart']);
    expect(idle.calls.at(-1)).toEqual(['launchctl', ['kickstart', LABEL]]);
  });

  it('a gonogo outside launchd that holds the lock: install, start and restart load nothing, say who holds it, and leave the plist as written', () => {
    const f = loaded(null, { lockHolder: () => 92400 });
    const r = serviceInstall(f.host, { home: join(f.root, 'gh') });
    expect(r.code).toBe(1);
    expect(text(r)).toContain(`another gonogo (pid 92400) holds ${join(f.root, 'gh', 'run', 'supervisor.lock')}, outside launchd: stop it (kill 92400)`);
    expect(verbs(f)).not.toContain('bootstrap');
    expect(existsSync(plist(f))).toBe(true);
    for (const action of ['start', 'restart'] as const) {
      f.calls.length = 0;
      const c = serviceControl(f.host, action, {});
      expect(c.code, action).toBe(1);
      expect(text(c)).toContain('pid 92400');
      expect(text(c)).toContain(join(f.root, 'gh', 'run', 'supervisor.lock'));
      expect(verbs(f)).not.toContain('bootstrap');
    }
    expect(existsSync(plist(f))).toBe(true);
  });

  it('a failed bootstrap never removes the plist; status says when a gonogo outside launchd is why the service does not run', () => {
    const f = loaded(null);
    f.host.run = (file, args) => {
      f.calls.push([file, args]);
      if (file === 'launchctl' && args[0] === 'print') return { code: 113, stdout: '', stderr: '' };
      if (file === 'launchctl' && args[0] === 'bootstrap') return { code: 5, stdout: '', stderr: 'Bootstrap failed: 5: Input/output error' };
      return { code: 0, stdout: '', stderr: '' };
    };
    expect(serviceInstall(f.host, {}).code).toBe(1);
    expect(existsSync(plist(f))).toBe(true);
    expect(serviceControl(f.host, 'restart', {}).code).toBe(1);
    expect(existsSync(plist(f))).toBe(true);
    f.host.lockHolder = () => 4242;
    const status = serviceStatus(f.host, {});
    expect(status.code).toBe(3);
    expect(text(status)).toContain('a gonogo outside launchd (pid 4242) holds the lock of this home');
    expect(text(status)).toContain('every few seconds');
  });
});

describe('gonogo service: OpenRC', () => {
  const withOpenrc = (over: Partial<ServiceHost> = {}, answers: Record<string, Partial<Ran>> = {}): Fake => {
    const f = fake(over, answers);
    writeFileSync(f.host.openrcRun, '#!/bin/sh\n');
    return f;
  };

  it('as an ordinary user the first line is the sudo line with the flags; the script is staged and nothing else runs', () => {
    const { host, calls } = withOpenrc();
    const r = serviceInstall(host, { ptyHost: true, port: 7788 });
    const staged = join(host.userHome, '.gonogo/service/gonogo.initd');
    expect(r.code).toBe(1);
    expect(r.lines[0]).toBe('This needs root: run `sudo gonogo service install --port 7788`');
    expect(readFileSync(staged, 'utf8')).toContain("command_user='ana:ana'");
    expect(statSync(join(host.userHome, '.gonogo/service')).mode & 0o777).toBe(0o700);
    expect(text(r)).toContain(`sudo install -m 0755 ${staged} ${host.initDir}/gonogo`);
    expect(text(r)).toContain('sudo rc-service gonogo restart');
    expect(calls.some(([f]) => f === 'sudo' || f === 'rc-update' || f === 'rc-service')).toBe(false);
    expect(existsSync(join(host.initDir, 'gonogo'))).toBe(false);
  });

  it('as root through sudo it writes /etc/init.d for SUDO_USER (never root), adds and starts it', () => {
    const { host, calls } = withOpenrc({ uid: 0, user: 'root', group: 'root' }, { 'rc-update add gonogo default': { code: 0 }, 'rc-service gonogo restart': { code: 0 } });
    host.env.SUDO_USER = 'ana';
    const r = serviceInstall(host, { home: '/home/ana/.gonogo' });
    const file = readFileSync(join(host.initDir, 'gonogo'), 'utf8');
    expect(file).toContain("command_user='ana:ana'");
    expect(file).not.toContain("command_user='root");
    expect(statSync(join(host.initDir, 'gonogo')).mode & 0o777).toBe(0o755);
    expect(text(r)).toContain('added to the default runlevel and started.');
    expect(cmds(calls)).toContain('rc-service gonogo restart');
  });

  it('the group is the user\'s primary group from id -gn, not a group named like the user', () => {
    const { host } = withOpenrc({ uid: 0, user: 'root', group: 'root' }, { 'id -gn ana': { code: 0, stdout: 'users\n' } });
    host.env.SUDO_USER = 'ana';
    serviceInstall(host, { noStart: true });
    expect(readFileSync(join(host.initDir, 'gonogo'), 'utf8')).toContain("command_user='ana:users'");
  });

  it('--no-start as root only writes the script', () => {
    const { host, calls } = withOpenrc({ uid: 0, user: 'root', group: 'root' });
    host.env.SUDO_USER = 'ana';
    const r = serviceInstall(host, { noStart: true });
    expect(text(r)).toContain('not started (--no-start)');
    expect(calls.some(([f]) => f === 'rc-update')).toBe(false);
  });

  it('as root with nobody to run as it refuses; a path with a space or a quote is refused', () => {
    const root = withOpenrc({ uid: 0, user: 'root', group: 'root' });
    expect(() => serviceInstall(root.host, {})).toThrow(/--user/);
    expect(() => serviceInstall(withOpenrc({ uid: 0, user: 'root', group: 'root' }).host, { user: 'root' })).toThrow(/--user/);
    expect(() => serviceInstall(withOpenrc({ uid: 0, user: 'root', group: 'root' }).host, { user: 'a b' })).toThrow(/not a user name/);
  });

  it('as root through doas it writes /etc/init.d for DOAS_USER, as it does for SUDO_USER', () => {
    const { host } = withOpenrc({ uid: 0, user: 'root', group: 'root' });
    host.env.DOAS_USER = 'ana';
    serviceInstall(host, { noStart: true });
    expect(readFileSync(join(host.initDir, 'gonogo'), 'utf8')).toContain("command_user='ana:ana'");
    // SUDO_USER wins when both are set; an empty one does not count
    const both = withOpenrc({ uid: 0, user: 'root', group: 'root' });
    Object.assign(both.host.env, { SUDO_USER: '', DOAS_USER: 'bea' });
    serviceInstall(both.host, { noStart: true });
    expect(readFileSync(join(both.host.initDir, 'gonogo'), 'utf8')).toContain("command_user='bea:bea'");
  });

  it('as root for another user it appends that user\'s folders holding claude or gonogo to the service\'s PATH, last, and never asks root to run with the user\'s PATH', () => {
    const home = '/home/ana';
    const has = new Set([`${home}/.npm-global/bin/claude`, `${home}/.npm-global/bin/gonogo`, `${home}/.local/bin/claude`]);
    const { host, calls } = withOpenrc({ uid: 0, user: 'root', group: 'root', exists: (p) => has.has(p) || existsSync(p) });
    host.env.DOAS_USER = 'ana';
    host.env.PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
    const r = serviceInstall(host, { noStart: true });
    const file = readFileSync(join(host.initDir, 'gonogo'), 'utf8');
    const recorded = /export PATH="\$PATH:"'([^']*)'/.exec(file)?.[1] ?? '';
    expect(recorded.split(':').slice(-2)).toEqual([`${home}/.npm-global/bin`, `${home}/.local/bin`]);
    // the system folders come first: the recorded PATH never starts with a folder of a home
    expect(recorded.startsWith('/home/')).toBe(false);
    expect(recorded.indexOf('/usr/bin')).toBeLessThan(recorded.indexOf(home));
    expect(text(r)).toContain(`added ${home}/.npm-global/bin, ${home}/.local/bin to the service's PATH, after the system folders`);
    // nothing tells root to run with the user's PATH, and root's own PATH is what the install ran with
    expect(text(r)).not.toContain('env PATH=');
    expect(calls.some(([f]) => f === 'env')).toBe(false);
    expect(host.env.PATH).toBe('/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin');
    // already on the PATH, or nothing there: nothing added
    const ok = withOpenrc({ uid: 0, user: 'root', group: 'root', exists: (p) => has.has(p) || existsSync(p) });
    ok.host.env.DOAS_USER = 'ana';
    ok.host.env.PATH = `/usr/bin:/bin:${home}/.npm-global/bin:${home}/.local/bin`;
    expect(text(serviceInstall(ok.host, { noStart: true }))).not.toContain('added');
    const none = withOpenrc({ uid: 0, user: 'root', group: 'root' });
    none.host.env.SUDO_USER = 'ana';
    expect(text(serviceInstall(none.host, { noStart: true }))).not.toContain('added');
  });

  it('where /usr/bin/doas exists, This needs root names doas too; without it the line is sudo only', () => {
    const doas = withOpenrc({ exists: (p) => p === '/usr/bin/doas' || existsSync(p) });
    expect(serviceInstall(doas.host, { port: 7788 }).lines[0]).toBe('This needs root: run `sudo gonogo service install --port 7788` (or with doas: `doas gonogo service install --port 7788`)');
    const none = withOpenrc({ exists: (p) => p !== '/usr/bin/doas' && existsSync(p) });
    expect(serviceInstall(none.host, { port: 7788 }).lines[0]).toBe('This needs root: run `sudo gonogo service install --port 7788`');
  });

  it('uninstall and start without root say This needs root first; as root they run', () => {
    const user = withOpenrc();
    expect(serviceUninstall(user.host, {}).lines[0]).toBe('This needs root: run `sudo gonogo service uninstall`');
    const { host, calls } = withOpenrc({ uid: 0, user: 'root', group: 'root' }, { 'rc-service gonogo status': { code: 0, stdout: ' * status: started\n' }, 'rc-service gonogo start': { code: 0 }, 'rc-update add gonogo default': { code: 0 }, 'rc-service gonogo restart': { code: 0 } });
    host.env.SUDO_USER = 'ana';
    serviceInstall(host, {});
    expect(serviceStatus(host, {})).toMatchObject({ code: 0, lines: expect.arrayContaining(['active: yes (started)']) });
    expect(serviceControl(host, 'start', {}).code).toBe(0);
    expect(serviceUninstall(host, {}).lines[0]).toMatch(/^stopped and removed /);
    expect(cmds(calls)).toContain('rc-update del gonogo default');
    expect(existsSync(join(host.initDir, 'gonogo'))).toBe(false);
    const staged = withOpenrc();
    mkdirSync(staged.host.initDir, { recursive: true });
    writeFileSync(join(staged.host.initDir, 'gonogo'), '');
    expect(serviceControl(staged.host, 'restart', { port: undefined }).lines[0]).toBe('This needs root: run `sudo gonogo service restart`');
  });
});

describe('gonogo service: a space in a path', () => {
  const sp = { argv: ['/opt/my node/bin/node', '/usr/local/bin/gonogo', '--home', "/srv/my agents/it's", '--pty-host'], path: '/opt/my node/bin:/usr/bin', home: "/srv/my agents/it's", cwd: '/home/my user' };

  it('systemd quotes each word of ExecStart and the working folder', () => {
    const unit = renderSystemd(sp);
    expect(unit).toContain('ExecStart="/opt/my node/bin/node" /usr/local/bin/gonogo --home "/srv/my agents/it\'s" --pty-host\n');
    expect(unit).toContain('WorkingDirectory="/home/my user"\n');
  });

  it('launchd holds each argument in its own <string>, spaces and all', () => {
    const plist = renderLaunchd(sp, '/home/my user/Library/Logs/gonogo.log');
    expect(plist).toContain("<string>/opt/my node/bin/node</string>");
    expect(plist).toContain("<string>/srv/my agents/it&apos;s</string>");
    expect(plist).toContain('<key>WorkingDirectory</key>\n  <string>/home/my user</string>');
  });

  it('OpenRC: what openrc-run does with the values (an eval of them, unquoted) gives back the same words', () => {
    const rc = renderOpenrc(sp, 'ana', 'ana');
    const assignments = rc.split('\n').filter((l) => /^(command|command_args|directory)=/.test(l)).join('\n');
    // the same expansion as supervise-daemon.sh: eval printf '%s\n' $command -- $command_args $directory
    const out = spawnSync('sh', ['-c', assignments + "\neval printf '%s\\\\n' $command -- $command_args -- $directory"], { encoding: 'utf8' });
    expect(out.status).toBe(0);
    expect(out.stdout.split('\n').slice(0, -1)).toEqual(['/opt/my node/bin/node', '--', '/usr/local/bin/gonogo', '--home', "/srv/my agents/it's", '--pty-host', '--', '/home/my user']);
  });

  it('the child of a root install gets the flags as an array: a space in --home arrives whole', () => {
    expect(flagsArgv({ home: '/srv/my agents', port: 7000, user: 'ana' })).toEqual(['--home', '/srv/my agents', '--port', '7000', '--user', 'ana']);
    const { host, calls } = fake({ uid: 0, user: 'root', group: 'root' }, { 'id -u ana': { code: 0, stdout: '1000\n' }, 'loginctl enable-linger ana': { code: 0 } });
    mkdirSync(host.systemdRunDir);
    host.env.SUDO_USER = 'ana';
    serviceInstall(host, { home: '/srv/my agents', ptyHost: true });
    const child = calls.find(([f, a]) => f === 'runuser' && a.includes('service'));
    const args = child?.[1] ?? [];
    expect(args.slice(args.indexOf('service'))).toEqual(['service', 'install', '--home', '/srv/my agents']);
    // the opt-out reaches the child
    const off = fake({ uid: 0, user: 'root', group: 'root' }, { 'id -u ana': { code: 0, stdout: '1000\n' }, 'loginctl enable-linger ana': { code: 0 } });
    mkdirSync(off.host.systemdRunDir);
    off.host.env.SUDO_USER = 'ana';
    serviceInstall(off.host, { ptyHost: false });
    const offArgs = off.calls.find(([f, a]) => f === 'runuser' && a.includes('service'))?.[1] ?? [];
    expect(offArgs.slice(offArgs.indexOf('service'))).toEqual(['service', 'install', '--no-pty-host']);
  });

  it('install writes a unit that holds a spaced --home as one word', () => {
    const { host } = fake({}, SYSTEMD_UP);
    serviceInstall(host, { home: '/srv/my agents', noStart: true });
    expect(readFileSync(join(host.userHome, '.config/systemd/user/gonogo.service'), 'utf8')).toContain('--home "/srv/my agents"');
  });
});

describe('gonogo service: an explicit --manager', () => {
  it('writes the file for a manager this machine does not run, but starting needs it', () => {
    const { host, calls } = fake({ platform: 'linux' });
    const r = serviceInstall(host, { manager: 'launchd', noStart: true });
    expect(r.code).toBe(0);
    expect(existsSync(join(host.userHome, 'Library/LaunchAgents/com.ulm0.gonogo.plist'))).toBe(true);
    expect(serviceInstall(host, { manager: 'launchd' }).code).toBe(1);
    expect(calls.some(([f]) => f === 'launchctl')).toBe(false);
  });
});
