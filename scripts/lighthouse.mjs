// Runs Lighthouse CI against the built site with the same two configurations the CI workflow
// uses (desktop, then a simulated phone), and prints every page's four scores.
//
//   npm run build && node scripts/lighthouse.mjs
//
// It needs a Chrome or Chromium: CHROME_PATH if set, else the Chromium that Playwright installed
// (npx playwright install chromium), else whichever Chrome Lighthouse finds on the machine.
// Lighthouse CI itself is fetched by npx at a pinned version.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LHCI = '@lhci/cli@0.18.0';
const CONFIGS = [
  ['desktop', 'lighthouserc.json'],
  ['phone', 'lighthouserc.mobile.json'],
];

if (!existsSync('dist/index.html')) {
  console.error('No build in dist/. Run "npm run build" first.');
  process.exit(1);
}

async function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try {
    const { chromium } = await import('playwright');
    const path = chromium.executablePath();
    if (existsSync(path)) return path;
  } catch {
    // Playwright is a dev dependency; without it CHROME_PATH has to say where Chrome is.
  }
  return undefined;
}

const chrome = await chromePath();
const env = chrome ? { ...process.env, CHROME_PATH: chrome } : process.env;

// A runner's Chrome cannot use its sandbox; on anyone's own machine it stays on.
const flags = `--headless=new${process.env.CI ? ' --no-sandbox' : ''}`;

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
let failed = false;

for (const [name, config] of CONFIGS) {
  const out = `.lighthouseci/${name}`;
  console.log(`\nLighthouse, ${name} (${config})`);
  const run = spawnSync(
    'npx',
    [
      '--yes',
      LHCI,
      'autorun',
      `--config=${config}`,
      `--collect.settings.chromeFlags=${flags}`,
      '--upload.target=filesystem',
      `--upload.outputDir=${out}`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'], env },
  );
  if (run.status !== 0) {
    failed = true;
    process.stdout.write(run.stdout ?? '');
    if (run.error) console.error(String(run.error));
  }
  if (!existsSync(out)) continue;
  // One line a page: the median of its runs, as whole scores out of 100.
  const byUrl = new Map();
  for (const file of readdirSync(out).filter((f) => f.endsWith('.report.json'))) {
    const report = JSON.parse(readFileSync(join(out, file), 'utf8'));
    const scores = byUrl.get(report.finalDisplayedUrl) ?? [];
    scores.push(report.categories);
    byUrl.set(report.finalDisplayedUrl, scores);
  }
  console.log('  perf  a11y  best  seo   page');
  for (const [url, runs] of [...byUrl].sort()) {
    const score = (id) => String(Math.round(median(runs.map((c) => c[id].score)) * 100)).padEnd(6);
    console.log(
      `  ${score('performance')}${score('accessibility')}${score('best-practices')}${score('seo')}${new URL(url).pathname}`,
    );
  }
}

process.exit(failed ? 1 : 0);
