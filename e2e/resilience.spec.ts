import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const table = (page: Page) => page.getByRole('grid', { name: 'Orders' });
const countStatus = (page: Page) => page.getByText(/^[\d,]+ of 100,000 orders$/);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations).toEqual([]);
}

test('a server error shows a retry panel, and retrying recovers', async ({ page }) => {
  let failing = true;
  await page.route(/\/api\/orders(\?|$)/, (route) =>
    failing
      ? route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
          }),
        })
      : route.continue(),
  );
  await page.goto('/');

  // Server errors are retried twice before the panel appears.
  const alert = page.getByRole('alert').filter({ hasText: 'Orders could not be loaded' });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText('Something went wrong.');
  await expectNoAxeViolations(page);

  failing = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(table(page)).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByText('100,000 orders')).toBeVisible();
});

test('a view with no results explains why and offers a way back', async ({ page }) => {
  await page.goto('/?q=no-such-order-anywhere&status=cancelled');
  await expect(page.getByRole('heading', { name: 'No orders match this view' })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('100,000 orders')).toBeVisible();
});

test('a link with invalid parameters still opens and says what was ignored', async ({ page }) => {
  await page.goto('/?status=delayed&pageSize=5000&amount=abc');
  await expect(table(page)).toHaveAttribute('aria-busy', 'false');

  const notice = page.getByRole('status').filter({ hasText: 'invalid and have been ignored' });
  await expect(notice).toContainText('amount, pageSize');
  // The valid part is applied; the invalid parts are removed from the address bar.
  await expect(page).toHaveURL(/\?status=delayed$/);
  await expect(countStatus(page)).toBeVisible();

  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toBeHidden();
});

test('pages and API responses carry security headers', async ({ page, request }) => {
  const response = await page.goto('/');
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');

  const api = await request.get('/api/orders?pageSize=1');
  expect(api.headers()['content-security-policy']).toContain("default-src 'self'");
});

test('the app runs under its Content Security Policy without violations', async ({ page }) => {
  await page.addInitScript(() => {
    const store = window as unknown as { __cspViolations: string[] };
    store.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  await page.goto('/?status=delayed');
  await expect(table(page)).toHaveAttribute('aria-busy', 'false');

  // Exercise the parts that position or size things with inline styles.
  await page.getByRole('button', { name: 'Edit filter Status: Delayed' }).click();
  await expect(page.getByRole('dialog', { name: 'Filter by Status' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Display/ }).click();
  await page
    .getByRole('dialog', { name: 'Display' })
    .getByRole('button', { name: 'Pin Customer' })
    .click();
  await page.keyboard.press('Escape');
  await table(page).evaluate((el) => {
    el.scrollTop = 2_000;
  });

  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  expect(violations).toEqual([]);
});
