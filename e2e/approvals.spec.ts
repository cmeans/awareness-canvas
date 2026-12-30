// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Every state of the page, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const id = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

const open = (page: Page, scenario: string, request?: string) =>
  page.goto(
    `/site/fake?scenario=${scenario}${request === undefined ? '' : `&request=${encodeURIComponent(request)}`}`,
  )

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name })
const codeBox = (page: Page) =>
  page.getByLabel('Code from your authenticator app')
const button = (page: Page, name: string) => page.getByRole('button', { name })

async function approve(page: Page, code = '123456') {
  await codeBox(page).fill(code)
  await button(page, 'Approve').click()
}

async function openEarlier(page: Page) {
  await page.getByText('Earlier requests').click()
}

// Each state, and how to get there.
const states: Record<string, (page: Page) => Promise<void>> = {
  'one waiting': async (page) => {
    await open(page, 'one')
    await expect(heading(page, '1 thing needs your approval')).toBeVisible()
  },
  destructive: async (page) => {
    await open(page, 'destructive')
    await expect(
      page.getByText('Destructive: this can’t be undone'),
    ).toBeVisible()
  },
  several: async (page) => {
    await open(page, 'several')
    await expect(heading(page, '3 things need your approval')).toBeVisible()
  },
  'nothing waiting, earlier ones open': async (page) => {
    await open(page, 'nothing')
    await openEarlier(page)
    await expect(page.getByText('Expired: nothing happened')).toBeVisible()
  },
  'misleading names': async (page) => {
    await open(page, 'names')
    await expect(page.getByText('[U+202E]')).toBeVisible()
  },
  'codes not set up': async (page) => {
    await open(page, 'no-codes')
    await expect(page.getByText('they aren’t set up yet')).toBeVisible()
  },
  locked: async (page) => {
    await open(page, 'locked')
    await expect(page.getByText('five wrong codes in a row')).toBeVisible()
  },
  'signed out': async (page) => {
    await open(page, 'signed-out')
    await expect(heading(page, 'Sign in')).toBeVisible()
  },
  'signed out while answering': async (page) => {
    await open(page, 'signed-out-later')
    await approve(page)
    await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  },
  'server down': async (page) => {
    await open(page, 'down')
    await expect(heading(page, 'Can’t reach Awareness')).toBeVisible()
  },
  'wrong code': async (page) => {
    await open(page, 'one')
    await approve(page, '000000')
    await expect(page.getByRole('alert')).toContainText('4 tries left')
  },
  'answer lost': async (page) => {
    await open(page, 'lost')
    await approve(page)
    await expect(page.getByText('No answer came back.')).toBeVisible()
  },
  approved: async (page) => {
    await open(page, 'destructive')
    await approve(page)
    await expect(
      heading(page, 'Approved Delete 3 entries for good'),
    ).toBeFocused()
  },
  'link to nothing': async (page) => {
    await open(page, 'one', id(999))
    await expect(
      page.getByText('The request in your link isn’t here.'),
    ).toBeVisible()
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
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  })
}

test('approves with a code, by keyboard alone', async ({ page }) => {
  await open(page, 'one')
  await codeBox(page).focus()
  await page.keyboard.type('123 456')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Approved Test request')).toBeFocused()
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
  await expect(page.getByText('You, on this site')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
})

test('declines without a code, and leaves the others waiting', async ({
  page,
}) => {
  await open(page, 'several')
  const card = page.getByRole('region', {
    name: 'Delete 3 entries for good Request 48',
  })
  await card.getByRole('button', { name: 'Decline' }).click()
  await expect(card).toContainText('Declined: nothing happened')
  await expect(heading(page, '2 things need your approval')).toBeVisible()
})

test('clears a wrong code, says how many tries are left, then stops', async ({
  page,
}) => {
  await open(page, 'one')
  for (const left of ['4 tries', '3 tries', '2 tries', '1 try']) {
    await approve(page, '000000')
    await expect(page.getByRole('alert')).toContainText(`${left} left`)
    await expect(codeBox(page)).toHaveValue('')
    await expect(codeBox(page)).toBeFocused()
  }
  await approve(page, '000000')
  await expect(page.getByText('five wrong codes in a row')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
  await button(page, 'Decline').click()
  await expect(page.getByText('Declined: nothing happened')).toBeVisible()
})

test('asks for a code before sending anything', async ({ page }) => {
  await open(page, 'one')
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url())
  })
  await button(page, 'Approve').click()
  await expect(page.getByRole('alert')).toHaveText('Type a code first.')
  expect(sent).toEqual([])
})

test('takes a backup code', async ({ page }) => {
  await open(page, 'one')
  await codeBox(page).fill('123')
  await button(page, 'Use a backup code').click()
  const box = page.getByLabel('Backup code', { exact: true })
  await expect(box).toHaveValue('')
  await box.fill('ABCD-1234')
  await button(page, 'Approve').click()
  await expect(heading(page, 'Approved Test request')).toBeVisible()
})

test('can only decline until codes are set up', async ({ page }) => {
  await open(page, 'no-codes')
  await expect(button(page, 'Decline')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
})

test('calls a request destructive when the server doesn’t say', async ({
  page,
}) => {
  await open(page, 'unlabeled')
  await expect(
    page.getByText('Destructive: this can’t be undone'),
  ).toBeVisible()
})

test('says nothing of the kind about one that can be undone', async ({
  page,
}) => {
  await open(page, 'one')
  await expect(heading(page, 'Test request')).toBeVisible()
  await expect(page.getByText('Destructive')).toHaveCount(0)
})

test('shows an agent’s name as plain text, with nothing hidden', async ({
  page,
}) => {
  await open(page, 'names')
  await expect(
    page.getByText('<img src=x onerror=alert(1)> **safe**'),
  ).toBeVisible()
  await expect(page.locator('main img')).toHaveCount(0)
  await expect(page.getByText('[U+202E]')).toBeVisible()
  await expect(page.getByText('[U+200B]')).toBeVisible()
  await expect(page.getByText('Not known')).toBeVisible()
})

test('says who answered when it was somewhere else', async ({ page }) => {
  await open(page, 'elsewhere')
  await approve(page)
  await expect(
    heading(page, 'Declined: nothing happened Test request'),
  ).toBeFocused()
})

test('says that nothing changed when the action fails', async ({ page }) => {
  await open(page, 'action-failed')
  await approve(page)
  await expect(page.getByRole('alert')).toContainText('Nothing was changed')
  await expect(codeBox(page)).toHaveValue('')
})

test('says to try later when the server can’t check', async ({ page }) => {
  await open(page, 'unavailable')
  await button(page, 'Decline').click()
  await expect(page.getByRole('alert')).toContainText('nothing happened')
})

test('claims nothing when no answer comes, and can check', async ({ page }) => {
  await open(page, 'lost')
  await approve(page)
  await expect(page.getByText('may or may not have gone through')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
  await button(page, 'Check now').click()
  await expect(heading(page, 'Approved Test request')).toBeVisible()
})

test('tries again when the server is down', async ({ page }) => {
  await open(page, 'down')
  await button(page, 'Try again').click()
  await expect(heading(page, 'Can’t reach Awareness')).toBeVisible()
  await button(page, 'Try again').click()
  await expect(heading(page, '1 thing needs your approval')).toBeVisible()
})

test('puts the request in the link first, even an answered one', async ({
  page,
}) => {
  await open(page, 'several', id(47))
  await expect(page.getByRole('region').first()).toContainText('Request47')
  await open(page, 'several', id(44))
  await expect(page.getByRole('region').first()).toContainText('Approved')
  await expect(page.getByRole('region')).toHaveCount(4)
})

test('signs in and comes back to the request in the link', async ({ page }) => {
  await open(page, 'signed-out', id(47))
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(heading(page, '1 thing needs your approval')).toBeVisible()
  await expect(page).toHaveURL(`/?request=${id(47)}`)
})

test('never sends a made-up link through sign-in', async ({ page }) => {
  await open(page, 'signed-out', '//evil.example/')
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/site/signin?return=%2F',
  )
})

test('signs out', async ({ page }) => {
  await open(page, 'one')
  await button(page, 'Sign out').click()
  await expect(heading(page, 'Sign in')).toBeVisible()
})

test('shows earlier requests ten at a time', async ({ page }) => {
  await open(page, 'many')
  await openEarlier(page)
  const items = page.getByRole('listitem')
  await expect(items).toHaveCount(10)
  await button(page, 'Show more').click()
  await expect(items).toHaveCount(20)
  await button(page, 'Show more').click()
  await expect(items).toHaveCount(25)
  await expect(button(page, 'Show more')).toHaveCount(0)
})

test('keeps nothing in the browser', async ({ page, context }) => {
  await open(page, 'one')
  await approve(page)
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  const { cookies, origins } = await context.storageState({ indexedDB: true })
  expect(origins).toEqual([])
  // The fake server's own, which the page can't read
  expect(cookies.map((cookie) => [cookie.name, cookie.httpOnly])).toEqual([
    ['fake', true],
  ])
})
