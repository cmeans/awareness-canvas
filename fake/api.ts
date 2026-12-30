// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// A stand-in for the server, for `npm run dev`, `npm run preview` and the browser tests.
// It follows docs/site-api.md and is never part of the build. Open /site/fake to choose
// what the page finds. Each choice starts over, for that browser only.

import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'

type Fields = Record<string, unknown> & {
  id: string
  number: number
  state: string
}

type World = {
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
  /** How many times the page is told the server is down before things work */
  silent: number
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
    silent: 0,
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
  const key =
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

  let world = worlds.get(key)
  if (!world) worlds.set(key, (world = newWorld('one')))
  const post = req.method === 'POST'
  if (post && req.headers.origin !== url.origin)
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
  if (world.silent > 0 && url.pathname === '/site/me') {
    world.silent -= 1
    return send(res, 502, 'Bad Gateway', 'text/plain')
  }

  const posts = /\/(approve|decline|setup|confirm|backup)$/.test(url.pathname)
  if (
    !/^\/site\/(me|requests(\/[^/]+(\/(approve|decline))?)?|codes\/(setup|confirm|backup))$/.test(
      url.pathname,
    )
  )
    return send(res, 404, 'Not Found', 'text/plain')
  if (world.trouble === 'no-key' && url.pathname.startsWith('/site/codes/'))
    return send(res, 404, 'Not Found', 'text/plain')
  if (post !== posts) return send(res, 405, 'Method Not Allowed', 'text/plain')

  try {
    const reply = await decide(world, url, req)
    if (reply === null) return send(res, 502, 'Bad Gateway', 'text/plain')
    send(res, 200, JSON.stringify(reply), 'application/json')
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
    }
  }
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
  const made = randomUUID().replaceAll('-', '').toUpperCase()
  return {
    backup_codes: Array.from(
      { length: 10 },
      (_, i) => `${made.slice(i, i + 4)}-${made.slice(i + 10, i + 14)}`,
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
