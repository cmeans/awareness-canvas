// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { fakeApi } from './fake/api.ts'

// The policy the server is expected to send with the page: see docs/site-api.md.
// The browser tests run under it.
const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

// Vite lists the licenses of the scripts it bundles, but not of fonts or styles.
const otherLicenses = {
  outfit: '@fontsource-variable/outfit',
  'jetbrains-mono': '@fontsource-variable/jetbrains-mono',
  tailwindcss: 'tailwindcss',
}

function addLicenses(): Plugin {
  return {
    name: 'add-licenses',
    apply: 'build',
    generateBundle() {
      for (const [name, from] of Object.entries(otherLicenses)) {
        this.emitFile({
          type: 'asset',
          fileName: `licenses/${name}.txt`,
          source: readFileSync(`node_modules/${from}/LICENSE`),
        })
      }
    },
  }
}

export default defineConfig({
  // An unknown path is a 404 when testing the build, not the page again.
  appType: 'mpa',
  plugins: [react(), tailwindcss(), addLicenses(), fakeApi()],
  build: {
    // Inlined files become data: addresses, which the policy above refuses.
    assetsInlineLimit: 0,
    license: { fileName: 'licenses/scripts.md' },
  },
  preview: {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': contentSecurityPolicy,
    },
  },
  // Testing Library clears the page between tests only if it finds a global afterEach.
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}', '.github/tests/*.test.ts'],
  },
})
