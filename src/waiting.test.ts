// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useHold } from './useHold.tsx'
import { useKeepTrying, waitForServer } from './waiting.ts'

const badGateway = () => new Response('Bad Gateway', { status: 502 })
const me = () => Response.json({ name: 'Chris' })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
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

test('a code is too old if the device slept during the first check', async () => {
  let reply: (response: Response) => void = () => {}
  const { found } = start(
    () => new Promise<Response>((resolve) => (reply = resolve)),
  )
  await vi.advanceTimersByTimeAsync(100)
  vi.setSystemTime(Date.now() + 60_000)
  reply(me())
  expect(await found).toBe('back')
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

/** Answers, but takes this long, and gives up when the page does */
const slow = (seconds: number) => (_: unknown, init?: RequestInit) =>
  new Promise<Response>((resolve, reject) => {
    setTimeout(() => resolve(me()), seconds * 1000)
    init?.signal?.addEventListener('abort', () => reject(new Error('Too slow')))
  })

for (const [seconds, found, waits] of [
  [12, 'there', 0],
  // By now it says that it waits. A code is too old, and anything else is sent.
  [25, 'back', 1],
] as const)
  test(`a server that takes ${seconds} seconds to answer is asked only once`, async () => {
    // The browser's own timer, which the made-up clock doesn't have
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((after) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(), after)
      return controller.signal
    })
    vi.stubGlobal('fetch', slow(seconds))
    const onWait = vi.fn<() => void>()
    const result = waitForServer(new AbortController().signal, onWait)
    await vi.advanceTimersByTimeAsync(seconds * 1000)
    expect(await result).toBe(found)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(onWait).toHaveBeenCalledTimes(waits)
  })

test('“Don’t send it” stays for half a second, for the second click of a double click', async () => {
  vi.stubGlobal('fetch', async () => badGateway())
  const { result } = renderHook(() => useHold())
  let over = false
  let ready: Promise<unknown> = Promise.resolve()
  await act(async () => {
    ready = result.current.ready().finally(() => (over = true))
    await vi.advanceTimersByTimeAsync(100)
  })
  expect(result.current.notice).toBeTruthy()
  await act(async () => {
    result.current.stop()
    await vi.advanceTimersByTimeAsync(450)
  })
  expect(over).toBe(false)
  expect(result.current.notice).toBeTruthy()
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(await ready).toEqual({ text: 'Nothing was sent.' })
  expect(result.current.notice).toBeFalsy()
})

test('only one try at a time, also when coming back to the page', async () => {
  let answer = () => {}
  const retry = vi.fn<() => Promise<void>>(
    () => new Promise((resolve) => (answer = resolve)),
  )
  renderHook(() => useKeepTrying(true, retry))
  await vi.advanceTimersByTimeAsync(1000)
  expect(retry).toHaveBeenCalledTimes(1)
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(retry).toHaveBeenCalledTimes(1)
  answer()
  await vi.advanceTimersByTimeAsync(2000)
  expect(retry).toHaveBeenCalledTimes(2)
})
