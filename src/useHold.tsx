// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Held } from './Held.tsx'
import { waitForServer } from './waiting.ts'

/** Why a change wasn't sent. */
export type NotSent = { text: string; withCode?: boolean }

export type Hold = {
  /**
   * To call right before sending a change. Holds it while the server doesn't answer, and
   * says why if it mustn't be sent any more. A code is never held: it would be too old.
   */
  ready: (withCode?: boolean) => Promise<NotSent | null>
  /** The change isn't what the person wants any more. */
  stop: () => void
  /** Whether what's being sent is this form's. The forms on a page can share one turn. */
  isMine: () => boolean
  setMine: (mine: boolean) => void
  /** Goes right above the button */
  notice: ReactNode
}

/** What to say when another form on the page has its turn. It may be held for minutes. */
export const notYourTurn =
  'Something else on this page is still being sent. Try again after that.'

/** Holds a change back until the server answers, instead of losing it. */
export function useHold(): Hold {
  const [held, setHeld] = useState<{ withCode: boolean } | null>(null)
  const controller = useRef<AbortController>(null)
  const button = useRef<HTMLButtonElement>(null)
  const mine = useRef(false)
  const stop = () => controller.current?.abort()
  // Nobody could see or stop it any more.
  useEffect(() => () => controller.current?.abort(), [])

  return {
    async ready(withCode = false) {
      const pressed = document.activeElement
      controller.current = new AbortController()
      const found = await waitForServer(controller.current.signal, () =>
        setHeld({ withCode }),
      )
      // The notice goes away, and the focus must not go with it.
      if (button.current !== null && button.current === document.activeElement)
        focusAfter(button.current, pressed)
      setHeld(null)
      if (found === 'stopped') return { text: 'Nothing was sent.' }
      if (found === 'gone')
        return {
          text: 'Awareness still isn’t answering, so nothing was sent. Try again later.',
        }
      if (found === 'there' || !withCode) return null
      return {
        text: 'Awareness is back, and nothing was sent. Type your code again, or the new one if it has changed.',
        withCode: true,
      }
    },
    stop,
    isMine: () => mine.current,
    setMine: (now) => {
      mine.current = now
    },
    notice: held && (
      <Held withCode={held.withCode} button={button} onStop={stop} />
    ),
  }
}

function focusAfter(stop: HTMLElement, pressed: Element | null) {
  if (pressed instanceof HTMLElement && pressed !== document.body) {
    pressed.focus()
    return
  }
  // Safari doesn't focus a button that's clicked, so take the one below the notice.
  const below = stop.parentElement?.nextElementSibling
  const next = below?.matches('button') ? below : below?.querySelector('button')
  if (next instanceof HTMLElement) next.focus()
}
