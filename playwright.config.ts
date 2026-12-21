import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './browser',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3171', channel: process.env.BROWSER_CHANNEL || undefined },
  webServer: {
    command: 'node scripts/test-server.mjs',
    url: 'http://127.0.0.1:3171',
    reuseExistingServer: false,
    timeout: 90000,
  },
})
