// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useEffect, useRef } from 'react'
import { isThere } from './api.ts'

// The page can't tell a restart from an outage: either way, nobody answers.

/** How long to wait before the next try: 1, 2, 4, 8, then 15 seconds */
const pause = (tries: number) => Math.min(1000 * 2 ** tries, 15_000)

const giveUpAfter = 2 * 60_000

/** A code that waited longer for the first answer may be too old, and would cost a try. */
const codeStaysGood = 20_000

/** Whether the server is there, came back, stayed away, or nobody wants to know any more. */
export type Found = 'there' | 'back' | 'gone' | 'stopped'

/** Waits for the server, for about two minutes at most. */
export async function waitForServer(
  signal: AbortSignal,
  onWait: () => void,
): Promise<Found> {
  const from = Date.now()
  const until = from + giveUpAfter
  const stopped = new Promise<false>((resolve) =>
    signal.addEventListener('abort', () => resolve(false), { once: true }),
  )
  for (let tries = 0; ; tries++) {
    const there = await Promise.race([isThere(), stopped])
    if (signal.aborted) return 'stopped'
    const now = Date.now()
    // Also if it answers after all: this device may have been asleep, and the person gone.
    if (now > until) return 'gone'
    if (there)
      return tries === 0 && now - from <= codeStaysGood ? 'there' : 'back'
    if (now + pause(tries) > until) return 'gone'
    onWait()
    await Promise.race([
      new Promise((resolve) => setTimeout(resolve, pause(tries))),
      stopped,
    ])
    if (signal.aborted) return 'stopped'
  }
}

/** After a load that failed: tries again by itself, as long as someone can see the page. */
export function useKeepTrying(failed: boolean, retry: () => Promise<unknown>) {
  const latest = useRef(retry)
  useEffect(() => {
    latest.current = retry
  }, [retry])
  useEffect(() => {
    if (!failed) return
    let over = false
    let asking = false
    let tries = 0
    let timer: ReturnType<typeof setTimeout>
    const later = () => {
      timer = setTimeout(() => void again(), pause(tries++))
    }
    const again = async () => {
      // Coming back to the page tries at once.
      if (asking || document.visibilityState !== 'visible') return
      clearTimeout(timer)
      asking = true
      await latest.current()
      asking = false
      if (!over) later()
    }
    const back = () => void again()
    later()
    document.addEventListener('visibilitychange', back)
    return () => {
      over = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [failed])
}
