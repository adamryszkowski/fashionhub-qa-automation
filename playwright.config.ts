import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';
import { resolveEnvironment } from './utils/environment';

const { baseUrl, name, source } = resolveEnvironment();

// Visible at config-load time so `npx playwright test` output always shows
// which environment/base URL a run actually used.
console.log(`[playwright.config] environment="${name}" source=${source} baseURL=${baseUrl}`);

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI ? [['list'], ['junit', { outputFile: 'test-results/junit.xml' }]] : [['html', { open: 'never' }]],

  use: {
    baseURL: baseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
