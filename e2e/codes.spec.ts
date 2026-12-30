// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Setting up codes and backup codes, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name })
const section = (page: Page, name: string) =>
  page.locator('section').filter({ has: heading(page, name) })
const listed = (page: Page) => page.getByRole('listitem')

async function open(page: Page, scenario: string) {
  await page.goto(`/site/fake?scenario=${scenario}`)
  await page.goto('/?codes')
}

async function start(page: Page, scenario = 'no-codes') {
  await open(page, scenario)
  await button(page, 'Start').click()
  await expect(heading(page, 'Add Awareness to your app')).toBeFocused()
}

async function finish(page: Page, code = '123456') {
  await page.getByLabel('Code the app shows').fill(code)
  await button(page, 'Finish').click()
}

async function replace(page: Page) {
  const form = section(page, 'Use another app or phone')
  await form.getByLabel('Code from your old app').fill('123456')
  await form.getByRole('button', { name: 'Start' }).click()
  await expect(heading(page, 'Add Awareness to your app')).toBeFocused()
}

async function makeBackup(page: Page, code = '123456') {
  const form = section(page, 'Make new backup codes')
  await form.getByLabel('Code from your authenticator app').fill(code)
  await form.getByRole('button', { name: 'Make new ones' }).click()
}

const states: Record<string, (page: Page) => Promise<void>> = {
  'not set up': async (page) => {
    await open(page, 'no-codes')
    await expect(heading(page, 'Set up codes')).toBeVisible()
  },
  scanning: async (page) => {
    await start(page)
    await page.getByText('Type a key instead').click()
    await expect(page.getByText('JBSW Y3DP')).toBeVisible()
  },
  'backup codes': async (page) => {
    await start(page)
    await finish(page)
    await expect(listed(page)).toHaveCount(10)
  },
  'set up': async (page) => {
    await open(page, 'one')
    await expect(heading(page, 'Your codes')).toBeVisible()
  },
  'wrong code': async (page) => {
    await start(page)
    await finish(page, '000000')
    await expect(page.getByRole('alert')).toContainText('4 tries left')
  },
  'old sign-in': async (page) => {
    await open(page, 'no-codes-stale')
    await button(page, 'Start').click()
    await expect(page.getByRole('alert')).toContainText('sign in again first')
  },
  locked: async (page) => {
    await open(page, 'locked')
    await expect(page.getByRole('alert')).toContainText('five wrong codes')
  },
  'answer lost': async (page) => {
    await start(page, 'no-codes-lost')
    await finish(page)
    await expect(heading(page, 'No clear answer came back')).toBeFocused()
  },
}

for (const [name, reach] of Object.entries(states)) {
  test(`${name}: accessible in light and dark, and fits a narrow screen`, async ({
    page,
  }) => {
    await reach(page)
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations).toEqual([])
    }
    await page.setViewportSize({ width: 320, height: 640 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320)
  })
}

test('a request leads to setting up codes, and approving works afterwards', async ({
  page,
}) => {
  await page.goto('/site/fake?scenario=no-codes')
  await page.getByRole('link', { name: 'Set up codes' }).click()
  await button(page, 'Start').click()
  await expect(
    page.getByRole('img', { name: 'QR code for your authenticator app' }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Open in an app on this device' }),
  ).toHaveAttribute('href', /^otpauth:\/\/totp\/Awareness/)
  await finish(page)
  await expect(heading(page, 'Your codes are set up')).toBeFocused()
  await expect(listed(page)).toHaveCount(10)
  await page.getByRole('link', { name: 'I’ve kept them' }).click()
  await page.getByLabel('Code from your authenticator app').fill('123456')
  await button(page, 'Approve').click()
  await expect(heading(page, 'Approved Test request')).toBeFocused()
})

test('nothing of the secret or the codes stays behind', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await start(page)
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  expect(asked.filter((url) => url.includes('JBSW'))).toEqual([])
  expect(
    await page.evaluate(() => [
      // oxlint-disable-next-line no-restricted-properties -- checking that it's empty
      Object.keys(window.localStorage),
      // oxlint-disable-next-line no-restricted-properties -- checking that it's empty
      Object.keys(window.sessionStorage),
      window.location.href.includes('JBSW'),
    ]),
  ).toEqual([[], [], false])
  await page.reload()
  await expect(heading(page, 'Your codes')).toBeVisible()
  await expect(listed(page)).toHaveCount(0)
})

test('new backup codes take a code, or an old backup code', async ({
  page,
}) => {
  await open(page, 'one')
  await makeBackup(page, '')
  await expect(page.getByText('Type a code first.')).toBeVisible()
  const form = section(page, 'Make new backup codes')
  await form.getByRole('button', { name: 'Use a backup code' }).click()
  await form.getByLabel('Backup code', { exact: true }).fill('abcd 1234')
  await form.getByRole('button', { name: 'Make new ones' }).click()
  await expect(heading(page, 'New backup codes')).toBeFocused()
  await expect(listed(page)).toHaveCount(10)
})

test('moving to another app, or stopping halfway', async ({ page }) => {
  await open(page, 'one')
  await replace(page)
  await expect(button(page, 'Use a backup code')).toHaveCount(0)
  await button(page, 'Stop, and keep the old app').click()
  await expect(heading(page, 'Your codes')).toBeFocused()
  await replace(page)
  await page.getByLabel('Code from the new app').fill('123456')
  await button(page, 'Finish').click()
  await expect(listed(page)).toHaveCount(10)
})

test('coming back from the authenticator app moves nothing', async ({
  page,
}) => {
  await start(page)
  let asked = 0
  page.on('request', () => asked++)
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  )
  await page.waitForTimeout(300)
  expect(asked).toBe(0)
  await expect(heading(page, 'Add Awareness to your app')).toBeFocused()
})

test('a lost answer while setting up: checking tells', async ({ page }) => {
  await start(page, 'no-codes-lost')
  await finish(page)
  await button(page, 'Check now').click()
  await expect(heading(page, 'Your codes')).toBeVisible()
})

test('a lost answer while moving says how to find out', async ({ page }) => {
  await open(page, 'lost')
  await replace(page)
  await page.getByLabel('Code from the new app').fill('123456')
  await button(page, 'Finish').click()
  await expect(
    page.getByText('may or may not be set up. To find out'),
  ).toBeVisible()
  await button(page, 'Go on').click()
  await expect(heading(page, 'Your codes')).toBeFocused()
})

test('a lost answer to new backup codes doesn’t claim the old ones work', async ({
  page,
}) => {
  await open(page, 'lost')
  await makeBackup(page)
  await expect(
    page.getByText('Your old backup codes may have stopped working'),
  ).toBeVisible()
})

test('an old sign-in: signing in again comes back here', async ({ page }) => {
  await open(page, 'no-codes-stale')
  await button(page, 'Start').click()
  await page.getByRole('link', { name: 'Sign in again' }).click()
  await expect(page).toHaveURL(/\/\?codes$/)
  await button(page, 'Start').click()
  await expect(heading(page, 'Add Awareness to your app')).toBeVisible()
})

test('an ended sign-in comes back here too', async ({ page }) => {
  await open(page, 'signed-out-later')
  await makeBackup(page)
  await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/\?codes$/)
})

test('five wrong codes stop it', async ({ page }) => {
  await open(page, 'one')
  for (let i = 0; i < 5; i++) {
    await makeBackup(page, '000000')
    await expect(page.getByRole('alert').first()).toContainText(
      i < 4 ? `${4 - i} ${i === 3 ? 'try' : 'tries'} left` : 'five wrong codes',
    )
  }
  await expect(button(page, 'Make new ones')).toHaveCount(0)
})

test('printing leaves only the codes and what they’re for', async ({
  page,
}) => {
  await start(page)
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText('Awareness backup codes')).toBeVisible()
  await expect(listed(page).first()).toBeVisible()
  await expect(button(page, 'Print')).toBeHidden()
  await expect(page.getByRole('banner')).toBeHidden()
})
