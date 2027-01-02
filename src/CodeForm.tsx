// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, type RefObject, useId, useRef, useState } from 'react'
import { type Me, NoAnswer, NotOffered, Refused } from './api.ts'
import { CodeField } from './CodeField.tsx'
import { focusField, mayTakeFocus } from './focus.ts'
import { link, mainButton } from './styles.ts'
import { notYourTurn, useHold } from './useHold.tsx'
import { isEmptyCode, usedCode, wrongCode } from './wrongCode.ts'

export type FormProps = {
  onMe: (changes: Partial<Me>) => void
  onSignedOut: () => void
  /** Shared by the forms on the page */
  sendingRef: RefObject<boolean>
  busy: boolean
  onBusy: (busy: boolean) => void
  action: string
  label?: string
  backupWorks?: boolean
  needsCode?: boolean
  onSubmit: (code: string) => Promise<void>
  /** What to say when it's not known whether it happened, or what to do then */
  unsure?: string
  onUnsure?: () => void | Promise<void>
  /** In one line, where there's room */
  inline?: boolean
  /** More to fill in, above the code */
  children?: ReactNode
}

/** Asks for a code and does something with it. */
export function CodeForm({
  onMe,
  onSignedOut,
  sendingRef,
  busy,
  onBusy,
  action,
  label,
  backupWorks = false,
  needsCode = true,
  onSubmit,
  unsure,
  onUnsure,
  inline = false,
  children,
}: FormProps) {
  const id = useId()
  const [code, setCode] = useState('')
  const [backup, setBackup] = useState(false)
  const [mine, setMine] = useState(false)
  const [problem, setProblem] = useState<{
    text: ReactNode
    withCode?: boolean
  } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const hold = useHold()

  async function submit() {
    if (sendingRef.current) {
      if (!hold.isMine()) setProblem({ text: notYourTurn })
      return
    }
    const typed = code.trim()
    setCode('')
    if (needsCode && isEmptyCode(typed)) {
      setProblem({ text: 'Type a code first.', withCode: true })
      input.current?.focus()
      return
    }
    sendingRef.current = true
    onBusy(true)
    setMine(true)
    hold.setMine(true)
    setProblem(null)
    const notSent = await hold.ready(needsCode)
    if (notSent) {
      setProblem(notSent)
      if (notSent.withCode && mayTakeFocus(form.current)) input.current?.focus()
    } else {
      try {
        await onSubmit(typed)
      } catch (error) {
        await explain(error)
      }
    }
    sendingRef.current = false
    onBusy(false)
    setMine(false)
    hold.setMine(false)
  }

  const focusCode = () => focusField(input.current, form.current)

  async function explain(error: unknown) {
    if (error instanceof NotOffered) {
      setProblem({
        text: 'This server can’t work with codes right now. Ask whoever runs it.',
      })
      return
    }
    if (!(error instanceof Refused) || error.code === 'unavailable') {
      if (!(error instanceof Refused || error instanceof NoAnswer))
        console.error(error)
      if (onUnsure) await onUnsure()
      else setProblem({ text: unsure })
      return
    }
    switch (error.code) {
      case 'signed_out':
        onSignedOut()
        return
      case 'fresh_sign_in_needed':
        setProblem({
          text: (
            <>
              For this, sign in again first.{' '}
              <a
                href={`/site/signin?return=${encodeURIComponent('/?codes')}&fresh=1`}
                className={link}
              >
                Sign in again
              </a>
            </>
          ),
        })
        return
      case 'code_needed':
        // Set up meanwhile, in another tab or on another device
        onMe({ codesSetUp: true })
        if (needsCode) {
          setProblem({ text: 'Type a code first.', withCode: true })
          focusCode()
        }
        return
      case 'setup_ended':
        setProblem({
          text: 'This setup took too long. Load this page again to start over.',
        })
        return
      case 'codes_not_set_up':
        setProblem({
          text: 'Your codes aren’t set up any more. Load this page again.',
        })
        return
      case 'locked':
        if (error.until !== null && Date.parse(error.until) > Date.now())
          onMe({ lockedUntil: error.until })
        setProblem({
          text: 'There were too many wrong codes, so codes don’t work for up to 15 minutes. Try again later.',
        })
        return
      case 'code_used':
        setProblem({ text: usedCode, withCode: true })
        focusCode()
        return
      case 'wrong_code':
        setProblem({ text: wrongCode(backup, error.triesLeft), withCode: true })
        focusCode()
        return
      default:
        setProblem({ text: error.message })
    }
  }

  // It's over.
  if (problem?.text === notYourTurn && !busy) setProblem(null)

  return (
    <form
      ref={form}
      noValidate
      className={
        inline ? 'sm:flex sm:flex-wrap sm:items-start sm:gap-x-4' : undefined
      }
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      {children && <div>{children}</div>}
      {needsCode && (
        <CodeField
          id={`${id}-code`}
          input={input}
          code={code}
          onCode={setCode}
          backup={backup}
          onBackup={backupWorks ? setBackup : undefined}
          label={label}
          invalid={problem?.withCode === true}
          problemId={`${id}-problem`}
          hintBelow={inline}
        />
      )}
      {/* One after the other: the focus goes from the notice to the text above it. */}
      <div className={inline ? 'sm:order-1 sm:basis-full' : undefined}>
        <p
          id={`${id}-problem`}
          role="alert"
          tabIndex={-1}
          className="font-medium text-critical not-empty:mt-2"
        >
          {problem?.text}
        </p>
        {hold.notice}
      </div>
      <button
        type="submit"
        className={`${mainButton()} ${needsCode || hold.notice ? 'mt-4' : 'not-first:mt-2'} ${inline ? 'sm:mt-7' : ''}`}
        aria-disabled={busy}
      >
        {mine ? 'One moment…' : action}
      </button>
    </form>
  )
}
