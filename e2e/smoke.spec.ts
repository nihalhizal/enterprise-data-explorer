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
