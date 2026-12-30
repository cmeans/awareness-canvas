// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { defineConfig, devices } from '@playwright/test'

const port = 4179

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  // The built page, served with the policy in vite.config.ts.
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
  },
  projects: [
    { name: 'computer', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
    // Safari's engine. Only in CI, because it doesn't run on every Linux.
    ...(process.env.CI ? [{ name: 'iphone', use: devices['iPhone 15'] }] : []),
  ],
})
