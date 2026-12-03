/**
 * Captures the README screenshots from the production build.
 *
 *   npm run build && npm run screenshots
 *
 * Writes PNG files to docs/screenshots/. The dataset is deterministic, so the
 * same build always produces the same pictures.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, devices, type Page } from '@playwright/test';

const PORT = '4181';
const BASE_URL = `http://localhost:${PORT}`;
const OUT = 'docs/screenshots';

async function startServer() {
  const server = spawn(
    process.execPath,
    ['src/server/node.ts', '--static', 'dist', '--port', PORT],
    {
      stdio: 'ignore',
    },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(`${BASE_URL}/api/health`)).ok) return server;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error('The production server did not start. Did you run `npm run build`?');
}

const dataReady = (page: Page) =>
  page.waitForFunction(() => {
    const grid = document.querySelector('[role=grid]');
    return grid?.getAttribute('aria-busy') === 'false' && grid.querySelector('[role=gridcell]');
  });

mkdirSync(OUT, { recursive: true });
const server = await startServer();
const browser = await chromium.launch();
try {
  const desktop = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });

  await desktop.goto(`${BASE_URL}/?sort=amount.desc&priority=high,critical&region=Europe`);
  await dataReady(desktop);
  await desktop.screenshot({ path: `${OUT}/orders-desktop.png` });
  console.log(`Wrote ${OUT}/orders-desktop.png`);

  await desktop.getByRole('button', { name: 'Add filter' }).click();
  await desktop
    .getByRole('dialog')
    .getByRole('button', { name: /^Amount/ })
    .click();
  await desktop.getByLabel('Minimum (USD)').fill('1000');
  await desktop.getByLabel('Maximum (USD)').fill('5000');
  await desktop.mouse.move(0, 0);
  await desktop.screenshot({ path: `${OUT}/filter-editor.png` });
  console.log(`Wrote ${OUT}/filter-editor.png`);
  await desktop.keyboard.press('Escape');

  await desktop.getByRole('button', { name: /^Display/ }).click();
  const panel = desktop.getByRole('dialog', { name: 'Display' });
  await panel.getByRole('button', { name: 'Pin Customer' }).click();
  await panel.getByText('Compact', { exact: true }).click();
  await desktop.screenshot({ path: `${OUT}/display-panel.png` });
  console.log(`Wrote ${OUT}/display-panel.png`);

  const mobile = await browser.newPage({ ...devices['Pixel 7'] });
  await mobile.goto(`${BASE_URL}/?sort=dueAt.asc&status=delayed`);
  await dataReady(mobile);
  await mobile.screenshot({ path: `${OUT}/orders-mobile.png` });
  console.log(`Wrote ${OUT}/orders-mobile.png`);
} finally {
  await browser.close();
  server.kill();
}
