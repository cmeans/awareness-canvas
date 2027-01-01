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

const states: Record<string, (page: Page) => Promise<void>> = {
  dashboard: async (page) => {
    await open(page)
    await expect(panel(page, 'Waiting approvals')).toContainText('Test request')
    await expect(panel(page, 'Alerts')).toContainText('Level: critical')
    await expect(panel(page, 'Alerts')).toContainText('Muted: Yes')
    await expect(panel(page, 'Reminders')).toContainText('due now')
    await expect(panel(page, 'Agent activity')).toContainText('A deleted note')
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
    await expect(panel(page, 'Agent activity')).toContainText('“site”')
    await expect(
      page.getByRole('link', { name: 'Approve', exact: true }),
    ).toHaveCount(0)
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
  'a server without it': async (page) => {
    await page.goto('/site/fake?scenario=older-server')
    await page.goto('/?dashboard')
    await expect(
      page.getByRole('heading', { name: 'There’s no dashboard here yet' }),
    ).toBeVisible()
  },
}

for (const [name, show] of Object.entries(states))
  for (const colorScheme of ['light', 'dark'] as const)
    test(`${name}, ${colorScheme}: accessible, and nothing sticks out`, async ({
      page,
    }) => {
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
  await reminders.getByLabel('Search').fill('reminder 229')
  await expect(reminders).toContainText('1 of 230 shown')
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
})
