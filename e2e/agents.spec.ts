// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Agents and their keys, against the fake server in fake/api.ts.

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
/** An agent's keys and settings, which "Manage" shows below its row */
const agent = (page: Page, name: string) =>
  page.getByRole('region', { name: `“${name}”` })
const row = (page: Page, name: string) =>
  page.getByRole('row', { name: `“${name}”` })
/** Opens them, if they aren't yet. */
async function manage(page: Page, name: string) {
  const button = page.getByRole('button', { name: `Manage “${name}”` })
  if ((await button.getAttribute('aria-expanded')) === 'false')
    await button.click()
  return agent(page, name)
}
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
  const card = await manage(page, name)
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
    await expect(row(page, 'dev-laptop')).toContainText('AI agent')
    await expect(row(page, 'nightly-backup')).toContainText('Never')
    await expect(row(page, 'old-website')).toContainText('Turned off')
    // Nothing is open at first.
    await expect(page.getByRole('region')).toHaveCount(0)
    // Also on a phone, where the table leaves it out
    await expect(await manage(page, 'dev-laptop')).toContainText(
      'Entries in the last 30 days: 12 added, 3 changed, 1 deleted.',
    )
  },
  'everything unfolded': async (page) => {
    await open(page)
    await expect(row(page, 'dev-laptop')).toBeVisible()
    for (const name of ['dev-laptop', 'nightly-backup', 'old-website'])
      await manage(page, name)
    for (const one of await page.locator('summary').all()) await one.click()
    await expect(page.getByText('Earlier keys (2)')).toBeVisible()
    const laptop = await manage(page, 'dev-laptop')
    await expect(laptop.getByText(/: canceled /)).toHaveCount(1)
    await expect(laptop.getByText(/: ended /)).toHaveCount(1)
    // The newest use of any key, not the oldest
    await expect(laptop).toContainText(/Last active (today|yesterday)/)
  },
  'no agents': async (page) => {
    await open(page, 'no-agents')
    await expect(page.getByText('You have no agents here yet.')).toBeVisible()
    // The server doesn't know its address either.
    await expect(page.getByText('connect to this address')).toHaveCount(0)
    await expect(page.getByText('null')).toHaveCount(0)
  },
  'odd names': async (page) => {
    await open(page, 'odd-agents')
    await expect(page.getByRole('rowheader').first()).toContainText('[U+202E]')
    await expect(row(page, '<b>bold</b>')).toBeVisible()
    await expect(page.getByText('in the last 30 days')).toHaveCount(0)
    await expect(page.getByRole('columnheader')).toHaveCount(
      page.viewportSize()!.width < 640 ? 3 : 4,
    )
  },
  'an older server': async (page) => {
    await open(page, 'older-server')
    await expect(page.getByText('can’t show them here yet')).toBeVisible()
  },
  'codes not set up': async (page) => {
    await open(page, 'no-codes')
    await unfold(await manage(page, 'dev-laptop'), 'Make a new key')
    await expect(
      page.getByRole('link', { name: 'Set up codes' }),
    ).toHaveAttribute('href', '/?codes')
  },
  locked: async (page) => {
    await open(page, 'locked')
    await expect(page.getByRole('alert').first()).toContainText(
      'You can still turn agents off and cancel keys',
    )
    await expect(page.getByRole('alert').first()).toContainText(
      'If that wasn’t you',
    )
    await unfold(await manage(page, 'dev-laptop'), 'Make a new key')
    await expect(
      agent(page, 'dev-laptop').getByText('Codes don’t work until').first(),
    ).toBeVisible()
  },
  'a new key': async (page) => {
    await open(page)
    await makeKey(page, 'dev-laptop')
    await expect(page.getByText(/^awareness_/)).toBeVisible()
    await unfold(page.locator('main'), 'If the agent runs in Claude Code')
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
  await expect(row(page, 'dev-laptop')).toBeVisible()
  await page.goto('/site/fake?scenario=older-server')
  await expect(page.getByRole('link', { name: 'Codes and' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Agents and their keys' }),
  ).toHaveCount(0)
})

test('adding an agent and making its first key', async ({ page }) => {
  await open(page)
  // Never that Claude Code needs no key: its agents would then share one identity.
  await expect(page.getByText('Give each agent its own key.')).toBeVisible()
  await expect(page.getByText('several Claude Code agents')).toBeVisible()
  await expect(page.getByText('look like one')).toBeVisible()
  await expect(page.getByText(/needs? no key/)).toHaveCount(0)
  await expect(
    page.getByText('https://awareness.example/mcp', { exact: true }),
  ).toBeVisible()
  await add(page, 'dev-website')
  await expect(heading(page, '“dev-website”')).toBeFocused()
  await expect(agent(page, 'dev-website')).toContainText('Now make a key')
  // By name, as the server sends them
  await expect(page.getByRole('rowheader')).toHaveCount(4)
  await expect(page.getByRole('rowheader').nth(1)).toContainText('dev-website')

  const card = await manage(page, 'dev-website')
  await unfold(card, 'Make a new key')
  await card.getByLabel('How long it works').selectOption('A year')
  const asked = page.waitForRequest(/\/keys$/)
  await card.getByLabel('Code from your authenticator app').fill('123456')
  await press(card, 'Make the key')
  expect((await asked).postDataJSON()).toEqual({ days: 365, code: '123456' })

  await expect(heading(page, 'The new key for “dev-website”')).toBeFocused()
  const key = (await page.getByText(/^awareness_/).textContent())!.trim()
  await expect(
    page.getByText('https://awareness.example/mcp', { exact: true }),
  ).toBeVisible()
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
  expect(await copied()).toMatch(/^awareness_[0-9a-f]{12}_[0-9a-f]{72}$/)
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
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Cancel key')
  await expect(card.getByText('This can’t be undone').first()).toBeVisible()
  await press(card, 'Cancel this key')
  await expect(card.getByText('The key is canceled.')).toBeVisible()
  await expect(heading(page, '“dev-laptop”')).toBeFocused()
  await expect(card.getByText('Earlier keys (3)')).toBeVisible()
  await unfold(card, 'Earlier keys')
  await expect(card.getByText(/canceled today/)).toBeVisible()
})

test('what happened to an agent before its new key isn’t said again after', async ({
  page,
}) => {
  await open(page)
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Cancel key')
  await press(card, 'Cancel this key')
  await expect(card.getByText('The key is canceled.')).toBeVisible()
  await makeKey(page, 'dev-laptop')
  await expect(heading(page, /^The new key for/)).toBeVisible()
  await press(page, 'Done')
  await expect(await manage(page, 'dev-laptop')).toContainText('Keys')
  await expect(page.getByText('The key is canceled.')).toHaveCount(0)
})

test('turning an agent off needs no code, and on again needs one', async ({
  page,
}) => {
  await open(page)
  const card = await manage(page, 'dev-laptop')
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
  const card = await manage(page, 'dev-laptop')
  await expect(card).toContainText('turned off meanwhile, so no key was made')
  await expect(card.getByText('Turn on', { exact: true })).toBeVisible()
})

test('the answer about a new key gets lost', async ({ page }) => {
  await open(page, 'lost')
  await makeKey(page, 'nightly-backup')
  const card = await manage(page, 'nightly-backup')
  await expect(card).toContainText('nobody has seen it: cancel it')
  await expect(card.getByRole('listitem')).toHaveCount(1)
})

test('other answers get lost', async ({ page }) => {
  await open(page, 'lost')
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  await press(card, 'Turn it off')
  await expect(card).toContainText('doing it twice does no harm')
  await add(page, 'dev-website')
  await expect(page.getByText('See if it’s in the list')).toBeVisible()
  await expect(row(page, 'dev-website')).toBeVisible()
})

test('the sign-in ends while the page is open', async ({ page }) => {
  await open(page, 'signed-out-later')
  await makeKey(page, 'dev-laptop')
  await expect(heading(page, 'You’ve been signed out')).toBeFocused()
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/site/signin?return=%2F%3Fagents',
  )
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(row(page, 'dev-laptop')).toBeVisible()
})

test('the list can’t be loaded at first', async ({ page }) => {
  // So that it doesn't try again by itself before the button is pressed
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1000)
  await page.goto('/site/fake?scenario=one')
  let fail = true
  await page.route('**/site/agents', (route) =>
    fail ? route.abort() : route.fallback(),
  )
  await page.goto('/?agents')
  await expect(page.getByText('Your agents couldn’t be loaded.')).toBeVisible()
  fail = false
  await press(page, 'Try again')
  await expect(row(page, 'dev-laptop')).toBeVisible()
})

/** Nothing comes back when the page asks for the list, from now on. */
const loseList = (page: Page) =>
  page.route('**/site/agents', (route) =>
    route.request().method() === 'GET' ? route.abort() : route.fallback(),
  )

test('a new key is in the list even if the list can’t be loaded again', async ({
  page,
}) => {
  await open(page)
  await makeKey(page, 'nightly-backup')
  await expect(page.getByText(/^awareness_/)).toBeVisible()
  await loseList(page)
  await press(page, 'Done')
  const card = await manage(page, 'nightly-backup')
  await expect(card.getByRole('listitem')).toHaveCount(1)
  await expect(card.getByText('No working keys.')).toHaveCount(0)
})

test('the answer about a new key gets lost, and the list too', async ({
  page,
}) => {
  await open(page, 'lost')
  await loseList(page)
  await makeKey(page, 'nightly-backup')
  await expect(agent(page, 'nightly-backup')).toContainText(
    'Load this page again and look for it',
  )
  await add(page, 'dev-website')
  await expect(page.getByText('Load this page again, and see')).toBeVisible()
})

test('the server can’t answer right now', async ({ page }) => {
  await open(page, 'unavailable')
  await makeKey(page, 'dev-laptop')
  await expect(agent(page, 'dev-laptop')).toContainText(
    'No clear answer came back.',
  )
})

test('a slow list doesn’t undo a newer change', async ({ page }) => {
  await open(page)
  await makeKey(page, 'nightly-backup')
  await expect(page.getByText(/^awareness_/)).toBeVisible()
  let hold: () => void = () => {}
  const held = new Promise<void>((resolve) => (hold = resolve))
  let asked = 0
  await page.route('**/site/agents', async (route) => {
    asked += 1
    if (asked > 1) return route.fallback()
    // How things were before the change, delivered after it
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  await press(page, 'Done')
  await expect.poll(() => asked).toBe(1)
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Turn off')
  await press(card, 'Turn it off')
  await expect(card).toContainText('none of its keys work')
  const again = page.waitForResponse('**/site/agents')
  hold()
  await again
  await expect.poll(() => asked).toBe(2)
  await expect(card).toContainText('none of its keys work')
})

test('five wrong codes: the keyboard stays with the agent', async ({
  page,
}) => {
  await open(page)
  const card = await manage(page, 'nightly-backup')
  await unfold(card, 'Make a new key')
  for (let i = 0; i < 5; i++) {
    await card.getByLabel('Code from your authenticator app').fill('000000')
    await press(card, 'Make the key')
    await expect(card).toContainText(
      i < 4 ? `${4 - i} ${i === 3 ? 'try' : 'tries'} left` : 'too many wrong',
    )
  }
  await expect(heading(page, '“nightly-backup”')).toBeFocused()
})

test('a name that’s too long is refused, not cut', async ({ page }) => {
  await open(page)
  await add(page, 'a'.repeat(65))
  await expect(page.getByText('at most 64 of them')).toBeVisible()
  await expect(page.getByRole('rowheader')).toHaveCount(3)
})

test('the 101st agent, and a key that’s gone', async ({ page }) => {
  const refuse = (pattern: string, status: number, code: string) =>
    page.route(pattern, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status, json: { error: { code, message: 'No.' } } })
        : route.fallback(),
    )
  await open(page)
  await refuse('**/site/agents', 409, 'too_many_agents')
  await add(page, 'dev-website')
  await expect(page.getByText('You have 100 agents')).toBeVisible()
  await refuse('**/site/keys/*/cancel', 404, 'not_found')
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Cancel key')
  await press(card, 'Cancel this key')
  await expect(card.getByText('It isn’t there any more')).toBeVisible()
})

test('pressing twice makes one key', async ({ page }) => {
  await open(page)
  let asked = 0
  await page.route('**/keys', async (route) => {
    asked += 1
    await new Promise((resolve) => setTimeout(resolve, 200))
    await route.fallback()
  })
  const card = await manage(page, 'dev-laptop')
  await unfold(card, 'Make a new key')
  await card.getByLabel('Code from your authenticator app').fill('123456')
  await card.getByRole('button', { name: 'Make the key' }).dblclick()
  await expect(page.getByText(/^awareness_/)).toBeVisible()
  expect(asked).toBe(1)
})

test('signed out before the list comes', async ({ page }) => {
  await page.goto('/site/fake?scenario=one')
  await page.route('**/site/agents', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'signed_out', message: 'No.' } },
    }),
  )
  await page.goto('/?agents')
  await expect(heading(page, 'You’ve been signed out')).toBeVisible()
})

test('a new key says how to put it into Claude Code', async ({ page }) => {
  await open(page)
  await makeKey(page, 'dev-laptop')
  await unfold(page.locator('main'), 'If the agent runs in Claude Code')
  const commands = await page.locator('code').allTextContents()
  expect(commands).toEqual([
    'mcp-awareness-key save --agent dev-laptop --server https://awareness.example/mcp',
    `claude mcp add-json awareness '{"type":"http","url":"https://awareness.example/mcp","headersHelper":"mcp-awareness-key headers --agent dev-laptop"}'`,
    'claude mcp remove awareness -s local',
  ])
  // The key itself would stay in the terminal's history.
  expect(commands.join()).not.toContain('awareness_')
  await expect(page.getByRole('link', { name: 'install' })).toHaveAttribute(
    'target',
    '_blank',
  )
})

for (const [what, change] of [
  ['no address', { mcp_url: null }],
  ['an odd address', { mcp_url: "https://a.example/mcp'; x '" }],
  ['an odd name', { name: "x'; y '\u202e" }],
] as const)
  test(`no commands with ${what}`, async ({ page }) => {
    await page.route('**/site/agents', async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      if ('name' in change) json.entries[0].name = change.name
      else json.mcp_url = change.mcp_url
      await route.fulfill({ response, json })
    })
    await open(page)
    await page.getByRole('button', { name: 'Manage' }).first().click()
    const card = page.getByRole('region')
    await unfold(card, 'Make a new key')
    await card.getByLabel('Code from your authenticator app').fill('123456')
    await press(card, 'Make the key')
    await expect(page.getByText(/^awareness_/)).toBeVisible()
    await expect(page.locator('code')).toHaveCount(0)
  })

test('an address looks as it is, with no signs joined', async ({ page }) => {
  await open(page)
  await expect(page.getByText('https://awareness.example/mcp')).toHaveCSS(
    'font-variant-ligatures',
    'none',
  )
})

const withoutCode: [string, string, (page: Page) => Promise<Locator>][] = [
  [
    'canceling a key',
    '**/site/keys/*/cancel',
    async (page) => {
      const card = await manage(page, 'dev-laptop')
      await unfold(card, 'Cancel key')
      return card.getByRole('button', { name: 'Cancel this key' }).first()
    },
  ],
  [
    'turning an agent off',
    '**/disable',
    async (page) => {
      const card = await manage(page, 'dev-laptop')
      await unfold(card, 'Turn off')
      return card.getByRole('button', { name: 'Turn it off' })
    },
  ],
  [
    'adding an agent',
    '**/site/agents',
    async (page) => {
      await page.getByLabel('Name').fill('dev-website')
      return page.getByRole('button', { name: 'Add', exact: true })
    },
  ],
]
for (const [what, address, prepare] of withoutCode) {
  test(`${what}: pressing twice sends it once`, async ({ page }) => {
    await open(page)
    const button = await prepare(page)
    let sent = 0
    await page.route(address, async (route) => {
      if (route.request().method() === 'POST') sent += 1
      await new Promise((resolve) => setTimeout(resolve, 200))
      await route.fallback()
    })
    const answer = page.waitForResponse(address)
    await button.dblclick()
    await answer
    expect(sent).toBe(1)
  })

  test(`${what}: says so if you’ve been signed out`, async ({ page }) => {
    await open(page)
    const button = await prepare(page)
    await page.route(address, (route) =>
      route.fulfill({
        status: 401,
        json: { error: { code: 'signed_out', message: 'No.' } },
      }),
    )
    await button.click()
    await expect(heading(page, 'You’ve been signed out')).toBeVisible()
  })
}

test('the form for a new agent is above the table', async ({ page }) => {
  await open(page)
  const form = (await heading(page, 'Add an agent').boundingBox())!
  const table = (await page.getByRole('table').boundingBox())!
  expect(form.y).toBeLessThan(table.y)
})

test('the table: what it shows, on a phone less', async ({ page }) => {
  await open(page)
  const columns = page.getByRole('columnheader')
  await page.setViewportSize({ width: 1000, height: 800 })
  await expect(columns).toHaveText([
    'Agent',
    'Last active',
    'Entries, last 30 days',
    'Working keys',
    'Keys and settings',
  ])
  const laptop = row(page, 'dev-laptop').getByRole('cell')
  await expect(laptop.nth(0)).toContainText(/^(today|yesterday) at/)
  await expect(laptop.nth(1)).toHaveText('12 added, 3 changed, 1 deleted')
  await expect(laptop.nth(2)).toHaveText('2')
  expect((await page.getByRole('table').boundingBox())!.width).toBeGreaterThan(
    800,
  )
  await expect(heading(page, 'Your agents')).toBeVisible()
  // Its keys don't work while it's off.
  await expect(row(page, 'old-website')).toContainText('None while it’s off')
  await page.setViewportSize({ width: 375, height: 800 })
  await expect(columns).toHaveText([
    'Agent',
    'Last active',
    'Keys and settings',
  ])
})

test('“Manage” shows an agent’s keys and settings, and hides them again', async ({
  page,
}) => {
  await open(page)
  const button = page.getByRole('button', { name: 'Manage “dev-laptop”' })
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await button.press('Enter')
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(agent(page, 'dev-laptop')).toBeVisible()
  await expect(agent(page, 'nightly-backup')).toHaveCount(0)
  await button.press('Enter')
  await expect(agent(page, 'dev-laptop')).toHaveCount(0)
  await expect(button).toBeFocused()
})

for (const [name, what] of [
  ['dev-laptop', 'Make a new key'],
  ['old-website', 'Turn on'],
] as const) {
  for (const how of ['click', 'keyboard'] as const)
    test(`“${what}” goes to the code (${how})`, async ({ page }) => {
      await open(page)
      const card = await manage(page, name)
      const summary = card.locator('summary', { hasText: what })
      const toggle = () =>
        how === 'click' ? summary.click() : summary.press('Enter')
      await toggle()
      const code = card.getByLabel('Code from your authenticator app')
      await expect(code).toBeFocused()
      // Closing it doesn't.
      await toggle()
      await expect(code).toBeHidden()
    })
}

test('one agent without counts among others', async ({ page }) => {
  await page.route('**/site/agents', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    delete json.entries[0].changes
    await route.fulfill({ response, json })
  })
  await page.setViewportSize({ width: 1000, height: 800 })
  await open(page)
  await expect(page.getByRole('row').nth(1)).toContainText('Not known')
})

test('with many agents, what to do after adding one is in view', async ({
  page,
}) => {
  await page.route('**/site/agents', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const json = await response.json()
    for (let i = 0; i < 30; i++)
      json.entries.push({
        ...json.entries[1],
        id: `more-${i}`,
        name: `x-${String(i).padStart(2, '0')}`,
        keys: [],
      })
    await route.fulfill({ response, json })
  })
  await open(page)
  // Each ends up at another height in the window.
  for (const name of ['bb', 'x-03a', 'x-17a', 'zz']) {
    await add(page, name)
    await expect(heading(page, `“${name}”`)).toBeFocused()
    await expect(heading(page, `“${name}”`)).toBeInViewport()
    const card = agent(page, name)
    await expect(card.getByText('Added. Now make a key')).toBeInViewport()
    await expect(card.getByText('Make a new key')).toBeInViewport()
  }
})

const failures: [string, string, string, string, string][] = [
  ['canceling a key', 'dev-laptop', 'Cancel key', 'Cancel this key', '/cancel'],
  ['turning it off', 'dev-laptop', 'Turn off', 'Turn it off', '/disable'],
  ['turning it on', 'old-website', 'Turn on', 'Turn it on', '/enable'],
  ['making a key', 'dev-laptop', 'Make a new key', 'Make the key', '/keys'],
]
for (const [what, name, summary, action, address] of failures)
  for (const hidden of ['its settings were', 'its form was'])
    test(`${what} fails after ${hidden} folded away: it shows again`, async ({
      page,
    }) => {
      await open(page)
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route(`**${address}`, async (route) => {
        await held
        await route.fulfill({
          status: 403,
          json: { error: { code: 'wrong_code', message: 'It failed.' } },
        })
      })
      const card = await manage(page, name)
      await unfold(card, summary)
      const code = card.getByLabel('Code from your authenticator app')
      const withCode = await code.isVisible()
      if (withCode) await code.fill('000000')
      const sent = page.waitForRequest(`**${address}`)
      await card.getByRole('button', { name: action }).first().click()
      await sent
      if (hidden === 'its form was') {
        await unfold(card, summary)
        await expect(
          card.getByRole('button', {
            name: /^(One moment|Cancel this|Turn it)/,
          }),
        ).toHaveCount(0)
      } else {
        await page.getByRole('button', { name: `Manage “${name}”` }).click()
        await expect(card).toHaveCount(0)
      }
      const other = page.getByLabel('Name', { exact: true })
      await other.fill('dev-')
      release()
      await expect(
        card.getByRole('alert').filter({ hasText: /failed|code/ }),
      ).toBeVisible()
      await expect(other).toBeFocused()
    })

/** Makes a key, folds the form away while it's sent, and gives what lets the answer come. */
async function foldWhileSending(page: Page, answer: (route: Route) => unknown) {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/keys', async (route) => {
    await held
    await answer(route)
  })
  const sent = page.waitForRequest('**/keys')
  await makeKey(page, 'dev-laptop', '000000')
  await sent
  const card = agent(page, 'dev-laptop')
  await unfold(card, 'Make a new key')
  const code = card.getByLabel('Code from your authenticator app')
  await expect(code).toBeHidden()
  return { card, code, release }
}

test('a form that shows again takes the focus only from its own parts', async ({
  page,
}) => {
  for (const where of ['Turn off', 'Manage', 'Make a new key']) {
    await open(page)
    const { card, code, release } = await foldWhileSending(page, (route) =>
      route.fallback(),
    )
    const on =
      where === 'Manage'
        ? page.getByRole('button', { name: 'Manage “nightly-backup”' })
        : card.locator('summary').filter({ hasText: where })
    await on.focus()
    release()
    await expect(card.getByRole('alert')).toContainText('code')
    await expect(code).toBeVisible()
    await expect(where === 'Make a new key' ? code : on).toBeFocused()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  }
})

test('no clear answer about a new key: the form for another stays folded', async ({
  page,
}) => {
  await open(page)
  const { card, code, release } = await foldWhileSending(page, (route) =>
    route.abort(),
  )
  release()
  await expect(card).toContainText('nobody has seen it: cancel it')
  await expect(code).toBeHidden()
})
