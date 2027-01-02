// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Agents } from './Agents.tsx'
import {
  type ApprovalRequest,
  asksForAgents,
  asksForCodes,
  asksForDashboard,
  getMe,
  getRequest,
  getRequests,
  linkedId,
  type Me,
  Refused,
} from './api.ts'
import markDark from './assets/mark-dark.svg'
import markLight from './assets/mark-light.svg'
import { Codes } from './Codes.tsx'
import { Dashboard } from './dashboard/Dashboard.tsx'
import { Earlier } from './Earlier.tsx'
import { Quote } from './Quote.tsx'
import { RequestCard } from './RequestCard.tsx'
import { card, link, mainButton } from './styles.ts'
import { useKeepTrying } from './waiting.ts'
import { when } from './when.ts'
import { maybeNotYou } from './wrongCode.ts'

type Page =
  | { at: 'loading' | 'signed-out' | 'failed' }
  // While the page was open. An answer or a change may have been refused because of it.
  | { at: 'signed-out-later'; lost: 'answer' | 'change' | null }
  | {
      at: 'ready'
      me: Me
      requests: ApprovalRequest[]
      hasMore: boolean
      /** The link asked for a request this person doesn't have */
      missing: boolean
    }

// The server allows 20 waiting at a time.
const atMost = 50

async function load(): Promise<Page> {
  const { search } = window.location
  const id = linkedId(search)
  try {
    const [me, waiting, linked] = await Promise.all([
      getMe(),
      // Only the page for approvals needs them here. The dashboard gets them by itself.
      asksForCodes(search) || asksForAgents(search) || asksForDashboard(search)
        ? { requests: [], hasMore: false }
        : getRequests('waiting', atMost),
      id ? getRequest(id).catch(unlessMissing) : null,
    ])
    // The one the link asks for comes first, even if it's been answered.
    const others = waiting.requests.filter(
      (request) => request.id !== linked?.id,
    )
    return {
      at: 'ready',
      me,
      requests: linked ? [linked, ...others] : others,
      hasMore: waiting.hasMore,
      missing: id !== null && !linked,
    }
  } catch (error) {
    return {
      at:
        error instanceof Refused && error.code === 'signed_out'
          ? 'signed-out'
          : 'failed',
    }
  }
}

function unlessMissing(error: unknown) {
  if (error instanceof Refused && error.code === 'not_found') return null
  throw error
}

/** Also what the tab is called */
const siteName = () => {
  const { search } = window.location
  if (asksForCodes(search)) return 'Awareness - Approval Codes'
  if (asksForAgents(search)) return 'Awareness - Agent Registration and Keys'
  if (asksForDashboard(search)) return 'Awareness - Dashboard'
  return 'Awareness - Approvals'
}

export function App() {
  const codes = asksForCodes(window.location.search)
  const agents = !codes && asksForAgents(window.location.search)
  const dashboard =
    !codes && !agents && asksForDashboard(window.location.search)
  const [page, setPage] = useState<Page>({ at: 'loading' })
  const [retrying, setRetrying] = useState(false)
  const [, setSeen] = useState(0)
  const newest = useRef(0)
  const title = useRef<HTMLHeadingElement>(null)
  const checking = useRef(false)

  useEffect(() => {
    document.title = siteName()
  }, [])

  const reload = useCallback(async () => {
    const mine = ++newest.current
    const next = await load()
    if (mine === newest.current) setPage((now) => refreshed(now, next))
  }, [])

  useEffect(() => void reload(), [reload])
  useKeepTrying(page.at === 'failed', reload)
  /** Starts over at this address. The server may be away, so the page itself stays. */
  const check = (address: string) => {
    window.history.replaceState(null, '', address)
    checking.current = true
    setPage({ at: 'loading' })
    void reload()
  }

  const before = useRef(page.at)
  useEffect(() => {
    // What had the focus is gone, so take keyboard and screen reader to the new page.
    if (
      before.current !== page.at &&
      (before.current !== 'loading' || checking.current)
    )
      // The pages for codes and agents have a heading of their own.
      (title.current ?? document.querySelector('h1'))?.focus()
    before.current = page.at
  }, [page.at])

  const waiting =
    page.at === 'ready' ? page.requests.filter(isWaiting).length : 0
  // On the page, and too late to answer
  const missed =
    page.at === 'ready' &&
    page.requests.some(({ state }) => state === 'expired' || state === 'gone')
  useEffect(() => {
    // Coming back to a page with nothing to do: see if there is now. With something waiting,
    // the person may be back from their authenticator app, so nothing may move.
    const back = () => {
      if (document.visibilityState !== 'visible') return
      // "Today" may have become "yesterday".
      setSeen((times) => times + 1)
      // On the codes page the person may be back from their app too.
      if (
        page.at === 'ready' &&
        waiting === 0 &&
        !codes &&
        !agents &&
        !dashboard
      )
        void reload()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [page.at, waiting, codes, agents, dashboard, reload])

  const lockedUntil = page.at === 'ready' ? page.me.lockedUntil : null
  const signedOut = useCallback(
    (lost: 'answer' | 'change' | null) =>
      setPage({ at: 'signed-out-later', lost }),
    [],
  )
  const signedOutHere = useCallback(() => signedOut(null), [signedOut])
  const changeMe = useCallback((changes: Partial<Me>) => {
    setPage((now) =>
      now.at === 'ready' ? { ...now, me: { ...now.me, ...changes } } : now,
    )
  }, [])
  const changeRequest = useCallback((after: ApprovalRequest) => {
    setPage((now) =>
      now.at === 'ready'
        ? {
            ...now,
            requests: now.requests.map((one) =>
              one.id === after.id ? after : one,
            ),
          }
        : now,
    )
  }, [])
  useEffect(() => {
    if (lockedUntil === null) return
    const timer = setTimeout(
      () => changeMe({ lockedUntil: null }),
      Math.max(0, Date.parse(lockedUntil) - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [lockedUntil, changeMe])

  if (page.at === 'loading') {
    return (
      <Frame wide={agents}>
        <output className="block">Loading…</output>
      </Frame>
    )
  }

  if (page.at === 'failed') {
    return (
      <Frame>
        <div className={card()}>
          <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
            Awareness can’t answer right now
          </h1>
          <p className="mt-2">
            It may be restarting. This page keeps trying, and goes on by itself
            when Awareness is back. If that takes more than a few minutes, check
            your connection.
          </p>
          <button
            type="button"
            className={`${mainButton()} mt-4`}
            aria-disabled={retrying}
            onClick={async () => {
              if (retrying) return
              setRetrying(true)
              await reload()
              setRetrying(false)
            }}
          >
            {retrying ? 'One moment…' : 'Try again'}
          </button>
        </div>
      </Frame>
    )
  }

  if (page.at !== 'ready') {
    const id = linkedId(window.location.search)
    const back = encodeURIComponent(
      codes
        ? '/?codes'
        : agents
          ? '/?agents'
          : dashboard
            ? '/?dashboard'
            : id
              ? `/?request=${id}`
              : '/',
    )
    return (
      <Frame>
        <div className={card()}>
          <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
            {page.at === 'signed-out' ? 'Welcome' : 'You’ve been signed out'}
          </h1>
          <p className="mt-2">
            {page.at === 'signed-out'
              ? `${agents ? 'Here you add your agents, and make the keys they connect with.' : codes ? 'Here you set up the codes you approve things with.' : dashboard ? 'Here you see what your agents are doing, and what needs you.' : 'Some things your AI agents can’t do without a yes from you.'} Sign in to go on.`
              : page.at === 'signed-out-later' && page.lost === 'answer'
                ? 'Your last answer didn’t go through. Sign in again to give it.'
                : page.at === 'signed-out-later' && page.lost === 'change'
                  ? 'Your last change wasn’t made. Sign in again to make it.'
                  : 'Sign in again to go on.'}
          </p>
          <a
            className={`${mainButton()} mt-4 inline-block`}
            href={`/site/signin?return=${back}`}
          >
            Sign in
          </a>
        </div>
      </Frame>
    )
  }

  const { me, requests, hasMore, missing } = page
  if (codes) {
    return (
      <Frame me={me}>
        <Codes
          me={me}
          onMe={changeMe}
          onSignedOut={() => signedOut('change')}
          onCheck={() => check('/?codes')}
        />
      </Frame>
    )
  }
  if (agents) {
    return (
      <Frame me={me} wide>
        <Agents
          me={me}
          onMe={changeMe}
          onSignedOut={(changing) => signedOut(changing ? 'change' : null)}
        />
      </Frame>
    )
  }
  if (dashboard) {
    return me.dashboard ? (
      <Dashboard me={me} onSignedOut={signedOutHere} />
    ) : (
      <Frame me={me}>
        <div className={card()}>
          <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
            There’s no dashboard here yet
          </h1>
          <p className="mt-2">
            This Awareness is from before the dashboard. It comes with an
            update.
          </p>
          <a href="/" className={`${link} mt-4 inline-block`}>
            See what needs your approval
          </a>
        </div>
      </Frame>
    )
  }
  return (
    <Frame me={me}>
      <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold">
        {waiting === 0
          ? hasMore
            ? 'More things need your approval'
            : 'Nothing needs your approval'
          : waiting === 1 && !hasMore
            ? '1 thing needs your approval'
            : `${waiting}${hasMore ? ' or more' : ''} things need your approval`}
      </h1>
      {waiting > 0 && (
        <p className="mt-2">
          Your AI agents can’t do {waiting === 1 && !hasMore ? 'this' : 'these'}{' '}
          without you. It’s up to you.
        </p>
      )}
      {waiting === 0 && hasMore && (
        <p className="mt-4">
          <button
            type="button"
            className={mainButton()}
            onClick={() => check('/')}
          >
            Show them
          </button>
        </p>
      )}
      {waiting === 0 && !hasMore && !missing && !missed && (
        <p className="mt-2">
          You’re all caught up. When an agent needs a yes from you, you’ll find
          it here.
        </p>
      )}
      {missing && (
        <p className="mt-2">
          The request in your link isn’t here. It may belong to another account.
        </p>
      )}
      {lockedUntil !== null && (
        <p role="alert" className={`${card(true)} mt-4`}>
          There were five wrong codes in a row, so approving is stopped until{' '}
          {when(lockedUntil)}. {maybeNotYou}
        </p>
      )}
      <div className="mt-5 grid gap-5">
        {requests.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            me={me}
            onChange={changeRequest}
            onMe={changeMe}
            onSignedOut={(answering) => signedOut(answering ? 'answer' : null)}
          />
        ))}
      </div>
      <Earlier onSignedOut={() => signedOut(null)} />
      <footer className="mt-10 border-t border-line pt-6 text-sm text-quiet">
        <h2 className="text-base font-semibold text-text">Staying safe</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Did a message bring you here? Its request number should match the
            one on this page.
          </li>
          <li>
            Before you type a code, check that the address in your browser is
            the one you know.
          </li>
          <li>
            You never need a link: you can always open this page yourself.
          </li>
        </ul>
        <p className="mt-6">
          <a href="/?codes" className={link}>
            Codes and backup codes
          </a>
        </p>
        {me.dashboard && (
          <p className="mt-3">
            <a href="/?dashboard" className={link}>
              Dashboard
            </a>
          </p>
        )}
        {me.agents && (
          <p className="mt-3">
            <a href="/?agents" className={link}>
              Agent registration and keys
            </a>
          </p>
        )}
      </footer>
    </Frame>
  )
}

/** The page after loading again, keeping what the person may still be reading. */
function refreshed(now: Page, next: Page): Page {
  if (now.at !== 'ready') return next
  if (next.at === 'failed') return now
  if (next.at !== 'ready') return next
  const ids = new Set(next.requests.map((request) => request.id))
  const answered = now.requests.filter(
    (request) => !isWaiting(request) && !ids.has(request.id),
  )
  return { ...next, requests: [...next.requests, ...answered] }
}

const isWaiting = (request: ApprovalRequest) => request.state === 'waiting'

/** What every page has around it. Signed in, it says as whom: some people have two accounts. */
function Frame({
  me,
  wide = false,
  children,
}: {
  me?: Me
  /** For a table */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={`mx-auto px-4 py-6 ${wide ? 'max-w-6xl' : 'max-w-2xl'}`}>
      <header className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 print:hidden">
        <a href="/" className="inline-flex items-center gap-3">
          <picture>
            <source srcSet={markDark} media="(prefers-color-scheme: dark)" />
            <img src={markLight} alt="" className="w-16 shrink-0" />
          </picture>
          <span className="text-xl font-medium">{siteName()}</span>
        </a>
        {me && (
          <div className="flex min-w-0 grow items-center justify-between gap-4 text-sm text-quiet sm:grow-0">
            <p className="min-w-0">
              Signed in as <Quote text={me.name} />
            </p>
            <form method="post" action="/site/signout" className="shrink-0">
              <button
                type="submit"
                className={`${link} min-h-11`}
                aria-describedby="this-site-only"
              >
                Sign out
              </button>
            </form>
          </div>
        )}
      </header>
      <main>{children}</main>
      {me && (
        <footer className="mt-6 text-sm text-quiet print:hidden">
          <p id="this-site-only">
            “Sign out” is for this site only. On a shared computer, also sign
            out of the account you signed in with.
          </p>
        </footer>
      )}
    </div>
  )
}
