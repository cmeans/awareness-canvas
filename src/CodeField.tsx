// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import type { RefObject } from 'react'
import { link } from './styles.ts'

type Props = {
  id: string
  input: RefObject<HTMLInputElement | null>
  code: string
  onCode: (code: string) => void
  backup: boolean
  /** Left out where a backup code doesn't work */
  onBackup?: (backup: boolean) => void
  label?: string
  invalid: boolean
  /** The id of the text that says what's wrong */
  problemId: string
}

/** Where a code is typed. */
export function CodeField({
  id,
  input,
  code,
  onCode,
  backup,
  onBackup,
  label = 'Code from your authenticator app',
  invalid,
  problemId,
}: Props) {
  return (
    <>
      <label htmlFor={id} className="block font-medium">
        {backup ? 'Backup code' : label}
      </label>
      <p id={`${id}-hint`} className="text-sm text-quiet">
        Type it only here, never in a chat with an agent.
      </p>
      <input
        id={id}
        ref={input}
        value={code}
        onChange={(event) => onCode(event.target.value)}
        autoComplete="one-time-code"
        inputMode={backup ? 'text' : 'numeric'}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={64}
        aria-invalid={invalid}
        aria-describedby={`${id}-hint ${problemId}`}
        className="mt-1 block w-full max-w-60 rounded-md border border-quiet bg-page px-3 py-2 font-mono text-lg"
      />
      {onBackup && (
        <button
          type="button"
          className={`${link} mt-1 py-1 text-sm`}
          onClick={() => {
            onBackup(!backup)
            onCode('')
            input.current?.focus()
          }}
        >
          {backup ? 'Use a code from the app' : 'Use a backup code'}
        </button>
      )}
    </>
  )
}
