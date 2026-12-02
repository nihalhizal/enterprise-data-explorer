import { expect, test, type Page } from '@playwright/test';

const table = (page: Page) => page.getByRole('table', { name: 'Orders' });
const firstOrderId = (page: Page) =>
  table(page).getByRole('row').nth(1).getByRole('cell').first().textContent();
const sortButton = (page: Page, label: string) =>
  table(page)
    .getByRole('columnheader')
    .getByRole('button', { name: new RegExp(`^${label}`) });

async function waitForData(page: Page) {
  await expect(table(page)).toHaveAttribute('aria-busy', 'false');
}

test('sorting is reflected in the URL and survives a reload', async ({ page }) => {
  await page.goto('/');
  await waitForData(page);
  const unsorted = await firstOrderId(page);

  await sortButton(page, 'Amount').click();
  await sortButton(page, 'Amount').click();
  await expect(page).toHaveURL(/\?sort=amount\.desc$/);
  await waitForData(page);
  await expect(table(page).getByRole('columnheader', { name: /Amount/ })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  const sorted = await firstOrderId(page);
  expect(sorted).not.toBe(unsorted);

  await page.reload();
  await waitForData(page);
  expect(await firstOrderId(page)).toBe(sorted);
});

test('pagination works with the browser back button', async ({ page }) => {
  await page.goto('/?sort=id.asc');
  await waitForData(page);
  await expect(page.getByText('1–100 of 100,000')).toBeVisible();

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText('101–200 of 100,000')).toBeVisible();
  await expect.poll(() => firstOrderId(page)).toBe('KF-0000101');

  await page.goBack();
  await expect(page.getByText('1–100 of 100,000')).toBeVisible();
  await expect.poll(() => firstOrderId(page)).toBe('KF-0000001');
});

test('a filtered link opens the same view', async ({ page }) => {
  await page.goto('/?status=delayed&region=Europe&sort=amount.desc&pageSize=50');
  await waitForData(page);
  await expect(page.getByText(/^[\d,]+ of 100,000 orders$/)).toBeVisible();
  const statuses = await table(page)
    .getByRole('row')
    .locator('[role=cell]:nth-child(3)')
    .allTextContents();
  expect(statuses.length).toBe(50);
  expect(new Set(statuses)).toEqual(new Set(['Delayed']));
});

test('the table scrolls horizontally on small screens', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile layout only');
  await page.goto('/');
  await waitForData(page);
  const overflow = await table(page).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeGreaterThan(0);
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toBeVisible();
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
});
