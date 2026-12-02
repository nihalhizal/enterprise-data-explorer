import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home page loads and has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Enterprise Data Explorer');
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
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
