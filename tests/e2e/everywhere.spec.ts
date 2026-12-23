import { expect, test } from '@playwright/test';
import { demo, dialog, open, openAdd } from './helpers';

/**
 * Ballast for someone who is not in an English-speaking country: their number notation, their
 * week, a statement in their bank's language and layout, and names in a right-to-left script.
 */

// A made-up statement in the shape German banks export: semicolons, 02.11.2026, 1.234,56.
const GERMAN = [
  'Buchungstag;Valuta;Verwendungszweck;Währung;Betrag;Saldo',
  '01.11.2026;01.11.2026;Gehalt;EUR;2.500,00;3.733,56',
  '02.11.2026;02.11.2026;Kartenzahlung Bäckerei Sonne;EUR;-4,50;3.729,06',
  '05.11.2026;05.11.2026;Miete November;EUR;-1.150,00;2.579,06',
].join('\r\n');

test.describe('with a browser set to German', () => {
  test.use({ locale: 'de-DE' });

  test('amounts are written 1.234,56 and the week starts on Monday', async ({ page }) => {
    await demo(page);
    await expect(page.locator('main')).toContainText('+3.100,00');
    await open(page, 'insights/');
    const days = page.locator('section', { hasText: 'Day by day' }).locator('.grid-cols-7').first();
    await expect(days).toHaveText('MTWTFSS');
  });

  test('a typed 1.234,50 is one thousand two hundred and thirty-four and a half', async ({
    page,
  }) => {
    await demo(page);
    await openAdd(page);
    await dialog(page).getByLabel('Amount', { exact: true }).fill('1.234,50');
    await dialog(page).getByLabel('Where').fill('Miete');
    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('1.234,50 USD');
  });

  test('a statement in German, with semicolons and decimal commas, reconciles', async ({
    page,
  }) => {
    await open(page, 'import/');
    await page.locator('input[type=file]').setInputFiles({
      name: 'umsaetze.csv',
      mimeType: 'text/csv',
      // Saved the way older exports are: one byte a letter, not UTF-8.
      buffer: Buffer.from(GERMAN, 'latin1'),
    });
    await expect(page.getByRole('heading', { name: 'Check the columns' })).toBeVisible();
    await page.getByLabel('Import into').selectOption({ label: 'A new account…' });
    await page.getByRole('button', { name: /Review 3 transactions/ }).click();
    await expect(page.getByText("All 2 rows match the statement's running balance")).toBeVisible();
    await expect(page.locator('main')).toContainText('Bäckerei Sonne');
    await page.getByRole('button', { name: /Import 3 transactions/ }).click();
    await expect(page.getByRole('heading', { name: '3 transactions imported' })).toBeVisible();
    await expect(page.getByText('Balances match.')).toBeVisible();
  });
});

test('a payee in Arabic keeps its direction, and can be found again', async ({ page }) => {
  await demo(page);
  await openAdd(page);
  await dialog(page).getByLabel('Amount', { exact: true }).fill('٤٫٥');
  const payee = dialog(page).getByLabel('Where');
  await payee.fill('مطعم البحر');
  await expect(payee).toHaveAttribute('dir', 'auto');
  expect(await payee.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('4.50 USD');
  await open(page, 'activity/');
  await page.getByLabel('Search transactions').fill('البحر');
  const row = page.getByRole('button', { name: /مطعم البحر/ }).first();
  await expect(row).toBeVisible();
  // The name reads right to left inside a row that stays laid out left to right.
  const name = row.locator('[dir=auto]').first();
  expect(await name.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  expect(await name.evaluate((el) => getComputedStyle(el).textAlign)).toBe('left');
});

test.describe('the launcher hint names the key the keyboard has', () => {
  const hint = '[data-palette-key]';

  test('Ctrl K away from Apple keyboards', async ({ page }) => {
    await open(page, 'home/');
    await expect(page.locator(hint)).toHaveText('Ctrl K');
  });

  test('⌘K on a Mac', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }),
    );
    await open(page, 'home/');
    await expect(page.locator(hint)).toHaveText('⌘K');
  });
});
