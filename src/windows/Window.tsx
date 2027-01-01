// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import {
  type Dispatch,
  memo,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ByKeys } from './ByKeys.tsx'
import {
  type Action,
  type PanelId,
  type Edges,
  type Rect,
  shown,
  type Size,
  type Win,
} from './desk.ts'
import { follow } from './drag.ts'

const intervals = [
  [0, 'Off', 'Not refreshed'],
  [30, '30 s', 'Every 30 s'],
  [60, '1 min', 'Every 1 min'],
  [300, '5 min', 'Every 5 min'],
  [900, '15 min', 'Every 15 min'],
] as const
/** The title bar, and the border around it all */
const AROUND = 44 + 2
const handles = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const

const Icon = ({ d, thick = 1.75 }: { d: string; thick?: number }) => (
  <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth={thick}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

type Props = {
  id: PanelId
  win: Win
  canvas: Size
  scrolls: boolean
  /** Its place in the pile */
  level: number
  front: boolean
  act: Dispatch<Action>
  /** Takes the focus to the button that opens it again */
  toButton: (id: PanelId) => void
  body: (every: number) => ReactNode
}

/** A window on the canvas. Kept from rendering while another one moves. */
export const Window = memo(function Window({
  id,
  win,
  canvas,
  scrolls,
  level,
  front,
  act,
  toButton,
  body,
}: Props) {
  const { title } = win
  const rect = shown(win, canvas, scrolls)
  const full = win.place === 'full'
  const section = useRef<HTMLElement>(null)
  const list = useRef<HTMLElement>(null)
  const menu = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [keys, setKeys] = useState<{ edges: '' | 'se'; was: Win } | null>(null)

  useLayoutEffect(() => {
    // The wheel over a list that can scroll is for the list only, also at its end.
    const on = list.current
    if (on)
      on.style.overscrollBehavior =
        on.scrollHeight > on.clientHeight ? 'contain' : 'auto'
  })

  const { fits, place: where } = win
  useLayoutEffect(() => {
    const inside = list.current?.firstElementChild
    // Filling a half or all of the canvas, it's too wide to tell.
    if (!fits || !inside || where !== 'free') return
    const look = () => {
      // Its contents say so while they're loading.
      if (inside.querySelector('[aria-busy=true]')) return
      if (inside.querySelector('[data-retrying]'))
        return act({ do: 'fit', id, h: null })
      const h = inside.getBoundingClientRect().height + AROUND
      act({ do: 'fit', id, h })
    }
    look()
    const observer = new MutationObserver(look)
    observer.observe(inside, {
      attributeFilter: ['aria-busy'],
      childList: true,
      subtree: true,
    })
    return () => observer.disconnect()
  }, [fits, where, id, act])

  const around = () => section.current?.closest<HTMLElement>('[data-canvas]')
  /** Where it is on the whole canvas, also when it's placed on the visible part */
  const onCanvas = (on: HTMLElement): Rect =>
    win.place === 'free'
      ? rect
      : { ...rect, x: rect.x + on.scrollLeft, y: rect.y + on.scrollTop }

  /** Its own size, at this place */
  const ownSize = (at: Rect): Rect => {
    const { w, h } = shown({ ...win, place: 'free' }, canvas, scrolls)
    return { x: at.x, y: at.y, w, h }
  }

  const grab = (edges: Edges) => (down: PointerEvent<HTMLElement>) => {
    const on = around()
    if (down.button !== 0 || !down.isPrimary || !on) return
    if (down.target instanceof Element && down.target.closest('button')) return
    let from = onCanvas(on)
    if (!edges && win.place !== 'free') {
      // Back to its own size, with the pointer as far along the title bar as it was.
      const own = ownSize(from)
      const x = down.clientX - on.getBoundingClientRect().left
      const along = (x - rect.x) / rect.w
      from = { ...own, x: x + on.scrollLeft - along * own.w }
    }
    follow(down, on, {
      edges,
      scrolls,
      onMove: (by, pointer, at) =>
        act({ do: 'drag', id, edges, from, dx: by.x, dy: by.y, at, pointer }),
      onEnd: (kept) => act({ do: kept ? 'drop' : 'cancel', id, was: win }),
    })
  }

  const away = (how: 'close' | 'minimize') => () => {
    act({ do: how, id })
    toButton(id)
  }
  const place = (to: Win['place']) => () => act({ do: 'place', id, place: to })
  const item = (text: string, then: () => void) => (
    <button
      type="button"
      className="min-h-9 cursor-pointer rounded-lg px-3 text-left hover:bg-page focus-visible:outline-3 focus-visible:outline-accent pointer-coarse:min-h-11"
      onClick={() => {
        menu.current?.hidePopover()
        then()
      }}
    >
      {text}
    </button>
  )
  const small = (name: string, d: string, then: () => void) => (
    <button
      type="button"
      aria-label={`${name} ${title}`}
      title={name}
      className="window-button"
      onClick={then}
    >
      <Icon d={d} />
    </button>
  )

  return (
    <section
      ref={section}
      data-window={id}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      className={`group rounded-xl outline-none ${win.place === 'free' ? 'absolute' : 'sticky'}`}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        // A sticky one stays in view, and must not take room from the others.
        marginBottom: win.place === 'free' ? 0 : -rect.h,
        zIndex: level,
      }}
      onPointerDownCapture={() => act({ do: 'front', id })}
      // So that what has the focus is never under another window.
      onFocusCapture={(event) => {
        // Only the page puts it on the window itself, and that isn't using it.
        if (event.target !== event.currentTarget) act({ do: 'front', id })
      }}
    >
      <div
        className={`flex h-full flex-col overflow-hidden rounded-xl border bg-surface group-focus-visible:outline-3 group-focus-visible:outline-accent ${front ? 'window-front border-quiet/60' : 'window-back border-line'}`}
      >
        <header
          className={`@container flex h-11 shrink-0 cursor-grab touch-none items-center border-b border-line pr-1 pl-4 select-none active:cursor-grabbing ${front ? 'bg-surface' : 'bg-page'}`}
          onPointerDown={grab('')}
          onDoubleClick={(e) => {
            if (e.target instanceof Element && !e.target.closest('button'))
              place(full ? 'free' : 'full')()
          }}
        >
          <h2
            id={`${id}-title`}
            className={`truncate font-semibold ${front ? '' : 'text-quiet'}`}
          >
            {title}
          </h2>
          <span className="ml-auto flex shrink-0 items-center">
            <span className="mr-2 hidden pl-3 text-sm whitespace-nowrap text-quiet @sm:inline">
              {intervals.find(([s]) => s === win.every)?.[2]}
            </span>
            <button
              ref={menuButton}
              type="button"
              popoverTarget={`${id}-menu`}
              aria-label={`Menu for ${title}`}
              title="Menu"
              className="window-button"
            >
              <Icon d="M3 8h.01M8 8h.01M13 8h.01" thick={2.75} />
            </button>
            {small('Minimize', 'M3.5 12h9', away('minimize'))}
            {full
              ? small(
                  'Restore',
                  'M5.5 5.5v-2h7v7h-2M3.5 5.5h7v7h-7z',
                  place('free'),
                )
              : small('Maximize', 'M3.5 3.5h9v9h-9z', place('full'))}
            {small('Close', 'M4 4l8 8M12 4l-8 8', away('close'))}
          </span>
        </header>
        {keys && (
          <ByKeys
            title={title}
            sizing={keys.edges === 'se'}
            onArrow={(dx, dy) => {
              const on = around()
              if (!on) return
              const at = { x: on.scrollLeft, y: on.scrollTop }
              const from = keys.edges ? onCanvas(on) : ownSize(onCanvas(on))
              act({ do: 'drag', id, edges: keys.edges, from, dx, dy, at })
              // The corner that moves, or else the whole window
              requestAnimationFrame(() =>
                (keys.edges
                  ? section.current?.querySelector('[data-edges=se]')
                  : section.current
                )?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
              )
            }}
            onEnd={(kept) => {
              if (kept) act({ do: 'said', id })
              else act({ do: 'cancel', id, was: keys.was })
              setKeys(null)
            }}
            onLeave={() => menuButton.current?.focus()}
          />
        )}
        <section
          ref={list}
          aria-label={`${title}, contents`}
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls, so the keyboard must be able to reach it
          tabIndex={0}
          className="min-h-0 flex-1 overflow-auto -outline-offset-3 focus-visible:outline-3 focus-visible:outline-accent"
        >
          <div className="p-4">{body(win.every)}</div>
        </section>
      </div>
      {!full &&
        handles.map((edges) => (
          <div
            key={edges}
            data-edges={edges}
            aria-hidden="true"
            className="window-handle"
            onPointerDown={grab(edges)}
          />
        ))}
      <section
        ref={menu}
        id={`${id}-menu`}
        popover="auto"
        aria-label={`Menu for ${title}`}
        className="window-menu w-80 rounded-xl border border-line bg-surface p-2 text-text"
      >
        <fieldset className="px-3 pt-1 pb-3">
          <legend className="mb-2 text-sm text-quiet">Refresh</legend>
          <div className="flex gap-1">
            {intervals.map(([seconds, text]) => (
              <label key={seconds} className="window-choice flex-1">
                <input
                  type="radio"
                  name={`${id}-every`}
                  className="sr-only"
                  checked={win.every === seconds}
                  onChange={() => act({ do: 'every', id, every: seconds })}
                />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid border-t border-line pt-2">
          {item('Move with the arrow keys', () =>
            setKeys({ edges: '', was: win }),
          )}
          {item('Size with the arrow keys', () =>
            setKeys({ edges: 'se', was: win }),
          )}
          {item('Fit to its contents', () => act({ do: 'refit', id }))}
          {win.place !== 'left' && item('Fill the left half', place('left'))}
          {win.place !== 'right' && item('Fill the right half', place('right'))}
          {win.place !== 'free' && item('Back to its own size', place('free'))}
        </div>
      </section>
    </section>
  )
})
