// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import {
  type Desk,
  type Layout,
  LOW,
  MIN,
  type PanelId,
  type Place,
  type Rect,
} from './desk.ts'

// What's saved of the windows. It comes back from the server, where agents can write too, so
// nothing in it is trusted: it holds what the person can set here too (places, sizes, which
// windows are open, how often they refresh), and never a window or a title.

/** Places and settings only, no titles or contents */
export const toLayout = ({ scrolls, opens, order, wins }: Desk): Layout => ({
  scrolls,
  opens,
  order,
  wins: Object.fromEntries(
    Object.entries(wins).map(
      ([id, { rect, place, open, minimized, every, fits }]) => [
        id,
        { rect, place, open, minimized, every, ...(fits && { fits: true }) },
      ],
    ),
  ),
})

export const refreshes = [0, 30, 60, 300, 900] as const
const places: readonly Place[] = ['free', 'left', 'right', 'full']

/** A saved layout, without anything that makes no sense, or null if there's none */
export function readLayout(value: unknown): Layout | null {
  if (!isObject(value) || !isObject(value.wins)) return null
  const wins: [PanelId, Layout['wins'][string]][] = []
  for (const [id, win] of Object.entries(value.wins)) {
    if (!isObject(win)) continue
    const rect = readRect(win.rect)
    const place = places.find((one) => one === win.place)
    const every = refreshes.find((one) => one === win.every)
    if (!rect || !place || every === undefined) continue
    wins.push([
      id,
      {
        rect,
        place,
        every,
        open: win.open !== false,
        minimized: win.minimized === true,
        ...(win.fits === true && { fits: true }),
      },
    ])
  }
  return {
    scrolls: value.scrolls === true,
    opens: value.opens === 'free' ? 'free' : 'stacked',
    order: Array.isArray(value.order)
      ? [...new Set(value.order.filter((id) => typeof id === 'string'))]
      : [],
    wins: Object.fromEntries(wins),
  }
}

/** Whether two are the same arrangement, in whatever order the server keeps the names */
export function sameLayout(one: unknown, other: unknown): boolean {
  const text = (value: unknown) => {
    const layout = readLayout(value)
    return JSON.stringify(
      layout && {
        ...layout,
        wins: Object.entries(layout.wins).toSorted(([a], [b]) =>
          a < b ? -1 : 1,
        ),
      },
    )
  }
  return text(one) === text(other)
}

function readRect(value: unknown): Rect | null {
  if (!isObject(value)) return null
  const { x, y, w, h } = value
  if (!fits(x, 0) || !fits(y, 0) || !fits(w, 1) || !fits(h, 1)) return null
  return { x, y, w: Math.max(MIN.w, w), h: Math.max(LOW, h) }
}

const fits = (value: unknown, least: number): value is number =>
  typeof value === 'number' && value >= least && value <= 10_000

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
