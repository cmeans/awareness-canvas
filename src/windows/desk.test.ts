// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import {
  type Action,
  change,
  type Desk,
  empty,
  type PanelId,
  reach,
  shown,
  type Win,
} from './desk.ts'
import { toLayout } from './layout.ts'

const canvas = { w: 1000, h: 700 }
const after = (desk: Desk, ...actions: Action[]) => actions.reduce(change, desk)
const win = (desk: Desk, id: PanelId) => desk.wins[id] as Win
const at = (desk: Desk, id: PanelId) =>
  shown(win(desk, id), desk.canvas, desk.scrolls)
const add = (id: PanelId, wide = 300): Action => ({
  do: 'add',
  id,
  title: id,
  every: 0,
  wide,
})
const fit = (id: PanelId, h = 200): Action => ({ do: 'fit', id, h })
const start = after(empty, { do: 'canvas', size: canvas })
/** One 300 by 200 window, 24 from the top and the left */
const one = after(start, add('a'), fit('a'))
const drag = (
  desk: Desk,
  dx: number,
  dy: number,
  more: Partial<Extract<Action, { do: 'drag' }>> = {},
): Extract<Action, { do: 'drag' }> => ({
  do: 'drag',
  id: 'a',
  edges: '',
  from: at(desk, 'a'),
  dx,
  dy,
  at: desk.at,
  ...more,
})

test('sizes a new window to its contents, and not past the canvas', () => {
  expect(at(one, 'a')).toEqual({ x: 24, y: 24, w: 300, h: 200 })
  const wide = after(start, add('a', 5000), fit('a'))
  expect(at(wide, 'a')).toEqual({ x: 12, y: 24, w: 976, h: 200 })
})

test('ends a new long one at the bottom, so it doesn’t cover the title bars', () => {
  const two = after(one, add('b'), fit('b', 5000))
  expect(at(two, 'b')).toMatchObject({ y: 68, h: 620 })
  // Asked for, it takes all the height there is.
  const again = after(two, { do: 'refit', id: 'b' }, fit('b', 5000))
  expect(at(again, 'b')).toMatchObject({ y: 12, h: 676 })
})

test('leaves the size alone once the person chose one', () => {
  const sized = after(start, add('a'), drag(after(start, add('a')), 5, 5))
  expect(change(sized, fit('a', 500))).toBe(sized)
  const again = after(sized, { do: 'refit', id: 'a' }, fit('a', 500))
  expect(at(again, 'a').h).toBe(500)
})

test('opens new windows stacked, each a step further', () => {
  const two = after(one, add('b'), fit('b'))
  expect(at(two, 'b')).toMatchObject({ x: 68, y: 68 })
  expect(two.order).toEqual(['a', 'b'])
})

test('opens new windows in a free spot, or where they cover the least', () => {
  const free = change(one, { do: 'opens', opens: 'free' })
  const two = after(free, add('b'), fit('b'))
  expect(at(two, 'b')).toMatchObject({ x: 336, y: 12 })
  // Too wide to cover nothing: below the title bars of the others
  const full = after(two, add('c', 900), fit('c', 600))
  const { y, h } = at(full, 'c')
  for (const id of ['a', 'b'])
    expect(y).toBeGreaterThanOrEqual(at(full, id).y + 44)
  expect(y + h).toBeLessThanOrEqual(688)
  // One that's sized again stays where it is.
  const again = after(two, { do: 'refit', id: 'a' }, fit('a', 220))
  expect(at(again, 'a')).toMatchObject({ x: 24, y: 24, h: 220 })
})

const overlaps = (desk: Desk) => {
  const all = Object.keys(desk.wins).map((id) => at(desk, id))
  return all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter(
        (b) =>
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h,
      ),
  ).length
}

test('after a reset, several that wait for a place aren’t in each other’s way', () => {
  const ids = ['a', 'b', 'c', 'd']
  const four = after(
    empty,
    { do: 'canvas', size: { w: 1000, h: 700 } },
    { do: 'opens', opens: 'free' },
    ...ids.map((id) => add(id, 450)),
  )
  const sizes = ids.map((id) => fit(id, 300))
  expect(overlaps(after(four, ...sizes))).toBe(0)
  // Their contents come in any order, and one can't be loaded yet.
  const late: Action = { do: 'fit', id: 'a', h: null }
  expect(overlaps(after(four, late, ...sizes.toReversed()))).toBe(0)
  const again = after(four, ...sizes, { do: 'reset' }, ...sizes)
  expect(overlaps(again)).toBe(0)
})

/** How much of each title bar isn't under a window above it, in percent */
const barsSeen = (desk: Desk) =>
  desk.order.map((id, i) => {
    const bar = at(desk, id)
    const above = desk.order.slice(i + 1).map((other) => at(desk, other))
    let seen = 0
    for (let n = 0; n < 100; n += 1) {
      const x = bar.x + (bar.w * (n + 0.5)) / 100
      const y = bar.y + 22
      if (
        !above.some((o) => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)
      )
        seen += 1
    }
    return seen
  })

for (const order of ['abcd', 'dcba', 'bdac', 'cadb'])
  for (const heights of [
    [500, 500, 500, 500],
    [200, 400, 300, 500],
    [5000, 5000, 5000, 5000],
  ])
    test(`no room for all: title bars can be seen, ${order} ${heights.join()}`, () => {
      const placed = after(
        empty,
        { do: 'canvas', size: { w: 1280, h: 650 } },
        { do: 'opens', opens: 'free' },
        ...[...'abcd'].map((id) => add(id, 480)),
        ...[...order].map((id) => fit(id, heights['abcd'.indexOf(id)])),
      )
      expect(Math.min(...barsSeen(placed))).toBeGreaterThanOrEqual(50)
    })

const orders = (ids: string[]): string[][] =>
  ids.length < 2
    ? [ids]
    : ids.flatMap((id) =>
        orders(ids.filter((other) => other !== id)).map((rest) => [
          id,
          ...rest,
        ]),
      )
const four = (w: number, h: number) =>
  after(
    empty,
    { do: 'canvas', size: { w, h } },
    { do: 'opens', opens: 'free' },
    ...[...'abcd'].map((id, i) => add(id, [480, 480, 560, 700][i])),
  )

test('shows every title bar, in whatever order the contents come', () => {
  for (const [w, h] of [
    [640, 400],
    [800, 500],
    [999, 560],
    [1024, 600],
    [1100, 660],
    [1280, 650],
    [1440, 800],
    [1920, 980],
  ] as const)
    for (const high of [
      [500, 500, 500, 500],
      [379, 501, 566, 508],
      [5000, 5000, 5000, 5000],
    ])
      for (const order of orders([...'abcd'])) {
        const placed = after(
          four(w, h),
          ...order.map((id) => fit(id, high['abcd'.indexOf(id)])),
        )
        const what = `${w}×${h}, ${high.join()}, ${order.join('')}`
        expect(Math.min(...barsSeen(placed)), what).toBeGreaterThanOrEqual(50)
      }
})

test('two that fit side by side in a small canvas aren’t stacked', () => {
  const two = after(
    empty,
    { do: 'canvas', size: { w: 999, h: 700 } },
    { do: 'opens', opens: 'free' },
    add('a', 480),
    add('b', 480),
    fit('b', 500),
    fit('a', 500),
  )
  expect(overlaps(two)).toBe(0)
})

/** What the person can do with a window, after which the page leaves it where it is */
const touches: Record<string, (desk: Desk, id: PanelId) => Action[]> = {
  front: (_, id) => [{ do: 'front', id }],
  drag: (desk, id) => [
    {
      do: 'drag',
      id,
      edges: '',
      from: at(desk, id),
      dx: 20,
      dy: 30,
      at: desk.at,
    },
  ],
  'a drag that’s taken back': (desk, id) => [
    drag(desk, 20, 30, { id, from: at(desk, id), pointer: 200 }),
    { do: 'cancel', id, was: win(desk, id) },
  ],
  place: (_, id) => [
    { do: 'place', id, place: 'left' },
    { do: 'place', id, place: 'free' },
  ],
  refit: (_, id) => [{ do: 'refit', id }, fit(id, 500)],
  tidy: () => [{ do: 'tidy' }],
  load: (desk) => [{ do: 'load', layout: toLayout(desk) }],
}
for (const [name, touch] of Object.entries(touches))
  test(`one that comes late never moves a window after: ${name}`, () => {
    for (const [w, h] of [
      [1024, 600],
      [1100, 660],
      [1280, 650],
    ] as const)
      for (const [first, second, third, last] of orders([...'abcd']))
        for (const id of [first, second, third] as string[]) {
          const some = after(
            four(w, h),
            ...[first, second, third].map((each) => fit(each!, 500)),
          )
          const touched = after(some, ...touch(some, id))
          const all = after(touched, fit(last!, 500))
          expect(at(all, id), `${w}×${h} ${id}`).toEqual(at(touched, id))
        }
  })

/** The same, with a window whose contents aren't there yet */
const early: typeof touches = {
  front: touches.front!,
  place: touches.place!,
  'a drag that’s taken back': (desk, id) => [
    { do: 'front', id },
    ...touches['a drag that’s taken back']!(desk, id),
  ],
  'couldn’t be loaded': (_, id) => [
    { do: 'fit', id, h: null },
    { do: 'front', id },
    { do: 'fit', id, h: null },
  ],
}
for (const [name, touch] of Object.entries(early))
  test(`one that’s used while it loads stays there: ${name}`, () => {
    for (const [w, h] of [
      [640, 300],
      [1024, 600],
      [1280, 650],
      [1920, 980],
    ] as const)
      for (const order of orders([...'abcd']))
        for (const id of order) {
          const what = `${w}×${h} ${id} in ${order.join('')}`
          const touched = after(four(w, h), ...touch(four(w, h), id))
          const { x, y } = at(touched, id)
          const sized = after(touched, fit(id, 250))
          expect(at(sized, id), what).toMatchObject({ x, y })
          expect(win(sized, id).fits, what).toBe(false)
          const others = order.filter((other) => other !== id)
          const all = after(sized, ...others.map((other) => fit(other, 500)))
          expect(at(all, id), what).toEqual(at(sized, id))
        }
  })

test('one that’s used while it loads isn’t covered where there’s room', () => {
  const used = after(four(1920, 980), { do: 'front', id: 'a' })
  const next = after(used, fit('b', 200), fit('a', 200))
  const [a, b] = [at(next, 'a'), at(next, 'b')]
  expect(b.x >= a.x + a.w || b.y >= a.y + a.h).toBe(true)
})

test('after a reset, nothing is left of how high the contents were', () => {
  const sizes = (h: number) => [...'abcd'].map((id) => fit(id, h))
  const fresh = after(four(1280, 650), fit('a', 300))
  const again = after(
    four(1280, 650),
    ...sizes(500),
    { do: 'reset' },
    fit('a', 300),
  )
  expect(again.wins).toEqual(fresh.wins)
  const waiting = after(four(1280, 650), ...sizes(500), { do: 'reset' })
  for (const id of 'abcd') expect(win(waiting, id).auto).toBeUndefined()
})

test('free spots are the same in a canvas that’s scrolled, only further down', () => {
  for (const [w, h] of [
    [1024, 600],
    [1100, 660],
    [1280, 650],
  ] as const)
    for (const order of orders([...'bcd'])) {
      const [top, down] = [0, 2000].map((y) => {
        const all = after(
          four(w, h),
          { do: 'scrolls', scrolls: true },
          { do: 'scrolled', at: { x: 0, y } },
          { do: 'place', id: 'a', place: 'right' },
          fit('a', 500),
          { do: 'front', id: 'a' },
          ...order.map((id) => fit(id, 500)),
        )
        return order.map((id) => ({ ...at(all, id), y: at(all, id).y - y }))
      })
      expect(down, `${w}×${h} ${order.join()}`).toEqual(top)
    }
})

test('one that couldn’t be loaded isn’t in the way', () => {
  const free = after(
    start,
    { do: 'opens', opens: 'free' },
    add('a'),
    { do: 'fit', id: 'a', h: null },
    add('b'),
    fit('b'),
  )
  expect(at(free, 'b')).toMatchObject({ x: 12, y: 12 })
})

for (const end of [
  { do: 'close', id: 'a' },
  { do: 'minimize', id: 'a' },
  { do: 'gone' },
] as const)
  test(`a drag is over when its window goes away: ${end.do}`, () => {
    const held = change(one, drag(one, -30, 0, { pointer: 2 }))
    expect(held.dragging).toBe(true)
    expect(held.offer).not.toBeNull()
    expect(change(held, end)).toMatchObject({ dragging: false, offer: null })
  })

test('a drag ends when there’s no room for windows any more, and counts', () => {
  const held = change(one, drag(one, 30, 0, { pointer: 200 }))
  const gone = change(held, { do: 'gone' })
  expect(gone).toMatchObject({ dragging: false, edits: 1 })
  expect(change(gone, { do: 'gone' })).toBe(gone)
})

test('one that keeps failing to load changes nothing any more', () => {
  const late = after(one, add('b'), { do: 'fit', id: 'b', h: null })
  expect(change(late, { do: 'fit', id: 'b', h: null })).toBe(late)
})

test('keeps windows inside, or lets them go past the right and bottom', () => {
  const far = change(one, drag(one, 3000, 3000))
  expect(at(far, 'a')).toMatchObject({ x: 688, y: 488 })
  const scrolling = change(one, { do: 'scrolls', scrolls: true })
  const out = change(scrolling, drag(scrolling, 3000, -3000))
  expect(at(out, 'a')).toMatchObject({ x: 3024, y: 12 })
  expect(reach(out)).toEqual({ w: 3024 + 300 + 32, h: 0 })
  // Back inside for now, and out again after.
  const inside = change(out, { do: 'scrolls', scrolls: false })
  expect(at(inside, 'a').x).toBe(688)
  expect(at(change(inside, { do: 'scrolls', scrolls: true }), 'a').x).toBe(3024)
})

test('comes back to its size when the canvas grows again', () => {
  const small = change(one, { do: 'canvas', size: { w: 200, h: 150 } })
  expect(at(small, 'a')).toEqual({ x: 12, y: 12, w: 176, h: 126 })
  expect(at(change(small, { do: 'canvas', size: canvas }), 'a')).toEqual(
    at(one, 'a'),
  )
})

test('sizes by an edge, down to the smallest, with the other edge in place', () => {
  const wider = change(one, drag(one, 50, 0, { edges: 'e' }))
  expect(at(wider, 'a')).toEqual({ x: 24, y: 24, w: 350, h: 200 })
  const least = change(wider, drag(wider, 900, 900, { edges: 'nw' }))
  expect(at(least, 'a')).toEqual({ x: 94, y: 64, w: 280, h: 160 })
})

test('snaps with the pointer only, and only when near', () => {
  const near = drag(one, -7, 100)
  expect(at(change(one, near), 'a').x).toBe(17)
  expect(at(change(one, { ...near, pointer: 200 }), 'a').x).toBe(12)
  const away = drag(one, 30, 100, { pointer: 200 })
  expect(at(change(one, away), 'a').x).toBe(54)
})

test('fills a half when let go at the side, and remembers its own size', () => {
  const held = change(one, drag(one, -20, 50, { pointer: 5 }))
  expect(held).toMatchObject({ offer: 'left', dragging: true })
  const was = win(one, 'a')
  const half = change(held, { do: 'drop', id: 'a', was })
  expect(at(half, 'a')).toEqual({ x: 12, y: 12, w: 482, h: 676 })
  expect(half).toMatchObject({ offer: null, said: 'a fills the left half.' })
  const back = change(half, { do: 'place', id: 'a', place: 'free' })
  expect(at(back, 'a')).toEqual(at(one, 'a'))
  const canceled = change(held, { do: 'cancel', id: 'a', was })
  expect(at(canceled, 'a')).toEqual(at(one, 'a'))
})

test('closes, minimizes and opens, and keeps the order right', () => {
  const two = after(one, add('b'), fit('b'))
  for (const how of ['close', 'minimize'] as const) {
    const gone = change(two, { do: how, id: 'b' })
    expect(gone.order).toEqual(['b', 'a'])
    expect(gone.said).toBe(how === 'close' ? 'b closed.' : 'b minimized.')
    const back = change(gone, { do: 'open', id: 'b' })
    expect(back.order).toEqual(['a', 'b'])
    expect(at(back, 'b')).toEqual(at(two, 'b'))
  }
  expect(change(two, { do: 'front', id: 'b' })).toBe(two)
})

test('tidies up without overlaps, leaving out what isn’t open', () => {
  const many = after(one, add('b'), add('c'), add('d'), {
    do: 'close',
    id: 'd',
  })
  const tidy = change(many, { do: 'tidy' })
  const [a, b, c] = ['a', 'b', 'c'].map((id) => at(tidy, id))
  expect(a).toEqual({ x: 12, y: 12, w: 482, h: 332 })
  expect(b).toEqual({ x: 506, y: 12, w: 482, h: 332 })
  expect(c).toEqual({ x: 12, y: 356, w: 976, h: 332 })
  // What's in them may still be loading: they keep this size.
  expect(at(change(tidy, fit('b', 90)), 'b')).toEqual(b)
})

test('resets to the first places, with everything open', () => {
  const moved = after(one, drag(one, 300, 300), { do: 'close', id: 'a' })
  const reset = after(moved, { do: 'reset' }, fit('a'))
  expect(at(reset, 'a')).toEqual(at(one, 'a'))
})

test('counts what’s worth saving: not what the page does, and a drag once', () => {
  expect(one.edits).toBe(0)
  const held = change(one, drag(one, 30, 0, { pointer: 200 }))
  expect(held.edits).toBe(0)
  expect(change(held, { do: 'drop', id: 'a', was: win(one, 'a') }).edits).toBe(
    1,
  )
  expect(after(one, drag(one, 30, 0)).edits).toBe(1)
  expect(after(one, { do: 'close', id: 'a' }, { do: 'tidy' }).edits).toBe(2)
  // By keyboard, each step counts, so taking them back must too.
  const back = after(one, drag(one, 30, 0), {
    do: 'cancel',
    id: 'a',
    was: win(one, 'a'),
  })
  expect(back.edits).toBe(2)
  // In front already
  expect(after(one, { do: 'front', id: 'a' }).edits).toBe(0)
})

test('looking at a window isn’t a change, and neither is a drag that’s taken back', () => {
  const two = after(one, {
    do: 'add',
    id: 'b',
    title: 'B',
    every: 0,
    wide: 300,
  })
  expect(after(two, { do: 'front', id: 'a' }).edits).toBe(0)
  const back = after(two, drag(two, 30, 0, { pointer: 200 }), {
    do: 'cancel',
    id: 'a',
    was: win(two, 'a'),
  })
  expect(back.edits).toBe(0)
})

test('a size that comes late is worth saving only after the person’s own change', () => {
  const fresh = after(
    empty,
    { do: 'canvas', size: { w: 1000, h: 700 } },
    {
      do: 'add',
      id: 'a',
      title: 'A',
      every: 0,
      wide: 300,
    },
  )
  expect(after(fresh, { do: 'fit', id: 'a', h: 300 }).edits).toBe(0)
  const late = after(
    fresh,
    { do: 'fit', id: 'a', h: null },
    { do: 'every', id: 'a', every: 30 },
  )
  expect(late.edits).toBe(1)
  expect(after(late, { do: 'fit', id: 'a', h: 300 }).edits).toBe(2)
})

test('says where a window moved by keyboard is, and when it can’t go further', () => {
  const near = after(one, drag(one, -5000, -5000))
  expect(near.said).toBe('')
  const end = after(near, drag(near, -16, 0))
  expect(end.said).toBe('It can’t go further.')
  expect(after(end, { do: 'said', id: 'a' }).said).toMatch(
    /wide and \d+ high, 12 from the left and 12 from the top/,
  )
})

test('opening the arrow keys and leaving them again isn’t a change', () => {
  const was = win(one, 'a')
  expect(after(one, { do: 'cancel', id: 'a', was }).edits).toBe(0)
})
