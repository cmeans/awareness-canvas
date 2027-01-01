// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
// Where the windows are, and what each action does to them. No DOM and no React in here.
export type PanelId = string

export type Size = { w: number; h: number }
export type Point = { x: number; y: number }
export type Rect = Size & Point
export type Place = 'free' | 'left' | 'right' | 'full'
export type Win = {
  title: string
  /** How wide its contents want it */
  wide: number
  /** Its contents are still to decide how high it is. A new one may also go to a free spot.
   * A late one's couldn't be loaded yet. One that's `here` was used meanwhile, so it stays. */
  fits: false | 'new' | 'again' | 'late' | 'here'
  /** Where the person put it. It's shown where `shown` says, which may be less far out. */
  rect: Rect
  place: Place
  open: boolean
  minimized: boolean
  /** How high its contents are, as long as only the page placed it: then it can place it again */
  auto?: number | undefined
  /** Seconds between refreshes, 0 for never */
  every: number
}
/** Which edges follow the pointer. Empty moves the window. */
export type Edges = '' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export type Desk = {
  /** The visible part of the canvas */
  canvas: Size
  /** Windows can go past its right and bottom, and it scrolls. Or else they stay inside. */
  scrolls: boolean
  /** Where a new window goes: a step further than the last one, or a free spot, or if there's
   * none, where it covers the least. If that would hide a title bar, they're stacked too. */
  opens: 'stacked' | 'free'
  /** How far it's scrolled */
  at: Point
  dragging: boolean
  wins: Record<PanelId, Win>
  /** From the back to the front */
  order: PanelId[]
  /** The half that letting go now would fill */
  offer: 'left' | 'right' | null
  /** For screen readers */
  said: string
  /** How many times the person changed something that's worth keeping */
  edits: number
}

/** What's kept of a desk: places and settings */
export type Layout = {
  scrolls: boolean
  opens: Desk['opens']
  order: PanelId[]
  wins: Record<
    PanelId,
    Pick<Win, 'rect' | 'place' | 'open' | 'minimized' | 'every'> & {
      /** Its contents are still to decide how high it is */
      fits?: boolean
    }
  >
}
export type Action =
  | { do: 'canvas'; size: Size }
  | { do: 'scrolled'; at: Point }
  | { do: 'scrolls'; scrolls: boolean }
  | { do: 'opens'; opens: Desk['opens'] }
  | { do: 'front' | 'open' | 'close' | 'minimize'; id: PanelId }
  | { do: 'place'; id: PanelId; place: Place }
  | { do: 'every'; id: PanelId; every: number }
  | {
      do: 'drag'
      id: PanelId
      edges: Edges
      from: Rect
      dx: number
      dy: number
      at: Point
      /** The pointer's place across the visible part. By keyboard there's none, and no snapping. */
      pointer?: number
    }
  | { do: 'drop' | 'cancel'; id: PanelId; was: Win }
  | { do: 'tidy' | 'reset' }
  /** There's no room for windows any more, perhaps in the middle of a drag. */
  | { do: 'gone' }
  | { do: 'add'; id: PanelId; title: string; every: number; wide: number }
  | { do: 'refit'; id: PanelId }
  /** Says where it is now, after moving it by keyboard */
  | { do: 'said'; id: PanelId }
  | { do: 'load'; layout: Layout }
  /** Without a height, its contents couldn't be loaded yet. */
  | { do: 'fit'; id: PanelId; h: number | null }

/** Around and between windows that are lined up. Leaves room to grab their edges. */
const GAP = 12
const SNAP = 10
/** How high a title bar is */
const BAR = 44
export const MIN: Size = { w: 280, h: 160 }
/** A window with little in it can be lower than the person can make one. */
export const LOW = 100
/** How near the canvas's side the pointer offers that half */
export const SIDE = 20
/** Past the last window, when the canvas scrolls */
const ROOM = 32
const FAR = 10_000

const between = (low: number, x: number, high: number) =>
  Math.max(low, Math.min(x, high))

/** Moves a window to where it may be, and makes it smaller only if it can't fit. */
function allowed(r: Rect, c: Size, scrolls: boolean): Rect {
  if (scrolls)
    return { ...r, x: between(GAP, r.x, FAR), y: between(GAP, r.y, FAR) }
  const w = Math.min(r.w, c.w - 2 * GAP)
  const h = Math.min(r.h, c.h - 2 * GAP)
  return {
    x: between(GAP, r.x, c.w - GAP - w),
    y: between(GAP, r.y, c.h - GAP - h),
    w,
    h,
  }
}

/** Where a window is: on the canvas if it's free, or else on the visible part. */
export function shown(
  { rect, place }: Pick<Win, 'rect' | 'place'>,
  c: Size,
  scrolls: boolean,
): Rect {
  const h = c.h - 2 * GAP
  const half = (c.w - 3 * GAP) / 2
  if (place === 'full') return { x: GAP, y: GAP, w: c.w - 2 * GAP, h }
  if (place === 'left') return { x: GAP, y: GAP, w: half, h }
  if (place === 'right') return { x: 2 * GAP + half, y: GAP, w: half, h }
  return allowed(rect, c, scrolls)
}

export const isUp = (win: Win) => win.open && !win.minimized

/** How big the canvas must be at least, or 0 where the visible part is enough. */
export function reach({ canvas: c, scrolls, at, wins }: Desk): Size {
  if (!scrolls) return { w: 0, h: 0 }
  // Not less than what's in view, or the canvas would jump when a window leaves its end.
  let w = at.x && at.x + c.w
  let h = at.y && at.y + c.h
  for (const win of Object.values(wins)) {
    if (!isUp(win) || win.place !== 'free') continue
    const r = shown(win, c, true)
    if (r.x + r.w > c.w) w = Math.max(w, r.x + r.w + ROOM)
    if (r.y + r.h > c.h) h = Math.max(h, r.y + r.h + ROOM)
  }
  return { w, h }
}

/** How far to the nearest line, if one is near enough */
function pull(edge: number, at: number[]) {
  let best = SNAP + 1
  for (const line of at)
    if (Math.abs(line - edge) < Math.abs(best)) best = line - edge
  return Math.abs(best) <= SNAP ? best : 0
}

/** The lines that a window's low (left, top) and high (right, bottom) edges snap to */
function lines(desk: Desk, id: PanelId, r: Rect, across: boolean) {
  const { canvas: c, at, scrolls, wins } = desk
  const [start, size] = across ? [at.x, c.w] : [at.y, c.h]
  const low = [start + GAP]
  const high = [start + size - GAP]
  for (const [other, win] of Object.entries(wins)) {
    if (other === id || !isUp(win)) continue
    const o = shown(win, c, scrolls)
    if (win.place !== 'free') {
      o.x += at.x
      o.y += at.y
    }
    // Only windows beside this one, not across the canvas.
    const near = across
      ? r.y < o.y + o.h + 2 * GAP && o.y < r.y + r.h + 2 * GAP
      : r.x < o.x + o.w + 2 * GAP && o.x < r.x + r.w + 2 * GAP
    if (!near) continue
    const [from, end] = across ? [o.x, o.x + o.w] : [o.y, o.y + o.h]
    low.push(from, end + GAP)
    high.push(end, from - GAP)
  }
  return { low, high }
}

function dragged(
  desk: Desk,
  { id, edges, from, dx, dy, pointer }: Extract<Action, { do: 'drag' }>,
): Rect {
  const { canvas: c, scrolls } = desk
  const snaps = pointer !== undefined
  if (!edges) {
    const r = { ...from, x: from.x + dx, y: from.y + dy }
    if (snaps) {
      const h = lines(desk, id, r, true)
      const v = lines(desk, id, r, false)
      const nearer = (a: number, b: number) =>
        a && (!b || Math.abs(a) <= Math.abs(b)) ? a : b
      r.x += nearer(pull(r.x, h.low), pull(r.x + r.w, h.high))
      r.y += nearer(pull(r.y, v.low), pull(r.y + r.h, v.high))
    }
    return allowed(r, c, scrolls)
  }
  let [left, top] = [from.x, from.y]
  let [right, bottom] = [left + from.w, top + from.h]
  const h = lines(desk, id, from, true)
  const v = lines(desk, id, from, false)
  const to = (x: number, at: number[]) => (snaps ? x + pull(x, at) : x)
  // One that's small already, because the canvas is, needn't grow.
  const w = Math.min(MIN.w, from.w)
  const tall = Math.min(MIN.h, from.h)
  const end = scrolls ? { x: FAR, y: FAR } : { x: c.w - GAP, y: c.h - GAP }
  if (edges.includes('w')) left = between(GAP, to(left + dx, h.low), right - w)
  if (edges.includes('e'))
    right = between(left + w, to(right + dx, h.high), end.x)
  if (edges.includes('n'))
    top = between(GAP, to(top + dy, v.low), bottom - tall)
  if (edges.includes('s'))
    bottom = between(top + tall, to(bottom + dy, v.high), end.y)
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** Each new one a little further, so that the ones below can be seen. */
function spot(n: number, wide: number, c: Size): Rect {
  const step = GAP + 12 + (n % 6) * 44
  return {
    x: step,
    y: step,
    w: between(MIN.w, wide, c.w - 2 * GAP),
    // Until its contents are there
    h: Math.round(between(MIN.h, c.h * 0.55, 460)),
  }
}

/** Where a window is in the whole canvas. One that fills a half or all goes along with the view. */
function inCanvas(win: Win, c: Size, scrolls: boolean, at: Point): Rect {
  const r = shown(win, c, scrolls)
  return win.place === 'free' ? r : { ...r, x: r.x + at.x, y: r.y + at.y }
}

/** One that waits for its own place is in nobody's way. */
const waits = ({ fits }: Win) => fits === 'new' || fits === 'late'

/** The person is using it now, so it mustn't jump away. */
const used = (win: Win): Pick<Win, 'auto' | 'fits'> => ({
  auto: undefined,
  fits: waits(win) ? 'here' : win.fits,
})

const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** The first place in view, from the top left, where it covers nothing, or else the least */
function freeSpot(
  { canvas: c, at, scrolls, wins, order }: Desk,
  id: PanelId,
  { w, h }: Size,
): Point {
  const others = Object.entries(wins).flatMap(([one, win]) => {
    if (one === id || !isUp(win) || waits(win)) return []
    const above = order.indexOf(one) > order.indexOf(id)
    return [{ ...inCanvas(win, c, scrolls, at), above }]
  })
  const low = (a: number, b: number) => a - b
  const inView = (start: number, size: number, room: number, next: number[]) =>
    [
      ...new Set(
        [start + GAP, start + room - GAP - size, ...next].map((line) =>
          between(
            start + GAP,
            line,
            Math.max(start + GAP, start + room - GAP - size),
          ),
        ),
      ),
    ].toSorted(low)
  const xs = inView(
    at.x,
    w,
    c.w,
    others.map((o) => o.x + o.w + GAP),
  )
  const ys = inView(
    at.y,
    h,
    c.h,
    others.flatMap((o) => [o.y + o.h + GAP, o.y + BAR, o.y - BAR]),
  )
  let best = { x: at.x + GAP, y: at.y + GAP }
  let least = Infinity
  for (const y of ys)
    for (const x of xs) {
      const here = { x, y, w, h }
      // A title bar that can't be seen is worse: that's how to get at a window.
      const covers = others.reduce(
        (sum, o) =>
          sum +
          shared(here, o) +
          20 *
            (o.above
              ? shared({ ...here, h: BAR }, o)
              : shared(here, { ...o, h: BAR })),
        0,
      )
      if (covers < least) {
        least = covers
        best = { x, y }
      }
    }
  return best
}

/** The part of the title bar that can be seen, of the window where that's least */
function leastSeen({ wins, order, canvas, scrolls, at }: Desk): number {
  const up = order
    .map((id) => wins[id] as Win)
    .filter((win) => isUp(win) && !waits(win))
    .map((win) => inCanvas(win, canvas, scrolls, at))
  const seen = up.map((bar, i) => {
    const above = up
      .slice(i + 1)
      .filter((o) => o.y < bar.y + BAR / 2 && bar.y + BAR / 2 < o.y + o.h)
    const points = Array.from({ length: 100 }, (_, n) => (n + 0.5) / 100)
    const free = points.filter((part) => {
      const x = bar.x + part * bar.w
      return !above.some((o) => o.x < x && x < o.x + o.w)
    })
    return free.length / points.length
  })
  return Math.min(1, ...seen)
}

/** Puts a window whose height is now known in a free spot, where there's room. */
function inFreeSpot(desk: Desk, id: PanelId, height: number): Desk {
  const { wins, canvas } = desk
  const ids = Object.keys(wins)
  const put = (to: Desk, one: PanelId, rect: Partial<Rect>): Desk => {
    const win = to.wins[one] as Win
    const next: Win = { ...win, fits: false, rect: { ...win.rect, ...rect } }
    return { ...to, wins: { ...to.wins, [one]: next } }
  }
  const high = (one: PanelId, most: number) =>
    Math.round(between(LOW, wins[one]?.auto ?? height, most))
  // Low enough to leave room for the title bars of the others
  const bars = BAR * (Object.values(wins).filter(isUp).length - 1)
  const free = (to: Desk, one: PanelId) => {
    const h = high(one, Math.max(MIN.h, canvas.h - 2 * GAP - bars))
    const { w } = (to.wins[one] as Win).rect
    return put(to, one, { h, ...freeSpot(to, one, { w, h }) })
  }
  const now = put(desk, id, {})
  now.wins[id] = { ...(wins[id] as Win), auto: height }
  const mine = ids.filter((one) => now.wins[one]?.auto !== undefined)
  const ways = [
    () => free(now, id),
    // They come in any order. In their own, they may fit better.
    () => {
      const all = { ...now.wins }
      for (const one of mine) all[one] = { ...(all[one] as Win), fits: 'new' }
      return mine.reduce(free, { ...now, wins: all })
    },
    () =>
      mine.reduce((to, one) => {
        const rect = spot(ids.indexOf(one), wins[one]?.wide ?? 0, canvas)
        const h = high(one, Math.max(MIN.h, canvas.h - GAP - rect.y))
        const { x, y } = desk.at
        return put(to, one, { ...rect, x: rect.x + x, y: rect.y + y, h })
      }, now),
  ]
  let best = now
  let most = -1
  for (const way of ways) {
    const next = way()
    const seen = leastSeen(next)
    if (seen >= 0.5) return next
    if (seen > most) [best, most] = [next, seen]
  }
  return best
}

function tiles(count: number, c: Size): Rect[] {
  const columns = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / columns)
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns)
    // The last row's share the whole width.
    const here = row === rows - 1 ? count - row * columns : columns
    const w = (c.w - (here + 1) * GAP) / here
    const h = (c.h - (rows + 1) * GAP) / rows
    return {
      x: GAP + (i % columns) * (w + GAP),
      y: GAP + row * (h + GAP),
      w,
      h,
    }
  })
}

export const empty: Desk = {
  canvas: { w: 0, h: 0 },
  scrolls: false,
  opens: 'stacked',
  at: { x: 0, y: 0 },
  dragging: false,
  wins: {},
  order: [],
  offer: null,
  said: '',
  edits: 0,
}

const whereabouts = ({ canvas, scrolls }: Desk, win: Win): string => {
  const { x, y, w, h } = shown(win, canvas, scrolls)
  const [left, top, wide, high] = [x, y, w, h].map(Math.round)
  return `${win.title} is ${wide} wide and ${high} high, ${left} from the left and ${top} from the top.`
}

const placed: Record<Place, string> = {
  free: 'is back to its own size',
  left: 'fills the left half',
  right: 'fills the right half',
  full: 'is maximized',
}

const passing: ReadonlySet<Action['do']> = new Set([
  'canvas',
  'scrolled',
  // Or only looking at two devices would be a change on both.
  'front',
  'said',
  'add',
  'load',
])

export function change(desk: Desk, action: Action): Desk {
  const next = changed(desk, action)
  // By pointer, a drag counts once it's let go.
  const still =
    (action.do === 'drag' && action.pointer !== undefined) ||
    (action.do === 'cancel' &&
      (desk.dragging || desk.wins[action.id] === action.was)) ||
    // A size from the contents, before the person did anything
    (action.do === 'fit' && (action.h === null || desk.edits === 0))
  return next === desk || passing.has(action.do) || still
    ? next
    : { ...next, edits: desk.edits + 1 }
}

function changed(desk: Desk, action: Action): Desk {
  const { canvas, wins, order } = desk
  const set = (id: PanelId, next: Partial<Win>, more?: Partial<Desk>) => ({
    ...desk,
    wins: { ...wins, [id]: { ...(wins[id] as Win), ...next } },
    ...more,
  })
  const onTop = (id: PanelId) => [...order.filter((o) => o !== id), id]
  switch (action.do) {
    case 'canvas': {
      const next = { ...desk, canvas: action.size }
      if (desk.dragging) return next
      // A canvas that fits again needs no scroll bar.
      const needs = reach({ ...next, at: { x: 0, y: 0 } })
      const x = Math.min(desk.at.x, Math.max(0, needs.w - action.size.w))
      const y = Math.min(desk.at.y, Math.max(0, needs.h - action.size.h))
      return { ...next, at: { x, y } }
    }
    case 'opens':
      return {
        ...desk,
        opens: action.opens,
        said: `After “Reset”, windows are ${action.opens === 'free' ? 'in free spots where there’s room' : 'stacked'}.`,
      }
    case 'gone':
      return desk.dragging ? { ...desk, dragging: false, offer: null } : desk
    case 'scrolled':
      return { ...desk, at: action.at }
    case 'scrolls':
      return {
        ...desk,
        scrolls: action.scrolls,
        at: { x: 0, y: 0 },
        said: action.scrolls
          ? 'The canvas scrolls.'
          : 'Windows stay inside the canvas.',
      }
    case 'front': {
      const win = wins[action.id] as Win
      if (order.at(-1) === action.id && win.auto === undefined && !waits(win))
        return desk
      return set(action.id, used(win), { order: onTop(action.id) })
    }
    case 'open':
      return set(
        action.id,
        { open: true, minimized: false },
        { order: onTop(action.id), said: '' },
      )
    case 'close':
    case 'minimize': {
      const { id } = action
      const closing = action.do === 'close'
      return set(id, closing ? { open: false } : { minimized: true }, {
        // The next one is in front now.
        order: [id, ...order.filter((o) => o !== id)],
        dragging: false,
        offer: null,
        said: `${wins[id]?.title} ${closing ? 'closed' : 'minimized'}.`,
      })
    }
    case 'place':
      return set(
        action.id,
        { ...used(wins[action.id] as Win), place: action.place },
        { said: `${wins[action.id]?.title} ${placed[action.place]}.` },
      )
    case 'every':
      return set(action.id, { every: action.every })
    case 'drag': {
      const { pointer, edges, id, at } = action
      const rect = dragged({ ...desk, at }, action)
      const now = shown({ rect, place: 'free' }, canvas, desk.scrolls)
      const { from } = action
      const stuck = (['x', 'y', 'w', 'h'] as const).every(
        (side) => Math.abs(now[side] - from[side]) < 1,
      )
      const offer =
        edges || pointer === undefined
          ? null
          : pointer <= SIDE
            ? 'left'
            : pointer >= canvas.w - SIDE
              ? 'right'
              : null
      return set(
        id,
        { rect, place: 'free', fits: false, auto: undefined },
        {
          offer,
          at,
          dragging: pointer !== undefined,
          said: pointer === undefined && stuck ? 'It can’t go further.' : '',
        },
      )
    }
    case 'drop':
      if (!desk.offer) return { ...desk, dragging: false }
      return set(
        action.id,
        // Its old place and size, for when it's dragged away again.
        { rect: action.was.rect, place: desk.offer },
        {
          offer: null,
          dragging: false,
          said: `${wins[action.id]?.title} ${placed[desk.offer]}.`,
        },
      )
    case 'cancel':
      return set(
        action.id,
        { ...action.was, ...used(action.was) },
        {
          offer: null,
          dragging: false,
          said: `${wins[action.id]?.title} is back where it was.`,
        },
      )
    case 'said':
      return { ...desk, said: whereabouts(desk, wins[action.id] as Win) }
    case 'tidy': {
      const up = Object.keys(wins).filter((id) => isUp(wins[id] as Win))
      const rects = tiles(up.length, canvas)
      const next = { ...wins }
      up.forEach((id, i) => {
        next[id] = {
          ...(wins[id] as Win),
          rect: rects[i]!,
          fits: false,
          auto: undefined,
          place: 'free',
        }
      })
      return {
        ...desk,
        wins: next,
        at: { x: 0, y: 0 },
        said: 'The windows are side by side.',
      }
    }
    case 'reset': {
      const next = Object.entries(wins).map(([id, win], n): [PanelId, Win] => [
        id,
        {
          ...win,
          rect: spot(n, win.wide, canvas),
          fits: 'new',
          auto: undefined,
          place: 'free',
          open: true,
          minimized: false,
        },
      ])
      return {
        ...desk,
        wins: Object.fromEntries(next),
        order: Object.keys(wins),
        at: { x: 0, y: 0 },
        said: 'The windows are where they were at first.',
      }
    }
    case 'add': {
      const { id, title, every, wide } = action
      if (wins[id]) return desk
      const win: Win = {
        title,
        wide,
        every,
        rect: spot(Object.keys(wins).length, wide, canvas),
        fits: 'new',
        place: 'free',
        open: true,
        minimized: false,
      }
      return { ...desk, wins: { ...wins, [id]: win }, order: onTop(id) }
    }
    case 'refit': {
      const { rect, wide } = wins[action.id] as Win
      const w = between(MIN.w, wide, canvas.w - 2 * GAP)
      return set(action.id, {
        fits: 'again',
        auto: undefined,
        place: 'free',
        rect: { ...rect, w },
      })
    }
    case 'fit': {
      const win = wins[action.id] as Win
      const { h } = action
      const stays = win.fits === 'here'
      if (!win.fits || (h === null && (stays || win.fits === 'late')))
        return desk
      if (h === null) return set(action.id, { fits: 'late' })
      const size = (most: number) => ({
        ...win.rect,
        h: Math.round(between(LOW, h, most)),
      })
      const all = size(canvas.h - 2 * GAP)
      if (win.fits === 'again')
        return set(
          action.id,
          { fits: false, rect: all },
          { said: whereabouts(desk, { ...win, rect: all }) },
        )
      if (desk.opens === 'free' && !stays) return inFreeSpot(desk, action.id, h)
      // In a low canvas it may be shown further up than `rect` says: it stays there.
      const { x, y } = stays
        ? shown({ ...win, place: 'free' }, canvas, desk.scrolls)
        : win.rect
      // Not past the bottom: moved up to fit, it would cover the title bars of the others.
      const below = Math.max(MIN.h, canvas.h - GAP - y)
      return set(action.id, { fits: false, rect: { ...size(below), x, y } })
    }
    case 'load': {
      const { layout } = action
      const { scrolls, opens } = layout
      const next = { ...wins }
      for (const [id, win] of Object.entries(wins)) {
        const saved = Object.hasOwn(layout.wins, id) && layout.wins[id]
        if (saved)
          next[id] = {
            ...win,
            ...saved,
            fits: saved.fits ? 'new' : false,
            auto: undefined,
          }
      }
      // Only panels the page has. One that's new since then comes in front.
      const known = layout.order.filter((id) => Object.hasOwn(wins, id))
      const others = order.filter((id) => !known.includes(id))
      return {
        ...desk,
        scrolls,
        opens,
        wins: next,
        order: [...known, ...others],
        at: { x: 0, y: 0 },
        // The window on its way may be closed now. One that isn't says so with its next move.
        dragging: false,
        offer: null,
      }
    }
  }
}
