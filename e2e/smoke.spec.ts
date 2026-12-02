import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('loads orders and has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Enterprise Data Explorer');
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();
  await expect(page.getByText('100,000 orders')).toBeVisible();
  await expect(page.getByRole('grid', { name: 'Orders' })).toHaveAttribute('aria-busy', 'false');

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('the API is served from the same origin as the app', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({ status: 'ok', rows: 100_000 });

  const orders = await request.get('/api/orders?pageSize=3&sort=amount.desc');
  expect(orders.ok()).toBe(true);
  const body = (await orders.json()) as { rows: { amount: number }[]; totalRows: number };
  expect(body.rows).toHaveLength(3);
  expect(body.totalRows).toBe(100_000);
});

test('the filter editor and chips have no detectable accessibility violations', async ({
  page,
}) => {
  await page.goto('/?status=delayed&amount=1000..');
  await expect(page.getByRole('grid', { name: 'Orders' })).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Edit filter Status: Delayed' }).click();
  await expect(page.getByRole('dialog', { name: 'Filter by Status' })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('the column settings panel has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('grid', { name: 'Orders' })).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: /^Columns/ }).click();
  await page
    .getByRole('dialog', { name: 'Columns' })
    .getByRole('button', { name: 'Pin Customer' })
    .click();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
