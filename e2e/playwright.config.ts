import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4173);
// Locally an installed Chrome can be used (E2E_CHANNEL=chrome); CI installs Playwright's Chromium.
const channel = process.env.E2E_CHANNEL;

export default defineConfig({
  testDir: './tests',
  forbidOnly: !!process.env.CI,
  // One shared test database and identity provider: run in order.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // localhost, not an IP: WebAuthn needs a host name as relying party.
    baseURL: `http://localhost:${port}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  // Three profiles (spec 14): desktop, tablet, phone - all on Chromium.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
    {
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
        ...(channel ? { channel } : {}),
      },
    },
    { name: 'handy', use: { ...devices['Pixel 7'], ...(channel ? { channel } : {}) } },
  ],
  // Builds server and player UI, then starts test database, OIDC mock, worker, gateway and
  // server (server/start.ts).
  webServer: {
    command:
      'pnpm --filter @infobildschirme/server build && pnpm --filter @infobildschirme/player-web build && node --env-file-if-exists=../.env server/start.ts',
    url: `http://localhost:${port}/healthz`,
    reuseExistingServer: false,
    timeout: 240_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    env: { E2E_PORT: String(port) },
  },
});
