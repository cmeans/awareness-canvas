// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import type { PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { type Edges, type Point, SIDE } from './desk.ts'

/** How near an edge dragging scrolls the canvas along, and how fast at most (pixels a second) */
const NEAR = 72
const FASTEST = 1100

/**
 * Scrolls toward an edge the pointer is near, but only if it was dragged that way, and if the
 * window goes or grows that way.
 */
function speed(
  pointer: number,
  size: number,
  moved: number,
  back: boolean,
  on: boolean,
) {
  const over =
    pointer > size - NEAR && moved > 0 && on
      ? pointer - (size - NEAR)
      : pointer < NEAR && moved < 0 && back
        ? pointer - NEAR
        : 0
  return Math.max(-1, Math.min(over / NEAR, 1)) * FASTEST
}

type Drag = {
  edges: Edges
  scrolls: boolean
  onMove: (by: Point, pointer: number, at: Point) => void
  onEnd: (kept: boolean) => void
}

/**
 * Follows one pointer from its press on a title bar or an edge until it's let go. All of its
 * events come to that element, also from outside the browser's window.
 */
export function follow(
  down: PointerEvent<HTMLElement>,
  canvas: HTMLElement,
  { edges, scrolls, onMove, onEnd }: Drag,
) {
  const on = down.currentTarget
  const goes = (edge: string) => !edges || edges.includes(edge)
  on.setPointerCapture(down.pointerId)
  const box = canvas.getBoundingClientRect()
  const start = { x: canvas.scrollLeft, y: canvas.scrollTop }
  let now = { x: down.clientX, y: down.clientY }
  let moved = false
  let frame = 0
  let last = 0
  const over = new AbortController()

  const report = (at: Point) =>
    onMove(
      {
        x: now.x - down.clientX + at.x - start.x,
        y: now.y - down.clientY + at.y - start.y,
      },
      now.x - box.left,
      at,
    )
  const here = () => ({ x: canvas.scrollLeft, y: canvas.scrollTop })
  const along = (time: number) => {
    // The windows went away meanwhile.
    if (!on.isConnected) return over.abort()
    frame = requestAnimationFrame(along)
    const seconds = Math.min(time - last, 50) / 1000
    last = time
    const x = now.x - box.left
    // The outermost strip at the sides offers half of the canvas instead.
    if (!edges && (x <= SIDE || x >= canvas.clientWidth - SIDE)) return
    const at = here()
    const next = {
      x: Math.max(
        0,
        at.x +
          speed(
            x,
            canvas.clientWidth,
            now.x - down.clientX,
            goes('w'),
            goes('e'),
          ) *
            seconds,
      ),
      y: Math.max(
        0,
        at.y +
          speed(
            now.y - box.top,
            canvas.clientHeight,
            now.y - down.clientY,
            goes('n'),
            goes('s'),
          ) *
            seconds,
      ),
    }
    if (next.x === at.x && next.y === at.y) return
    // The canvas must have grown before it can scroll there.
    flushSync(() => report(next))
    canvas.scrollTo(next.x, next.y)
  }
  const end = (kept: boolean) => {
    over.abort()
    cancelAnimationFrame(frame)
    if (moved) onEnd(kept)
  }
  const listen = (
    type: 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
    then: (event: globalThis.PointerEvent) => void,
  ) =>
    on.addEventListener(
      type,
      (event: globalThis.PointerEvent) => {
        if (event.pointerId === down.pointerId) then(event)
      },
      { signal: over.signal },
    )
  listen('pointermove', (event) => {
    now = { x: event.clientX, y: event.clientY }
    if (!moved) {
      // A click that slips a little isn't a drag.
      if (Math.hypot(now.x - down.clientX, now.y - down.clientY) <= 3) return
      moved = true
      last = performance.now()
      if (scrolls) frame = requestAnimationFrame(along)
    }
    report(here())
  })
  listen('pointerup', () => end(true))
  listen('pointercancel', () => end(false))
  listen('lostpointercapture', () => end(true))
  window.addEventListener(
    'keydown',
    (event) => {
      if (!on.isConnected) over.abort()
      else if (event.key === 'Escape') end(false)
    },
    { signal: over.signal },
  )
}
