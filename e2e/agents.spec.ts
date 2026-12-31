// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Agents and their keys, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name })
const agent = (page: Page, name: string) =>
  page.getByRole('region', { name: `“${name}”` })
const press = (within: Page | Locator, name: string) =>
  within.getByRole('button', { name, exact: true }).click()
const unfold = (within: Locator, name: string | RegExp) =>
  within.locator('summary').filter({ hasText: name }).first().click()

async function open(page: Page, scenario = 'one') {
  await page.goto(`/site/fake?scenario=${scenario}`)
  await page.goto('/?agents')
  await expect(heading(page, 'Agents and their keys')).toBeVisible()
}

async function makeKey(page: Page, name: string, code = '123456') {
  const card = agent(page, name)
  await unfold(card, 'Make a new key')
  await card.getByLabel('Code from your authenticator app').fill(code)
  await press(card, 'Make the key')
}

async function add(page: Page, name: string) {
  await page.getByLabel('Name', { exact: true }).fill(name)
  await press(page, 'Add')
}

const states: Record<string, (page: Page) => Promise<void>> = {
  agents: async (page) => {
    await open(page)
    await expect(agent(page, 'dev-laptop')).toContainText(
      'Entries in the last 30 days: 12 added, 3 changed, 1 deleted.',
    )
    await expect(agent(page, 'nightly-backup')).toContainText('Never used.')
    await expect(agent(page, 'old-website')).toContainText('Turned off')
  },
  'everything unfolded': async (page) => {
    await open(page)
    await expect(agent(page, 'dev-laptop')).toBeVisible()
    for (const one of await page.locator('summary').all()) await one.click()
    await expect(page.getByText('Earlier keys (2)')).toBeVisible()
  },
  'no agents': async (page) => {
    await open(page, 'no-agents')
    await expect(page.getByText('You have no agents here yet.')).toBeVisible()
  },
  'odd names': async (page) => {
    await open(page, 'odd-agents')
    await expect(page.getByText('[U+202E]')).toBeVisible()
    await expect(agent(page, '<b>bold</b>')).toBeVisible()
    await expect(page.getByText('in the last 30 days')).toHaveCount(0)
  },
  'an older server': async (page) => {
    await open(page, 'older-server')
    await expect(page.getByText('can’t show them here yet')).toBeVisible()
  },
  'codes not set up': async (page) => {
    await open(page, 'no-codes')
    await unfold(agent(page, 'dev-laptop'), 'Make a new key')
    await expect(
      page.getByRole('link', { name: 'Set up codes' }),
    ).toHaveAttribute('href', '/?codes')
  },
  locked: async (page) => {
    await open(page, 'locked')
    await expect(page.getByRole('alert').first()).toContainText(
      'You can still turn agents off and cancel keys',
    )
    await unfold(agent(page, 'dev-laptop'), 'Make a new key')
    await expect(
      agent(page, 'dev-laptop').getByText('Codes don’t work until').first(),
    ).toBeVisible()
  },
  'a new key': async (page) => {
    await open(page)
    await makeKey(page, 'dev-laptop')
    await expect(page.getByText(/^awareness_/)).toBeVisible()
  },
  'wrong code': async (page) => {
    await open(page)
    await makeKey(page, 'dev-laptop', '000000')
    await expect(
      agent(page, 'dev-laptop').getByText('4 tries left'),
    ).toBeVisible()
  },
  'bad name': async (page) => {
    await open(page)
    await add(page, 'My Website')
    await expect(page.getByText('That name can’t be used')).toBeVisible()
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

test('the main page links here, unless the server is too old', async ({
  page,
}) => {
  await page.goto('/site/fake?scenario=one')
  await page.getByRole('link', { name: 'Agents and their keys' }).click()
  await expect(agent(page, 'dev-laptop')).toBeVisible()
  await page.goto('/site/fake?scenario=older-server')
  await expect(page.getByRole('link', { name: 'Codes and' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Agents and their keys' }),
  ).toHaveCount(0)
})

test('adding an agent and making its first key', async ({ page }) => {
  await open(page)
  await expect(page.getByText('they can sign in by themselves')).toBeVisible()
  await expect(page.getByText('https://awareness.example/mcp')).toBeVisible()
  await add(page, 'dev-website')
  await expect(heading(page, '“dev-website”')).toBeFocused()
  await expect(agent(page, 'dev-website')).toContainText('Now make a key')
  // By name, as the server sends them
  await expect(page.getByRole('region')).toHaveCount(4)
  await expect(page.getByRole('region').nth(1)).toContainText('dev-website')

  const card = agent(page, 'dev-website')
  await unfold(card, 'Make a new key')
  await card.getByLabel('How long it works').selectOption('A year')
  const asked = page.waitForRequest(/\/keys$/)
  await card.getByLabel('Code from your authenticator app').fill('123456')
  await press(card, 'Make the key')
  expect((await asked).postDataJSON()).toEqual({ days: 365, code: '123456' })

  await expect(heading(page, 'The new key for “dev-website”')).toBeFocused()
  const key = (await page.getByText(/^awareness_/).textContent())!.trim()
  await expect(page.getByText('https://awareness.example/mcp')).toBeVisible()
  await press(page, 'Done')
  await expect(heading(page, 'Agents and their keys')).toBeFocused()
  await expect(agent(page, 'dev-website').getByRole('listitem')).toHaveCount(1)
  // Shown only once, and kept nowhere
  expect(await page.content()).not.toContain(key)
  expect((await page.context().storageState()).origins).toEqual([])
})

test('the key and the address can be copied', async ({ page }) => {
  // A stand-in for the clipboard: not every browser lets a test read the real one.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.documentElement.dataset.copied = text
        },
      },
    })
  })
  const copied = () =>
    page.evaluate(() => document.documentElement.dataset.copied)
  await open(page)
  await press(page, 'Copy address')
  await expect(page.getByText('Copied', { exact: true })).toBeVisible()
  expect(await copied()).toBe('https://awareness.example/mcp')
  await makeKey(page, 'dev-laptop')
  await press(page, 'Copy key')
  await expect(page.getByText('Copied', { exact: true })).toBeVisible()
  expect(await copied()).toMatch(/^awareness_[0-9a-f]{64}$/)
})

test('leaving the page takes the new key off it', async ({ page }) => {
  await open(page)
  await makeKey(page, 'dev-laptop')
  await expect(page.getByText(/^awareness_/)).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect(page.getByText(/^awareness_/)).toHaveCount(0)
})

test('canceling a key moves it to the earlier ones', async ({ page }) => {
  await open(page)
  const card = agent(page, 'dev-laptop')
  await unfold(card, 'Cancel key')
  await expect(card.getByText('This can’t be undone').first()).toBeVisible()
  await press(card, 'Cancel this key')
  await expect(card.getByText('The key is canceled.')).toBeVisible()
  await expect(heading(page, '“dev-laptop”')).toBeFocused()
  await expect(card.getByText('Earlier keys (3)')).toBeVisible()
  await unfold(card, 'Earlier keys')
  await expect(card.getByText(/canceled today/)).toBeVisible()
})

test('turning an agent off needs no code, and on again needs one', async ({
  page,
}) => {
  await open(page)
  const card = agent(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  await press(card, 'Turn it off')
  await expect(card).toContainText('none of its keys work')
  await expect(heading(page, '“dev-laptop”')).toBeFocused()
  await expect(card.getByText('Make a new key')).toHaveCount(0)

  await unfold(card, 'Turn on')
  await press(card, 'Turn it on')
  await expect(card.getByText('Type a code first.')).toBeVisible()
  await card.getByLabel('Code from your authenticator app').fill('123456')
  await press(card, 'Turn it on')
  await expect(card.getByText('It’s on.')).toBeVisible()
  await expect(card).not.toContainText('none of its keys work')
})

test('a name that’s empty or taken', async ({ page }) => {
  await open(page)
  await press(page, 'Add')
  await expect(page.getByText('Type a name first.')).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
  await add(page, 'dev-laptop')
  await expect(page.getByText('already an agent with that name')).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
    'dev-laptop',
  )
})

test('turned off somewhere else while making a key', async ({ page }) => {
  await open(page, 'elsewhere')
  await makeKey(page, 'dev-laptop')
  const card = agent(page, 'dev-laptop')
  await expect(card).toContainText('turned off meanwhile, so no key was made')
  await expect(card.getByText('Turn on', { exact: true })).toBeVisible()
})

test('the answer about a new key gets lost', async ({ page }) => {
  await open(page, 'lost')
  await makeKey(page, 'nightly-backup')
  const card = agent(page, 'nightly-backup')
  await expect(card).toContainText('nobody has seen it: cancel it')
  await expect(card.getByRole('listitem')).toHaveCount(1)
})

test('other answers get lost', async ({ page }) => {
  await open(page, 'lost')
  const card = agent(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  await press(card, 'Turn it off')
  await expect(card).toContainText('doing it twice does no harm')
  await add(page, 'dev-website')
  await expect(page.getByText('See if it’s in the list')).toBeVisible()
  await expect(agent(page, 'dev-website')).toBeVisible()
})

test('the sign-in ends while the page is open', async ({ page }) => {
  await open(page, 'signed-out-later')
  await makeKey(page, 'dev-laptop')
  await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(agent(page, 'dev-laptop')).toBeVisible()
})

test('the list can’t be loaded at first', async ({ page }) => {
  await page.goto('/site/fake?scenario=one')
  let fail = true
  await page.route('**/site/agents', (route) =>
    fail ? route.abort() : route.fallback(),
  )
  await page.goto('/?agents')
  await expect(page.getByText('Your agents couldn’t be loaded.')).toBeVisible()
  fail = false
  await press(page, 'Try again')
  await expect(agent(page, 'dev-laptop')).toBeVisible()
})
