// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { afterEach, expect, test, vi } from 'vitest'
import {
  approve,
  asksForCodes,
  confirmCodes,
  getMe,
  getRequest,
  isThere,
  linkedId,
  NoAnswer,
  NotOffered,
  Refused,
  setUpCodes,
} from './api.ts'

const id = '0b8f2c1e-3d4a-4b5c-8d6e-7f8091a2b3c4'
const request = {
  id,
  number: 47,
  action: 'test',
  state: 'waiting',
  title: 'Test request',
  details: 'This is only a test.',
  destructive: false,
  created: '2026-12-30T14:14:00+00:00',
  expires: '2026-12-31T14:14:00+00:00',
  requested_by: { id: 'dev-laptop', basis: 'key' },
  decided: null,
  decided_by: null,
}

function reply(body: unknown, status = 200) {
  const fetched = vi.fn<typeof fetch>(async () =>
    Response.json(body, { status }),
  )
  vi.stubGlobal('fetch', fetched)
  return fetched
}

afterEach(() => vi.unstubAllGlobals())

test('a request counts as destructive unless the server says it is not', async () => {
  reply(request)
  expect((await getRequest(id)).destructive).toBe(false)
  for (const destructive of [true, undefined, null, 'false', 0]) {
    reply({ ...request, destructive })
    expect((await getRequest(id)).destructive).toBe(true)
  }
})

test('a missing person or agent is not known', async () => {
  reply({ ...request, requested_by: null })
  expect((await getRequest(id)).requestedBy).toBeNull()
})

test('codes count as not set up until the server says they are', async () => {
  reply({ name: 'Chris' })
  expect(await getMe()).toEqual({
    name: 'Chris',
    codesSetUp: false,
    lockedUntil: null,
    agents: false,
    dashboard: false,
  })
})

test('a code is sent as it was typed', async () => {
  const fetched = reply({ ...request, state: 'approved' })
  await approve(id, '123 456')
  const [address, options] = fetched.mock.calls[0] ?? []
  expect(address).toBe(`/site/requests/${id}/approve`)
  expect(options).toMatchObject({ method: 'POST', body: '{"code":"123 456"}' })
})

test('a refusal carries what the server said', async () => {
  reply(
    { error: { code: 'wrong_code', message: 'No match.', tries_left: 3 } },
    403,
  )
  const error = await approve(id, '1').catch((thrown: unknown) => thrown)
  expect(error).toBeInstanceOf(Refused)
  expect(error).toMatchObject({
    code: 'wrong_code',
    message: 'No match.',
    triesLeft: 3,
  })
})

test.each([
  ['a refusal without a reason', { nothing: 1 }, 403],
  ['a list where a request belongs', [], 200],
  ['a request with no title', { ...request, title: undefined }, 200],
  ['a request with a broken time', { ...request, expires: 'soon' }, 200],
])('%s is no answer', async (_, body, status) => {
  reply(body, status)
  await expect(getRequest(id)).rejects.toBeInstanceOf(NoAnswer)
})

test('a page instead of data, or a lost connection, is no answer', async () => {
  vi.stubGlobal('fetch', async () => new Response('<!doctype html>'))
  await expect(getMe()).rejects.toBeInstanceOf(NoAnswer)
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await expect(getMe()).rejects.toBeInstanceOf(NoAnswer)
})

test.each([
  ['', null],
  ['?other=1', null],
  [`?request=${id}`, id],
  ['?request=', ''],
  ['?request=../codes/backup?x=', ''],
  [`?request=${id}/approve`, ''],
])('the link %j asks for %j', (search, expected) => {
  expect(linkedId(search)).toBe(expected)
})

test('setting up codes takes only an authenticator address', async () => {
  const uri = 'otpauth://totp/Awareness:Chris?secret=ABC'
  const fetched = reply({ secret: 'ABC', uri })
  expect(await setUpCodes()).toEqual({ secret: 'ABC', uri })
  expect(fetched.mock.calls[0]?.[1]?.body).toBe('{}')
  await setUpCodes('123 456')
  expect(fetched.mock.calls[1]?.[1]?.body).toBe('{"code":"123 456"}')
  for (const bad of ['https://example.com/', 'javascript:alert(1)', 7]) {
    reply({ secret: 'ABC', uri: bad })
    await expect(setUpCodes()).rejects.toThrow(NoAnswer)
  }
})

test('backup codes that make no sense count as no answer', async () => {
  reply({ backup_codes: ['A', 'B'] })
  expect(await confirmCodes('123456')).toEqual(['A', 'B'])
  for (const bad of [undefined, [], 'A', ['A', 7]]) {
    reply({ backup_codes: bad })
    await expect(confirmCodes('123456')).rejects.toThrow(NoAnswer)
  }
})

test('the address says when the codes page is wanted', () => {
  expect(asksForCodes('?codes')).toBe(true)
  expect(asksForCodes('?request=codes')).toBe(false)
})

test('a call the server doesn’t have isn’t a missing request', async () => {
  vi.stubGlobal('fetch', async () => new Response('Not Found', { status: 404 }))
  await expect(setUpCodes()).rejects.toThrow(NotOffered)
  reply({ error: { code: 'not_found', message: 'No.' } }, 404)
  await expect(getRequest(id)).rejects.toThrow(Refused)
})

test.each<[string, boolean, () => Response | Promise<Response>]>([
  ['its usual reply', true, () => Response.json({ name: 'Chris' })],
  ['signed out', true, () => refusal('signed_out', 401)],
  ['its database is away', false, () => refusal('unavailable', 503)],
  ['a proxy’s 502', false, () => new Response('Bad', { status: 502 })],
  ['a proxy’s 404', false, () => new Response('Not Found', { status: 404 })],
  [
    'JSON that isn’t the server’s',
    false,
    () => Response.json({}, { status: 502 }),
  ],
  ['no reply', false, () => Promise.reject(new TypeError('Failed to fetch'))],
])('whether the server is there, from %s: %s', async (_, there, answer) => {
  vi.stubGlobal('fetch', async () => answer())
  expect(await isThere()).toBe(there)
})

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'No.' } }, { status })
