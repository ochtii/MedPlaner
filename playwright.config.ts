import { defineConfig, devices } from '@playwright/test';

const port = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}/MedPlaner/`,
    locale: 'de-AT',
    // Absichtlich nicht Wien: die Berechnung darf nicht am Gerät hängen.
    timezoneId: 'America/New_York',
  },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/MedPlaner/`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-handy', use: { ...devices['Pixel 7'] } },
    ...(process.env.E2E_WEBKIT
      ? [
          { name: 'webkit-iphone', use: { ...devices['iPhone X'] } },
          { name: 'webkit-desktop', use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
});
