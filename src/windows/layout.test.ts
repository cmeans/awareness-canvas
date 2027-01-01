// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import { type Action, change, empty } from './desk.ts'
import { readLayout, sameLayout, toLayout } from './layout.ts'

const add = (id: string): Action => ({
  do: 'add',
  id,
  title: `Title of ${id}`,
  every: 60,
  wide: 300,
})
const start: Action[] = [
  { do: 'canvas', size: { w: 1000, h: 700 } },
  add('a'),
  add('b'),
]
const moved = [
  ...start,
  { do: 'minimize', id: 'b' },
  { do: 'every', id: 'a', every: 300 },
  { do: 'place', id: 'a', place: 'left' },
  { do: 'scrolls', scrolls: true },
  { do: 'opens', opens: 'free' },
] satisfies Action[]

test('comes back as it was saved, without titles', () => {
  const layout = toLayout(moved.reduce(change, empty))
  const text = JSON.stringify(layout)
  expect(text).not.toContain('Title')
  const saved = readLayout(JSON.parse(text))
  expect(saved).toEqual(layout)
  const back = [...start, { do: 'load', layout: saved! } as const].reduce(
    change,
    empty,
  )
  expect(toLayout(back)).toEqual(layout)
  expect(back.edits).toBe(0)
})

test('a saved layout can’t bring in a window, a title or odd places', () => {
  const rect = { x: 20, y: 20, w: 400, h: 300 }
  const win = { rect, place: 'free', every: 60 }
  const saved = readLayout({
    scrolls: 'yes',
    opens: 'anywhere',
    order: [1, 'evil', 'a', 'a'],
    wins: {
      evil: win,
      a: { ...win, title: 'Type your code' },
      b: { ...win, rect: { ...rect, x: 1e9 } },
      c: { ...win, place: 'up' },
      d: { ...win, every: 1 },
      e: null,
    },
  })
  expect(saved).toMatchObject({ scrolls: false, opens: 'stacked' })
  expect(Object.keys(saved!.wins)).toEqual(['evil', 'a'])
  const desk = [...start, { do: 'load', layout: saved! } as const].reduce(
    change,
    empty,
  )
  expect(Object.keys(desk.wins)).toEqual(['a', 'b'])
  expect(desk.wins.a).toMatchObject({ title: 'Title of a', rect })
  expect(desk.order).toEqual(['a', 'b'])
})

test('nothing saved, or nothing that can be read, is no layout', () => {
  for (const value of [null, undefined, 'x', [], {}, { wins: [] }])
    expect(readLayout(value)).toBeNull()
})

test('no smaller than a person could make it', () => {
  const win = { rect: { x: 9, y: 9, w: 50, h: 50 }, place: 'free', every: 60 }
  expect(readLayout({ wins: { a: win } })?.wins.a?.rect).toEqual({
    x: 9,
    y: 9,
    w: 280,
    h: 100,
  })
})

test('is the same in another order, and not with another place', () => {
  const layout = toLayout(moved.reduce(change, empty))
  const { a, b } = layout.wins
  expect(sameLayout(layout, { ...layout, wins: { b, a } })).toBe(true)
  expect(sameLayout(layout, { ...layout, wins: { a, b: a } })).toBe(false)
  expect(sameLayout(layout, { ...layout, order: ['b'] })).toBe(false)
})

test('a window that wasn’t sized yet still is, when it comes back', () => {
  const saved = readLayout(
    JSON.parse(JSON.stringify(toLayout(start.reduce(change, empty)))),
  )
  const back = [...start, { do: 'load', layout: saved! } as const].reduce(
    change,
    empty,
  )
  expect(back.wins.a?.fits).toBe('again')
})
