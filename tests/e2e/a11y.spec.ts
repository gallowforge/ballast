import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demo, hydrated } from './helpers';

/** Every WCAG 2.1 A and AA rule axe knows, and any failure of any weight fails the test. */
async function audit(page: Page) {
  // The page is audited once it has settled: text caught half way through its entry fade reads
  // as low contrast, which it is not.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    results.violations,
    results.violations
      .map(
        (v) =>
          `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
      )
      .join('\n'),
  ).toEqual([]);
  // A run that checked nothing proves nothing.
  expect(results.passes.length).toBeGreaterThan(10);
}

const APP = ['home/', 'activity/', 'plan/', 'runway/', 'insights/', 'import/', 'settings/'];
const SITE = ['', 'about/', 'privacy/'];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const path of SITE)
      test(`/${path} passes every WCAG 2.1 A and AA check`, async ({ page }) => {
        await page.goto(path);
        await hydrated(page);
        await audit(page);
      });
    for (const path of APP)
      test(`/${path} with data passes every WCAG 2.1 A and AA check`, async ({ page }) => {
        await demo(page, path);
        await audit(page);
      });
    test('the first-run screen and the add sheet pass every WCAG 2.1 A and AA check', async ({
      page,
    }) => {
      await page.goto('home/');
      await hydrated(page);
      await audit(page);
      // Before setup there is no add button on screen; the shortcut still opens the sheet.
      await expect(async () => {
        await page.keyboard.press('n');
        await expect(page.getByRole('dialog', { name: 'Add a transaction' })).toBeVisible({
          timeout: 500,
        });
      }).toPass();
      await audit(page);
    });
  });
}
