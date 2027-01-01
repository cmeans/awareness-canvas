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
  /** Goes right below the text about problems, which can take the focus */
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
      controller.current = new AbortController()
      const found = await waitForServer(controller.current.signal, () =>
        setHeld({ withCode }),
      )
      // So that the second click of a double click doesn't land on what moves up here.
      if (found === 'stopped')
        await new Promise((resolve) => setTimeout(resolve, 500))
      // The notice goes away, and the focus must not go with it. It goes to the text above,
      // not to a button: a key held down would press that, and send the change after all.
      const above = button.current?.parentElement?.previousElementSibling
      if (
        above instanceof HTMLElement &&
        button.current === document.activeElement
      )
        above.focus()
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
