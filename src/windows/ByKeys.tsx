// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type KeyboardEvent, useEffect, useRef } from 'react'

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

type Props = {
  title: string
  sizing: boolean
  onArrow: (dx: number, dy: number) => void
  onEnd: (kept: boolean) => void
  /** Takes the focus back, before this goes away */
  onLeave: () => void
}

/** Takes the arrow keys until Enter, Escape or a click elsewhere. */
export function ByKeys({ title, sizing, onArrow, onEnd, onLeave }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const over = useRef(false)
  useEffect(() => {
    over.current = false
    button.current?.focus()
  }, [])
  const end = (kept: boolean) => {
    // Leaving takes the focus away, which would end it a second time.
    if (over.current) return
    over.current = true
    onLeave()
    onEnd(kept)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const arrow = arrows[e.key]
    if (arrow) {
      e.preventDefault()
      const step = e.shiftKey ? 64 : 16
      onArrow(arrow[0] * step, arrow[1] * step)
    } else if (e.key === 'Escape') end(false)
  }
  return (
    <div
      // Or a screen reader keeps the arrow keys for itself.
      role="application"
      aria-label={`${sizing ? 'Size' : 'Move'} ${title}`}
      className="flex shrink-0 items-center gap-3 border-b border-line bg-page px-4 py-2 text-sm"
    >
      <span id="by-keys" className="flex-1">
        Arrow keys {sizing ? 'change the size' : 'move it'}, in big steps with
        Shift. Escape puts it back.
      </span>
      <button
        ref={button}
        type="button"
        aria-describedby="by-keys"
        className="min-h-9 cursor-pointer rounded-lg bg-accent px-4 font-semibold text-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (over.current) return
          over.current = true
          onEnd(true)
        }}
        onClick={() => end(true)}
      >
        Done
      </button>
    </div>
  )
}
