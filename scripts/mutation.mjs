// Mutation testing: StrykerJS changes the money engine, the calculations and the statement reader
// one small piece at a time and runs the unit tests against every change. A change the tests do
// not notice is a hole in them. The scope and the threshold are in stryker.config.json, and the
// result and the survivors that remain are explained in docs/mutation-testing.md.
//
//   npm run mutation
//   npm run mutation -- --concurrency 2                    any Stryker option goes after the dashes
//   npm run mutation -- --mutate src/lib/money/fx.ts       one file, not held to the threshold
//
// Stryker is not a dev dependency: it is used once a week, not on every push. It is installed
// here at a pinned version next to the project's own Vitest, without touching package.json or
// the lockfile. "npm ci" removes it again.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const STRYKER = '10.2.0';
const PACKAGES = ['@stryker-mutator/core', '@stryker-mutator/vitest-runner'];
const NARROWED = 'node_modules/.cache/stryker.narrowed.config.json';

if (!existsSync('node_modules/vitest')) {
  console.error('No node_modules. Run "npm ci" first.');
  process.exit(1);
}

function installed(name) {
  try {
    return JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;
  } catch {
    return undefined;
  }
}

if (PACKAGES.some((name) => installed(name) !== STRYKER)) {
  console.log(`Installing StrykerJS ${STRYKER} (not saved to package.json)`);
  const install = spawnSync(
    'npm',
    ['install', '--no-save', '--no-audit', '--no-fund', ...PACKAGES.map((p) => `${p}@${STRYKER}`)],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (install.status !== 0) process.exit(install.status ?? 1);
}

// The "break" threshold is for the whole scope. A run narrowed to some files is for looking at
// them, so it gets the same settings without it: one file's own score may be under the line.
const args = process.argv.slice(2);
const narrowed = args.some((a) => a === '-m' || a === '--mutate' || a.startsWith('--mutate='));
const settings = [];
if (narrowed) {
  const config = JSON.parse(readFileSync('stryker.config.json', 'utf8'));
  delete config.$schema;
  config.thresholds = { ...config.thresholds, break: null };
  mkdirSync('node_modules/.cache', { recursive: true });
  writeFileSync(NARROWED, JSON.stringify(config, null, 2));
  settings.push(NARROWED);
}

const run = spawnSync(
  process.execPath,
  ['node_modules/@stryker-mutator/core/bin/stryker.js', 'run', ...settings, ...args],
  { stdio: 'inherit' },
);
process.exit(run.status ?? 1);
