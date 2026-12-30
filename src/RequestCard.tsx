// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useEffect, useId, useRef, useState } from 'react'
import {
  type ApprovalRequest,
  approve,
  decline,
  getRequest,
  type Me,
  NoAnswer,
  Refused,
} from './api.ts'
import { outcome } from './outcome.ts'
import { button, card, link, mainButton } from './styles.ts'
import { when } from './when.ts'
import { Who } from './Who.tsx'

type Problem = { text: string; withCode?: boolean }

type Props = {
  request: ApprovalRequest
  me: Me
  onChange: (request: ApprovalRequest) => void
  onMe: (changes: Partial<Me>) => void
  onSignedOut: () => void
  onCheck: () => void
}

/** A request, and the answer to it. */
export function RequestCard({
  request,
  me,
  onChange,
  onMe,
  onSignedOut,
  onCheck,
}: Props) {
  const ids = useId()
  const [code, setCode] = useState('')
  const [backup, setBackup] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  // No clear answer came, so nobody here knows whether it happened.
  const [unsure, setUnsure] = useState(false)
  const [takeFocus, setTakeFocus] = useState(false)
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const waiting = request.state === 'waiting'
  useEffect(() => {
    // The buttons are gone, so take keyboard and screen reader to what replaced them.
    if (takeFocus && !waiting) heading.current?.focus()
  }, [takeFocus, waiting])

  useEffect(() => {
    if (!waiting) return
    let over = false
    // Coming back to one that seems to have expired. The server decides that: this
    // device's clock may be off.
    const back = async () => {
      if (document.visibilityState !== 'visible') return
      if (Date.parse(request.expires) > Date.now()) return
      const now = await getRequest(request.id).catch(() => null)
      if (over || !now || now.state === 'waiting') return
      if (section.current?.contains(document.activeElement)) setTakeFocus(true)
      onChange(now)
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', back)
    }
  }, [waiting, request.id, request.expires, onChange])

  async function answer(send: () => Promise<ApprovalRequest>) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setProblem(null)
    try {
      const after = await send()
      setTakeFocus(true)
      onChange(after)
    } catch (error) {
      explain(error)
    }
    sending.current = false
    setBusy(false)
  }

  function explain(error: unknown) {
    // "Unavailable" can mean the server stopped waiting for work that still goes through.
    if (!(error instanceof Refused) || error.code === 'unavailable') {
      if (!(error instanceof Refused || error instanceof NoAnswer))
        console.error(error)
      setUnsure(true)
      heading.current?.focus()
      return
    }
    switch (error.code) {
      case 'signed_out':
        onSignedOut()
        return
      case 'codes_not_set_up':
        onMe({ codesSetUp: false })
        heading.current?.focus()
        return
      case 'locked':
        // By this device's clock it may be over already. Then only the server knows.
        if (error.until !== null && Date.parse(error.until) > Date.now()) {
          onMe({ lockedUntil: error.until })
          heading.current?.focus()
        } else {
          setProblem({
            text: 'There were too many wrong codes, so approving is stopped for up to 15 minutes. Try again later.',
          })
        }
        return
      case 'not_waiting':
        if (error.request) {
          setTakeFocus(true)
          onChange(error.request)
        } else setUnsure(true)
        return
      case 'not_found':
        setTakeFocus(true)
        onChange({ ...request, state: 'gone' })
        return
      case 'wrong_code':
        setProblem({ text: wrongCode(backup, error.triesLeft), withCode: true })
        input.current?.focus()
        return
      case 'action_failed':
        setProblem({
          text: 'Your code was right, but this couldn’t be done. Nothing was changed. You can try again with a new code.',
        })
        return
      default:
        setProblem({ text: error.message })
    }
  }

  function submit() {
    if (sending.current) return
    const typed = code.trim()
    setCode('')
    if (typed) void answer(() => approve(request.id, typed))
    else {
      setProblem({ text: 'Type a code first.', withCode: true })
      input.current?.focus()
    }
  }

  const locked = me.lockedUntil !== null
  // About tries that no longer count
  if (locked && problem?.withCode) setProblem(null)

  return (
    <section
      ref={section}
      // Titles can repeat; numbers don't.
      aria-labelledby={`${ids}-title ${ids}-request ${ids}-number`}
      className={card(waiting && request.destructive)}
    >
      {request.destructive && (
        <p className="mb-2 font-semibold text-critical">
          <span aria-hidden="true">⚠ </span>
          {waiting ? 'Destructive: this can’t be undone' : 'Destructive'}
        </p>
      )}
      <h2
        id={`${ids}-title`}
        ref={heading}
        tabIndex={-1}
        className="text-xl font-semibold wrap-anywhere"
      >
        {!waiting && (
          <span className="block text-base">
            {outcome[request.state] ?? 'Not waiting any more'}
          </span>
        )}
        {request.title}
      </h2>
      <p className="mt-1 wrap-anywhere">{request.details}</p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
        <dt id={`${ids}-request`} className="text-quiet">
          Request
        </dt>
        <dd id={`${ids}-number`}>{request.number}</dd>
        <dt className="text-quiet">Asked by</dt>
        <dd>
          <Who party={request.requestedBy} />, {when(request.created)}
        </dd>
        {waiting ? (
          <>
            <dt className="text-quiet">Expires</dt>
            <dd>{when(request.expires)}</dd>
          </>
        ) : (
          request.decided && (
            <>
              <dt className="text-quiet">Answered by</dt>
              <dd>
                <Who party={request.decidedBy} />, {when(request.decided)}
              </dd>
            </>
          )
        )}
      </dl>

      {waiting && unsure && (
        <div role="alert" className="mt-5">
          <p className="font-semibold">No clear answer came back.</p>
          <p>
            This may or may not have gone through. Check before you try again.
          </p>
          <button type="button" className={`${button} mt-3`} onClick={onCheck}>
            Check now
          </button>
        </div>
      )}

      {waiting && !unsure && (
        <form
          className="mt-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {me.codesSetUp && !locked && (
            <>
              <label htmlFor={`${ids}-code`} className="block font-medium">
                {backup ? 'Backup code' : 'Code from your authenticator app'}
              </label>
              <p id={`${ids}-hint`} className="text-sm text-quiet">
                Type it only here, never in a chat with an agent.
              </p>
              <input
                id={`${ids}-code`}
                ref={input}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="one-time-code"
                inputMode={backup ? 'text' : 'numeric'}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={64}
                aria-invalid={problem?.withCode === true}
                aria-describedby={`${ids}-hint ${ids}-problem`}
                className="mt-1 block w-full max-w-60 rounded-md border border-quiet bg-page px-3 py-2 font-mono text-lg"
              />
              <button
                type="button"
                className={`${link} mt-1 py-1 text-sm`}
                onClick={() => {
                  setBackup(!backup)
                  setCode('')
                  input.current?.focus()
                }}
              >
                {backup ? 'Use a code from the app' : 'Use a backup code'}
              </button>
            </>
          )}
          {!me.codesSetUp && (
            <p>
              To approve this, you need codes from an authenticator app, and
              they aren’t set up yet. You can still decline.
            </p>
          )}
          {me.codesSetUp && locked && (
            <p>
              Approving is stopped for now, after too many wrong codes. You can
              still decline.
            </p>
          )}
          <p
            id={`${ids}-problem`}
            role="alert"
            className="font-medium text-critical not-empty:mt-2"
          >
            {problem?.text}
          </p>
          <div className="mt-4 flex flex-wrap justify-between gap-3">
            <button
              type="button"
              className={button}
              aria-disabled={busy}
              onClick={() => void answer(() => decline(request.id))}
            >
              Decline
            </button>
            {me.codesSetUp && !locked && (
              <button
                type="submit"
                className={mainButton(request.destructive)}
                aria-disabled={busy}
              >
                {busy ? 'One moment…' : 'Approve'}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  )
}

function wrongCode(backup: boolean, triesLeft: number | null): string {
  const text = backup
    ? 'That backup code didn’t work. Each one works only once.'
    : 'That code didn’t work. Each one works once and changes every 30 seconds, so use the newest.'
  if (triesLeft === null) return text
  return `${text} ${triesLeft === 1 ? '1 try' : `${triesLeft} tries`} left.`
}
