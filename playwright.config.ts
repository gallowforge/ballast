import { defineConfig, devices } from '@playwright/test';

// Not the port of `npm run dev` and `npm run serve`: the tests are for the build in dist/, and a
// server that happens to answer there may hold something else.
const PORT = 4391;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // Deterministic geometry: no entrance animations while clicking.
    reducedMotion: 'reduce',
    // A first visit takes its main currency from the browser language; pin it for every run.
    locale: 'en-US',
    // The same for the clock, which open() in tests/e2e/helpers.ts sets.
    timezoneId: 'UTC',
    ...(process.env.PW_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } }
      : {}),
  },
  webServer: {
    command: `node scripts/serve.mjs dist ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
