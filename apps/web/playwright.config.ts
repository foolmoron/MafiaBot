import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:8787',
    headless: true,
  },
  webServer: {
    command: 'pnpm --filter=@mafiabot/worker exec wrangler dev --port 8787',
    url: 'http://127.0.0.1:8787/health',
    reuseExistingServer: !process.env['CI'],
    timeout: 30_000,
  },
});
