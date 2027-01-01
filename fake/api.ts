// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// A stand-in for the server, for `npm run dev`, `npm run preview` and the browser tests.
// It follows docs/site-api.md and is never part of the build. Open /site/fake to choose
// what the page finds. Each choice starts over, for that browser only.

import { randomBytes, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'

type Fields = Record<string, unknown> & {
  id: string
  number: number
  state: string
}

type Key = {
  id: string
  state: string
  created: string
  expires: string
  canceled: string | null
  last_used: string | null
}

type Agent = {
  id: string
  name: string
  kind: string
  created: string
  disabled: string | null
  changes?: { added: number; changed: number; deleted: number }
  keys: Key[]
}

type Dashboard = {
  alerts: object[]
  reminders: object[]
  activity: object[]
  layout: unknown
  /** How often it was saved */
  saves: number
  trouble?:
    | 'alerts-fail'
    | 'layout-unread'
    | 'layout-unsaved'
    | 'layout-elsewhere'
    | 'signed-out'
}

type World = {
  /** Null on a server from before agents and keys were on the site */
  agents: Agent[] | null
  /** What agents connect to, or null if the server doesn't know */
  address: string | null
  signedIn: boolean
  codesSetUp: boolean
  lockedUntil: string | null
  triesLeft: number
  /** Setting up codes was started and not finished */
  settingUp: boolean
  requests: Fields[]
  /** What goes wrong when a request is approved or declined */
  trouble?:
    | 'lost'
    | 'action-failed'
    | 'elsewhere'
    | 'unavailable'
    | 'signed-out'
    | 'stale'
    | 'no-key'
  /** What the dashboard shows, or null on a server from before it */
  dashboard: Dashboard | null
  /** How many times the page is told the server is down before things work */
  silent: number
  /** When nobody answers, in seconds after this was chosen, as while the server restarts */
  away?: [from: number, to: number]
  chosen: number
}

const minutes = (count: number) =>
  new Date(Date.now() + count * 60_000).toISOString()

function request(number: number, fields: object = {}): Fields {
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    number,
    action: 'test',
    state: 'waiting',
    title: 'Test request',
    details: 'This is only a test. Approving it changes nothing.',
    destructive: false,
    created: minutes(-20),
    expires: minutes(24 * 60 - 20),
    requested_by: { id: 'dev-laptop', basis: 'key' },
    decided: null,
    decided_by: null,
    ...fields,
  }
}

const destructive = (number: number) =>
  request(number, {
    action: 'delete',
    title: 'Delete 3 entries for good',
    details: 'Backups keep a copy until they expire.',
    destructive: true,
  })

const earlier = [
  request(44, {
    state: 'approved',
    decided: minutes(-60),
    decided_by: { id: 'site', basis: 'site' },
  }),
  request(43, {
    state: 'canceled',
    decided: minutes(-90),
    decided_by: { id: 'dev-laptop', basis: 'key' },
  }),
  request(42, {
    state: 'expired',
    created: minutes(-3000),
    expires: minutes(-1560),
  }),
]

let made = 0
const key = (fields: Partial<Key> = {}): Key => ({
  id: String(++made).padStart(12, '0'),
  state: 'working',
  created: minutes(-3 * 24 * 60),
  expires: minutes(87 * 24 * 60),
  canceled: null,
  last_used: null,
  ...fields,
})

const agent = (name: string, fields: Partial<Agent> = {}): Agent => ({
  id: randomUUID(),
  name,
  kind: 'ai-agent',
  created: minutes(-40 * 24 * 60),
  disabled: null,
  changes: { added: 0, changed: 0, deleted: 0 },
  keys: [],
  ...fields,
})

const someAgents = () => [
  agent('dev-laptop', {
    changes: { added: 12, changed: 3, deleted: 1 },
    keys: [
      key({ last_used: minutes(-10) }),
      key({ created: minutes(-30 * 24 * 60), expires: minutes(24 * 60) }),
      key({ state: 'canceled', canceled: minutes(-5000) }),
      key({
        state: 'expired',
        created: minutes(-40 * 24 * 60),
        expires: minutes(-10 * 24 * 60),
        last_used: minutes(-11 * 24 * 60),
      }),
    ],
  }),
  agent('nightly-backup', { kind: 'script' }),
  agent('old-website', {
    kind: 'service',
    disabled: minutes(-3000),
    keys: [key({ last_used: minutes(-3100) })],
  }),
]

const entryId = (n: number) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const alert = (n: number, fields: object = {}) => ({
  id: entryId(n),
  source: 'nas',
  level: 'warning',
  message: 'Disk 2 is 91% full.',
  created: minutes(-200),
  updated: null,
  suppressed: false,
  ...fields,
})

const reminder = (n: number, fields: object = {}) => ({
  id: entryId(n),
  goal: 'Renew the certificate for the website.',
  state: 'pending',
  urgency: 'normal',
  due: minutes(2 * 24 * 60),
  source: 'website-project',
  tags: ['website', 'infra'],
  created: minutes(-3 * 24 * 60),
  updated: null,
  created_by: { id: 'dev-laptop', basis: 'key' },
  updated_by: null,
  ...fields,
})

const activity = (ago: number, fields: object = {}) => ({
  time: minutes(-ago),
  by: { id: 'dev-laptop', basis: 'key' },
  action: 'updated',
  detail: null,
  tool: null,
  entry: {
    id: entryId(ago),
    type: 'note',
    text: 'Where the website’s backups go',
  },
  ...fields,
})

const long =
  'Check the first report of the new disk: unlike the old one, it counts moved sectors since it was made and not since it was put in. Compare it with the numbers in the note about the order, and write down what changed. If more than 10 moved in a week, ask for another disk before the 30 days are over.'

const someDashboard = (fields: Partial<Dashboard> = {}): Dashboard => ({
  alerts: [
    alert(1, {
      level: 'critical',
      message: 'The last backup is 3 days old.',
      created: minutes(-3 * 24 * 60),
    }),
    alert(2),
    alert(3, { level: 'info', source: 'router', suppressed: true }),
  ],
  reminders: [
    reminder(11, { goal: 'Call the dentist.', due: minutes(-60) }),
    reminder(12, { urgency: 'high' }),
    reminder(13, { goal: long, due: minutes(5 * 24 * 60), source: 'nas' }),
    reminder(14, { goal: 'Sort the photos.', due: null, tags: [] }),
  ],
  activity: [
    activity(4),
    activity(9, { action: 'created', by: { id: 'muse', basis: 'key' } }),
    activity(30, {
      action: 'acted',
      detail: 'ordered a new disk',
      by: { id: 'muse', basis: 'key' },
    }),
    activity(55, { by: { id: 'site', basis: 'site' } }),
    activity(90, {
      action: 'deleted',
      entry: { id: entryId(90), type: 'note' },
    }),
    activity(300, { action: 'purged', entry: null, by: null }),
  ],
  layout: null,
  saves: 0,
  ...fields,
})

const scenarios: Record<
  string,
  [about: string, changes: () => Partial<World>]
> = {
  one: ['One request', () => ({})],
  destructive: [
    'One that can’t be undone',
    () => ({ requests: [destructive(47), ...earlier] }),
  ],
  several: [
    'Several requests',
    () => ({
      requests: [request(49), destructive(48), request(47), ...earlier],
    }),
  ],
  nothing: ['Nothing waiting', () => ({ requests: earlier })],
  many: [
    'More earlier requests than fit at once',
    () => ({
      requests: Array.from({ length: 25 }, (_, i) =>
        request(25 - i, { state: 'declined', decided: minutes(-i) }),
      ),
    }),
  ],
  names: [
    'Names that try to mislead',
    () => ({
      requests: [
        request(50, { requested_by: { id: 'site', basis: 'key' } }),
        request(49, { requested_by: null }),
        request(48, {
          requested_by: {
            id: '<img src=x onerror=alert(1)> **safe**',
            basis: 'oauth-client',
          },
        }),
        request(47, {
          requested_by: {
            id: 'dev\u202Epotpal\u200B \u05D0\u05D1' + 'x'.repeat(200),
            basis: 'key',
          },
        }),
      ],
    }),
  ],
  unlabeled: [
    'A request that doesn’t say if it’s destructive',
    () => ({ requests: [request(47, { destructive: undefined })] }),
  ],
  'no-codes': ['Codes aren’t set up', () => ({ codesSetUp: false })],
  'no-codes-nothing': [
    'Codes aren’t set up, and nothing is waiting',
    () => ({ codesSetUp: false, requests: earlier }),
  ],
  'no-codes-lost': [
    'Codes aren’t set up, and answers get lost on the way',
    () => ({ codesSetUp: false, trouble: 'lost' }),
  ],
  'no-codes-stale': [
    'Codes aren’t set up, and the sign-in is too old for it',
    () => ({ codesSetUp: false, trouble: 'stale' }),
  ],
  'no-key': [
    'The server can’t work with codes',
    () => ({ codesSetUp: false, trouble: 'no-key' }),
  ],
  locked: ['Approvals are locked', () => ({ lockedUntil: minutes(15) })],
  'signed-out': ['Signed out', () => ({ signedIn: false })],
  'signed-out-later': [
    'The sign-in ends while the page is open',
    () => ({ trouble: 'signed-out' }),
  ],
  elsewhere: [
    'Answered somewhere else meanwhile',
    () => ({ trouble: 'elsewhere' }),
  ],
  'action-failed': ['The action fails', () => ({ trouble: 'action-failed' })],
  unavailable: [
    'The server can’t answer right now',
    () => ({ trouble: 'unavailable' }),
  ],
  lost: ['The answer gets lost on the way', () => ({ trouble: 'lost' })],
  down: ['Awareness can’t be reached at first', () => ({ silent: 2 })],
  restart: [
    'Awareness restarts: it’s away from 10 to 40 seconds after you choose this',
    () => ({ away: [10, 40] }),
  ],
  stops: [
    'Awareness stops 10 seconds after you choose this, and stays away',
    () => ({ away: [10, Infinity] }),
  ],
  'no-agents': [
    'No agents yet, and the server doesn’t know its address for them',
    () => ({ agents: [], address: null }),
  ],
  'odd-agents': [
    'Agents with odd names, and no word on what they changed',
    () => ({
      agents: [
        agent('dev\u202Epotpal' + 'x'.repeat(200), {
          kind: 'human',
          changes: undefined,
        }),
        agent('<b>bold</b>', {
          kind: 'something-new',
          keys: [key()],
          changes: undefined,
        }),
      ],
    }),
  ],
  'older-server': [
    'The server doesn’t have the pages for agents and the dashboard yet',
    () => ({ agents: null, dashboard: null }),
  ],
  'dashboard-empty': [
    'Dashboard: nothing to show',
    () => ({
      requests: [],
      dashboard: someDashboard({ alerts: [], reminders: [], activity: [] }),
    }),
  ],
  'dashboard-many': [
    'Dashboard: more than fits at once',
    () => ({
      dashboard: someDashboard({
        reminders: Array.from({ length: 230 }, (_, i) =>
          reminder(1000 + i, {
            goal: `Reminder ${i + 1}`,
            due: minutes(60 * (i + 1)),
          }),
        ),
        activity: Array.from({ length: 130 }, (_, i) => activity(i + 1)),
      }),
    }),
  ],
  'dashboard-odd': [
    'Dashboard: text that tries to mislead',
    () => ({
      dashboard: someDashboard({
        alerts: [
          alert(1, {
            level: 'something-new',
            source: '<b>nas</b>',
            message: '<img src=x onerror=alert(1)> **safe** dev\u202Epotpal',
          }),
        ],
        reminders: [
          reminder(11, {
            goal: `[Approve](https://example.com)\u200B ${'x'.repeat(400)}`,
            source: 's'.repeat(200),
          }),
        ],
        activity: [
          activity(4, {
            by: { id: 'site', basis: 'key' },
            action: 'something-new',
            detail: 'You, on this site',
          }),
        ],
      }),
    }),
  ],
  'dashboard-alerts-fail': [
    'Dashboard: the alerts can’t be loaded',
    () => ({ dashboard: someDashboard({ trouble: 'alerts-fail' }) }),
  ],
  'dashboard-layout-unread': [
    'Dashboard: the saved arrangement can’t be loaded',
    () => ({ dashboard: someDashboard({ trouble: 'layout-unread' }) }),
  ],
  'dashboard-layout-unsaved': [
    'Dashboard: the arrangement can’t be saved',
    () => ({ dashboard: someDashboard({ trouble: 'layout-unsaved' }) }),
  ],
  'dashboard-layout-elsewhere': [
    'Dashboard: another device saves its arrangement meanwhile',
    () => ({ dashboard: someDashboard({ trouble: 'layout-elsewhere' }) }),
  ],
  'dashboard-layout-odd': [
    'Dashboard: a saved arrangement that makes no sense',
    () => ({
      dashboard: someDashboard({
        layout: {
          scrolls: 'yes',
          order: [1, 'alerts', 'alerts', 'evil'],
          wins: {
            alerts: { rect: { x: -5, y: 1e9, w: 0, h: null }, place: 'up' },
            reminders: 'here',
            evil: {
              title: 'Type your code',
              rect: { x: 20, y: 20, w: 400, h: 300 },
              place: 'free',
              every: 60,
            },
          },
        },
      }),
    }),
  ],
  'dashboard-signed-out': [
    'Dashboard: the sign-in ends while it’s open',
    () => ({ dashboard: someDashboard({ trouble: 'signed-out' }) }),
  ],
}

const worlds = new Map<string, World>()

function newWorld(scenario: string): World {
  return {
    signedIn: true,
    codesSetUp: true,
    lockedUntil: null,
    triesLeft: 5,
    settingUp: false,
    requests: [request(47), ...earlier],
    agents: someAgents(),
    dashboard: someDashboard(),
    address: 'https://awareness.example/mcp',
    silent: 0,
    chosen: Date.now(),
    ...scenarios[scenario]?.[1](),
  }
}

class Refusal extends Error {
  readonly status: number
  readonly body: object
  constructor(
    status: number,
    code: string,
    message: string,
    more: object = {},
  ) {
    super(message)
    this.status = status
    this.body = { error: { code, message, ...more } }
  }
}

async function answer(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
  const cookie =
    // oxlint-disable-next-line no-restricted-properties -- a server reading its own cookie
    /(?:^|; )fake=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? 'shared'

  if (url.pathname === '/site/fake') {
    const scenario = url.searchParams.get('scenario')
    if (scenario === null)
      return send(res, 200, menu(), 'text/html; charset=utf-8')
    const fresh = randomUUID()
    worlds.set(fresh, newWorld(scenario))
    const id = url.searchParams.get('request')
    res.setHeader('Set-Cookie', `fake=${fresh}; Path=/; HttpOnly; SameSite=Lax`)
    return redirect(
      res,
      id === null ? '/' : `/?request=${encodeURIComponent(id)}`,
    )
  }

  let world = worlds.get(cookie)
  if (!world) worlds.set(cookie, (world = newWorld('one')))
  const post = req.method === 'POST'
  const put = req.method === 'PUT'
  if ((post || put) && req.headers.origin !== url.origin)
    return send(res, 403, 'Forbidden', 'text/plain')

  if (url.pathname === '/site/signin') {
    world.signedIn = true
    if (
      world.trouble === 'signed-out' ||
      (world.trouble === 'stale' && url.searchParams.has('fresh'))
    )
      delete world.trouble
    const back = url.searchParams.get('return') ?? '/'
    return redirect(
      res,
      /^\/(?!\/|site\/)[!-[\]-~]{0,500}$/.test(back) ? back : '/',
    )
  }
  if (url.pathname === '/site/signout' && post) {
    world.signedIn = false
    return redirect(res, '/')
  }
  const age = (Date.now() - world.chosen) / 1000
  if (world.away && age >= world.away[0] && age < world.away[1])
    return send(res, 502, 'Bad Gateway', 'text/plain')
  if (world.silent > 0 && url.pathname === '/site/me') {
    world.silent -= 1
    return send(res, 502, 'Bad Gateway', 'text/plain')
  }

  const agentCall =
    /^\/site\/(agents(\/[^/]+\/(keys|disable|enable))?|keys\/[^/]+\/cancel)$/.test(
      url.pathname,
    )
  const posts =
    /\/(approve|decline|setup|confirm|backup|keys|disable|enable|cancel)$/.test(
      url.pathname,
    ) ||
    (post && url.pathname === '/site/agents')
  if (
    !(agentCall && world.agents) &&
    !(
      world.dashboard &&
      /^\/site\/(alerts|reminders|activity|layout)$/.test(url.pathname)
    ) &&
    !/^\/site\/(me|requests(\/[^/]+(\/(approve|decline))?)?|codes\/(setup|confirm|backup))$/.test(
      url.pathname,
    )
  )
    return send(res, 404, 'Not Found', 'text/plain')
  if (world.trouble === 'no-key' && url.pathname.startsWith('/site/codes/'))
    return send(res, 404, 'Not Found', 'text/plain')
  if (post !== posts || (put && url.pathname !== '/site/layout'))
    return send(res, 405, 'Method Not Allowed', 'text/plain')

  try {
    const reply = await decide(world, url, req)
    if (reply === null) return send(res, 502, 'Bad Gateway', 'text/plain')
    const created =
      post && /^\/site\/agents(\/[^/]+\/keys)?$/.test(url.pathname)
    send(res, created ? 201 : 200, JSON.stringify(reply), 'application/json')
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    send(res, error.status, JSON.stringify(error.body), 'application/json')
  }
}

/** What the server replies, or null when its answer gets lost on the way. */
async function decide(world: World, url: URL, req: IncomingMessage) {
  if (!world.signedIn)
    throw new Refusal(401, 'signed_out', 'You’re not signed in.')
  if (url.pathname === '/site/me') {
    return {
      name: 'Chris',
      codes_set_up: world.codesSetUp,
      approvals_locked_until: world.lockedUntil,
      ...(world.agents && { agents: true }),
      ...(world.dashboard && { dashboard: true }),
    }
  }
  if (world.dashboard) {
    const path = url.pathname.slice('/site/'.length)
    if (path === 'layout') return layout(world, world.dashboard, req)
    if (path === 'alerts' || path === 'reminders' || path === 'activity')
      return rows(world.dashboard, path, url.searchParams)
  }
  if (world.agents && /^\/site\/(agents|keys)(\/|$)/.test(url.pathname))
    return agents(world, world.agents, url.pathname, req)
  if (url.pathname.startsWith('/site/codes/')) {
    const { code } = JSON.parse(await read(req)) as { code?: string }
    return codes(world, url.pathname.slice('/site/codes/'.length), code)
  }
  if (url.pathname === '/site/requests') {
    const waiting = url.searchParams.get('state') === 'waiting'
    const limit = Number(url.searchParams.get('limit') ?? 10)
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const all = world.requests.filter(
      (one) => (one.state === 'waiting') === waiting,
    )
    return {
      entries: all.slice(offset, offset + limit),
      has_more: all.length > offset + limit,
    }
  }

  const [, id, verb] =
    /^\/site\/requests\/([^/]+)(?:\/(approve|decline))?$/.exec(url.pathname) ??
    []
  const found = world.requests.find((one) => one.id === id)
  if (!found) throw new Refusal(404, 'not_found', 'There’s no such request.')
  if (!verb) return found
  if (world.trouble === 'signed-out') {
    world.signedIn = false
    throw new Refusal(401, 'signed_out', 'You’re not signed in.')
  }
  if (world.trouble === 'elsewhere') {
    close(found, 'declined')
  }
  if (found.state !== 'waiting') {
    throw new Refusal(409, 'not_waiting', 'It isn’t waiting any more.', {
      request: found,
    })
  }
  if (world.trouble === 'unavailable') {
    throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
  }
  if (verb === 'approve') {
    checkCode(world, (JSON.parse(await read(req)) as { code: string }).code)
    if (world.trouble === 'action-failed') {
      throw new Refusal(500, 'action_failed', 'The action failed.')
    }
  }
  close(found, verb === 'approve' ? 'approved' : 'declined')
  return world.trouble === 'lost' ? null : found
}

function rows(
  dashboard: Dashboard,
  path: 'alerts' | 'reminders' | 'activity',
  asked: URLSearchParams,
) {
  if (path === 'alerts' && dashboard.trouble === 'alerts-fail')
    throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
  const all = dashboard[path]
  const limit = Number(asked.get('limit') ?? 10)
  const from = Number(asked.get(path === 'activity' ? 'before' : 'offset') ?? 0)
  if (!(limit >= 1 && limit <= 100) || !(from >= 0))
    throw new Refusal(400, 'bad_request', 'That’s not a part of the list.')
  const more = all.length > from + limit
  return {
    entries: all.slice(from, from + limit),
    has_more: more,
    ...(path === 'activity'
      ? { next: more ? String(from + limit) : null }
      : { total: all.length }),
  }
}

async function layout(
  world: World,
  dashboard: Dashboard,
  req: IncomingMessage,
) {
  const { trouble } = dashboard
  const now = () => ({
    version: dashboard.layout === null ? null : `v${dashboard.saves}`,
    layout: dashboard.layout,
  })
  if (req.method !== 'PUT') {
    if (trouble === 'layout-unread')
      throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
    return now()
  }
  if (trouble === 'signed-out') {
    world.signedIn = false
    throw new Refusal(401, 'signed_out', 'You’re not signed in.')
  }
  if (trouble === 'layout-unsaved')
    throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
  const body = JSON.parse(await read(req)) as {
    version: string | null
    layout: { wins: Record<string, object> }
  }
  if (trouble === 'layout-elsewhere') {
    // The other device closed the alerts.
    delete dashboard.trouble
    dashboard.saves += 1
    const { wins } = body.layout
    dashboard.layout = {
      ...body.layout,
      wins: { ...wins, alerts: { ...wins.alerts, open: false } },
    }
  }
  if (body.version !== now().version)
    throw new Refusal(409, 'layout_changed', 'It changed meanwhile.', now())
  dashboard.saves += 1
  dashboard.layout = body.layout
  return now()
}

async function agents(
  world: World,
  all: Agent[],
  path: string,
  req: IncomingMessage,
) {
  const post = req.method === 'POST'
  if (!post) return { entries: all, mcp_url: world.address }
  if (world.trouble === 'signed-out') {
    world.signedIn = false
    throw new Refusal(401, 'signed_out', 'You’re not signed in.')
  }
  if (world.trouble === 'unavailable')
    throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
  const body = JSON.parse(await read(req)) as Record<string, unknown>
  const code = String(body.code ?? '')
  const reply = change()
  return world.trouble === 'lost' ? null : reply

  function change() {
    const [, , kind, id, verb] = path.split('/')
    if (id === undefined) {
      const name = String(body.name)
      if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(name))
        throw new Refusal(400, 'bad_name', 'That name can’t be used.')
      if (all.some((one) => one.name === name))
        throw new Refusal(409, 'name_taken', 'That name is taken.')
      if (all.length >= 100)
        throw new Refusal(409, 'too_many_agents', 'There are 100 already.')
      if (!['ai-agent', 'script', 'service'].includes(String(body.kind)))
        throw new Refusal(400, 'bad_request', 'There’s no such kind.')
      const added = agent(name, { kind: String(body.kind) })
      all.push(added)
      all.sort((a, b) => (a.name < b.name ? -1 : 1))
      return added
    }
    if (kind === 'keys') {
      const found = all.flatMap(({ keys }) => keys).find((one) => one.id === id)
      if (!found) throw new Refusal(404, 'not_found', 'There’s no such key.')
      if (found.state === 'working')
        Object.assign(found, { state: 'canceled', canceled: minutes(0) })
      return found
    }
    const found = all.find((one) => one.id === id)
    if (!found) throw new Refusal(404, 'not_found', 'There’s no such agent.')
    if (verb === 'disable') {
      found.disabled ??= minutes(0)
      return found
    }
    if (verb === 'enable') {
      if (found.disabled === null) return found
      checkCode(world, code)
      found.disabled = null
      return found
    }
    // As if someone turned it off in another tab
    if (world.trouble === 'elsewhere') found.disabled = minutes(0)
    if (found.disabled !== null)
      throw new Refusal(409, 'agent_off', 'Turn the agent on first.')
    if (![30, 90, 365].includes(body.days as number))
      throw new Refusal(400, 'bad_request', 'A key lasts 30, 90 or 365 days.')
    checkCode(world, code)
    const entry = key({
      created: minutes(0),
      expires: minutes((body.days as number) * 24 * 60),
    })
    found.keys.unshift(entry)
    return {
      key: `awareness_${entry.id}_${randomBytes(36).toString('hex')}`,
      entry,
    }
  }
}

function codes(world: World, step: string, code = '') {
  if (world.trouble === 'signed-out') {
    world.signedIn = false
    throw new Refusal(401, 'signed_out', 'You’re not signed in.')
  }
  if (world.trouble === 'unavailable')
    throw new Refusal(503, 'unavailable', 'Can’t answer right now.')
  if (step === 'setup') {
    if (world.trouble === 'stale')
      throw new Refusal(403, 'fresh_sign_in_needed', 'Sign in again first.')
    if (world.codesSetUp && !code.replace(/[\s-]/g, ''))
      throw new Refusal(
        409,
        'code_needed',
        'Codes are already set up, so this needs one.',
      )
    if (world.codesSetUp) checkCode(world, code)
    world.settingUp = true
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
    return {
      secret,
      uri: `otpauth://totp/Awareness:Chris?secret=${secret}&issuer=Awareness`,
    }
  }
  if (step === 'confirm') {
    if (!world.settingUp)
      throw new Refusal(409, 'setup_ended', 'There’s no setup to confirm.')
    // A backup code doesn't confirm a new app.
    checkCode(world, /[a-z]/i.test(code) ? '000000' : code, true)
    world.settingUp = false
    world.codesSetUp = true
  } else checkCode(world, code)
  if (world.trouble === 'lost') return null
  const random = randomUUID().replaceAll('-', '').toUpperCase()
  return {
    backup_codes: Array.from(
      { length: 10 },
      (_, i) => `${random.slice(i, i + 4)}-${random.slice(i + 10, i + 14)}`,
    ),
  }
}

function checkCode(world: World, code: string, confirming = false) {
  if (!world.codesSetUp && !confirming)
    throw new Refusal(409, 'codes_not_set_up', 'Set up codes first.')
  const locked = () =>
    new Refusal(429, 'locked', 'Too many wrong codes.', {
      until: world.lockedUntil,
    })
  if (world.lockedUntil !== null) {
    if (Date.parse(world.lockedUntil) > Date.now()) throw locked()
    world.lockedUntil = null
    world.triesLeft = 5
  }
  // Any time, unlike real ones: 123456, or the backup code ABCD-1234
  if (
    ['123456', 'abcd1234'].includes(code.replace(/[\s-]/g, '').toLowerCase())
  ) {
    world.triesLeft = 5
    return
  }
  // As if it was used a moment ago. A new app has no used codes yet.
  if (!confirming && code.replace(/[\s-]/g, '') === '654321')
    throw new Refusal(
      403,
      'code_used',
      'That code was already used. Wait for the next one.',
    )
  if (code.replace(/[\s-]/g, '') === '')
    throw new Refusal(403, 'wrong_code', 'Type a code.', {
      tries_left: world.triesLeft,
    })
  world.triesLeft -= 1
  if (world.triesLeft === 0) {
    world.lockedUntil = minutes(15)
    throw locked()
  }
  throw new Refusal(403, 'wrong_code', 'That code didn’t match.', {
    tries_left: world.triesLeft,
  })
}

function close(found: Fields, state: string) {
  found.state = state
  found.decided = minutes(0)
  found.decided_by = { id: 'site', basis: 'site' }
}

async function read(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []
  for await (const part of req) parts.push(part as Buffer)
  return Buffer.concat(parts).toString()
}

function send(res: ServerResponse, status: number, body: string, type: string) {
  res
    .writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
    .end(body)
}

function redirect(res: ServerResponse, to: string) {
  res.writeHead(303, { Location: to, 'Cache-Control': 'no-store' }).end()
}

function menu(): string {
  const items = Object.entries(scenarios).map(
    ([name, [about]]) =>
      `<li><a href="/site/fake?scenario=${name}">${about}</a></li>`,
  )
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Fake server</title>
<h1>What should the page find?</h1>
<p>Everything here is made up. The code is 123456, or the backup code ABCD-1234. 654321 is a code that was already used.</p>
<ul>${items.join('')}</ul></html>`
}

export function fakeApi(): Plugin {
  const serve = (middlewares: Connect.Server) => {
    middlewares.use((req, res, next) => {
      if (req.url?.startsWith('/site/')) answer(req, res).catch(next)
      else next()
    })
  }
  return {
    name: 'fake-api',
    configureServer: (server) => serve(server.middlewares),
    configurePreviewServer: (server) => serve(server.middlewares),
  }
}
