import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: 'npx vite --host 127.0.0.1 --port 4173',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'node scripts/verify-packed-consumer.mjs --serve --port 4179',
      url: 'http://127.0.0.1:4179/studio.html',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
