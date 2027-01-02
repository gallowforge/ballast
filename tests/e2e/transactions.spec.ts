import { expect, test } from '@playwright/test';
import { demo, nav, open, openAdd } from './helpers';

test('one line of text becomes a categorised transaction', async ({ page }) => {
  await demo(page, 'activity/');
  await openAdd(page);
  const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
  await sheet.getByLabel('Type it in one line').fill('3.75 blue door bakery');
  await expect(sheet.getByText(/Spent 3\.75 USD at Blue Door Bakery/)).toBeVisible();
  await sheet.getByLabel('Type it in one line').press('Enter');
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Added 3.75 USD');
  await expect(page.getByRole('button', { name: /Blue Door Bakery.*3\.75/ })).toBeVisible();
});

test('a transaction can be edited, deleted and brought back', async ({ page }) => {
  await demo(page, 'activity/');
  await openAdd(page);
  const add = page.getByRole('dialog', { name: 'Add a transaction' });
  await add.getByLabel('Amount', { exact: true }).fill('12.5');
  await add.getByLabel('Where').fill('Bookworm');
  await add.locator('label', { hasText: 'Education' }).click();
  await add.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByRole('button', { name: /Bookworm.*12\.50/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit transaction' });
  await edit.getByLabel('Amount', { exact: true }).fill('14');
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /Bookworm.*14\.00/ })).toBeVisible();

  await page.getByRole('button', { name: /Bookworm.*14\.00/ }).click();
  await page
    .getByRole('dialog', { name: 'Edit transaction' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByRole('button', { name: /Bookworm/ })).toHaveCount(0);
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByRole('button', { name: /Bookworm.*14\.00/ })).toBeVisible();
});

test('Undo takes back the change its message names, or says why not', async ({ page }) => {
  await demo(page, 'activity/');
  for (const [name, amount] of [
    ['Apple cart', '11.11'],
    ['Bookworm', '12.50'],
  ]) {
    await openAdd(page);
    const add = page.getByRole('dialog', { name: 'Add a transaction' });
    await add.getByLabel('Amount', { exact: true }).fill(amount!);
    await add.getByLabel('Where').fill(name!);
    await add.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(add).toBeHidden();
  }
  for (const name of [/Apple cart/, /Bookworm/]) {
    await page.getByRole('button', { name }).click();
    const edit = page.getByRole('dialog', { name: 'Edit transaction' });
    await edit.getByRole('button', { name: 'Delete' }).click();
    await expect(edit).toBeHidden();
  }
  const said = page.locator('.toast');
  await said
    .filter({ hasText: 'Deleted Apple cart' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(page.getByRole('status')).toContainText('Not undone');
  await expect(page.getByRole('button', { name: /Apple cart|Bookworm/ })).toHaveCount(0);

  // The quick launcher keeps the steps after the messages have gone, newest first.
  for (const name of [/Bookworm/, /Apple cart/]) {
    await page.locator('[data-palette]:visible').first().click();
    await page.getByRole('option', { name: 'Undo: Delete transaction' }).click();
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
});

test('the add sheet waits until the data has been read', async ({ page }) => {
  await demo(page);
  // A stand-in for a slow database: it answers once the page is told to let it.
  await page.addInitScript(() => {
    const real = IDBFactory.prototype.open;
    const allowed = new Promise<void>((go) => Object.assign(window, { letItAnswer: go }));
    IDBFactory.prototype.open = function (...args) {
      const asked = {} as { result: IDBDatabase; onsuccess: () => void };
      void allowed.then(() => {
        const req = real.apply(this, args);
        req.onsuccess = () => {
          asked.result = req.result;
          asked.onsuccess();
        };
      });
      return asked as unknown as IDBOpenDBRequest;
    };
  });
  await open(page, 'activity/?add=1');
  const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
  await page.waitForTimeout(600);
  await page.keyboard.press('n');
  await page.waitForTimeout(200);
  await expect(sheet).toBeHidden();
  await page.evaluate(() => (window as unknown as { letItAnswer: () => void }).letItAnswer());
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Account', { exact: true })).toHaveValue(/./);
});

test('the N key opens the add sheet, and Escape closes it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'No keyboard on a phone');
  await demo(page);
  // The shortcut is wired a moment after the page hydrates, so a key pressed too early is retried.
  await expect(async () => {
    await page.keyboard.press('n');
    await expect(page.getByRole('dialog', { name: 'Add a transaction' })).toBeVisible({
      timeout: 500,
    });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('money can be moved between accounts', async ({ page }) => {
  await demo(page, 'activity/');
  await openAdd(page);
  const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
  await sheet.getByRole('radio', { name: 'Transfer' }).click();
  await sheet.getByLabel('Amount moved').fill('50');
  await sheet.getByLabel('From account').selectOption({ label: 'Current account (USD)' });
  await sheet.getByLabel('To account').selectOption({ label: 'Savings (USD)' });
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Transfers' }).click();
  await expect(page.getByText('Current account to Savings')).toBeVisible();
});

test('search finds transactions across all months', async ({ page }) => {
  await demo(page, 'activity/');
  await page.getByLabel('Search transactions').fill('kestrel');
  await expect(page.getByText('across all time')).toBeVisible();
  await expect(page.getByRole('button', { name: /Kestrel Studio/ }).first()).toBeVisible();
});

test('the quick launcher jumps to a page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard shortcut');
  await demo(page);
  const launcher = page.getByRole('dialog', { name: 'Quick launcher' });
  await expect(async () => {
    await page.keyboard.press('Control+k');
    await expect(launcher).toBeVisible({ timeout: 500 });
  }).toPass();
  await launcher.getByRole('combobox').fill('runway');
  await launcher.getByRole('combobox').press('Enter');
  await expect(page).toHaveURL(/runway\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /carry you to/ })).toBeVisible();
});

test('the runway tries a salary and applies it', async ({ page }) => {
  await demo(page, 'runway/');
  await expect(page.getByRole('heading', { name: /carry you to/ })).toBeVisible();
  await page.getByRole('button', { name: /^Try / }).click();
  await expect(page.getByText(/You still reach your date/)).toBeVisible();
  await page.getByRole('button', { name: 'Use this salary' }).click();
  await expect(page.getByRole('status')).toContainText('Salary set to');
  await nav(page, 'Plan');
  await expect(page.locator('#salary')).not.toContainText('3,100.00');
});

test('a budget can be added from its suggestion', async ({ page }) => {
  await demo(page, 'plan/');
  await page.getByRole('button', { name: 'Draw a new line' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a budget' });
  await sheet.getByLabel('Category').selectOption({ label: 'Transport' });
  await expect(sheet.getByText(/Your last three months averaged/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#budgets').getByRole('button', { name: /Transport/ })).toBeVisible();
});

test('a sheet with a long description keeps a full-size close button', async ({ page }) => {
  await demo(page, 'runway/');
  await page.getByRole('button', { name: 'Change' }).click();
  const sheet = page.getByRole('dialog', { name: 'A date to reach' });
  const box = await sheet.getByRole('button', { name: 'Close' }).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
});

test('the floating + steps aside while scrolling down, and comes back', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'The floating button is for phones');
  await demo(page);
  const fab = page.getByRole('button', { name: 'Add a transaction' }).and(page.locator('.fab'));
  await expect(fab).toBeVisible();
  await page.mouse.wheel(0, 700);
  await expect(fab).toBeHidden();
  await page.mouse.wheel(0, -200);
  await expect(fab).toBeVisible();
});
