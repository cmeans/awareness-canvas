// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Setting up codes and backup codes, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { encode } from 'uqr'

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
  await expect(page.getByText('Open the new app')).toBeVisible()
  await expect(page.getByText('The new app now lists')).toBeVisible()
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
    // What a code is comes before anything else about it.
    await expect(page.getByRole('main').locator('h1 + p')).toContainText(
      'you’ll type a six-digit code from an authenticator app',
    )
    await expect(heading(page, 'What you need')).toBeVisible()
    await expect(page.getByText('Bitwarden (with a paid plan)')).toBeVisible()
    await expect(heading(page, 'The safest place')).toBeVisible()
  },
  scanning: async (page) => {
    await start(page)
    await expect(page.getByText('Open your authenticator app')).toBeVisible()
    await expect(page.getByText('Your app now lists')).toBeVisible()
    await expect(page.getByText('If nothing opens')).toBeVisible()
    await page.getByText('Type a key instead', { exact: true }).click()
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
  'code already used': async (page) => {
    await open(page, 'one')
    await makeBackup(page, '654321')
    await expect(
      section(page, 'Make new backup codes').getByRole('alert'),
    ).toContainText('already used that code')
  },
  'old sign-in': async (page) => {
    await open(page, 'no-codes-stale')
    await button(page, 'Start').click()
    await expect(page.getByRole('alert')).toContainText('sign in again first')
  },
  'codes not offered': async (page) => {
    await open(page, 'no-key')
    await button(page, 'Start').click()
    await expect(page.getByRole('alert')).toContainText('Ask whoever runs it')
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
    page.getByRole('link', { name: 'open it from here' }),
  ).toHaveAttribute('href', /^otpauth:\/\/totp\/Awareness/)
  await finish(page)
  await expect(heading(page, 'Your codes are set up')).toBeFocused()
  await expect(listed(page)).toHaveCount(10)
  await page.getByRole('link', { name: 'Done' }).click()
  await page.getByLabel('Code from your authenticator app').fill('123456')
  await button(page, 'Approve').click()
  await expect(heading(page, 'Approved Test request')).toBeFocused()
})

test('nothing of the secret or the codes gets out or stays behind', async ({
  page,
}) => {
  const seen: string[] = []
  page.on('request', (request) => seen.push(request.url()))
  page.on('console', (message) => seen.push(message.text()))
  await start(page)
  const secret = 'JBSWY3DP'
  seen.push(await page.title(), page.url())
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  const codes = await listed(page).allTextContents()
  seen.push(await page.title(), page.url())
  for (const kept of [secret, ...codes])
    expect(seen.filter((text) => text.includes(kept))).toEqual([])
  expect(
    await page.evaluate(() => [
      // oxlint-disable-next-line no-restricted-properties -- checking that it's empty
      Object.keys(window.localStorage),
      // oxlint-disable-next-line no-restricted-properties -- checking that it's empty
      Object.keys(window.sessionStorage),
    ]),
  ).toEqual([[], []])
  await page.reload()
  await expect(heading(page, 'Your codes')).toBeVisible()
  await expect(listed(page)).toHaveCount(0)
})

test('leaving clears the page the browser may keep for its Back button', async ({
  page,
}) => {
  // Playwright turns that off, so this checks what the page does on the way out.
  const leave = () =>
    page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
      return document.body.textContent
    })
  await start(page)
  expect(await leave()).not.toContain('JBSW')
  await button(page, 'Start').click()
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  const [code] = await listed(page).allTextContents()
  expect(await leave()).not.toContain(code)
  await expect(listed(page)).toHaveCount(0)
})

test('the QR code and the key say what the server sent', async ({ page }) => {
  await open(page, 'no-codes')
  const replied = page.waitForResponse('**/site/codes/setup')
  await button(page, 'Start').click()
  const { uri, secret } = await (await replied).json()
  const { data, size } = encode(uri, { border: 4 })
  const drawn = page.getByRole('img', { name: 'QR code' })
  await expect(drawn).toHaveAttribute('viewBox', `0 0 ${size} ${size}`)
  const path = data
    .flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    )
    .join('')
  await expect(drawn.locator('path')).toHaveAttribute('d', path)
  await page.getByText('Type a key instead', { exact: true }).click()
  const shown = await page.getByText(/^JBSW /).textContent()
  expect(shown?.replaceAll(' ', '')).toBe(secret)
})

test('one answer at a time, and a code is cleared after each try', async ({
  page,
}) => {
  await start(page)
  let sent = 0
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/site/codes/confirm', async (route) => {
    sent++
    await held
    await route.continue()
  })
  const box = page.getByLabel('Code the app shows')
  await box.fill('000000')
  await button(page, 'Finish').click()
  await expect(box).toHaveValue('')
  await box.fill('111111')
  await page.locator('main form').evaluate((form: HTMLFormElement) => {
    form.requestSubmit()
    form.requestSubmit()
  })
  await button(page, 'Not now').click({ force: true })
  release()
  await expect(page.getByRole('alert')).toContainText('4 tries left')
  await expect(box).toBeFocused()
  expect(sent).toBe(1)
  await expect(heading(page, 'Add Awareness to your app')).toBeVisible()
})

test('codes set up meanwhile in another tab cost no try', async ({ page }) => {
  await open(page, 'no-codes')
  const other = await page.context().newPage()
  await other.goto('/?codes')
  await button(other, 'Start').click()
  await finish(other)
  await expect(listed(other)).toHaveCount(10)
  await button(page, 'Start').click()
  await expect(heading(page, 'Your codes')).toBeFocused()
  await makeBackup(page, '000000')
  await expect(page.getByText('4 tries left')).toBeVisible()
  await expect(
    page.getByLabel('Code from your authenticator app'),
  ).toHaveAttribute('aria-invalid', 'true')
})

for (const [reply, says] of [
  [{ code: 'unavailable', message: 'x' }, 'may or may not be set up'],
  [{ code: 'setup_ended', message: 'x' }, 'took too long'],
  [{ code: 'codes_unreadable', message: 'Reset them.' }, 'Reset them.'],
  [{ code: 'new', message: '' }, 'That didn’t work'],
] as const) {
  test(`finishing refused with ${JSON.stringify(reply)}`, async ({ page }) => {
    await start(page)
    await page.route('**/site/codes/confirm', (route) =>
      route.fulfill({ status: 503, json: { error: reply } }),
    )
    await finish(page)
    await expect(page.getByText(says)).toBeVisible()
  })
}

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

test('a code of only hyphens counts as none, and isn’t sent', async ({
  page,
}) => {
  let sent = 0
  page.on('request', (request) => {
    if (request.method() === 'POST') sent++
  })
  await open(page, 'one')
  await makeBackup(page, ' - ')
  const form = section(page, 'Make new backup codes')
  await expect(form.getByRole('alert')).toHaveText('Type a code first.')
  await page.goto('/')
  await page.getByLabel('Code from your authenticator app').fill('-')
  await button(page, 'Approve').click()
  await expect(page.getByText('Type a code first.')).toBeVisible()
  expect(sent).toBe(0)
})

test('a server that finds no code in what was typed: the page says so', async ({
  page,
}) => {
  await open(page, 'one')
  await page.route('**/site/codes/setup', (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: 'code_needed', message: 'x' } },
    }),
  )
  const form = section(page, 'Use another app or phone')
  await form.getByLabel('Code from your old app').fill('.')
  await form.getByRole('button', { name: 'Start' }).click()
  await expect(form.getByRole('alert')).toHaveText('Type a code first.')
  await expect(form.getByLabel('Code from your old app')).toBeFocused()
})

test('coming back from the authenticator app moves nothing', async ({
  page,
}) => {
  await start(page, 'no-codes-nothing')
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
  await expect(heading(page, 'Your codes')).toBeFocused()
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

for (const [form, label, action] of [
  ['Use another app or phone', 'Code from your old app', 'Start'],
  [
    'Make new backup codes',
    'Code from your authenticator app',
    'Make new ones',
  ],
] as const) {
  test(`${form}: a code that was already used asks for the next one`, async ({
    page,
  }) => {
    await open(page, 'one')
    const box = section(page, form).getByLabel(label)
    await box.fill('654321')
    await section(page, form).getByRole('button', { name: action }).click()
    await expect(section(page, form).getByRole('alert')).toContainText(
      'You’ve already used that code',
    )
    await expect(box).toHaveValue('')
    await expect(box).toBeFocused()
    await expect(box).toHaveAttribute('aria-invalid', 'true')
  })
}

test('five wrong codes stop it', async ({ page }) => {
  await open(page, 'one')
  for (let i = 0; i < 5; i++) {
    await makeBackup(page, '000000')
    await expect(page.getByRole('alert').first()).toContainText(
      i < 4 ? `${4 - i} ${i === 3 ? 'try' : 'tries'} left` : 'five wrong codes',
    )
  }
  await expect(button(page, 'Make new ones')).toHaveCount(0)
  await expect(heading(page, 'Your codes')).toBeFocused()
})

test('says that older backup codes stop working only if there may be some', async ({
  page,
}) => {
  await start(page)
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  await expect(page.getByText('older backup codes')).toHaveCount(0)
  for (const again of [
    () => makeBackup(page),
    async () => {
      await replace(page)
      await page.getByLabel('Code from the new app').fill('123456')
      await button(page, 'Finish').click()
    },
  ]) {
    await page.goto('/?codes')
    await again()
    await expect(listed(page)).toHaveCount(10)
    await expect(
      page.getByText('older backup codes no longer work'),
    ).toBeVisible()
  }
})

// A stand-in for the clipboard: not every browser lets a test read the real one.
const clipboard = async (page: Page, works = true) => {
  await page.addInitScript((allowed) => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          if (!allowed) throw new Error('refused')
          document.documentElement.dataset.copied = text
        },
      },
    })
  }, works)
  return () => page.evaluate(() => document.documentElement.dataset.copied)
}

test('the key and the backup codes can be copied', async ({ page }) => {
  const copied = await clipboard(page)
  await start(page)
  await page.getByText('Type a key instead', { exact: true }).click()
  await button(page, 'Copy key').click()
  await expect(page.getByText('Copied', { exact: true })).toBeVisible()
  expect(await copied()).toMatch(/^[A-Z2-7]{16,}$/)

  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  await expect(page.getByText('Your codes are already set up.')).toBeVisible()
  await button(page, 'Copy backup codes').press('Enter')
  await expect(page.getByText('Copied', { exact: true })).toBeVisible()
  const lines = (await copied())!.split('\n')
  expect(lines[0]).toMatch(
    /^Backup codes for approving in Awareness \(localhost:\d+\)$/,
  )
  expect(lines.slice(-10)).toEqual(await listed(page).allTextContents())
  await expect(page.getByText('Copied', { exact: true })).toHaveCount(0)
})

test('says so when copying doesn’t work', async ({ page }) => {
  await clipboard(page, false)
  await start(page)
  await finish(page)
  await button(page, 'Copy backup codes').click()
  await expect(page.getByText('Couldn’t copy.')).toBeVisible()
  await expect(listed(page)).toHaveCount(10)
})

test('printing leaves only the codes and what they’re for', async ({
  page,
}) => {
  await start(page)
  await finish(page)
  await expect(listed(page)).toHaveCount(10)
  await page.emulateMedia({ media: 'print' })
  await expect(
    heading(
      page,
      'Backup codes, for when you don’t have your authenticator app',
    ),
  ).toBeVisible()
  await expect(
    page.getByText(/For approving in Awareness \(localhost/),
  ).toBeVisible()
  await expect(listed(page).first()).toBeVisible()
  await expect(button(page, 'Print')).toBeHidden()
  await expect(button(page, 'Copy backup codes')).toBeHidden()
  await expect(heading(page, 'Your codes are set up')).toBeHidden()
  await expect(page.getByText('shown only this once')).toBeHidden()
  await expect(page.getByRole('banner')).toBeHidden()
})

for (const agents of [true, false])
  test(`says what codes are for, ${agents ? 'with' : 'without'} keys for agents`, async ({
    page,
  }) => {
    await page.route('**/site/me', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        json: { ...(await response.json()), agents },
      })
    })
    await page.goto('/site/fake?scenario=one')
    await page.goto('/?codes')
    await expect(page.getByText(/^You approve things/)).toHaveText(
      agents
        ? 'You approve things, and make keys for agents, with codes from your authenticator app.'
        : 'You approve things with codes from your authenticator app.',
    )
    await page.goto('/site/fake?scenario=no-codes')
    await page.goto('/?codes')
    await expect(page.getByText(/^When something needs/)).toContainText(
      agents
        ? 'approval, or an agent needs a key, you’ll type'
        : 'approval, you’ll type',
    )
  })
