// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import {
  type Dispatch,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react'
import {
  type Action,
  change,
  type Desk,
  empty,
  isUp,
  type Layout,
  type PanelId,
  reach,
  shown,
} from './desk.ts'
import { toLayout } from './layout.ts'
import { Window } from './Window.tsx'
import './windows.css'

export type Panel = {
  id: PanelId
  title: string
  /** How wide its contents want to be */
  wide: number
  /** Seconds between refreshes at first, 0 for never */
  every: number
  /** What it shows. While it loads, something in it has aria-busy. */
  body: (every: number) => ReactNode
}

// A phone on its side, or a page zoomed in a lot, is too low for windows too.
const roomy = '(min-width: 640px) and (min-height: 400px)'
const onRoomy = (changed: () => void) => {
  const query = matchMedia(roomy)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

const barButton =
  'flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3 font-medium hover:bg-page focus-visible:outline-3 focus-visible:outline-accent pointer-coarse:min-h-11'

/** Panels as windows to move and size, or below each other where there's little room. */
export function Canvas({
  panels,
  saved = null,
  onLayout,
}: {
  panels: readonly Panel[]
  /** Where the windows were. A new one moves them again. */
  saved?: Layout | null
  /** After the person moved or set something */
  onLayout?: (layout: Layout) => void
}) {
  const isRoomy = useSyncExternalStore(onRoomy, () => matchMedia(roomy).matches)
  // Up here, so that what was closed stays closed after a while with little room
  const [desk, act] = useReducer(change, empty)
  const told = useRef(0)
  const { edits } = desk
  useEffect(() => {
    // A window on its way may still be taken back.
    if (edits === told.current || desk.dragging) return
    told.current = edits
    onLayout?.(toLayout(desk))
  }, [edits, desk, onLayout])
  // Runs after the windows were added, below.
  const measured = desk.canvas.w > 0
  const loaded = useRef<Layout>(null)
  useLayoutEffect(() => {
    if (!measured || !saved || loaded.current === saved) return
    loaded.current = saved
    act({ do: 'load', layout: saved })
  }, [measured, saved])
  return isRoomy ? (
    <Windows panels={panels} desk={desk} act={act} />
  ) : (
    <Column
      panels={panels}
      every={(id) => (desk.wins[id] ?? saved?.wins[id])?.every}
    />
  )
}

function Column({
  panels,
  every: set,
}: {
  panels: readonly Panel[]
  /** What the person set, if anything */
  every: (id: PanelId) => number | undefined
}) {
  return (
    <div className="grid gap-4 p-4">
      {panels.map(({ id, title, every, body }) => (
        <section
          key={id}
          aria-labelledby={`${id}-title`}
          className="min-w-0 rounded-xl border border-line bg-surface"
        >
          <h2
            id={`${id}-title`}
            className="border-b border-line px-4 py-3 font-semibold"
          >
            {title}
          </h2>
          <div className="p-4">{body(set(id) ?? every)}</div>
        </section>
      ))}
    </div>
  )
}

const find = (what: 'window' | 'open', id: PanelId) =>
  document.querySelector<HTMLElement>(`[data-${what}="${id}"]`)
/** Takes the focus to the button that opens a window again, once it's there. */
const toButton = (id: PanelId) =>
  void requestAnimationFrame(() => find('open', id)?.focus())

function Windows({
  panels,
  desk,
  act,
}: {
  panels: readonly Panel[]
  desk: Desk
  act: Dispatch<Action>
}) {
  const canvas = useRef<HTMLDivElement>(null)
  const measured = desk.canvas.w > 0

  useLayoutEffect(() => {
    const on = canvas.current
    if (!on) return
    const look = () =>
      act({ do: 'canvas', size: { w: on.clientWidth, h: on.clientHeight } })
    look()
    const observer = new ResizeObserver(look)
    observer.observe(on)
    return () => observer.disconnect()
  }, [act])
  useLayoutEffect(() => () => act({ do: 'gone' }), [act])
  useLayoutEffect(() => {
    // Where they go depends on the size of the canvas.
    if (!measured) return
    for (const { id, title, every, wide } of panels)
      act({ do: 'add', id, title, every, wide })
  }, [measured, panels, act])

  const open = (id: PanelId) => {
    act({ do: 'open', id })
    requestAnimationFrame(() => {
      const on = find('window', id)
      on?.focus({ preventScroll: true })
      on?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  const wins = panels.flatMap((panel) => {
    const win = desk.wins[panel.id]
    return win ? [{ ...panel, win }] : []
  })
  const closed = wins.filter(({ win }) => !win.open)
  const minimized = wins.filter(({ win }) => win.open && win.minimized)
  const front = desk.order.at(-1)
  const size = reach(desk)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="z-10 flex flex-wrap items-center gap-1 border-b border-line bg-surface px-3 py-2 text-sm">
        {closed.length > 0 && (
          <ul aria-label="Closed windows" className="flex flex-wrap gap-1">
            {closed.map(({ id, title }) => (
              <li key={id}>
                <button
                  type="button"
                  data-open={id}
                  className={`${barButton} text-accent`}
                  onClick={() => open(id)}
                >
                  Open {title}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Choice
            name="New windows"
            hint="For new windows, and for all of them after “Reset”. A closed one opens where it was."
            now={desk.opens}
            choices={{ stacked: 'Stacked', free: 'In a free spot' }}
            onChoice={(opens) => act({ do: 'opens', opens })}
          />
          <Choice
            name="Canvas"
            now={desk.scrolls ? 'scrolls' : 'inside'}
            choices={{ inside: 'Keep windows inside', scrolls: 'Scroll' }}
            onChoice={(how) =>
              act({ do: 'scrolls', scrolls: how === 'scrolls' })
            }
          />
          <button
            type="button"
            className={`${barButton} text-accent`}
            onClick={() => act({ do: 'tidy' })}
          >
            Tidy up
          </button>
          <button
            type="button"
            className={`${barButton} text-accent`}
            onClick={() => act({ do: 'reset' })}
          >
            Reset
          </button>
        </div>
      </div>
      <output className="sr-only">{desk.said}</output>
      <div
        ref={canvas}
        data-canvas
        className={`relative isolate min-h-0 flex-1 ${desk.scrolls ? 'overflow-auto' : 'overflow-hidden'}`}
        onScroll={({ target, currentTarget: on }) => {
          if (target === on)
            act({ do: 'scrolled', at: { x: on.scrollLeft, y: on.scrollTop } })
        }}
      >
        {/* Clips the edges' grab areas, which would make it scroll. */}
        <div
          className="canvas relative overflow-clip"
          style={{
            width: `max(100%, ${size.w}px)`,
            height: `max(100%, ${size.h}px)`,
          }}
        >
          {wins
            .filter(({ win }) => isUp(win))
            .map(({ id, win, body }) => (
              <Window
                key={id}
                id={id}
                win={win}
                canvas={desk.canvas}
                scrolls={desk.scrolls}
                level={desk.order.indexOf(id) * 2}
                front={id === front}
                act={act}
                toButton={toButton}
                body={body}
              />
            ))}
          <Offer desk={desk} />
        </div>
      </div>
      {minimized.length > 0 && (
        <ul
          aria-label="Minimized windows"
          className="z-10 flex shrink-0 gap-2 overflow-x-auto border-t border-line bg-surface px-3 py-2 text-sm"
        >
          {minimized.map(({ id, title }) => (
            <li key={id} className="shrink-0">
              <button
                type="button"
                data-open={id}
                className={`${barButton} max-w-60 border border-line bg-page`}
                onClick={() => open(id)}
              >
                <span className="truncate">{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Choice<Value extends string>({
  name,
  hint,
  now,
  choices,
  onChoice,
}: {
  name: string
  hint?: string
  now: Value
  choices: Record<Value, string>
  onChoice: (value: Value) => void
}) {
  return (
    <fieldset title={hint} className="mr-2 flex items-center gap-1">
      <legend className="float-left mr-1 text-quiet">{name}</legend>
      {(Object.keys(choices) as Value[]).map((value) => (
        <label key={value} className="window-choice">
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={now === value}
            onChange={() => onChoice(value)}
          />
          {choices[value]}
        </label>
      ))}
    </fieldset>
  )
}

/** The half that letting go now would fill */
function Offer({ desk }: { desk: Desk }) {
  if (!desk.offer) return null
  const nowhere = { x: 0, y: 0, w: 0, h: 0 }
  const { x, y, w, h } = shown(
    { place: desk.offer, rect: nowhere },
    desk.canvas,
    desk.scrolls,
  )
  return (
    <div
      data-offer={desk.offer}
      aria-hidden="true"
      className="pointer-events-none sticky rounded-xl border-2 border-accent bg-accent/15"
      style={{
        left: x,
        top: y,
        width: w,
        height: h,
        marginBottom: -h,
        // Right below the window being dragged
        zIndex: desk.order.length * 2 - 3,
      }}
    />
  )
}
