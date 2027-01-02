// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// The server goes away and comes back, as in a restart, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import {
  expect,
  type Locator,
  type Page,
  type Route,
  test,
} from '@playwright/test'

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name })
const button = (within: Page | Locator, name: string) =>
  within.getByRole('button', { name, exact: true })
const codeBox = (within: Page | Locator) =>
  within.getByLabel('Code from your authenticator app')
const isntAnswering = (page: Page) =>
  page.getByText('Awareness isn’t answering.')
/** An agent's keys and settings, which "Manage" shows below its row */
const agent = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })
const row = (page: Page, name: string) =>
  page.getByRole('row', { name: new RegExp(`^${name} `) })
/** Opens them, if they aren't yet. */
async function manage(page: Page, name: string) {
  const toggle = page.getByRole('button', { name: `Manage ${name}` })
  if ((await toggle.getAttribute('aria-expanded')) === 'false')
    await toggle.click()
  return agent(page, name)
}
/** Opens a form with its button, or folds it with its title. */
async function unfold(within: Locator, name: string) {
  const title = within.locator('summary').filter({ hasText: name }).first()
  const page = within.page()
  const id = await within.getAttribute('aria-labelledby')
  if (id === null || name === 'Earlier keys' || (await title.isVisible()))
    return title.click()
  if (name === 'Cancel key')
    return within.getByRole('button', { name }).first().click()
  const agentName = await page.locator(`[id="${id}"]`).innerText()
  await (
    name === 'Make a new key'
      ? page.getByRole('button', { name: `New key for ${agentName}` })
      : page.getByRole('checkbox', { name: `${agentName} is on` })
  ).click()
}

/** Opens a page, with a server that can be taken away. */
async function open(page: Page, path = '/', scenario = 'one') {
  const server = {
    down: false,
    /** How often it was asked anything while it was away */
    missed: 0,
    /** Every change that was sent, whether it arrived or not */
    sent: [] as string[],
  }
  await page.clock.install()
  await page.goto(`/site/fake?scenario=${scenario}`)
  await page.route(/\/site\/(me|requests|codes|agents|keys)/, (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() === 'POST') server.sent.push(pathname)
    if (!server.down) return route.fallback()
    server.missed += 1
    return route.fulfill({ status: 502, body: 'Bad Gateway' })
  })
  if (path !== '/') await page.goto(path)
  await expect(page.getByText('Signed in as')).toBeVisible()
  // Still on its way, it would be taken away too.
  if (path === '/?agents') await expect(row(page, 'dev-laptop')).toBeVisible()
  return server
}

/** Lets time pass until this shows, or until it doesn't any more. */
const passUntil = (page: Page, what: Locator, shown = true) =>
  expect(async () => {
    await page.clock.fastForward(16_000)
    await expect(what).toHaveCount(shown ? 1 : 0, { timeout: 200 })
  }).toPass()

const requestPath = '/site/requests/00000000-0000-4000-8000-000000000047'

test('loading goes on by itself once the server is back', async ({ page }) => {
  const server = await open(page)
  server.down = true
  await page.reload()
  const away = heading(page, 'Awareness can’t answer right now')
  await expect(away).toBeVisible()
  await expect(page.getByText('This page keeps trying')).toBeVisible()
  const { missed } = server
  await expect(async () => {
    await page.clock.fastForward(16_000)
    expect(server.missed).toBeGreaterThan(missed + 4)
  }).toPass()
  await expect(away).toBeVisible()
  server.down = false
  await passUntil(page, heading(page, '1 thing needs your approval'))
  await expect(heading(page, '1 thing needs your approval')).toBeFocused()
})

test('a page nobody looks at doesn’t keep asking, and coming back does', async ({
  page,
}) => {
  const server = await open(page)
  server.down = true
  await page.reload()
  await expect(heading(page, 'Awareness can’t answer right now')).toBeVisible()
  const look = (state: string) =>
    page.evaluate((now) => {
      Object.defineProperty(document, 'visibilityState', {
        value: now,
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await look('hidden')
  // One may have been on its way.
  await page.waitForTimeout(300)
  const { missed } = server
  for (let i = 0; i < 4; i++) {
    await page.clock.fastForward(16_000)
    await page.waitForTimeout(50)
  }
  expect(server.missed).toBe(missed)
  server.down = false
  await look('visible')
  await expect(heading(page, '1 thing needs your approval')).toBeVisible()
})

for (const [path, title] of [
  ['/?codes', 'Your codes'],
  ['/?agents', 'Agent registration and keys'],
] as const) {
  test(`${path} goes on by itself too, and has the focus`, async ({ page }) => {
    const server = await open(page, path)
    server.down = true
    await page.reload()
    await expect(
      heading(page, 'Awareness can’t answer right now'),
    ).toBeVisible()
    server.down = false
    await passUntil(page, heading(page, title))
    await expect(heading(page, title)).toBeFocused()
  })
}

test('the list of agents goes on by itself', async ({ page }) => {
  await open(page)
  let down = true
  await page.route('**/site/agents', (route) =>
    down ? route.abort() : route.fallback(),
  )
  await page.goto('/?agents')
  await expect(page.getByText('Your agents couldn’t be loaded.')).toBeVisible()
  await button(page, 'Try again').focus()
  down = false
  await passUntil(page, row(page, 'dev-laptop'))
  await expect(heading(page, 'Agent registration and keys')).toBeFocused()
})

test('earlier requests go on by themselves, but not when folded away', async ({
  page,
}) => {
  const server = await open(page)
  const fold = () => page.getByText('Earlier requests').click()
  const failed = page.getByText('These couldn’t be loaded.')
  server.down = true
  await fold()
  await expect(failed).toBeVisible()
  await fold()
  await expect(failed).toHaveCount(0)
  await page.waitForTimeout(300)
  const { missed } = server
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(100)
  expect(server.missed).toBe(missed)
  await fold()
  await expect(failed).toBeVisible()
  server.down = false
  await passUntil(page, failed, false)
  await expect(page.getByRole('group').getByRole('listitem')).toHaveCount(3)
})

/** Changes that take no code: where they are, how to make one, and what shows that it's done. */
const changes: Record<
  string,
  {
    path: string
    scenario?: string
    sends: RegExp
    press: (page: Page) => Promise<void>
    done: (page: Page) => Locator
  }
> = {
  decline: {
    path: '/',
    sends: /\/decline$/,
    press: (page) => button(page, 'Decline').click(),
    done: (page) => page.getByText('Declined: nothing happened'),
  },
  'start setting up codes': {
    path: '/?codes',
    scenario: 'no-codes',
    sends: /\/setup$/,
    press: (page) => button(page, 'Start').click(),
    done: (page) => heading(page, 'Add Awareness to your app'),
  },
  'cancel a key': {
    path: '/?agents',
    sends: /\/cancel$/,
    press: async (page) => {
      const card = await manage(page, 'dev-laptop')
      await unfold(card, 'Cancel key')
      await button(card, 'Cancel this key').first().click()
    },
    done: (page) => page.getByText('The key is canceled.'),
  },
  'turn an agent off': {
    path: '/?agents',
    sends: /\/disable$/,
    press: async (page) => {
      const card = await manage(page, 'dev-laptop')
      await unfold(card, 'Turn off')
      await button(card, 'Turn it off').click()
    },
    done: (page) => page.getByText('It’s off.'),
  },
  'add an agent': {
    path: '/?agents',
    sends: /\/agents$/,
    press: async (page) => {
      await page.getByLabel('Name', { exact: true }).fill('dev-website')
      await button(page, 'Add').click()
    },
    done: (page) => page.getByText('Added. Now make a key for it.'),
  },
}

for (const [name, { path, scenario, sends, press, done }] of Object.entries(
  changes,
)) {
  test(`${name}: held while the server is away, then sent once`, async ({
    page,
  }) => {
    const server = await open(page, path, scenario)
    server.down = true
    await press(page)
    await expect(isntAnswering(page)).toBeVisible()
    await expect(
      page.getByText('This will be sent when it’s back.'),
    ).toBeVisible()
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations).toEqual([])
    }
    expect(server.sent).toEqual([])
    server.down = false
    await passUntil(page, done(page))
    await expect(isntAnswering(page)).toHaveCount(0)
    expect(server.sent).toEqual([expect.stringMatching(sends)])
  })

  test(`${name}: stopped while it’s held, and never sent`, async ({ page }) => {
    const server = await open(page, path, scenario)
    server.down = true
    await press(page)
    await button(page, 'Don’t send it').press('Enter')
    await expect(page.getByText('Nothing was sent.')).toBeVisible()
    await expect(isntAnswering(page)).toHaveCount(0)
    expect(
      await page.evaluate(() => document.activeElement === document.body),
    ).toBe(false)
    server.down = false
    await page.clock.fastForward(16_000)
    await page.waitForTimeout(200)
    expect(server.sent).toEqual([])
    await expect(done(page)).toHaveCount(0)
  })
}

test('gives up after about two minutes, and it can be tried again', async ({
  page,
}) => {
  const server = await open(page)
  server.down = true
  await button(page, 'Decline').click()
  await expect(isntAnswering(page)).toBeVisible()
  await passUntil(page, page.getByText('so nothing was sent. Try again later.'))
  await expect(isntAnswering(page)).toHaveCount(0)
  expect(server.sent).toEqual([])
  server.down = false
  await button(page, 'Decline').click()
  await expect(page.getByText('Declined: nothing happened')).toBeVisible()
  expect(server.sent).toEqual([`${requestPath}/decline`])
})

test('a held change folded out of sight isn’t sent', async ({ page }) => {
  const server = await open(page, '/?agents')
  const card = await manage(page, 'dev-laptop')
  server.down = true
  await unfold(card, 'Turn off')
  await button(card, 'Turn it off').click()
  await expect(isntAnswering(page)).toBeVisible()
  await unfold(card, 'Turn off')
  await expect(isntAnswering(page)).toHaveCount(0)
  server.down = false
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(200)
  expect(server.sent).toEqual([])
  await unfold(card, 'Turn off')
  await expect(card.getByText('Nothing was sent.')).toBeVisible()
})

/** Changes that take a code */
const withCode: Record<
  string,
  { path: string; form: (page: Page) => Promise<Locator>; action: string }
> = {
  approve: {
    path: '/',
    form: async (page) => page.getByRole('region').first(),
    action: 'Approve',
  },
  'new backup codes': {
    path: '/?codes',
    form: async (page) =>
      page
        .locator('section')
        .filter({ has: heading(page, 'Make new backup codes') }),
    action: 'Make new ones',
  },
  'a new key': {
    path: '/?agents',
    form: async (page) => {
      const card = await manage(page, 'dev-laptop')
      await unfold(card, 'Make a new key')
      return card
    },
    action: 'Make the key',
  },
}

for (const [name, { path, form, action }] of Object.entries(withCode)) {
  test(`${name}: the code isn’t kept, and a new one is asked for`, async ({
    page,
  }) => {
    const server = await open(page, path)
    const within = await form(page)
    server.down = true
    await codeBox(within).fill('123456')
    await button(within, action).click()
    await expect(isntAnswering(page)).toBeVisible()
    await expect(page.getByText('you’ll be asked for a new code')).toBeVisible()
    await expect(codeBox(within)).toHaveValue('')
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations).toEqual([])
    server.down = false
    const back = page.getByText('Type your code again')
    await passUntil(page, back)
    await expect(codeBox(within)).toBeFocused()
    expect(server.sent).toEqual([])
    await codeBox(within).fill('123456')
    await button(within, action).click()
    await expect(back).toHaveCount(0)
    await expect.poll(() => server.sent.length).toBe(1)
  })
}

test('a backup code that was held back can be typed again', async ({
  page,
}) => {
  const server = await open(page)
  await button(page, 'Use a backup code').click()
  const box = page.getByLabel('Backup code', { exact: true })
  await box.fill('ABCD-1234')
  server.down = true
  await button(page, 'Approve').click()
  await expect(isntAnswering(page)).toBeVisible()
  server.down = false
  await passUntil(page, page.getByText('Type your code again'))
  await expect(box).toBeFocused()
  expect(server.sent).toEqual([])
})

test('an answer that comes late leaves the focus on another request', async ({
  page,
}) => {
  const server = await open(page, '/', 'several')
  const [first, second] = [49, 48].map((number) =>
    page.getByRole('region', { name: `Request ${number}` }),
  ) as [Locator, Locator]
  server.down = true
  await button(first, 'Decline').click()
  await expect(isntAnswering(page)).toBeVisible()
  await codeBox(second).fill('123')
  server.down = false
  await passUntil(page, heading(page, 'Declined: nothing happened'))
  await expect(codeBox(second)).toBeFocused()
  // Said aloud, as the focus isn't there
  await expect(
    page.getByText('Request 49: Declined: nothing happened'),
  ).toHaveCount(1)
  await expect(codeBox(second)).toHaveValue('123')
})

test('a change that got no answer isn’t sent again', async ({ page }) => {
  const server = await open(page)
  // Gone between the check and the change
  await page.route('**/decline', (route) => {
    server.sent.push('lost')
    server.down = true
    return route.abort()
  })
  await button(page, 'Decline').click()
  await expect(page.getByText('may or may not have gone through')).toBeVisible()
  server.down = false
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(200)
  expect(server.sent).toEqual(['lost'])
})

test('signed out while it was away: says so', async ({ page }) => {
  const server = await open(page)
  server.down = true
  await button(page, 'Decline').click()
  await expect(isntAnswering(page)).toBeVisible()
  await page.request.post('/site/signout', {
    headers: { Origin: new URL(page.url()).origin },
  })
  server.down = false
  await passUntil(page, heading(page, 'You’ve been signed out'))
})

test('the notice fits a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const server = await open(page)
  server.down = true
  await button(page, 'Decline').click()
  await expect(isntAnswering(page)).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320)
})

test('the page stops trying once it has loaded', async ({ page }) => {
  const server = await open(page)
  server.down = true
  await page.reload()
  await expect(heading(page, 'Awareness can’t answer right now')).toBeVisible()
  server.down = false
  await passUntil(page, heading(page, '1 thing needs your approval'))
  let asked = 0
  page.on('request', () => asked++)
  for (let i = 0; i < 3; i++) {
    await page.clock.fastForward(16_000)
    await page.waitForTimeout(50)
  }
  expect(asked).toBe(0)
})

for (const [what, edit] of [
  ['name', (page: Page) => page.getByLabel('Name', { exact: true }).fill('b')],
  ['kind', (page: Page) => page.getByLabel('Type').selectOption('script')],
] as const) {
  test(`changing the ${what} of an agent that’s held stops it`, async ({
    page,
  }) => {
    const server = await open(page, '/?agents')
    server.down = true
    await page.getByLabel('Name', { exact: true }).fill('a')
    await button(page, 'Add').click()
    await expect(isntAnswering(page)).toBeVisible()
    await edit(page)
    await expect(page.getByText('Nothing was sent.')).toBeVisible()
    await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'false',
    )
    server.down = false
    await page.clock.fastForward(16_000)
    await page.waitForTimeout(200)
    expect(server.sent).toEqual([])
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
      what === 'name' ? 'b' : 'a',
    )
  })
}

test('folded while the first check is still on its way: not sent', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  let fail = () => {}
  const failed = new Promise<void>((resolve) => (fail = resolve))
  await page.route('**/site/me', async (route) => {
    await failed
    await route.fallback()
  })
  server.down = true
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  const asked = page.waitForRequest('**/site/me')
  await button(card, 'Turn it off').click()
  await asked
  await unfold(card, 'Turn off')
  fail()
  await expect(card.getByText('Nothing was sent.')).toHaveCount(1)
  server.down = false
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(200)
  expect(server.sent).toEqual([])
})

test('an agent turned off late leaves the focus where someone types', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  const card = await manage(page, 'dev-laptop')
  server.down = true
  await unfold(card, 'Turn off')
  await button(card, 'Turn it off').click()
  await expect(isntAnswering(page)).toBeVisible()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('dev-')
  server.down = false
  await passUntil(page, page.getByText('It’s off.'))
  await expect(name).toBeFocused()
})

test('giving up on adding an agent leaves the focus where someone types', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Make a new key')
  server.down = true
  await page.getByLabel('Name', { exact: true }).fill('dev-website')
  await button(page, 'Add').click()
  await expect(isntAnswering(page)).toBeVisible()
  await codeBox(card).fill('12')
  await passUntil(page, page.getByText('so nothing was sent'))
  await expect(codeBox(card)).toBeFocused()
})

for (const [name, code] of [
  ['it’s gone', 'not_found'],
  ['no clear answer', 'unavailable'],
] as const) {
  test(`a late answer (${name}) leaves the focus on another request`, async ({
    page,
  }) => {
    const server = await open(page, '/', 'several')
    await page.route('**/decline', (route) =>
      route.fulfill({ status: 404, json: { error: { code, message: 'No.' } } }),
    )
    const [first, second] = [49, 48].map((number) =>
      page.getByRole('region', { name: `Request ${number}` }),
    ) as [Locator, Locator]
    server.down = true
    await button(first, 'Decline').click()
    await expect(isntAnswering(page)).toBeVisible()
    await codeBox(second).fill('123')
    server.down = false
    await passUntil(page, button(first, 'Decline'), false)
    await expect(codeBox(second)).toBeFocused()
  })
}

for (const code of ['wrong_code', 'code_used'])
  test(`a code that’s refused late (${code}) leaves the focus where someone types`, async ({
    page,
  }) => {
    let answer = () => {}
    let held = new Promise<void>((resolve) => (answer = resolve))
    const refuse = async (route: Route) => {
      await held
      await route.fulfill({
        status: 403,
        json: { error: { code, message: 'No.', tries_left: 3 } },
      })
    }
    const problem = page.getByRole('alert').filter({ hasText: /code/i })
    await open(page, '/', 'several')
    await page.route('**/approve', refuse)
    const boxes = codeBox(page)
    await boxes.first().fill('123456')
    await boxes.first().press('Enter')
    await boxes.nth(1).fill('123')
    answer()
    await expect(problem.first()).toBeVisible()
    await expect(boxes.nth(1)).toBeFocused()

    // And the same where an agent gets a key
    held = new Promise<void>((resolve) => (answer = resolve))
    await page.goto('/?agents')
    await page.route(/\/site\/agents\/[^/]+\/keys/, refuse)
    const card = await manage(page, 'dev-laptop')
    await unfold(card, 'Make a new key')
    await codeBox(card).fill('123456')
    await codeBox(card).press('Enter')
    const name = page.getByLabel('Name', { exact: true })
    await name.fill('dev-web')
    answer()
    await expect(problem.first()).toBeVisible()
    await expect(name).toBeFocused()
  })

test('asking for a new code leaves the focus where someone types', async ({
  page,
}) => {
  const server = await open(page, '/', 'several')
  const boxes = codeBox(page)
  server.down = true
  await boxes.first().fill('123456')
  await boxes.first().press('Enter')
  await expect(isntAnswering(page)).toBeVisible()
  await boxes.nth(1).fill('123')
  server.down = false
  await passUntil(page, page.getByText('Type your code again'))
  await expect(boxes.nth(1)).toBeFocused()

  await page.goto('/?codes')
  const old = page.getByLabel('Code from your old app')
  await expect(old).toBeVisible()
  server.down = true
  await codeBox(page).fill('123456')
  await codeBox(page).press('Enter')
  await codeBox(page).press('Enter')
  await expect(isntAnswering(page)).toBeVisible()
  await expect(page.getByText('still being sent')).toHaveCount(0)
  await old.fill('123')
  // Its turn comes after the other one, and it says so.
  await old.press('Enter')
  await expect(page.getByText('still being sent')).toBeVisible()
  await expect(old).toHaveValue('123')
  server.down = false
  await passUntil(page, page.getByText('Type your code again'))
  await expect(old).toBeFocused()
})

test('while one change is held, another says that it has to wait', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  const card = await manage(page, 'dev-laptop')
  server.down = true
  await unfold(card, 'Turn off')
  await button(card, 'Turn it off').click()
  await button(card, 'Turn it off').click({ force: true })
  await expect(isntAnswering(page)).toBeVisible()
  const wait = page.getByText('Something else on this page is still being sent')
  await expect(wait).toHaveCount(0)
  await page.getByLabel('Name', { exact: true }).fill('dev-website')
  await button(page, 'Add').click({ force: true })
  await expect(wait).toBeVisible()
  server.down = false
  await passUntil(page, page.getByText('It’s off.'))
  await expect(wait).toHaveCount(0)
  // Nor does it come back with the next change
  server.down = true
  await unfold(card, 'Cancel key')
  await button(card, 'Cancel this key').first().click()
  await expect(isntAnswering(page)).toBeVisible()
  await expect(wait).toHaveCount(0)
})

test('the focus has somewhere to go if clicking didn’t set it, as in Safari', async ({
  page,
}) => {
  const server = await open(page)
  await page.evaluate(() =>
    document.addEventListener('mousedown', (event) => event.preventDefault()),
  )
  server.down = true
  await button(page, 'Decline').click()
  await button(page, 'Don’t send it').press('Enter')
  await expect(page.getByText('Nothing was sent.')).toBeFocused()
})

test('checking after a lost answer waits for the server too', async ({
  page,
}) => {
  const server = await open(page, '/', 'lost')
  await button(page, 'Decline').click()
  await expect(page.getByText('may or may not have gone through')).toBeVisible()
  server.down = true
  await button(page, 'Check now').click()
  await expect(isntAnswering(page)).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  server.down = false
  await passUntil(page, heading(page, 'Declined: nothing happened'))
  await expect(heading(page, 'Declined: nothing happened')).toBeFocused()
})

test('earlier requests: the focus isn’t lost, also after opening again', async ({
  page,
}) => {
  const server = await open(page)
  const fold = page.getByText('Earlier requests')
  const failed = page.getByText('These couldn’t be loaded.')
  server.down = true
  await fold.click()
  await expect(failed).toBeVisible()
  await button(page, 'Try again').focus()
  server.down = false
  await passUntil(page, failed, false)
  await expect(fold).toBeFocused()

  await page.goto('/site/fake?scenario=many')
  const items = page.getByRole('group').getByRole('listitem')
  await fold.click()
  await button(page, 'Show more').click()
  await expect(items.nth(10)).toBeFocused()
  await fold.click()
  server.down = true
  await fold.click()
  await expect(failed).toBeVisible()
  server.down = false
  await passUntil(page, failed, false)
  await button(page, 'Show more').click()
  await expect(items.nth(10)).toBeFocused()
})

for (const [name, press] of [
  [
    'a key held down',
    async (page: Page, stop: Locator) => {
      await stop.focus()
      for (let i = 0; i < 20; i++) {
        await page.keyboard.down('Enter')
        await page.waitForTimeout(50)
      }
      await page.keyboard.up('Enter')
    },
  ],
  ['a double click', (_: Page, stop: Locator) => stop.dblclick()],
] as const) {
  for (const what of ['decline', 'cancel a key', 'add an agent']) {
    test(`${what}: ${name} on “Don’t send it” doesn’t send it`, async ({
      page,
    }) => {
      const change = changes[what]!
      const server = await open(page, change.path)
      server.down = true
      await change.press(page)
      await expect(isntAnswering(page)).toBeVisible()
      server.down = false
      await press(page, button(page, 'Don’t send it'))
      await expect(page.getByText('Nothing was sent.')).toBeVisible()
      await page.waitForTimeout(300)
      expect(server.sent).toEqual([])
    })
  }
}

test('signed out while an agent’s change was held: says it wasn’t made', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  server.down = true
  await changes['cancel a key']!.press(page)
  await expect(isntAnswering(page)).toBeVisible()
  await page.request.post('/site/signout', {
    headers: { Origin: new URL(page.url()).origin },
  })
  server.down = false
  await passUntil(page, page.getByText('Your last change wasn’t made.'))
})

/** Two requests: the first one's Decline is held, with a long time to the next try. */
async function holdFirst(page: Page) {
  const server = await open(page, '/', 'several')
  const [first, second] = [49, 48].map((number) =>
    page.getByRole('region', { name: `Request ${number}` }),
  ) as [Locator, Locator]
  server.down = true
  await button(first, 'Decline').click()
  await expect(isntAnswering(page)).toBeVisible()
  const { missed } = server
  await expect(async () => {
    await page.clock.fastForward(8000)
    expect(server.missed).toBeGreaterThan(missed + 3)
  }).toPass()
  server.down = false
  return { server, first, second }
}

test('a held answer isn’t sent once the page it was on is gone', async ({
  page,
}) => {
  const { server, second } = await holdFirst(page)
  await page.route('**/decline', (route) => {
    server.sent.push('refused')
    return route.fulfill({
      status: 401,
      json: { error: { code: 'signed_out', message: 'No.' } },
    })
  })
  await button(second, 'Decline').click()
  await expect(heading(page, 'You’ve been signed out')).toBeVisible()
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(200)
  expect(server.sent).toEqual(['refused'])
})

test('checking on one request leaves another’s held answer alone', async ({
  page,
}) => {
  const { server, first, second } = await holdFirst(page)
  await page.route('**/decline', (route) => route.abort(), { times: 1 })
  await button(second, 'Decline').click()
  await button(second, 'Check now').click()
  await expect(second).toContainText('It’s still waiting')
  await expect(button(second, 'Decline')).toBeVisible()
  await passUntil(page, first.getByText('Declined: nothing happened').first())
  expect(server.sent).toHaveLength(1)
})

for (const [name, refused] of [
  ['added', false],
  ['refused', true],
] as const) {
  test(`an agent ${name} late leaves the focus where someone types`, async ({
    page,
  }) => {
    const server = await open(page, '/?agents')
    const card = await manage(page, 'dev-laptop')
    await unfold(card, 'Make a new key')
    server.down = true
    await page
      .getByLabel('Name', { exact: true })
      .fill(refused ? 'Bad Name' : 'dev-website')
    await button(page, 'Add').click()
    await expect(isntAnswering(page)).toBeVisible()
    await codeBox(card).fill('12')
    server.down = false
    await passUntil(
      page,
      page.getByText(refused ? 'That name can’t be used.' : 'Added. Now make'),
    )
    await expect(codeBox(card)).toBeFocused()
  })
}

test('a name typed while the last one is being added stays', async ({
  page,
}) => {
  await open(page, '/?agents')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/site/agents', async (route) => {
    await held
    await route.fallback()
  })
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('a1')
  const sent = page.waitForRequest('**/site/agents')
  await button(page, 'Add').click()
  await sent
  await name.fill('b2')
  release()
  await expect(page.getByText('Added. Now make a key for it.')).toBeVisible()
  await expect(name).toHaveValue('b2')
})

test('earlier requests: “Try again” keeps the focus there', async ({
  page,
}) => {
  const server = await open(page)
  await page.clock.pauseAt(Date.now() + 60_000)
  server.down = true
  await page.getByText('Earlier requests').click()
  await expect(page.getByText('These couldn’t be loaded.')).toBeVisible()
  server.down = false
  await button(page, 'Try again').press('Enter')
  await expect(page.getByRole('group').getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText('Earlier requests')).toBeFocused()
})

test('signed out while starting to set up codes was held: says it wasn’t made', async ({
  page,
}) => {
  const server = await open(page, '/?codes', 'no-codes')
  server.down = true
  await button(page, 'Start').click()
  await expect(isntAnswering(page)).toBeVisible()
  await page.request.post('/site/signout', {
    headers: { Origin: new URL(page.url()).origin },
  })
  server.down = false
  await passUntil(page, page.getByText('Your last change wasn’t made.'))
})

/** An answer that got lost, and the server's away when the person checks. */
async function checkWhileAway(page: Page) {
  const server = await open(page, '/', 'several')
  const [first, second] = [49, 48].map((number) =>
    page.getByRole('region', { name: `Request ${number}` }),
  ) as [Locator, Locator]
  await page.route('**/decline', (route) => route.abort(), { times: 1 })
  await button(first, 'Decline').click()
  server.down = true
  await button(first, 'Check now').click()
  await expect(isntAnswering(page)).toBeVisible()
  return { server, first, second }
}

/** What the server says about request 49 from now on */
const say = (page: Page, status: number, code: string) =>
  page.route('**/site/requests/*49', (route) =>
    route.fulfill({ status, json: { error: { code, message: 'No.' } } }),
  )

test('signed out while checking: claims nothing about the answer', async ({
  page,
}) => {
  await checkWhileAway(page)
  await say(page, 401, 'signed_out')
  await passUntil(page, heading(page, 'You’ve been signed out'))
  await expect(page.getByText('Sign in again to go on.')).toBeVisible()
  await expect(page.getByText('Your last')).toHaveCount(0)
})

for (const [name, gone] of [
  ['it’s gone', true],
  ['it’s still waiting', false],
] as const) {
  test(`checking stops once it’s known that ${name}`, async ({ page }) => {
    const { server, first } = await checkWhileAway(page)
    if (gone) await say(page, 404, 'not_found')
    server.down = false
    await passUntil(
      page,
      gone
        ? heading(page, 'This request doesn’t exist any more')
        : first.getByText('It’s still waiting'),
    )
    let asked = 0
    page.on('request', () => asked++)
    for (let i = 0; i < 3; i++) {
      await page.clock.fastForward(16_000)
      await page.waitForTimeout(50)
    }
    expect(asked).toBe(0)
  })
}

test('an older check that fails late changes nothing', async ({ page }) => {
  const { server, first } = await checkWhileAway(page)
  let fail = () => {}
  const failed = new Promise<void>((resolve) => (fail = resolve))
  await page.route(
    '**/site/requests/*49',
    async (route) => {
      await failed
      await route.abort()
    },
    { times: 1 },
  )
  const asked = page.waitForRequest('**/site/requests/*49')
  await page.clock.fastForward(16_000)
  await asked
  server.down = false
  await button(first, 'Check now').click()
  await expect(first).toContainText('It’s still waiting')
  await codeBox(first).fill('123')
  const late = page.waitForEvent('requestfailed')
  fail()
  await late
  for (let i = 0; i < 2; i++) {
    await page.clock.fastForward(16_000)
    await page.waitForTimeout(100)
  }
  await expect(codeBox(first)).toBeFocused()
})

test('hiding an agent’s settings stops what’s held there', async ({ page }) => {
  const server = await open(page, '/?agents')
  server.down = true
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  await button(card, 'Turn it off').click()
  await expect(isntAnswering(page)).toBeVisible()
  const toggle = page.getByRole('button', { name: 'Manage dev-laptop' })
  await toggle.click()
  server.down = false
  await page.clock.fastForward(16_000)
  await page.waitForTimeout(700)
  expect(server.sent).toEqual([])
  await toggle.click()
  await expect(card.getByText('Nothing was sent.')).toBeVisible()
})

test('a change that’s done after its settings were hidden shows them again', async ({
  page,
}) => {
  await open(page, '/?agents')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/disable', async (route) => {
    await held
    await route.fallback()
  })
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  const sent = page.waitForRequest('**/disable')
  await button(card, 'Turn it off').click()
  await sent
  await page.getByRole('button', { name: 'Manage dev-laptop' }).click()
  await expect(card).toHaveCount(0)
  release()
  await expect(card.getByText('It’s off.')).toBeVisible()
})

test('“Stop waiting” in a form for an agent: the focus goes to what it says', async ({
  page,
}) => {
  const server = await open(page, '/?agents')
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Make a new key')
  await codeBox(card).fill('123456')
  server.down = true
  await button(card, 'Make the key').click()
  await expect(isntAnswering(page)).toBeVisible()
  await button(card, 'Stop waiting').press('Enter')
  await page.clock.runFor(1000)
  await expect(
    card.getByRole('alert').filter({ hasText: 'Nothing was sent.' }),
  ).toBeFocused()
  expect(server.sent).toEqual([])
})
