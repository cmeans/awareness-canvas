// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type RefObject, useEffect, useRef } from 'react'
import { button } from './styles.ts'

/** Says that a change waits for the server, and can stop it. */
export function Held({
  code,
  stop,
  onStop,
}: {
  code: boolean
  stop: RefObject<HTMLButtonElement | null>
  onStop: () => void
}) {
  const latest = useRef(onStop)
  useEffect(() => {
    latest.current = onStop
  })
  useEffect(() => {
    // Folded away, it can't be seen or stopped, so it isn't sent either.
    const around = stop.current?.closest('details')
    const fold = () => {
      if (around?.open === false) latest.current()
    }
    around?.addEventListener('toggle', fold)
    return () => around?.removeEventListener('toggle', fold)
  }, [stop])
  return (
    <div className="mt-4">
      <p role="alert">
        <b>Awareness isn’t answering.</b> It may be restarting.{' '}
        {code
          ? 'Nothing was sent. When it’s back, you’ll be asked for a new code.'
          : 'This will be sent when it’s back.'}
      </p>
      {/* Not "Cancel": it can be next to "Cancel this key". */}
      <button
        ref={stop}
        type="button"
        className={`${button} mt-2`}
        onClick={onStop}
      >
        {code ? 'Stop waiting' : 'Don’t send it'}
      </button>
    </div>
  )
}
