// Makes every picture the README shows, and the share image, from the built app itself.
//
//   npm run build && npm run shots
//
// Each picture is a straight capture of a real screen holding the made-up demo data: no frame,
// no tilt, no text added. The clock is fixed, so the figures are the same on every run. Corners
// are rounded and a one-pixel hairline in GitHub's own border colour is drawn in; everything
// outside it is transparent, so a picture sits on GitHub's page in either theme.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const OUT = resolve(HERE, '..');
const PORT = Number(process.env.SHOTS_PORT ?? 4390);
const BASE = `http://127.0.0.1:${PORT}/`;
// The day the demo is looked at. Alex's books are built backwards from it.
const NOW = new Date(process.env.SHOTS_DATE ?? '2026-11-18T10:30:00');
const HAIRLINE = { dark: '#30363d', light: '#d0d7de' };

// The heights are chosen so the bottom edge falls in white space on each screen, not through a
// line of text or a chart.
const DESKTOP = { width: 1120, height: 724, scale: 2, radius: 10 };
const SHORT = { ...DESKTOP, height: 700 };
const PHONE = { width: 390, height: 844, scale: 3, radius: 28, mobile: true };

/** Each picture: its name, the screen size, and how to bring the screen to the state shown. */
const SHOTS = [
  { name: 'home', size: DESKTOP, go: (page) => open(page, 'home/') },
  { name: 'runway', size: DESKTOP, go: (page) => open(page, 'runway/') },
  {
    name: 'import',
    size: DESKTOP,
    async go(page) {
      await open(page, 'import/');
      await page.getByRole('button', { name: 'Try a sample PDF' }).click();
      await page.getByRole('heading', { name: 'Check the columns' }).waitFor();
      await page.getByLabel('Import into').selectOption({ label: 'A new account…' });
      await page.getByRole('button', { name: /^Review \d+ transactions/ }).click();
      await page.getByText("rows match the statement's running balance").waitFor();
      // Scrolled so the review card sits under the top bar and its first rows show.
      await page.getByRole('heading', { name: 'Review before importing' }).evaluate((h) => {
        scrollTo(0, h.getBoundingClientRect().top + scrollY - 136);
      });
    },
  },
  { name: 'insights', size: SHORT, go: (page) => open(page, 'insights/') },
  { name: 'phone', size: PHONE, go: (page) => open(page, 'plan/') },
];

if (!existsSync(join(ROOT, 'dist/index.html'))) {
  console.error('No build in dist/. Run "npm run build" first.');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

async function open(page, path) {
  await page.goto(BASE + path);
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
  await page.evaluate(() => document.fonts.ready);
}

/** Rounds the corners of a capture and draws the hairline, leaving the outside transparent. */
async function finish(png, { width, height, scale, radius }, theme) {
  const w = width * scale;
  const h = height * scale;
  const r = radius * scale;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}"/></svg>`,
  );
  // One CSS pixel wide, drawn wholly inside the edge.
  const line = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="${scale / 2}" y="${scale / 2}" width="${w - scale}" height="${h - scale}" rx="${r - scale / 2}" ry="${r - scale / 2}" fill="none" stroke="${HAIRLINE[theme]}" stroke-width="${scale}"/></svg>`,
  );
  return sharp(png)
    .ensureAlpha()
    .composite([
      { input: line, blend: 'over' },
      { input: mask, blend: 'dest-in' },
    ])
    .png()
    .toBuffer();
}

const server = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), 'dist', String(PORT)], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'inherit'],
});
const problems = [];
let browser;
let homeCapture;
try {
  await new Promise((ready, fail) => {
    server.stdout.once('data', ready);
    server.once('exit', (code) => fail(new Error(`The server for dist/ ended with code ${code}`)));
  });
  browser = await chromium.launch();
  for (const theme of ['dark', 'light']) {
    for (const shot of SHOTS) {
      const { size } = shot;
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        deviceScaleFactor: size.scale,
        colorScheme: theme,
        locale: 'en-US',
        reducedMotion: 'reduce',
        isMobile: !!size.mobile,
        hasTouch: !!size.mobile,
        serviceWorkers: 'block',
      });
      await context.clock.setFixedTime(NOW);
      const page = await context.newPage();
      page.on('console', (m) => m.type() === 'error' && problems.push(`${shot.name}: ${m.text()}`));
      page.on('pageerror', (e) => problems.push(`${shot.name}: ${e}`));
      await open(page, 'home/?demo=1');
      await shot.go(page);
      // Nothing focused and no pointer over anything, so no ring or hover state is caught.
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      const png = await finish(await page.screenshot({ type: 'png' }), size, theme);
      const file = join(OUT, `${shot.name}-${theme}.webp`);
      await sharp(png).webp({ lossless: true, effort: 6 }).toFile(file);
      if (shot.name === 'home' && theme === 'light') homeCapture = png;
      console.log(`${shot.name}-${theme}.webp`);
      await context.close();
    }
  }

  // The share image: the name and the promise in the product's own typeface on its own paper,
  // beside the same straight capture of Home, which runs off the right and bottom edges.
  const font = (file) =>
    `data:font/woff2;base64,${readFileSync(join(ROOT, 'node_modules/@fontsource-variable/newsreader/files', file)).toString('base64')}`;
  const capture = homeCapture.toString('base64');
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: Newsreader; src: url("${font('newsreader-latin-opsz-normal.woff2')}"); font-weight: 200 800; }
    @font-face { font-family: Newsreader; font-style: italic; src: url("${font('newsreader-latin-opsz-italic.woff2')}"); font-weight: 200 800; }
    html, body { margin: 0; }
    body { position: relative; width: 1280px; height: 640px; overflow: hidden; background: #f2ecdf;
      color: #1d3a2e; font-family: Newsreader, serif; }
    .words { position: absolute; left: 72px; top: 0; width: 420px; height: 640px; display: flex;
      flex-direction: column; justify-content: center; }
    h1 { margin: 0; font-size: 120px; line-height: 1; font-weight: 500; letter-spacing: -0.02em; }
    p { margin: 26px 0 0; font-size: 40px; line-height: 1.2; font-style: italic; color: #3f5a4e; }
    img { position: absolute; left: 548px; top: 84px; width: 1000px; display: block; }
  </style>
  <div class="words"><h1>Ballast</h1><p>Turns your savings into a monthly salary that lasts.</p></div>
  <img src="data:image/png;base64,${capture}" alt="">`);
  await page.evaluate(() =>
    document.fonts.load('italic 40px Newsreader').then(() => document.fonts.ready),
  );
  if (!(await page.evaluate(() => document.fonts.check('500 120px Newsreader'))))
    problems.push('social: the Newsreader face did not load');
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(OUT, 'social.png'), type: 'png' });
  copyFileSync(join(OUT, 'social.png'), join(ROOT, 'public/og.png'));
  console.log('social.png (and public/og.png)');
} finally {
  await browser?.close();
  server.kill();
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
