// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useEffect, useRef } from 'react'
import { isThere } from './api.ts'

// The page can't tell a restart from an outage: either way, nobody answers.

/** How long to wait before the next try: 1, 2, 4, 8, then 15 seconds */
const pause = (tries: number) => Math.min(1000 * 2 ** tries, 15_000)

const giveUpAfter = 2 * 60_000

/** With no answer for this long, it says that it's waiting. A code may be too old by then. */
const patience = 20_000

/** Whether the server is there, came back, stayed away, or nobody wants to know any more. */
export type Found = 'there' | 'back' | 'gone' | 'stopped'

/** Waits for the server, for about two minutes at most. */
export async function waitForServer(
  signal: AbortSignal,
  onWait: () => void,
): Promise<Found> {
  const until = Date.now() + giveUpAfter
  let waited = false
  const wait = () => {
    waited = true
    onWait()
  }
  const stopped = new Promise<false>((resolve) =>
    signal.addEventListener('abort', () => resolve(false), { once: true }),
  )
  for (let tries = 0; ; tries++) {
    const from = Date.now()
    const timer = setTimeout(wait, patience)
    const there = await Promise.race([isThere(), stopped])
    clearTimeout(timer)
    if (signal.aborted) return 'stopped'
    const now = Date.now()
    // Also if it answers after all: this device may have been asleep, and the person gone.
    if (now > until) return 'gone'
    // After a sleep, the answer can come before the timer knows how late it is.
    if (there) return waited || now - from >= patience ? 'back' : 'there'
    if (now + pause(tries) > until) return 'gone'
    wait()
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
