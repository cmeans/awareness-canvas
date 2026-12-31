// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import {
  confirmCodes,
  type Me,
  newBackupCodes,
  NoAnswer,
  NotOffered,
  Refused,
  type Setup,
  setUpCodes,
} from './api.ts'
import { CodeField } from './CodeField.tsx'
import { CopyButton } from './CopyButton.tsx'
import { QrCode } from './QrCode.tsx'
import { button, card, link, mainButton } from './styles.ts'
import { when } from './when.ts'
import { isEmptyCode, usedCode, wrongCode } from './wrongCode.ts'

type Step =
  | { at: 'start' }
  | { at: 'scan'; setup: Setup; replacing: boolean }
  // The answer to the last step got lost, so the new app may or may not count.
  | { at: 'unsure'; replacing: boolean }
  | { at: 'backup-codes'; codes: string[]; newApp: boolean; first: boolean }

type Props = {
  me: Me
  onMe: (changes: Partial<Me>) => void
  onSignedOut: () => void
  onCheck: () => void
}

/** Setting up codes, moving to another app, and new backup codes. */
export function Codes({ me, onMe, onSignedOut, onCheck }: Props) {
  const [step, setStep] = useState<Step>({ at: 'start' })
  // One answer at a time for the whole page: a late one mustn't replace what's shown.
  const sendingRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const view = `${step.at} ${me.codesSetUp} ${me.lockedUntil !== null}`
  const before = useRef({ step: step.at, view })
  useEffect(() => {
    // What had the focus is gone, so take keyboard and screen reader to the new content.
    if (
      before.current.step !== step.at ||
      (before.current.view !== view && document.activeElement === document.body)
    )
      title.current?.focus()
    before.current = { step: step.at, view }
  }, [step.at, view])

  useEffect(() => {
    // The browser may keep the page as it is for its Back button, with the secret or the
    // backup codes on it, even after signing out.
    const leave = () => flushSync(() => setStep({ at: 'start' }))
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])

  const heading = (text: string) => (
    <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
      {text}
    </h1>
  )
  const shared = { onMe, onSignedOut, sendingRef, busy, onBusy: setBusy }
  const start = async (code?: string) => {
    const setup = await setUpCodes(code)
    setStep({ at: 'scan', setup, replacing: code !== undefined })
  }

  if (step.at === 'backup-codes') {
    return (
      <>
        <div className="print:hidden">
          {heading(step.newApp ? 'Your codes are set up' : 'New backup codes')}
        </div>
        <p className="mt-2 font-semibold print:hidden">
          Keep these backup codes now. They’re shown only this once.
        </p>
        <p className="mt-2 print:hidden">
          You’ll need one if your phone is lost or broken, for example.
          {!step.first && ' Any older backup codes no longer work.'}
        </p>
        <div className={`${card()} mt-4`}>
          <h2 className="font-semibold">
            Backup codes, for when you don’t have your authenticator app
          </h2>
          <p className="mt-1 text-sm">
            Each one works once, in place of a six-digit code from the app.
          </p>
          <ul className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-1 font-mono text-lg">
            {step.codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <div className="-ml-3">
            <CopyButton
              name="Copy backup codes"
              text={[
                `Backup codes for approving in Awareness (${window.location.host})`,
                'Each one works once, in place of a six-digit code from the authenticator app.',
                '',
                ...step.codes,
              ].join('\n')}
            />
          </div>
          <p className="mt-1 text-sm">
            For approving in Awareness ({window.location.host}), which keeps
            what AI agents remember for you. They work only together with
            signing in to the account.
          </p>
        </div>
        <p className="mt-4 print:hidden">
          Print them, or keep them with your passwords. Keep them where someone
          you trust could find them if you can’t act yourself, and where your AI
          agents can’t read them.
        </p>
        <p className="mt-2 print:hidden">
          {step.newApp
            ? 'Your codes are already set up. '
            : 'These already work. '}
          Once you’ve kept the backup codes, you can leave this page.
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
            Done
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
              backup codes with the next code the new app shows, not the one you
              just used. If that works, the new app is set up. If it doesn’t,
              try one from the old app. Keep both entries until one has worked.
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
          Is the app on this device? Then{' '}
          <a href={setup.uri} className={link}>
            open it from here
          </a>{' '}
          and go on to step 3. If nothing opens, use “Type a key instead” in
          step 2.
        </p>
        <ol className="mt-5 list-decimal space-y-6 pl-5">
          <li>
            Open {replacing ? 'the new app' : 'your authenticator app'} and add
            an account. Look for a plus sign or “Scan a QR code”.
          </li>
          <li>
            <p>Scan this picture with the app:</p>
            <div className="mt-3">
              <QrCode
                text={setup.uri}
                label="QR code for your authenticator app"
              />
            </div>
            <details className="mt-3">
              <summary className={link}>Type a key instead</summary>
              <p className="mt-2">
                Choose “time-based”, if your app asks, and type this key:
              </p>
              <p className="mt-1 font-mono text-lg wrap-anywhere">
                {setup.secret.replace(/(.{4})(?=.)/g, '$1 ')}{' '}
                <CopyButton name="Copy key" text={setup.secret} />
              </p>
            </details>
            <p className="mt-3">
              Don’t share the picture or the key. Anyone who has either can make
              your codes.
            </p>
          </li>
          <li>
            {replacing ? 'The new' : 'Your'} app now lists Awareness with a
            six-digit code, and a new one every 30 seconds. Type the one it
            shows now:
          </li>
        </ol>
        <div className={`${card()} mt-4`}>
          <CodeForm
            {...shared}
            label={replacing ? 'Code from the new app' : 'Code the app shows'}
            action="Finish"
            onSubmit={async (code) => {
              const codes = await confirmCodes(code)
              onMe({ codesSetUp: true })
              setStep({
                at: 'backup-codes',
                codes,
                newApp: true,
                first: !replacing,
              })
            }}
            onUnsure={() => setStep({ at: 'unsure', replacing })}
          />
        </div>
        <p className="mt-4">
          <button
            type="button"
            className={`${link} aria-disabled:opacity-60`}
            aria-disabled={busy}
            onClick={() => {
              if (!sendingRef.current) setStep({ at: 'start' })
            }}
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
          When something needs your approval, you’ll type a six-digit code from
          an authenticator app. Your AI agents don’t have that app, so they
          can’t approve things for you.
        </p>
        <h2 className="mt-5 font-semibold">What you need</h2>
        <p className="mt-1">Any authenticator app will do, like:</p>
        {/* Each one checked on its maker's own site, 2026-12-30 */}
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <b>Android and iPhone:</b> Google Authenticator, Microsoft
            Authenticator or 2FAS Auth
          </li>
          <li>
            <b>iPhone, iPad and Mac:</b> Passwords, Apple’s own app
          </li>
          <li>
            <b>Phones and computers:</b> Ente Auth
          </li>
          <li>
            <b>Password managers that can make codes:</b> 1Password, Bitwarden
            (with a paid plan) or KeePassXC
          </li>
        </ul>
        <p className="mt-2">
          On the next screen, you’ll add Awareness to the app.
        </p>
        <h2 className="mt-5 font-semibold">The safest place</h2>
        <p className="mt-1">
          An app on your phone. If the codes are on the same computer as your AI
          agents, an agent might be able to get at them.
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
      <p className="mt-2">
        You approve with codes from your authenticator app.
      </p>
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
                  first: false,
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
  onUnsure?: () => void
}

function CodeForm({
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

  async function submit() {
    if (sendingRef.current) return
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
    setProblem(null)
    try {
      await onSubmit(typed)
    } catch (error) {
      explain(error)
    }
    sendingRef.current = false
    onBusy(false)
    setMine(false)
  }

  function explain(error: unknown) {
    if (error instanceof NotOffered) {
      setProblem({
        text: 'This server can’t work with codes right now. Ask whoever runs it.',
      })
      return
    }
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
      case 'code_needed':
        // Set up meanwhile, in another tab or on another device
        onMe({ codesSetUp: true })
        if (needsCode) {
          setProblem({ text: 'Type a code first.', withCode: true })
          input.current?.focus()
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
        input.current?.focus()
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
        {mine ? 'One moment…' : action}
      </button>
    </form>
  )
}
