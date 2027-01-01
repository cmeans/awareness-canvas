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
  ready: (code?: 'app' | 'backup') => Promise<NotSent | null>
  /** Goes where the person pressed the button */
  notice: ReactNode
}

/** Holds a change back until the server answers, instead of losing it. */
export function useHold(): Hold {
  const [held, setHeld] = useState<{ code: boolean } | null>(null)
  const controller = useRef<AbortController>(null)
  const stop = useRef<HTMLButtonElement>(null)
  // Nobody could see or stop it any more.
  useEffect(() => () => controller.current?.abort(), [])

  return {
    async ready(code) {
      const pressed = document.activeElement
      controller.current = new AbortController()
      const found = await waitForServer(controller.current.signal, () =>
        setHeld({ code: code !== undefined }),
      )
      // The notice goes away, and the focus must not go with it.
      if (
        stop.current !== null &&
        stop.current === document.activeElement &&
        pressed instanceof HTMLElement
      )
        pressed.focus()
      setHeld(null)
      if (found === 'stopped') return { text: 'Nothing was sent.' }
      if (found === 'gone')
        return {
          text: 'Awareness still isn’t answering, so nothing was sent. Try again later.',
        }
      if (found === 'there' || code === undefined) return null
      return {
        text: `Awareness is back, and nothing was sent. ${code === 'backup' ? 'Type your backup code again: it wasn’t used.' : 'Type the code your app shows now.'}`,
        withCode: true,
      }
    },
    notice: held && (
      <Held
        code={held.code}
        stop={stop}
        onStop={() => controller.current?.abort()}
      />
    ),
  }
}
