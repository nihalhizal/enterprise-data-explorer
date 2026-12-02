import { expect, test, type Page } from '@playwright/test';

const table = (page: Page) => page.getByRole('grid', { name: 'Orders' });
const firstOrderId = (page: Page) =>
  table(page).getByRole('row').nth(1).getByRole('gridcell').first().textContent();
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
    .locator('[role=gridcell]:nth-child(3)')
    .allTextContents();
  // Rows are virtualized: check every rendered row rather than a fixed count.
  expect(statuses.length).toBeGreaterThan(5);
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

test('a 1,000-row page keeps the DOM small and renders rows while scrolling', async ({ page }) => {
  await page.goto('/?pageSize=1000&sort=id.asc');
  await waitForData(page);
  const renderedRows = () =>
    table(page).locator('[role=rowgroup] + [role=rowgroup] [role=row]').count();

  const initial = await renderedRows();
  expect(initial).toBeGreaterThan(5);
  expect(initial).toBeLessThan(60);

  await table(page).evaluate((el) => {
    el.scrollTop = 40 * 600;
  });
  await expect(
    table(page).getByRole('gridcell', { name: 'KF-0000601', exact: true }),
  ).toBeVisible();
  expect(await renderedRows()).toBeLessThan(60);
});

test('the grid is fully keyboard operable', async ({ page }) => {
  await page.goto('/?sort=id.asc&pageSize=1000');
  await waitForData(page);

  const orderIdHeader = sortButton(page, 'Order ID');
  await orderIdHeader.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(':focus')).toHaveText('KF-0000001');

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('End');
  await expect(page.locator(':focus')).toHaveAttribute('aria-colindex', '13');

  await page.keyboard.press('ControlOrMeta+End');
  const focusedRow = page.locator(':focus').locator('xpath=ancestor::*[@role="row"]');
  await expect(focusedRow).toHaveAttribute('aria-rowindex', '1001');
  await expect(page.locator(':focus')).toBeInViewport();

  await page.keyboard.press('ControlOrMeta+Home');
  await expect(orderIdHeader).toBeFocused();

  // Tab leaves the grid in one step.
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Rows per page')).toBeFocused();
});

test('Shift + Enter on a header adds a secondary sort', async ({ page }) => {
  await page.goto('/?sort=status.asc');
  await waitForData(page);
  await sortButton(page, 'Amount').focus();
  await page.keyboard.press('Shift+Enter');
  await expect(page).toHaveURL(/\?sort=status\.asc,amount\.asc$/);
});

test('search and column filters narrow the results and live in the URL', async ({ page }) => {
  await page.goto('/');
  await waitForData(page);

  await page.keyboard.press('/');
  await page.keyboard.type('berg');
  await expect(page).toHaveURL(/\?q=berg$/);
  await waitForData(page);
  const searched = await page.getByText(/^[\d,]+ of 100,000 orders$/).textContent();

  await page.getByRole('button', { name: 'Add filter' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Status/ })
    .click();
  await page.getByRole('checkbox', { name: 'Delayed' }).check();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/\?q=berg&status=delayed$/);
  await waitForData(page);
  await expect(page.getByText(/^[\d,]+ of 100,000 orders$/)).not.toHaveText(searched ?? '');

  const statuses = await table(page)
    .getByRole('row')
    .locator('[role=gridcell]:nth-child(3)')
    .allTextContents();
  expect(statuses.length).toBeGreaterThan(0);
  expect(new Set(statuses)).toEqual(new Set(['Delayed']));

  // The view survives a reload, including the search box text and the chip.
  await page.reload();
  await waitForData(page);
  await expect(page.getByRole('searchbox', { name: 'Search orders' })).toHaveValue('berg');
  await expect(page.getByRole('button', { name: 'Edit filter Status: Delayed' })).toBeVisible();

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page).toHaveURL(/\?q=berg$/);
});

test('column layout: pin, hide and resize, kept across reloads', async ({ page, isMobile }) => {
  test.skip(isMobile, 'resizing by drag is checked on desktop');
  await page.goto('/');
  await waitForData(page);

  await page.getByRole('button', { name: /^Display/ }).click();
  const panel = page.getByRole('dialog', { name: 'Display' });
  await panel.getByRole('button', { name: 'Pin Customer' }).click();
  await panel.getByRole('checkbox', { name: 'Priority' }).uncheck();
  await page.keyboard.press('Escape');

  const header = (name: string) =>
    table(page).getByRole('columnheader', { name: new RegExp(`^${name}`) });
  await expect(table(page).getByRole('columnheader').first()).toHaveText('Customer');
  await expect(header('Priority')).toHaveCount(0);

  // Drag the Customer column's right edge 80px to the right.
  const handle = header('Customer').locator('[data-resize-handle]');
  const box = await handle.boundingBox();
  if (!box) throw new Error('resize handle not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await header('Customer').boundingBox())?.width).toBe(310);

  // The pinned column stays at the left edge while the grid scrolls sideways.
  const before = await header('Customer').boundingBox();
  await table(page).evaluate((el) => {
    el.scrollLeft = 400;
  });
  await expect.poll(async () => (await header('Customer').boundingBox())?.x).toBe(before?.x);
  await expect(header('Order ID')).not.toBeInViewport({ ratio: 1 });

  await page.reload();
  await waitForData(page);
  await expect(table(page).getByRole('columnheader').first()).toHaveText('Customer');
  await expect(header('Priority')).toHaveCount(0);
  expect((await header('Customer').boundingBox())?.width).toBe(310);

  await page.getByRole('button', { name: /^Display/ }).click();
  await page.getByRole('button', { name: 'Reset columns' }).click();
  await expect(table(page).getByRole('columnheader').first()).toHaveText(/^Order ID/);
});

test('pinning is suspended when pinned columns would fill a small screen', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'mobile layout only');
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem(
      'enterprise-data-explorer:orders:columns',
      JSON.stringify({
        version: 1,
        order: ['id', 'customer'],
        hidden: [],
        pinned: ['id', 'customer'],
        widths: {},
      }),
    );
  });
  await page.reload();
  await waitForData(page);
  await expect(table(page).getByRole('columnheader').first()).not.toHaveCSS('position', 'sticky');
  // One pinned column fits, so it sticks.
  await page.getByRole('button', { name: /^Display/ }).click();
  await page.getByRole('button', { name: 'Pin Customer' }).click();
  await expect(table(page).getByRole('columnheader').first()).toHaveCSS('position', 'sticky');
});

test('on a desktop screen the page fits the viewport with pagination in view', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'desktop layout only');
  await page.goto('/?status=delayed,pending&region=Europe');
  await waitForData(page);
  const { scrollHeight, innerHeight } = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toBeInViewport({ ratio: 1 });
});

test('row density changes row height and is remembered', async ({ page }) => {
  await page.goto('/');
  await waitForData(page);
  const firstRowHeight = async () =>
    (await table(page).getByRole('row').nth(1).boundingBox())?.height;
  expect(await firstRowHeight()).toBe(40);

  await page.getByRole('button', { name: /^Display/ }).click();
  // Users click the visible segment; the radio itself is visually hidden.
  await page.getByRole('dialog', { name: 'Display' }).getByText('Compact', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Compact' })).toBeChecked();
  expect(await firstRowHeight()).toBe(32);

  await page.reload();
  await waitForData(page);
  expect(await firstRowHeight()).toBe(32);
});
