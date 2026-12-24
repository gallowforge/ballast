// Mutation testing: StrykerJS changes the money engine, the calculations and the statement reader
// one small piece at a time and runs the unit tests against every change. A change the tests do
// not notice is a hole in them. The scope and the threshold are in stryker.config.json, and the
// result and the survivors that remain are explained in docs/mutation-testing.md.
//
//   npm run mutation
//   npm run mutation -- --concurrency 2     any Stryker option goes after the two dashes
//
// Stryker is not a dev dependency: it is used once a week, not on every push. It is installed
// here at a pinned version next to the project's own Vitest, without touching package.json or
// the lockfile. "npm ci" removes it again.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const STRYKER = '10.2.0';
const PACKAGES = ['@stryker-mutator/core', '@stryker-mutator/vitest-runner'];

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

const run = spawnSync(
  process.execPath,
  ['node_modules/@stryker-mutator/core/bin/stryker.js', 'run', ...process.argv.slice(2)],
  { stdio: 'inherit' },
);
process.exit(run.status ?? 1);
