import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const isCI = Boolean(process.env['CI']);
/**
 * Set E2E_BASE_URL to run the suite against a deployment instead of a local
 * production build, e.g. `E2E_BASE_URL=https://example.vercel.app npm run test:e2e`.
 */
const deployedUrl = process.env['E2E_BASE_URL'];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  ...(isCI ? { workers: 1 } : {}),
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: deployedUrl ?? `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  ...(deployedUrl
    ? {}
    : {
        webServer: {
          // Production build served by the real Node API server, as in deployment.
          command: 'npm run build && npm start',
          url: `http://localhost:${PORT}/api/health`,
          reuseExistingServer: !isCI,
          timeout: 120_000,
        },
      }),
});
