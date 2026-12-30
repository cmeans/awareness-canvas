// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import {
  confirmCodes,
  type Me,
  newBackupCodes,
  NoAnswer,
  Refused,
  type Setup,
  setUpCodes,
} from './api.ts'
import { CodeField } from './CodeField.tsx'
import { QrCode } from './QrCode.tsx'
import { button, card, link, mainButton } from './styles.ts'
import { when } from './when.ts'
import { wrongCode } from './wrongCode.ts'

type Step =
  | { at: 'start' }
  | { at: 'scan'; setup: Setup; replacing: boolean }
  // The answer to the last step got lost, so the new app may or may not count.
  | { at: 'unsure'; replacing: boolean }
  | { at: 'backup-codes'; codes: string[]; newApp: boolean }

type Props = {
  me: Me
  onMe: (changes: Partial<Me>) => void
  onSignedOut: () => void
  onCheck: () => void
}

/** Setting up codes, moving to another app, and new backup codes. */
export function Codes({ me, onMe, onSignedOut, onCheck }: Props) {
  const [step, setStep] = useState<Step>({ at: 'start' })
  const title = useRef<HTMLHeadingElement>(null)
  const before = useRef(step.at)
  useEffect(() => {
    if (before.current !== step.at) title.current?.focus()
    before.current = step.at
  }, [step.at])

  const heading = (text: string) => (
    <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
      {text}
    </h1>
  )
  const shared = { onMe, onSignedOut }
  const start = async (code?: string) => {
    const setup = await setUpCodes(code)
    setStep({ at: 'scan', setup, replacing: code !== undefined })
  }

  if (step.at === 'backup-codes') {
    return (
      <>
        {heading(step.newApp ? 'Your codes are set up' : 'New backup codes')}
        <p className="mt-2 font-semibold">
          Keep these backup codes now. They’re shown only this once.
        </p>
        <p className="mt-2 print:hidden">
          Each one works once, in place of a code from your app: when your phone
          is lost or broken, for example. Any older backup codes no longer work.
        </p>
        <div className={`${card()} mt-4`}>
          <h2 className="font-semibold">Awareness backup codes</h2>
          <ul className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-1 font-mono text-lg">
            {step.codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            Awareness keeps what AI agents remember for you. These codes approve
            things there that can’t be undone, at {window.location.origin}. They
            work only together with signing in to the account.
          </p>
        </div>
        <p className="mt-4 print:hidden">
          Print them, or keep them with your passwords. Keep them where someone
          you trust could find them if you can’t act yourself, and where your AI
          agents can’t read them.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 print:hidden">
          <button
            type="button"
            className={button}
            onClick={() => window.print()}
          >
            Print
          </button>
          <a href="/" className={`${mainButton()} inline-block`}>
            I’ve kept them
          </a>
        </div>
      </>
    )
  }

  if (step.at === 'unsure') {
    return (
      <>
        {heading('No clear answer came back')}
        {step.replacing ? (
          <>
            <p className="mt-2">
              Your new app may or may not be set up. To find out, make new
              backup codes with a code from the new app. If that works, the new
              app is set up. If it doesn’t, your old app still works, and you
              can start again.
            </p>
            <button
              type="button"
              className={`${mainButton()} mt-4`}
              onClick={() => setStep({ at: 'start' })}
            >
              Go on
            </button>
          </>
        ) : (
          <>
            <p className="mt-2">
              Your codes may or may not be set up. Keep the entry in your app
              until you’ve checked. If they are set up, make new backup codes
              next: the first ones didn’t reach you.
            </p>
            <button
              type="button"
              className={`${mainButton()} mt-4`}
              onClick={onCheck}
            >
              Check now
            </button>
          </>
        )}
      </>
    )
  }

  if (step.at === 'scan') {
    const { setup, replacing } = step
    return (
      <>
        {heading('Add Awareness to your app')}
        <p className="mt-2">
          Scan this with your authenticator app. If the app is on this device,
          open it with the link instead.
        </p>
        <div className="mt-4">
          <QrCode text={setup.uri} label="QR code for your authenticator app" />
        </div>
        <p className="mt-3">
          <a href={setup.uri} className={link}>
            Open in an app on this device
          </a>
        </p>
        <details className="mt-3">
          <summary className={link}>Type a key instead</summary>
          <p className="mt-2">
            Choose “time-based”, if your app asks, and type this key:
          </p>
          <p className="mt-1 font-mono text-lg wrap-anywhere">
            {setup.secret.replace(/(.{4})(?=.)/g, '$1 ')}
          </p>
        </details>
        <p className="mt-3">
          Don’t share the picture or the key. Anyone who has either can make
          your codes.
        </p>
        <div className={`${card()} mt-5`}>
          <CodeForm
            {...shared}
            label={replacing ? 'Code from the new app' : 'Code the app shows'}
            action="Finish"
            onSubmit={async (code) => {
              const codes = await confirmCodes(code)
              onMe({ codesSetUp: true })
              setStep({ at: 'backup-codes', codes, newApp: true })
            }}
            onUnsure={() => setStep({ at: 'unsure', replacing })}
          />
        </div>
        <p className="mt-4">
          <button
            type="button"
            className={link}
            onClick={() => setStep({ at: 'start' })}
          >
            {replacing ? 'Stop, and keep the old app' : 'Not now'}
          </button>
        </p>
      </>
    )
  }

  if (!me.codesSetUp) {
    return (
      <>
        {heading('Set up codes')}
        <p className="mt-2">
          A code shows that it’s you approving, and not an AI agent. You need an
          authenticator app, or a password app that makes six-digit codes.
        </p>
        <p className="mt-2">
          An app on your phone is best. An agent that can read the app, or an
          unlocked password file on your computer, could make codes too.
        </p>
        <div className="mt-5">
          <CodeForm
            {...shared}
            action="Start"
            needsCode={false}
            onSubmit={() => start()}
            unsure="That didn’t work, and nothing has changed. Try again."
          />
        </div>
        <Back />
      </>
    )
  }

  return (
    <>
      {heading('Your codes')}
      <p className="mt-2">Codes from an authenticator app are set up.</p>
      {me.lockedUntil !== null && (
        <p role="alert" className={`${card(true)} mt-4`}>
          There were five wrong codes in a row, so codes don’t work until{' '}
          {when(me.lockedUntil)}.
        </p>
      )}
      {me.lockedUntil === null && (
        <>
          <section className={`${card()} mt-5`}>
            <h2 className="text-xl font-semibold">Make new backup codes</h2>
            <p className="mt-1 mb-4">
              You get ten. The ones you have now stop working.
            </p>
            <CodeForm
              {...shared}
              action="Make new ones"
              backupWorks
              onSubmit={async (code) =>
                setStep({
                  at: 'backup-codes',
                  codes: await newBackupCodes(code),
                  newApp: false,
                })
              }
              unsure="No clear answer came back. Your old backup codes may have stopped working, so make new ones again with a new code."
            />
          </section>
          <section className={`${card()} mt-5`}>
            <h2 className="text-xl font-semibold">Use another app or phone</h2>
            <p className="mt-1 mb-4">
              Your old app keeps working until the new one is set up. You then
              get new backup codes too.
            </p>
            <CodeForm
              {...shared}
              action="Start"
              label="Code from your old app"
              backupWorks
              onSubmit={start}
              unsure="No clear answer came back. Your old app still works. Try again with a new code."
            />
          </section>
        </>
      )}
      <p className="mt-5">
        Lost your app and your backup codes? Only whoever runs this server can
        help: they can reset your codes once they know it’s you.
      </p>
      <Back />
    </>
  )
}

function Back() {
  return (
    <p className="mt-5">
      <a href="/" className={link}>
        Back to your approvals
      </a>
    </p>
  )
}

type FormProps = {
  onMe: (changes: Partial<Me>) => void
  onSignedOut: () => void
  action: string
  label?: string
  backupWorks?: boolean
  needsCode?: boolean
  onSubmit: (code: string) => Promise<void>
  /** What to say when it's not known whether it happened, or what to do then */
  unsure?: string
  onUnsure?: () => void
}

function CodeForm({
  onMe,
  onSignedOut,
  action,
  label,
  backupWorks = false,
  needsCode = true,
  onSubmit,
  unsure,
  onUnsure,
}: FormProps) {
  const id = useId()
  const [code, setCode] = useState('')
  const [backup, setBackup] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [problem, setProblem] = useState<{
    text: ReactNode
    withCode?: boolean
  } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function submit() {
    if (sending.current) return
    const typed = code.trim()
    setCode('')
    if (needsCode && !typed) {
      setProblem({ text: 'Type a code first.', withCode: true })
      input.current?.focus()
      return
    }
    sending.current = true
    setBusy(true)
    setProblem(null)
    try {
      await onSubmit(typed)
    } catch (error) {
      explain(error)
    }
    sending.current = false
    setBusy(false)
  }

  function explain(error: unknown) {
    if (!(error instanceof Refused) || error.code === 'unavailable') {
      if (!(error instanceof Refused || error instanceof NoAnswer))
        console.error(error)
      if (onUnsure) onUnsure()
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
      case 'codes_not_set_up':
        setProblem({
          text: 'This can’t go on: your codes aren’t set up, or the setup took too long. Load this page again.',
        })
        return
      case 'locked':
        if (error.until !== null && Date.parse(error.until) > Date.now())
          onMe({ lockedUntil: error.until })
        setProblem({
          text: 'There were too many wrong codes, so codes don’t work for up to 15 minutes. Try again later.',
        })
        return
      case 'wrong_code':
        setProblem({ text: wrongCode(backup, error.triesLeft), withCode: true })
        input.current?.focus()
        return
      default:
        setProblem({ text: error.message })
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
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
        />
      )}
      <p
        id={`${id}-problem`}
        role="alert"
        className="font-medium text-critical not-empty:mt-2"
      >
        {problem?.text}
      </p>
      <button
        type="submit"
        className={`${mainButton()} ${needsCode ? 'mt-4' : 'not-first:mt-2'}`}
        aria-disabled={busy}
      >
        {busy ? 'One moment…' : action}
      </button>
    </form>
  )
}
