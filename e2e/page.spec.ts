// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from '@playwright/test'

// Written out here too, so that loosening it in vite.config.ts takes a second decision.
const policy =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; " +
  "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"

test('loads everything from its own address, under the strict policy', async ({
  page,
  baseURL,
}) => {
  const elsewhere: string[] = []
  const problems: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith(`${baseURL}/`)) elsewhere.push(request.url())
  })
  page.on('requestfailed', (request) => problems.push(request.url()))
  page.on('response', (response) => {
    if (!response.ok()) problems.push(`${response.status()} ${response.url()}`)
  })
  // A refusal by the policy is logged as an error.
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))

  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toBe(policy)
  await expect(
    page.getByRole('heading', { name: '1 thing needs your approval' }),
  ).toBeVisible()
  await page.waitForLoadState('networkidle')

  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family)
  })
  expect(fonts.join()).toContain('Outfit Variable')
  // A headless browser never asks for the icon.
  const icon = await page.locator('link[rel=icon]').getAttribute('href')
  expect((await page.request.get(icon ?? '')).status()).toBe(200)
  expect(elsewhere).toEqual([])
  expect(problems).toEqual([])
})

for (const [address, name] of [
  ['/?agents', 'Agent registration and keys'],
  ['/?codes', /codes/i],
] as const)
  test(`${address} doesn’t wait for the approvals`, async ({ page }) => {
    await page.goto('/site/fake?scenario=one')
    await page.route(/\/site\/requests/, (route) =>
      route.fulfill({ status: 502, body: 'Bad Gateway' }),
    )
    await page.goto(address)
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
    await expect(page.getByText('can’t answer right now')).toHaveCount(0)
  })
