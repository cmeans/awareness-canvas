// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// The dashboard, against the fake server in fake/api.ts.

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const panel = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })
const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()

async function open(page: Page, scenario = 'one') {
  await page.goto(`/site/fake?scenario=${scenario}`)
  await page.goto('/?dashboard')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(panel(page, 'Reminders')).toBeVisible()
  await expect(page.getByText('Loading…')).toHaveCount(0)
}
/** The next time the page saves where the windows are */
const saving = (page: Page) =>
  page.waitForRequest((request) => request.method() === 'PUT')

/** How much of each title bar can be seen, in percent: the least of them */
const leastSeen = (page: Page) =>
  page.locator('[data-window]').evaluateAll((windows) =>
    Math.min(
      ...windows.map((one) => {
        const { left, top, width: wide } = one.getBoundingClientRect()
        const points = Array.from(
          { length: 50 },
          (_, n) => left + (wide * (n + 0.5)) / 50,
        )
        return (
          points.filter((x) =>
            one.contains(document.elementFromPoint(x, top + 22)),
          ).length * 2
        )
      }),
    ),
  )

const states: Record<string, (page: Page) => Promise<void>> = {
  dashboard: async (page) => {
    await open(page)
    await expect(panel(page, 'Waiting approvals')).toContainText('Test request')
    await expect(panel(page, 'Alerts')).toContainText('Level: critical')
    await expect(panel(page, 'Alerts')).toContainText('Muted: Yes')
    await expect(panel(page, 'Reminders')).toContainText('due now')
    await expect(
      panel(page, 'Reminders').getByRole('listitem').first(),
    ).toContainText('Call the dentist.')
    await expect(panel(page, 'Agent activity')).toContainText('A deleted note')
  },
  'rows that are open': async (page) => {
    await open(page)
    // Every panel, the one in front last
    for (const name of ['Alerts', 'Reminders', 'Agent activity']) {
      const row = panel(page, name).locator('button[aria-expanded]').first()
      await row.press('Enter')
      await expect(row).toHaveAttribute('aria-expanded', 'true')
    }
    await expect(panel(page, 'Agent activity')).toContainText('Kind of entry')
  },
  'nothing to show': async (page) => {
    await open(page, 'dashboard-empty')
    for (const text of [
      'Nothing needs your approval.',
      'There are no alerts.',
      'You have no open reminders.',
      'Your agents haven’t done anything yet.',
    ])
      await expect(page.getByText(text)).toBeVisible()
  },
  'text that tries to mislead': async (page) => {
    await open(page, 'dashboard-odd')
    await expect(panel(page, 'Alerts')).toContainText('<img src=x')
    await expect(panel(page, 'Alerts')).not.toContainText('\u202E')
    // The server's own mark means the person, and a name doesn't.
    await expect(panel(page, 'Agent activity')).toContainText('site')
    await expect(panel(page, 'Agent activity')).not.toContainText('You, on')
    await expect(
      page.getByRole('link', { name: 'Approve', exact: true }),
    ).toHaveCount(0)
    // Also in the lists to choose from
    await expect(
      panel(page, 'Agent activity')
        .getByRole('combobox', { name: 'Who', exact: true })
        .getByRole('option'),
    ).toHaveText(['All', 'site'])
    await expect(
      panel(page, 'Alerts')
        .getByRole('combobox', { name: 'From', exact: true })
        .getByRole('option'),
    ).toHaveText(['All', '“<b>nas</b>”'])
    await panel(page, 'Reminders')
      .getByRole('listitem')
      .getByRole('button')
      .press('Enter')
  },
  'alerts that can’t be loaded': async (page) => {
    await open(page, 'dashboard-alerts-fail')
    await expect(panel(page, 'Alerts').getByRole('alert')).toHaveText(
      'Alerts couldn’t be loaded. This page keeps trying.',
    )
    await expect(panel(page, 'Reminders')).toContainText('Call the dentist.')
  },
  'an arrangement that can’t be loaded': async (page) => {
    await open(page, 'dashboard-layout-unread')
    await expect(page.getByRole('alert')).toContainText('couldn’t be loaded')
  },
  'a refresh that fails': async (page) => {
    await open(page)
    await page.route(/\/site\/alerts/, (route) =>
      route.fulfill({ status: 502, body: 'Bad Gateway' }),
    )
    await page.getByRole('button', { name: 'Refresh Alerts' }).press('Enter')
    await expect(
      panel(page, 'Alerts').getByRole('status').first(),
    ).toContainText('Couldn’t be refreshed.')
  },
  'a server without it': async (page) => {
    await page.goto('/site/fake?scenario=older-server')
    await page.goto('/?dashboard')
    await expect(
      page.getByRole('heading', { name: 'There’s no dashboard here yet' }),
    ).toBeVisible()
  },
}

/** Only where there are windows */
const windowStates: typeof states = {
  'windows closed and minimized': async (page) => {
    await open(page)
    await press(page, 'Close Alerts')
    await press(page, 'Minimize Reminders')
    await expect(
      page
        .getByRole('list', { name: 'Minimized windows' })
        .getByRole('button', { name: 'Reminders' }),
    ).toBeFocused()
  },
  'the menu of a window': async (page) => {
    await open(page)
    await press(page, 'Menu for Agent activity')
    await expect(
      page.getByRole('button', { name: 'Fit to its contents' }),
    ).toBeVisible()
  },
  'moving by keyboard': async (page) => {
    await open(page)
    await press(page, 'Menu for Agent activity')
    await press(page, 'Move with the arrow keys')
    await expect(page.getByRole('button', { name: 'Done' })).toBeFocused()
  },
  'an arrangement that can’t be saved': async (page) => {
    await open(page, 'dashboard-layout-unsaved')
    await press(page, 'Tidy up')
    await expect(page.getByRole('alert')).toContainText('couldn’t be saved', {
      timeout: 8000,
    })
  },
  'an arrangement changed elsewhere': async (page) => {
    await open(page, 'dashboard-layout-elsewhere')
    await press(page, 'Tidy up')
    await expect(page.getByRole('alert')).toContainText('on another device', {
      timeout: 8000,
    })
  },
}

for (const [name, show] of Object.entries({ ...states, ...windowStates }))
  for (const colorScheme of ['light', 'dark'] as const)
    test(`${name}, ${colorScheme}: accessible, and nothing sticks out`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile && name in windowStates, 'a phone has no windows')
      const problems: string[] = []
      page.on('pageerror', ({ message }) => problems.push(message))
      page.on('console', (message) => {
        if (message.text().includes('Content Security Policy'))
          problems.push(message.text())
      })
      await page.emulateMedia({ colorScheme })
      await show(page)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations).toEqual([])
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0)
      expect(problems).toEqual([])
    })

test('leads to the other pages and back', async ({ page }) => {
  await open(page)
  await panel(page, 'Waiting approvals')
    .getByRole('button', { name: /Test request/ })
    .press('Enter')
  await page.getByRole('link', { name: 'Answer request 47' }).press('Enter')
  await expect(page).toHaveURL(/\/\?request=/)
  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(panel(page, 'Alerts')).toBeVisible()
})

test('shows the rest of a long list, and searches it', async ({ page }) => {
  await open(page, 'dashboard-many')
  const reminders = panel(page, 'Reminders')
  await expect(reminders).toContainText('100 shown of 230')
  await reminders.getByRole('button', { name: 'Load more' }).press('Enter')
  await expect(reminders).toContainText('200 shown of 230')
  await reminders.getByRole('button', { name: 'Load more' }).press('Enter')
  await expect(reminders).toContainText('230 shown')
  await expect(
    reminders.getByRole('button', { name: 'Load more' }),
  ).toHaveCount(0)
  // The button is gone, and the focus went to the first of the new ones.
  await expect(
    reminders.getByRole('button', { name: /“Reminder 201”/ }),
  ).toBeFocused()
  await reminders.getByLabel('Search').fill('reminder 229')
  await expect(reminders).toContainText('1 of 230 shown')
  await reminders.getByLabel('Search').fill('nothing like it')
  await reminders
    .getByRole('button', { name: 'Show everything' })
    .press('Enter')
  await expect(reminders.getByLabel('Search')).toBeFocused()
  const activity = panel(page, 'Agent activity')
  await activity.getByRole('button', { name: 'Load more' }).press('Enter')
  await expect(activity).toContainText('130 shown')
})

test('refreshes by itself as often as the window says', async ({ page }) => {
  await page.clock.install()
  await open(page)
  let asked = 0
  page.on('request', (request) => {
    if (request.url().includes('/site/alerts')) asked += 1
  })
  await page.clock.runFor(61_000)
  await expect.poll(() => asked).toBe(1)
  await page.getByRole('button', { name: 'Refresh Alerts' }).press('Enter')
  await expect.poll(() => asked).toBe(2)
  // Said only to someone who can't see it
  await expect(panel(page, 'Alerts').getByRole('status').first()).toHaveText(
    'Alerts: refreshed.',
  )
})

test('what was said of a time is right again after coming back', async ({
  page,
}) => {
  await page.clock.install()
  await open(page)
  await expect(panel(page, 'Alerts')).toContainText('From today at')
  await inView(page, false)
  await page.clock.setSystemTime(Date.now() + 24 * 3_600_000)
  await page.route(/\/site\/alerts/, () => {})
  await inView(page, true)
  await expect(panel(page, 'Alerts')).toContainText('From yesterday at')
})

test('an open activity says what it’s about once', async ({ page }) => {
  await open(page)
  await page.setViewportSize({ width: 390, height: 800 })
  const activity = panel(page, 'Agent activity')
  await activity.locator('button[aria-expanded]').first().press('Enter')
  await expect(activity.getByText('What:', { exact: true })).toHaveCount(1)
})

/** Whether the page is in view, as far as it can tell */
const inView = (page: Page, seen: boolean) =>
  page.evaluate(
    (state) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    },
    seen ? 'visible' : 'hidden',
  )

test('asks for nothing while nobody can see it', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await inView(page, false)
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.clock.runFor(10 * 60_000)
  expect(asked).toEqual([])
})

test('shows the other panels while the approvals can’t be loaded', async ({
  page,
}) => {
  await page.goto('/site/fake?scenario=one')
  let asked = 0
  await page.route(/\/site\/requests/, (route) => {
    asked += 1
    return route.fulfill({ status: 502, body: 'Bad Gateway' })
  })
  await page.goto('/?dashboard')
  await expect(panel(page, 'Reminders')).toContainText('4 shown')
  await expect(
    panel(page, 'Waiting approvals').getByRole('alert'),
  ).toContainText('couldn’t be loaded')
  expect(asked).toBe(1)
})

test('asks once for what failed, after a long time away', async ({ page }) => {
  await page.clock.install()
  await open(page, 'dashboard-alerts-fail')
  await expect(panel(page, 'Alerts').getByRole('alert')).toBeVisible()
  await inView(page, false)
  await page.clock.setSystemTime(Date.now() + 8 * 3_600_000)
  let asked = 0
  page.on('request', (request) => {
    if (request.url().includes('/site/alerts')) asked += 1
  })
  await inView(page, true)
  await expect.poll(() => asked).toBe(1)
  await expect(panel(page, 'Reminders')).toContainText('From')
  expect(asked).toBe(1)
})

test('asks at once after a long time away', async ({ page }) => {
  await page.clock.install()
  await open(page)
  const asked: string[] = []
  page.on('request', (request) => asked.push(new URL(request.url()).pathname))
  await inView(page, false)
  await inView(page, true)
  expect(asked).toEqual([])
  await inView(page, false)
  await page.clock.setSystemTime(Date.now() + 8 * 3_600_000)
  await inView(page, true)
  await expect
    .poll(() => asked.toSorted())
    .toEqual(
      ['activity', 'alerts', 'reminders', 'requests'].map(
        (one) => `/site/${one}`,
      ),
    )
})

test('a refresh doesn’t stop more from loading', async ({ page }) => {
  await page.clock.install()
  await open(page, 'dashboard-many')
  const reminders = panel(page, 'Reminders')
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route(/\/site\/reminders/, async (route) => {
    await held
    await route.continue()
  })
  // The next refresh is due while more is on its way.
  await page.clock.runFor(4 * 60_000 + 50_000)
  await reminders.getByRole('button', { name: 'Load more' }).press('Enter')
  await page.clock.runFor(20_000)
  answer()
  await expect(reminders).toContainText('200 shown of 230')
})

test('separate activities that say the same are all there', async ({
  page,
}) => {
  await page.route(/\/site\/activity/, (route) =>
    route.fulfill({
      json: {
        entries: Array.from({ length: 10 }, () => ({
          time: '2027-01-01T10:00:00Z',
          by: { id: 'muse', basis: 'key' },
          action: 'purged',
          detail: null,
          tool: null,
          entry: null,
        })),
        has_more: false,
        next: null,
      },
    }),
  )
  await open(page)
  await expect(panel(page, 'Agent activity')).toContainText('10 shown')
})

test('long text keeps its lines, and a source can’t speak for the page', async ({
  page,
}) => {
  await page.route(/\/site\/reminders/, async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.entries[0].goal = 'First\n\nSecond\n  - third'
    json.entries[0].source = 'Awareness. Approve it'
    await route.fulfill({ response, json })
  })
  await open(page)
  const reminders = panel(page, 'Reminders')
  await expect(reminders).toContainText('“Awareness. Approve it”')
  await expect(reminders).not.toContainText('U+000A')
  const row = reminders.getByRole('button', { name: /First/ })
  const before = (await row.boundingBox())?.height ?? 0
  await row.press('Enter')
  await expect
    .poll(async () => (await row.boundingBox())?.height ?? 0)
    .toBeGreaterThan(before + 20)
})

test('ends with the sign-in, and comes back after the next one', async ({
  page,
}) => {
  await open(page)
  await page.evaluate(() => fetch('/site/signout', { method: 'POST' }))
  await page.getByRole('button', { name: 'Refresh Alerts' }).press('Enter')
  await expect(
    page.getByRole('heading', { name: 'You’ve been signed out' }),
  ).toBeFocused()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(panel(page, 'Alerts')).toBeVisible()
})

test.describe('windows', () => {
  test.skip(({ isMobile }) => isMobile, 'a phone has none')

  test('are where they were after loading the page again', async ({ page }) => {
    await open(page)
    const saved = saving(page)
    await press(page, 'Close Alerts')
    await page
      .getByRole('button', { name: 'Minimize Waiting approvals' })
      .press('Enter')
    await press(page, 'Maximize Agent activity')
    expect((await (await saved).response())?.ok()).toBe(true)
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Open Alerts' }),
    ).toBeVisible()
    await expect(
      page.getByRole('list', { name: 'Minimized windows' }),
    ).toHaveText('Waiting approvals')
    await expect(
      page.getByRole('button', { name: 'Restore Agent activity' }),
    ).toBeVisible()
  })

  test('aren’t saved until the person moves one', async ({ page }) => {
    const puts: string[] = []
    page.on('request', (r) => r.method() === 'PUT' && puts.push(r.url()))
    await page.clock.install()
    await open(page)
    await page.clock.runFor(10_000)
    expect(puts).toEqual([])
  })

  test('from another device: the person chooses', async ({ page }) => {
    for (const choice of ['The one from there', 'This one']) {
      await open(page, 'dashboard-layout-elsewhere')
      await press(page, 'Tidy up')
      const note = page.getByRole('alert')
      await expect(note).toContainText('on another device', { timeout: 8000 })
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
      const again = choice === 'This one' ? saving(page) : null
      await press(page, choice)
      await again
      await expect(note).toHaveCount(0)
      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeFocused()
      await expect(panel(page, 'Alerts')).toHaveCount(again ? 1 : 0)
    }
  })

  test('that couldn’t be saved: it says so', async ({ page }) => {
    await open(page, 'dashboard-layout-unsaved')
    await press(page, 'Tidy up')
    await expect(page.getByRole('alert')).toContainText('couldn’t be saved', {
      timeout: 8000,
    })
  })

  test('a saved arrangement that makes no sense changes nothing', async ({
    page,
  }) => {
    await open(page, 'dashboard-layout-odd')
    await expect(page.locator('[data-window]')).toHaveCount(4)
    await expect(page.getByText('Type your code')).toHaveCount(0)
  })

  test('keep their search while minimized', async ({ page }) => {
    await open(page)
    await panel(page, 'Agent activity').getByLabel('Search').fill('muse')
    await press(page, 'Minimize Agent activity')
    await press(page, 'Agent activity')
    await expect(
      panel(page, 'Agent activity').getByLabel('Search'),
    ).toHaveValue('muse')
  })

  const box = async (page: Page, id: string) => {
    const found = await page.locator(`[data-window=${id}]`).boundingBox()
    if (!found) throw new Error(`There’s no window ${id}.`)
    return found
  }

  test('move by the title bar and resize by a corner, and it’s saved', async ({
    page,
  }) => {
    await open(page)
    const was = await box(page, 'activity')
    const saved = saving(page)
    await page.mouse.move(was.x + 150, was.y + 20)
    await page.mouse.down()
    await page.mouse.move(was.x + 350, was.y - 40, { steps: 8 })
    await page.mouse.up()
    const moved = await box(page, 'activity')
    expect(moved.x).toBeGreaterThan(was.x + 150)
    expect(moved.y).toBeLessThan(was.y - 20)
    expect(moved.width).toBeCloseTo(was.width, 0)

    const corner = await page
      .locator('[data-window=activity] [data-edges=se]')
      .boundingBox()
    if (!corner) throw new Error('There’s no corner.')
    const [x, y] = [corner.x + corner.width / 2, corner.y + corner.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 120, y - 90, { steps: 8 })
    await page.mouse.up()
    const smaller = await box(page, 'activity')
    expect(smaller.width).toBeLessThan(moved.width - 80)
    expect(smaller.height).toBeLessThan(moved.height - 50)

    await (await saved).response()
    await page.reload()
    await expect(panel(page, 'Agent activity')).toBeVisible()
    await expect.poll(() => box(page, 'activity')).toEqual(smaller)
  })

  test('a narrow page shows them below each other, and keeps what’s closed', async ({
    page,
  }) => {
    await open(page)
    await press(page, 'Close Alerts')
    await page.setViewportSize({ width: 400, height: 800 })
    await expect(page.locator('[data-window]')).toHaveCount(0)
    await expect(panel(page, 'Reminders')).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(page.locator('[data-window]')).toHaveCount(3)
  })

  /** Everything the page saves from now on */
  function saves(page: Page) {
    const all: { version: string | null; layout: { wins: object } }[] = []
    page.on('request', (request) => {
      if (request.method() === 'PUT') all.push(request.postDataJSON())
    })
    return all
  }

  test('a move by keyboard that’s taken back isn’t saved', async ({ page }) => {
    await open(page)
    const was = await box(page, 'activity')
    await page.getByRole('button', { name: 'Menu for Agent activity' }).click()
    await press(page, 'Move with the arrow keys')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight')
    expect((await box(page, 'activity')).x).toBeGreaterThan(was.x + 100)
    const saved = saving(page)
    await page.keyboard.press('Escape')
    expect(await box(page, 'activity')).toEqual(was)
    await (await saved).response()
    await page.reload()
    await expect.poll(() => box(page, 'activity')).toEqual(was)
  })

  test('a maximized one gets its own size back when it’s moved by keyboard', async ({
    page,
  }) => {
    await open(page)
    const was = await box(page, 'activity')
    await press(page, 'Maximize Agent activity')
    await page.getByRole('button', { name: 'Menu for Agent activity' }).click()
    await press(page, 'Move with the arrow keys')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    const now = await box(page, 'activity')
    expect([now.width, now.height]).toEqual([was.width, was.height])
  })

  test('saves nothing over an arrangement it couldn’t read, until it can', async ({
    page,
  }) => {
    await page.clock.install()
    await open(page, 'dashboard-layout-unread')
    const all = saves(page)
    await press(page, 'Tidy up')
    await page.clock.runFor(20_000)
    await inView(page, false)
    expect(all).toEqual([])
    await page.route('/site/layout', (route) =>
      route.fulfill({ json: { version: null, layout: null } }),
    )
    await inView(page, true)
    await page.clock.runFor(1000)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a save that failed is tried again', async ({ page }) => {
    await open(page)
    let fail = true
    await page.route('/site/layout', (route) =>
      fail
        ? route.fulfill({ status: 502, body: 'Bad Gateway' })
        : route.continue(),
    )
    await press(page, 'Close Alerts')
    await expect(page.getByRole('alert')).toContainText('couldn’t be saved', {
      timeout: 8000,
    })
    fail = false
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 10_000 })
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Open Alerts' }),
    ).toBeVisible()
  })

  test('a save whose reply got lost isn’t taken for another device’s', async ({
    page,
  }) => {
    await open(page)
    const all = saves(page)
    let lose = true
    await page.route('/site/layout', async (route) => {
      if (!lose) return route.continue()
      lose = false
      await route.fetch()
      await route.abort()
    })
    await press(page, 'Close Alerts')
    await expect(page.getByRole('alert')).toContainText('couldn’t be saved', {
      timeout: 8000,
    })
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 10_000 })
    expect(all.map(({ version }) => version)).toEqual([null, null, 'v1'])
  })

  test('leaving or signing out right after a change still saves it', async ({
    page,
  }) => {
    await open(page)
    await press(page, 'Close Alerts')
    await page.getByRole('link', { name: 'Approvals' }).click()
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible()
    await page.goto('/?dashboard')
    await page.getByRole('button', { name: 'Open Alerts' }).click()
    await press(page, 'Close Reminders')
    await press(page, 'Sign out')
    await page.getByRole('link', { name: 'Sign in' }).click()
    await page.goto('/?dashboard')
    await expect(
      page.getByRole('button', { name: 'Open Reminders' }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open Alerts' })).toHaveCount(
      0,
    )
  })

  test('one that couldn’t load at first gets its size once it does', async ({
    page,
  }) => {
    let fail = true
    await page.route(/\/site\/activity/, (route) =>
      fail
        ? route.fulfill({ status: 502, body: 'Bad Gateway' })
        : route.continue(),
    )
    await open(page)
    await expect(panel(page, 'Agent activity').getByRole('alert')).toBeVisible()
    // A change meanwhile is saved, and the size once it's known too.
    const first = saving(page)
    await press(page, 'Close Alerts')
    await first
    const second = saving(page)
    fail = false
    await expect(panel(page, 'Agent activity')).toContainText('6 shown', {
      timeout: 10_000,
    })
    const late = await box(page, 'activity')
    await (await second).response()
    await page.reload()
    await expect(panel(page, 'Agent activity')).toContainText('6 shown')
    await expect.poll(() => box(page, 'activity')).toEqual(late)
  })

  test('only looking at a window saves nothing', async ({ page }) => {
    await page.clock.install()
    await open(page)
    const all = saves(page)
    await panel(page, 'Alerts').getByLabel('Search').focus()
    await page.clock.runFor(5000)
    expect(all).toEqual([])
  })

  test('a change is saved while a panel is still loading', async ({ page }) => {
    await page.route(/\/site\/activity/, () => {})
    await page.goto('/site/fake?scenario=one')
    await page.goto('/?dashboard')
    const saved = saving(page)
    await press(page, 'Close Alerts')
    await saved
  })

  test('signing out waits for a save that’s on its way, and for the next', async ({
    page,
  }) => {
    await open(page)
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('/site/layout', async (route) => {
      await held
      await route.continue()
    })
    const first = saving(page)
    await press(page, 'Close Alerts')
    await first
    await press(page, 'Close Reminders')
    await press(page, 'Sign out')
    answer()
    await page.getByRole('link', { name: 'Sign in' }).click()
    await page.goto('/?dashboard')
    for (const name of ['Open Alerts', 'Open Reminders'])
      await expect(page.getByRole('button', { name })).toBeVisible()
  })

  test('the sign-in ending while it saves is said', async ({ page }) => {
    await open(page, 'dashboard-signed-out')
    await press(page, 'Tidy up')
    await expect(
      page.getByRole('heading', { name: 'You’ve been signed out' }),
    ).toBeFocused({ timeout: 8000 })
  })

  test('how often to refresh counts in a narrow page too', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await press(page, 'Menu for Alerts')
    await page
      .getByRole('region', { name: 'Menu for Alerts' })
      .getByText('Off', { exact: true })
      .click()
    await page.setViewportSize({ width: 400, height: 800 })
    await expect(panel(page, 'Alerts')).toContainText('3 shown')
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.clock.runFor(61_000)
    await expect
      .poll(() => asked.some((url) => url.includes('/site/requests')))
      .toBe(true)
    expect(asked.filter((url) => url.includes('/site/alerts'))).toEqual([])
  })

  test('a drag that’s taken back isn’t saved by what loads meanwhile', async ({
    page,
  }) => {
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route(/\/site\/activity/, async (route) => {
      await held
      await route.continue()
    })
    await page.goto('/site/fake?scenario=one')
    await page.goto('/?dashboard')
    await expect(panel(page, 'Reminders')).toContainText('4 shown')
    const first = saving(page)
    await press(page, 'Close Alerts')
    await first
    const all = saves(page)
    const was = await box(page, 'reminders')
    await page.mouse.move(was.x + 150, was.y + 20)
    await page.mouse.down()
    await page.mouse.move(was.x + 400, was.y + 20, { steps: 5 })
    const second = saving(page)
    answer()
    await expect(panel(page, 'Agent activity')).toContainText('6 shown')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await box(page, 'reminders')).toEqual(was)
    await second
    const { reminders } = all[0]!.layout.wins as {
      reminders: { rect: { x: number } }
    }
    const canvas = await page.locator('[data-canvas]').boundingBox()
    expect(reminders.rect.x).toBeCloseTo(was.x - (canvas?.x ?? 0), 0)
  })

  test('windows saved before they had their size still get it', async ({
    page,
  }) => {
    await open(page, 'dashboard-many')
    const fresh = await Promise.all(
      ['reminders', 'activity'].map((id) => box(page, id)),
    )
    await page.goto('/site/fake?scenario=dashboard-many')
    await page.route(/\/site\/(reminders|activity)/, () => {})
    await page.goto('/?dashboard')
    const saved = saving(page)
    await page.getByText('Scroll', { exact: true }).click()
    await page.getByText('Keep windows inside').click()
    await (await saved).response()
    await page.unroute(/\/site\/(reminders|activity)/)
    await page.reload()
    await expect(panel(page, 'Reminders')).toContainText('100 shown')
    await expect(panel(page, 'Agent activity')).toContainText('100 shown')
    await expect
      .poll(() =>
        Promise.all(['reminders', 'activity'].map((id) => box(page, id))),
      )
      .toEqual(fresh)
  })

  test('a change made while the arrangement couldn’t be loaded is kept, if there was none', async ({
    page,
  }) => {
    let fail = true
    await page.route('/site/layout', (route) =>
      fail
        ? route.fulfill({ status: 502, body: 'Bad Gateway' })
        : route.continue(),
    )
    await open(page)
    await press(page, 'Close Alerts')
    const saved = saving(page)
    fail = false
    await (await saved).response()
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Open Alerts' }),
    ).toBeVisible()
  })

  test('the other device’s, which is gone: starts anew', async ({ page }) => {
    await open(page)
    const was = await box(page, 'alerts')
    await page.route('/site/layout', (route) =>
      route.fulfill({
        status: 409,
        json: {
          error: {
            code: 'layout_changed',
            message: 'It changed.',
            version: null,
            layout: null,
          },
        },
      }),
    )
    await press(page, 'Tidy up')
    await expect(page.getByRole('alert')).toContainText('on another device', {
      timeout: 8000,
    })
    await press(page, 'The one from there')
    await expect.poll(() => box(page, 'alerts')).toEqual(was)
  })

  test('still saves after the page gets narrow in the middle of a drag', async ({
    page,
  }) => {
    await open(page)
    const was = await box(page, 'activity')
    await page.mouse.move(was.x + 150, was.y + 20)
    await page.mouse.down()
    await page.mouse.move(was.x + 250, was.y + 20, { steps: 4 })
    await page.setViewportSize({ width: 500, height: 800 })
    await expect(page.locator('[data-window]')).toHaveCount(0)
    await page.mouse.up()
    await page.setViewportSize({ width: 1280, height: 720 })
    // Not closing one: that ends a drag by itself.
    const saved = saving(page)
    await press(page, 'Tidy up')
    await saved
  })

  test('in a free spot, they cover each other only where there’s no room', async ({
    page,
  }) => {
    for (const [width, height, most] of [
      // Of 6 pairs. How high they are depends on the time of day: long times wrap.
      [1280, 800, 5],
      [1920, 1080, 2],
      [2560, 1440, 0],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page)
      await page.getByText('In a free spot').click()
      await press(page, 'Reset')
      const all = await Promise.all(
        ['approvals', 'alerts', 'reminders', 'activity'].map((id) =>
          box(page, id),
        ),
      )
      const over = all.flatMap((a, i) =>
        all
          .slice(i + 1)
          .filter(
            (b) =>
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height,
          ),
      )
      expect(over.length, `${width}×${height}`).toBeLessThanOrEqual(most)
      await page.screenshot({
        path: test.info().outputPath(`free-${width}.png`),
      })
    }
  })

  for (const scenario of ['one', 'dashboard-many'])
    test(`in free spots, every title bar can be seen: ${scenario}`, async ({
      page,
    }) => {
      for (const [width, height] of [
        [800, 600],
        [900, 650],
        [1024, 768],
        [1280, 720],
        [1440, 900],
        [1920, 1080],
      ] as const) {
        await page.setViewportSize({ width, height })
        await open(page, scenario)
        await page.getByText('In a free spot').click()
        await press(page, 'Reset')
        await expect
          .poll(() => leastSeen(page), { message: `${width}×${height}` })
          .toBeGreaterThanOrEqual(50)
      }
    })

  test('minimizing a window in the middle of its drag doesn’t stop saving', async ({
    page,
  }) => {
    await open(page)
    const was = await box(page, 'activity')
    await page.mouse.move(was.x + 150, was.y + 20)
    await page.mouse.down()
    await page.mouse.move(was.x + 250, was.y + 20, { steps: 4 })
    await press(page, 'Minimize Agent activity')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    const saved = saving(page)
    await press(page, 'Tidy up')
    await saved
  })

  test('in free spots, every title bar can be seen when the lists come in another order', async ({
    page,
  }) => {
    for (const [width, height] of [
      [1100, 768],
      [1280, 720],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page)
      await page.getByText('In a free spot').click()
      const lists = ['activity', 'reminders', 'alerts', 'requests']
      const names = [
        'Agent activity',
        'Reminders',
        'Alerts',
        'Waiting approvals',
      ]
      const answers: (() => void)[] = []
      const saved = saving(page)
      await press(page, 'Reset')
      await (await saved).response()
      for (const list of lists) {
        const held = new Promise<void>((resolve) => answers.push(resolve))
        await page.route(new RegExp(`/site/${list}`), async (route) => {
          await held
          await route.fallback()
        })
      }
      await page.goto('/?dashboard')
      await press(page, 'Reset')
      for (const [i, name] of names.entries()) {
        answers[i]?.()
        await expect(panel(page, name)).toContainText(/shown/)
      }
      await expect
        .poll(() => leastSeen(page), { message: `${width}×${height}` })
        .toBeGreaterThanOrEqual(50)
      await page.unrouteAll({ behavior: 'ignoreErrors' })
    }
  })

  for (const how of ['clicked', 'dragged, and the drag is taken back'])
    test(`in free spots, one that’s ${how} while it loads stays there`, async ({
      page,
    }) => {
      await open(page)
      await page.getByText('In a free spot').click()
      const saved = saving(page)
      await press(page, 'Reset')
      await (await saved).response()
      let answer = () => {}
      const held = new Promise<void>((resolve) => (answer = resolve))
      await page.route(/\/site\/activity/, async (route) => {
        await held
        await route.fallback()
      })
      await page.goto('/?dashboard')
      // The others have their places, and this one is in front.
      await press(page, 'Reset')
      await expect(panel(page, 'Alerts')).toContainText(/shown/)
      await expect(panel(page, 'Agent activity')).toContainText('Loading…')
      const was = await box(page, 'activity')
      await page.mouse.move(was.x + 150, was.y + 20)
      await page.mouse.down()
      if (how !== 'clicked') {
        await page.mouse.move(was.x + 250, was.y + 60, { steps: 4 })
        await page.keyboard.press('Escape')
      }
      await page.mouse.up()
      answer()
      await expect(panel(page, 'Agent activity')).toContainText(/shown/)
      const now = await box(page, 'activity')
      expect({ x: now.x, y: now.y }).toEqual({ x: was.x, y: was.y })
    })

  test('in free spots, one that’s opened before it ever loaded gets a free spot', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2560, height: 1440 })
    await open(page)
    await page.getByText('In a free spot').click()
    const reset = saving(page)
    await press(page, 'Reset')
    await (await reset).response()
    // Closed before its list came
    await page.route(/\/site\/activity/, () => {})
    await page.goto('/?dashboard')
    await press(page, 'Reset')
    const closed = saving(page)
    await press(page, 'Close Agent activity')
    await (await closed).response()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page.goto('/?dashboard')
    await expect(panel(page, 'Alerts')).toContainText(/shown/)
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route(/\/site\/activity/, async (route) => {
      await held
      await route.fallback()
    })
    await press(page, 'Open Agent activity')
    await expect(page.locator('[data-window=activity]')).toBeFocused()
    answer()
    await expect(panel(page, 'Agent activity')).toContainText(/shown/)
    const mine = await box(page, 'activity')
    for (const id of ['approvals', 'alerts', 'reminders']) {
      const other = await box(page, id)
      const apart =
        mine.x >= other.x + other.width ||
        other.x >= mine.x + mine.width ||
        mine.y >= other.y + other.height ||
        other.y >= mine.y + mine.height
      expect(apart, id).toBe(true)
    }
  })
})
