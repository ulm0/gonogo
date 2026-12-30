#!/usr/bin/env node
/**
 * The pi extensions gonogo ships (docs/features/pi-extras.md). They are devDependencies, and the files pi loads are copied into the package, so an
 * agent downloads nothing.
 *
 * - `node scripts/pi-packages.mjs` (part of `pnpm build:server`): copies the files into dist/pi-packages, with manifest.json (name to version).
 *   A missing file fails the build.
 * - `node scripts/pi-packages.mjs update` (each release, CONTRIBUTING.md): moves each package to its newest release, or to the head of its branch,
 *   and prints what changed in the files gonogo ships.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** `files`: the files and folders that are shipped, by name, so that nothing else of a package ships by itself. `branch: true`: a package without
 * releases, whose package.json line names a branch (`github:owner/repo#main`): the lock file holds the commit, and an update moves it to the head. */
export const PI_PACKAGES = {
  'cc-safety-net': { files: ['dist/pi/index.js', 'dist/chunks', 'LICENSE'], repo: 'https://github.com/kenryu42/cc-safety-net' },
  // no releases: it follows main. `src` whole: its files import each other, and all of it is the provider
  '@earendil-works/pi-claude-code': { files: ['src', 'LICENSE'], repo: 'https://github.com/earendil-works/pi-claude-code', branch: true },
  // the todo list and /context only: the rest of pi-code runs commands and starts agents that gonogo's rules do not see
  'pi-code': { files: ['extensions/todo.ts', 'extensions/context-usage.ts', 'extensions/internal/string-enum.ts', 'LICENSE'], repo: 'https://github.com/ilovepixelart/pi-code' },
};

/** Copies the shipped files of every package into `out`, which is emptied first. Throws when one is missing. */
export function copyPiPackages(out) {
  rmSync(out, { recursive: true, force: true });
  const manifest = {};
  for (const [name, { files, branch }] of Object.entries(PI_PACKAGES)) {
    const from = join(ROOT, 'node_modules', name);
    for (const file of files) {
      if (!existsSync(join(from, file))) throw new Error(`${name} has no ${file}: its layout changed, or \`pnpm install\` was not run`);
      mkdirSync(dirname(join(out, name, file)), { recursive: true });
      cpSync(join(from, file), join(out, name, file), { recursive: true });
    }
    const { version } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
    // a branch keeps its version from commit to commit
    manifest[name] = branch === true ? `${version}+${locked(name).slice(0, 7)}` : version;
  }
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

const run = (cmd, args, options = {}) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options });

/** What the lock file resolved a package to: for one that follows a branch, the only place that names the commit. */
const locked = (name) => new RegExp(`^      '?${name}'?:\\n        specifier: .*\\n        version: (?:https:[^(\\n]*/)?([^(\\n]*)`, 'm').exec(readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8'))?.[1] ?? 'none';

function update() {
  const work = mkdtempSync(join(tmpdir(), 'gonogo-pi-packages-'));
  const before = Object.fromEntries(Object.keys(PI_PACKAGES).map((name) => [name, locked(name)]));
  const settings = () => readFileSync(join(ROOT, 'pnpm-workspace.yaml'), 'utf8');
  const settingsBefore = settings();
  copyPiPackages(join(work, 'before'));
  const failed = [];
  for (const [name, { branch }] of Object.entries(PI_PACKAGES)) {
    // `pnpm add` leaves a branch at the commit the lock file has; only `pnpm update` asks for its head
    let args = ['update', name];
    if (branch !== true) {
      const newest = run('pnpm', ['view', name, 'version']);
      if (newest.status !== 0 || !/^\d+\.\d+\.\d+$/.test(newest.stdout.trim())) {
        failed.push(`${name}: the registry did not name a newest release`);
        continue;
      }
      args = ['add', '--save-dev', '--save-exact', `${name}@${newest.stdout.trim()}`];
    }
    // one that fails does not keep the others old
    if (run('pnpm', args, { stdio: 'inherit' }).status !== 0) failed.push(`${name}: pnpm ${args.join(' ')} failed`);
  }
  copyPiPackages(join(work, 'after'));
  console.log('\nThe pi extensions gonogo ships:');
  for (const [name, { repo }] of Object.entries(PI_PACKAGES)) {
    const now = locked(name);
    console.log(now === before[name] ? `  ${name}: ${now}, no change` : `  ${name}: ${before[name]} -> ${now}  (${repo})`);
  }
  const stat = run('git', ['diff', '--no-index', '--stat', 'before', 'after'], { cwd: work }).stdout;
  if (stat === '') rmSync(work, { recursive: true });
  else console.log(`\n${stat}\nRead it before you commit: git -C ${work} diff --no-index before after`);
  if (settings() !== settingsBefore) console.log('\npnpm-workspace.yaml changed (pnpm lists a release less than a day old there): commit it too, or every `pnpm install --frozen-lockfile` fails.');
  for (const line of failed) console.error(`\nNOT UPDATED  ${line}`);
  if (failed.length > 0) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  if (process.argv[2] === 'update') update();
  else for (const [name, version] of Object.entries(copyPiPackages(join(ROOT, 'dist', 'pi-packages')))) console.log(`pi-packages: ${name} ${version}`);
}
