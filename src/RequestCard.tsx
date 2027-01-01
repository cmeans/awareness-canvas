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
import { CodeField } from './CodeField.tsx'
import { focusField, mayTakeFocus } from './focus.ts'
import { outcome } from './outcome.ts'
import { button, card, link, mainButton } from './styles.ts'
import { useHold } from './useHold.tsx'
import { useKeepTrying } from './waiting.ts'
import { when } from './when.ts'
import { Who } from './Who.tsx'
import { isEmptyCode, usedCode, wrongCode } from './wrongCode.ts'

type Problem = { text: string; withCode?: boolean }

type Props = {
  request: ApprovalRequest
  me: Me
  onChange: (request: ApprovalRequest) => void
  onMe: (changes: Partial<Me>) => void
  /** Whether an answer was refused because of it */
  onSignedOut: (answering: boolean) => void
}

/** A request, and the answer to it. */
export function RequestCard({
  request,
  me,
  onChange,
  onMe,
  onSignedOut,
}: Props) {
  const ids = useId()
  const [code, setCode] = useState('')
  const [backup, setBackup] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const hold = useHold()
  const [problem, setProblem] = useState<Problem | null>(null)
  // No clear answer came, so nobody here knows whether it happened.
  const [unsure, setUnsure] = useState(false)
  const newestLook = useRef(0)
  const [check, setCheck] = useState<'none' | 'asking' | 'failed'>('none')
  const [takeFocus, setTakeFocus] = useState(false)
  const [news, setNews] = useState('')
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

  const mayFocus = () => mayTakeFocus(section.current)
  /** Shows how the request is now. */
  function show(after: ApprovalRequest) {
    const take = mayFocus()
    setTakeFocus(take)
    // A screen reader that's elsewhere on the page hears it instead.
    if (!take)
      setNews(
        `Request ${after.number}: ${outcome[after.state] ?? 'Not waiting any more'}`,
      )
    onChange(after)
  }
  const focusHeading = () => {
    if (mayFocus()) heading.current?.focus()
  }

  async function answer(
    send: () => Promise<ApprovalRequest>,
    withCode = false,
  ) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setProblem(null)
    const notSent = await hold.ready(withCode)
    if (notSent) {
      setProblem(notSent)
      if (notSent.withCode && mayFocus()) input.current?.focus()
    } else {
      try {
        show(await send())
      } catch (error) {
        explain(error)
      }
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
      focusHeading()
      return
    }
    switch (error.code) {
      case 'signed_out':
        onSignedOut(true)
        return
      case 'codes_not_set_up':
        onMe({ codesSetUp: false })
        focusHeading()
        return
      case 'locked':
        // By this device's clock it may be over already. Then only the server knows.
        if (error.until !== null && Date.parse(error.until) > Date.now()) {
          onMe({ lockedUntil: error.until })
          focusHeading()
        } else {
          setProblem({
            text: 'There were too many wrong codes, so approving is stopped for up to 15 minutes. Try again later.',
          })
        }
        return
      case 'not_waiting':
        if (error.request) show(error.request)
        else setUnsure(true)
        return
      case 'not_found':
        show({ ...request, state: 'gone' })
        return
      case 'code_used':
        setProblem({ text: usedCode, withCode: true })
        focusField(input.current, section.current)
        return
      case 'wrong_code':
        setProblem({ text: wrongCode(backup, error.triesLeft), withCode: true })
        focusField(input.current, section.current)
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

  /** Sees what became of it. Only this one, as another may be held. */
  async function look() {
    const mine = ++newestLook.current
    try {
      const now = await getRequest(request.id)
      // An older one can still be on its way, and no longer counts.
      if (mine !== newestLook.current) return
      setCheck('none')
      if (now.state !== 'waiting') {
        show(now)
        return
      }
      setUnsure(false)
      setProblem({ text: 'It’s still waiting, so you can answer it again.' })
      focusHeading()
    } catch (error) {
      if (mine !== newestLook.current) return
      if (error instanceof Refused && error.code === 'signed_out')
        onSignedOut(false)
      else if (error instanceof Refused && error.code === 'not_found') {
        setCheck('none')
        show({ ...request, state: 'gone' })
      } else setCheck('failed')
    }
  }
  useKeepTrying(check === 'failed', look)

  function submit() {
    if (sending.current) return
    const typed = code.trim()
    setCode('')
    if (!isEmptyCode(typed)) void answer(() => approve(request.id, typed), true)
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
      <output className="sr-only">{news}</output>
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
          {check === 'failed' && (
            <p className="mt-2">
              Awareness isn’t answering. It may be restarting. This page keeps
              trying.
            </p>
          )}
          <button
            type="button"
            className={`${button} mt-3`}
            aria-disabled={check === 'asking'}
            onClick={() => {
              if (check === 'asking') return
              setCheck('asking')
              void look()
            }}
          >
            {check === 'asking' ? 'One moment…' : 'Check now'}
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
              <CodeField
                id={`${ids}-code`}
                input={input}
                code={code}
                onCode={setCode}
                backup={backup}
                onBackup={setBackup}
                invalid={problem?.withCode === true}
                problemId={`${ids}-problem`}
              />
            </>
          )}
          {!me.codesSetUp && (
            <p>
              One thing first: you approve with codes from an authenticator app,
              and they aren’t set up yet.{' '}
              <a href="/?codes" className={link}>
                Set up codes
              </a>
              . You can decline without them.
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
            tabIndex={-1}
            className="font-medium text-critical not-empty:mt-2"
          >
            {problem?.text}
          </p>
          {hold.notice}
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
