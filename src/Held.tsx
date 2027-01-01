// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type RefObject, useContext, useEffect, useRef } from 'react'
import { Folded } from './Folded.ts'
import { button as buttonStyle } from './styles.ts'

/** Says that a change waits for the server, and can stop it. */
export function Held({
  withCode,
  button,
  onStop,
}: {
  withCode: boolean
  button: RefObject<HTMLButtonElement | null>
  onStop: () => void
}) {
  const folded = useContext(Folded)
  const latest = useRef(onStop)
  useEffect(() => {
    latest.current = onStop
  })
  useEffect(() => {
    // Folded away, it can't be seen or stopped, so it isn't sent either.
    const around = button.current?.closest('details')
    const fold = () => {
      if (folded || around?.open === false) latest.current()
    }
    // It may have been folded before this was shown.
    fold()
    around?.addEventListener('toggle', fold)
    return () => around?.removeEventListener('toggle', fold)
  }, [button, folded])
  return (
    <div className="mt-4">
      <p role="alert">
        <b>Awareness isn’t answering.</b> It may be restarting.{' '}
        {withCode
          ? 'Nothing was sent. When it’s back, you’ll be asked for a new code.'
          : 'This will be sent when it’s back.'}
      </p>
      {/* Not "Cancel": it can be next to "Cancel this key". */}
      <button
        ref={button}
        type="button"
        className={`${buttonStyle} mt-2`}
        onClick={onStop}
      >
        {withCode ? 'Stop waiting' : 'Don’t send it'}
      </button>
    </div>
  )
}
