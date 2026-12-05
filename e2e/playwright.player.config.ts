import { defineConfig } from '@playwright/test';

// E2E of the player UI against example manifests (spec 14). The UI runs from its build
// (vite preview); the agent's local API is replaced per test (player/agent.ts).
// Chrome instead of Playwright's Chromium: the kiosk plays H.264, which the open-source
// build cannot decode.
const port = 4180;

export default defineConfig({
  testDir: './player',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-player' }]]
    : 'list',
  outputDir: 'test-results/player',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: 'chrome',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'quer', use: { viewport: { width: 1920, height: 1080 } } },
    { name: 'hoch', use: { viewport: { width: 1080, height: 1920 } } },
  ],
  webServer: {
    command:
      'pnpm --filter @infobildschirme/player-web build && pnpm --filter @infobildschirme/player-web preview',
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
