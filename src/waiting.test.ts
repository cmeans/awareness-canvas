// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { waitForServer } from './waiting.ts'

const badGateway = () => new Response('Bad Gateway', { status: 502 })
const me = () => Response.json({ name: 'Chris' })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function start(answer: () => Response | Promise<Response>) {
  const asked = vi.fn<typeof fetch>(async () => answer())
  vi.stubGlobal('fetch', asked)
  const controller = new AbortController()
  const onWait = vi.fn<() => void>()
  const from = Date.now()
  let seconds: number | null = null
  const found = waitForServer(controller.signal, onWait).finally(
    () => (seconds = (Date.now() - from) / 1000),
  )
  return { asked, onWait, found, controller, seconds: () => seconds }
}

test('a server that answers is asked once, and nothing waits', async () => {
  const { found, asked, onWait } = start(me)
  expect(await found).toBe('there')
  expect(asked).toHaveBeenCalledTimes(1)
  expect(asked.mock.calls[0]?.[0]).toBe('/site/me')
  expect(onWait).not.toHaveBeenCalled()
})

test('waits a little longer between tries, until it’s back', async () => {
  const times: number[] = []
  const from = Date.now()
  const { found, onWait } = start(() => {
    times.push((Date.now() - from) / 1000)
    return times.length < 7 ? badGateway() : me()
  })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(await found).toBe('back')
  expect(times).toEqual([0, 1, 3, 7, 15, 30, 45])
  expect(onWait).toHaveBeenCalled()
})

test('gives up after about two minutes', async () => {
  const { found, seconds } = start(badGateway)
  await vi.advanceTimersByTimeAsync(100_000)
  expect(seconds()).toBeNull()
  await vi.advanceTimersByTimeAsync(20_000)
  expect(await found).toBe('gone')
})

test('an answer after much longer comes too late, as when the device slept', async () => {
  let asked = 0
  const { found } = start(() => (++asked === 1 ? badGateway() : me()))
  await vi.advanceTimersByTimeAsync(500)
  vi.setSystemTime(Date.now() + 60 * 60_000)
  await vi.advanceTimersByTimeAsync(1000)
  expect(await found).toBe('gone')
})

test('can be stopped between tries', async () => {
  const { found, asked, controller } = start(badGateway)
  await vi.advanceTimersByTimeAsync(1500)
  controller.abort()
  expect(await found).toBe('stopped')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(asked).toHaveBeenCalledTimes(2)
})

test('can be stopped while asking, whatever the answer', async () => {
  let reply: (response: Response) => void = () => {}
  const { found, controller } = start(
    () => new Promise<Response>((resolve) => (reply = resolve)),
  )
  await vi.advanceTimersByTimeAsync(100)
  controller.abort()
  reply(me())
  expect(await found).toBe('stopped')
})
