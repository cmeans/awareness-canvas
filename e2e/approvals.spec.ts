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

// The page has other lists too.
const earlierItems = (page: Page) =>
  page.getByRole('group').getByRole('listitem')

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
    await expect(heading(page, 'Welcome')).toBeVisible()
  },
  'signed out while answering': async (page) => {
    await open(page, 'signed-out-later')
    await approve(page)
    await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  },
  'server down': async (page) => {
    await page.route('**/site/me', (route) => route.abort())
    await open(page, 'one')
    await expect(
      heading(page, 'Awareness can’t answer right now'),
    ).toBeVisible()
  },
  'wrong code': async (page) => {
    await open(page, 'one')
    await approve(page, '000000')
    await expect(page.getByRole('alert')).toContainText('4 tries left')
  },
  'code already used': async (page) => {
    await open(page, 'one')
    await approve(page, '654321')
    await expect(page.getByRole('alert')).toContainText(
      'already used that code',
    )
  },
  'answer lost': async (page) => {
    await open(page, 'lost')
    await approve(page)
    await expect(page.getByText('No clear answer came back.')).toBeVisible()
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

test('says where you are, and what’s expected of you', async ({ page }) => {
  await open(page, 'one')
  await expect(page).toHaveTitle('Awareness - Approvals')
  await expect(page.getByRole('banner')).toContainText('Awareness - Approvals')
  const upToYou = 'without you. It’s up to you.'
  await expect(page.getByText(`can’t do this ${upToYou}`)).toBeVisible()
  await expect(page.getByText('all caught up')).toHaveCount(0)
  await approve(page)
  await expect(page.getByText('You’re all caught up.')).toBeVisible()
  await expect(page.getByText(upToYou)).toHaveCount(0)
  await open(page, 'several')
  await expect(page.getByText(`can’t do these ${upToYou}`)).toBeVisible()
  await expect(page.getByText('Its request number should match')).toBeVisible()
  await expect(page.getByText('check that the address')).toBeVisible()
  await open(page, 'nothing', id(44))
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  await expect(page.getByText('all caught up')).toBeVisible()
  // Not next to a request that was missed
  await open(page, 'nothing', id(42))
  await expect(page.getByText('Expired: nothing happened')).toBeVisible()
  await expect(page.getByText('all caught up')).toHaveCount(0)
  // Not next to "the request in your link isn't here"
  await open(page, 'nothing', id(999))
  await expect(page.getByText('isn’t here')).toBeVisible()
  await expect(page.getByText('all caught up')).toHaveCount(0)
})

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

test('a code that was already used costs no try', async ({ page }) => {
  await open(page, 'one')
  await approve(page, '000000')
  await expect(page.getByRole('alert')).toContainText('4 tries left')
  await approve(page, '654321')
  await expect(page.getByRole('alert')).toHaveText(
    'You’ve already used that code, and each one works once. Your app shows a new one within 30 seconds.',
  )
  await expect(codeBox(page)).toHaveValue('')
  await expect(codeBox(page)).toBeFocused()
  await expect(codeBox(page)).toHaveAttribute('aria-invalid', 'true')
  await approve(page, '000000')
  await expect(page.getByRole('alert')).toContainText('3 tries left')
  await approve(page)
  await expect(heading(page, 'Approved Test request')).toBeFocused()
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

test('claims nothing when the server can’t answer', async ({ page }) => {
  await open(page, 'unavailable')
  await button(page, 'Decline').click()
  await expect(page.getByText('may or may not have gone through')).toBeVisible()
  await expect(page.getByText('nothing happened')).toHaveCount(0)
  await expect(button(page, 'Decline')).toHaveCount(0)
  await expect(heading(page, 'Test request')).toBeFocused()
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
  await stopTheClock(page)
  await open(page, 'down')
  await button(page, 'Try again').click()
  await expect(heading(page, 'Awareness can’t answer right now')).toBeVisible()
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

for (const path of ['/', '/?codes']) {
  test(`says who is signed in, and signs out, at the top of ${path}`, async ({
    page,
  }) => {
    await open(page, 'several')
    await page.goto(path)
    const top = page.getByRole('banner')
    await expect(top).toContainText('Signed in as “Chris”')
    const signOut = top.getByRole('button', { name: 'Sign out' })
    await expect(signOut).toHaveAccessibleDescription(/is for this site only/)
    await signOut.press('Enter')
    await expect(heading(page, 'Welcome')).toBeVisible()
    await expect(page.getByText('Signed in as')).toHaveCount(0)
    await expect(page.getByText('this site only')).toHaveCount(0)
  })
}

test('a very long name fits, with nothing hidden', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, 'one')
  const name = `Dr\u202E ${'long'.repeat(60)}`
  await page.route('**/site/me', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), name },
    })
  })
  await page.reload()
  const top = page.getByRole('banner')
  await expect(top).toContainText(`[U+202E] ${'long'.repeat(60)}”`)
  await expect(top.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
})

test('shows earlier requests ten at a time', async ({ page }) => {
  await open(page, 'many')
  await openEarlier(page)
  const items = earlierItems(page)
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
  // oxlint-disable-next-line no-restricted-globals -- checking that it's empty
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
  // The fake server's own, which the page can't read
  expect(cookies.map((cookie) => [cookie.name, cookie.httpOnly])).toEqual([
    ['fake', true],
  ])
})

/** Answers one kind of call with this instead of the fake server's reply. */
const reply = (page: Page, address: string, status: number, body: object) =>
  page.route(address, (route) => route.fulfill({ status, json: body }))
const refuse = (page: Page, address: string, status: number, code: string) =>
  reply(page, address, status, { error: { code, message: 'No.' } })

/** Nothing happens by itself, such as trying again. */
async function stopTheClock(page: Page) {
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1000)
}

/** Coming back to the tab. */
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

for (const [name, answer] of Object.entries({
  Approve: async (page: Page) => {
    await codeBox(page).fill('123456')
    await codeBox(page).press('Enter')
    await codeBox(page).press('Enter')
    // It only looks disabled, so that it keeps the focus.
    await button(page, 'One moment…').click({ force: true })
  },
  Decline: (page: Page) => button(page, 'Decline').dblclick(),
})) {
  test(`${name} pressed again sends one answer`, async ({ page }) => {
    await open(page, 'one')
    let sent = 0
    await page.route('**/{approve,decline}', async (route) => {
      sent += 1
      await new Promise((resolve) => setTimeout(resolve, 500))
      await route.continue()
    })
    await answer(page)
    await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
    expect(sent).toBe(1)
  })
}

test('an agent named "site" isn’t mistaken for the person', async ({
  page,
}) => {
  await open(page, 'names')
  await expect(page.getByText('site', { exact: true })).toBeVisible()
  await expect(page.getByText('You, on this site')).toHaveCount(0)
})

test('blames no answer when the sign-in ends while looking', async ({
  page,
}) => {
  await open(page, 'one')
  await approve(page)
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  await refuse(page, '**/site/requests?state=answered*', 401, 'signed_out')
  await openEarlier(page)
  await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  await expect(page.getByText('Your last answer')).toHaveCount(0)
})

test('says so when locked, even if this device’s clock is ahead', async ({
  page,
}) => {
  await open(page, 'one')
  await expect(codeBox(page)).toBeVisible()
  await reply(page, '**/approve', 429, {
    error: { code: 'locked', message: 'No.', until: '2020-01-01T00:00:00Z' },
  })
  await approve(page)
  await expect(page.getByRole('alert')).toContainText('too many wrong codes')
})

test('approving opens again when the lock ends', async ({ page }) => {
  await page.clock.install()
  await open(page, 'locked')
  await expect(page.getByText('five wrong codes in a row')).toBeVisible()
  await page.clock.fastForward('15:01')
  await expect(codeBox(page)).toBeVisible()
  await expect(page.getByText('five wrong codes in a row')).toHaveCount(0)
})

test('an old count of tries goes away when locked', async ({ page }) => {
  await open(page, 'several')
  const card = (number: number) =>
    page.getByRole('region', { name: `Request ${number}` })
  const guess = async (number: number) => {
    await card(number).getByRole('textbox').fill('000000')
    await card(number).getByRole('button', { name: 'Approve' }).click()
  }
  await guess(49)
  await expect(card(49)).toContainText('4 tries left')
  for (const left of ['3 tries', '2 tries', '1 try']) {
    await guess(48)
    await expect(card(48)).toContainText(`${left} left`)
  }
  await guess(48)
  await expect(page.getByText('five wrong codes in a row')).toBeVisible()
  await expect(page.getByText(/(tries|try) left/)).toHaveCount(0)
})

test('a wrong backup code isn’t told to wait for a new one', async ({
  page,
}) => {
  await open(page, 'one')
  await button(page, 'Use a backup code').click()
  await page.getByLabel('Backup code', { exact: true }).fill('ZZZZ-0000')
  await button(page, 'Approve').click()
  await expect(page.getByRole('alert')).toHaveText(
    'That backup code didn’t work. Each one works only once. 4 tries left.',
  )
})

test('codes turned off meanwhile leave only Decline', async ({ page }) => {
  await open(page, 'one')
  await refuse(page, '**/approve', 409, 'codes_not_set_up')
  await approve(page)
  await expect(page.getByText('they aren’t set up yet')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
  await expect(button(page, 'Decline')).toBeVisible()
})

test('a request that’s gone can’t be answered', async ({ page }) => {
  await open(page, 'one')
  await refuse(page, '**/approve', 404, 'not_found')
  await approve(page)
  await expect(
    heading(page, 'This request doesn’t exist any more Test request'),
  ).toBeFocused()
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
  await expect(button(page, 'Decline')).toHaveCount(0)
  await expect(page.getByText('all caught up')).toHaveCount(0)
})

test('the focus stays on the button after a failure', async ({ page }) => {
  await open(page, 'one')
  await refuse(page, '**/decline', 400, 'something_new')
  await button(page, 'Decline').click()
  await expect(page.getByRole('alert')).toHaveText('No.')
  await expect(button(page, 'Decline')).toBeFocused()
  await expect(codeBox(page)).toHaveAttribute('aria-invalid', 'false')
})

test('coming back shows new requests, and keeps the answered one', async ({
  page,
}) => {
  await open(page, 'one')
  await approve(page)
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  await page.route('**/site/me', (route) => route.abort())
  const failed = page.waitForEvent('requestfailed')
  await comeBack(page)
  await failed
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  await page.unroute('**/site/me')

  const other = await page.request.get(`/site/requests/${id(44)}`)
  await reply(page, '**/site/requests?state=waiting*', 200, {
    entries: [{ ...(await other.json()), state: 'waiting', title: 'New one' }],
    has_more: false,
  })
  await comeBack(page)
  await expect(heading(page, 'New one')).toBeVisible()
  await expect(heading(page, 'Approved Test request')).toBeVisible()
})

test('coming back after midnight corrects the days', async ({ page }) => {
  // From today, because the fake server's times are
  const now = Date.now()
  await page.clock.install({ time: now })
  await open(page, 'one')
  await expect(codeBox(page)).toBeVisible()
  const expires = page.getByRole('definition').last()
  await expect(expires).toContainText('tomorrow at')
  await page.clock.setSystemTime(now + 3 * 24 * 60 * 60 * 1000)
  await comeBack(page)
  await expect(expires).not.toContainText('tomorrow')
})

test('earlier requests: tries again, without repeats, focus on the new ones', async ({
  page,
}) => {
  await stopTheClock(page)
  await open(page, 'many')
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
  const list = '**/site/requests?state=answered*'
  await refuse(page, list, 503, 'unavailable')
  await openEarlier(page)
  await expect(page.getByText('These couldn’t be loaded.')).toBeVisible()
  await page.unroute(list)
  await button(page, 'Try again').click()
  const items = earlierItems(page)
  await expect(items).toHaveCount(10)
  // As if one more had been answered meanwhile
  await page.route(list, (route) =>
    route.continue({
      url: route.request().url().replace('offset=10', 'offset=9'),
    }),
  )
  await button(page, 'Show more').click()
  await expect(items).toHaveCount(19)
  await expect(items.nth(10)).toBeFocused()
})

test('earlier requests: a slow first load doesn’t undo a later one', async ({
  page,
}) => {
  await open(page, 'many')
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  await page.route('**/site/requests?state=answered*', async (route) => {
    if (++calls === 1) await held
    await route.continue()
  })
  await openEarlier(page)
  await openEarlier(page)
  await openEarlier(page)
  const items = earlierItems(page)
  await expect(items).toHaveCount(10)
  await button(page, 'Show more').click()
  await expect(items).toHaveCount(20)
  const late = page.waitForResponse(/state=answered.*offset=0/)
  release()
  await late
  await expect(items).toHaveCount(20)
})

test('a long word in a request doesn’t widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, 'one')
  const one = await (await page.request.get(`/site/requests/${id(47)}`)).json()
  const long = { ...one, title: 'T'.repeat(120), details: 'd'.repeat(120) }
  await reply(page, '**/site/requests?state=*', 200, {
    entries: [long],
    has_more: false,
  })
  await page.reload()
  await openEarlier(page)
  await expect(earlierItems(page)).toHaveCount(1)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320)
})

test('coming back with something waiting asks for nothing and moves nothing', async ({
  page,
}) => {
  await open(page, 'one')
  await codeBox(page).fill('123')
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/site/')) asked.push(request.url())
  })
  await comeBack(page)
  // Long enough for a request to have started
  await page.waitForTimeout(300)
  expect(asked).toEqual([])
  await expect(codeBox(page)).toHaveValue('123')
})

/** Opens this with the device's clock a day ahead, so that everything seems expired. */
async function openLate(page: Page, scenario: string) {
  await page.clock.install()
  await open(page, scenario)
  await expect(codeBox(page).first()).toBeVisible()
  await page.clock.setSystemTime(Date.now() + 25 * 60 * 60 * 1000)
}

const one = `**/site/requests/${id(47)}`

test('coming back asks the server about one that seems expired', async ({
  page,
}) => {
  await openLate(page, 'one')
  await codeBox(page).fill('123')
  // Still waiting, says the server: this device's clock was wrong.
  const answer = page.waitForResponse(one)
  await comeBack(page)
  const request = await (await answer).json()
  await expect(codeBox(page)).toHaveValue('123')

  await reply(page, one, 200, { ...request, state: 'expired' })
  await comeBack(page)
  await expect(
    heading(page, 'Expired: nothing happened Test request'),
  ).toBeFocused()
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
})

test('one that expired leaves the keyboard focus alone elsewhere on the page', async ({
  page,
}) => {
  await openLate(page, 'one')
  const answer = page.waitForResponse(one)
  await comeBack(page)
  const request = await (await answer).json()
  await reply(page, one, 200, { ...request, state: 'expired' })
  const elsewhere = page.getByRole('link', { name: 'Codes and backup codes' })
  await elsewhere.focus()
  await comeBack(page)
  await expect(
    heading(page, 'Expired: nothing happened Test request'),
  ).toBeVisible()
  await expect(elsewhere).toBeFocused()
})

test('coming back never undoes an answer given meanwhile', async ({ page }) => {
  await openLate(page, 'one')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(one, async (route) => {
    const response = await route.fetch()
    const json = { ...(await response.json()), state: 'expired' }
    await held
    await route.fulfill({ response, json })
  })
  const asked = page.waitForRequest(one)
  await comeBack(page)
  await asked
  await approve(page)
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  const late = page.waitForResponse(one)
  release()
  await late
  await expect(heading(page, 'Approved Test request')).toBeVisible()
  await expect(button(page, 'Approve')).toHaveCount(0)
})

test('coming back after a lost answer shows what became of it', async ({
  page,
}) => {
  await openLate(page, 'lost')
  await approve(page)
  await expect(page.getByText('may or may not have gone through')).toBeVisible()
  await comeBack(page)
  await expect(heading(page, 'Approved Test request')).toBeVisible()
})

test('answering all on the page doesn’t hide that more are waiting', async ({
  page,
}) => {
  const list = '**/site/requests?state=waiting*'
  await page.route(list, async (route) => {
    const response = await route.fetch()
    const json = { ...(await response.json()), has_more: true }
    await route.fulfill({ response, json })
  })
  await open(page, 'one')
  await expect(
    heading(page, '1 or more things need your approval'),
  ).toBeVisible()
  await approve(page)
  await expect(heading(page, 'More things need your approval')).toBeVisible()
  await expect(page.getByText('all caught up')).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.unroute(list)
  await button(page, 'Show them').click()
  await expect(heading(page, 'Nothing needs your approval')).toBeVisible()
  await expect(page.getByText('all caught up')).toBeVisible()
})

test('an agent’s plain name has no quotes', async ({ page }) => {
  await open(page, 'one')
  await expect(page.getByText('dev-laptop', { exact: true })).toBeVisible()
  await expect(page.getByText('“dev-laptop”')).toHaveCount(0)
})
