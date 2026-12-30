// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import {
  type ApprovalRequest,
  getMe,
  getRequest,
  getRequests,
  linkedId,
  type Me,
  Refused,
} from './api.ts'
import markDark from './assets/mark-dark.svg'
import markLight from './assets/mark-light.svg'
import { Earlier } from './Earlier.tsx'
import { Quote } from './Quote.tsx'
import { RequestCard } from './RequestCard.tsx'
import { button, card, mainButton } from './styles.ts'
import { when } from './when.ts'

type Page =
  | { at: 'loading' | 'signed-out' | 'signed-out-later' | 'failed' }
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
  const id = linkedId(window.location.search)
  try {
    const [me, waiting, linked] = await Promise.all([
      getMe(),
      getRequests('waiting', atMost),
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

export function App() {
  const [page, setPage] = useState<Page>({ at: 'loading' })
  const newest = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++newest.current
    const next = await load()
    if (mine === newest.current) setPage(next)
  }, [])

  useEffect(() => void reload(), [reload])

  const waiting =
    page.at === 'ready' ? page.requests.filter(isWaiting).length : 0
  useEffect(() => {
    // Coming back to a page with nothing to do: see if there is now. With something waiting,
    // the person may be back from their authenticator app, so nothing may move.
    const back = () => {
      if (
        document.visibilityState === 'visible' &&
        page.at === 'ready' &&
        waiting === 0
      )
        void reload()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [page.at, waiting, reload])

  const lockedUntil = page.at === 'ready' ? page.me.lockedUntil : null
  const changeMe = useCallback((changes: Partial<Me>) => {
    setPage((now) =>
      now.at === 'ready' ? { ...now, me: { ...now.me, ...changes } } : now,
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
      <Frame>
        <output className="block">Loading…</output>
      </Frame>
    )
  }

  if (page.at === 'failed') {
    return (
      <Frame>
        <div className={card()}>
          <h1 className="text-2xl font-semibold">Can’t reach Awareness</h1>
          <p className="mt-2">Check your connection, then try again.</p>
          <button
            type="button"
            className={`${mainButton()} mt-4`}
            onClick={() => {
              setPage({ at: 'loading' })
              void reload()
            }}
          >
            Try again
          </button>
        </div>
      </Frame>
    )
  }

  if (page.at !== 'ready') {
    const id = linkedId(window.location.search)
    const back = encodeURIComponent(id ? `/?request=${id}` : '/')
    return (
      <Frame>
        <div className={card()}>
          <h1
            tabIndex={-1}
            // The form that had the focus is gone.
            ref={page.at === 'signed-out-later' ? takeFocus : undefined}
            className="text-2xl font-semibold"
          >
            {page.at === 'signed-out' ? 'Sign in' : 'You’ve been signed out'}
          </h1>
          <p className="mt-2">
            {page.at === 'signed-out'
              ? 'This is where you approve things your AI agents can’t do without you.'
              : 'Your last answer didn’t go through. Sign in again to give it.'}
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
  const signedOut = () => setPage({ at: 'signed-out-later' })
  return (
    <Frame>
      <h1 className="text-2xl font-semibold">
        {waiting === 0
          ? 'Nothing needs your approval'
          : waiting === 1
            ? '1 thing needs your approval'
            : `${waiting}${hasMore ? ' or more' : ''} things need your approval`}
      </h1>
      {missing && (
        <p className="mt-2">
          The request in your link isn’t here. It may belong to another account.
        </p>
      )}
      {lockedUntil !== null && (
        <p role="alert" className={`${card(true)} mt-4`}>
          There were five wrong codes in a row, so approving is stopped until{' '}
          {when(lockedUntil)}. If that wasn’t you, someone may be able to use
          your account: tell whoever runs this server.
        </p>
      )}
      <div className="mt-5 grid gap-5">
        {requests.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            me={me}
            onChange={(after) =>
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
            }
            onMe={changeMe}
            onSignedOut={signedOut}
            onCheck={() => window.location.assign(`/?request=${request.id}`)}
          />
        ))}
      </div>
      <Earlier onSignedOut={signedOut} />
      <footer className="mt-10 border-t border-line pt-5 text-sm text-quiet">
        <p>
          Signed in as <Quote text={me.name} />.
        </p>
        <form method="post" action="/site/signout" className="mt-3">
          <button type="submit" className={button}>
            Sign out
          </button>
        </form>
        <p className="mt-3">
          This signs you out of this site only. On a shared computer, also sign
          out of the account you signed in with, or the next person may get
          straight back in.
        </p>
      </footer>
    </Frame>
  )
}

const takeFocus = (element: HTMLElement | null) => element?.focus()

const isWaiting = (request: ApprovalRequest) => request.state === 'waiting'

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <header className="mb-8">
        <a href="/" className="inline-flex items-center gap-3">
          <picture>
            <source srcSet={markDark} media="(prefers-color-scheme: dark)" />
            <img src={markLight} alt="" className="w-16" />
          </picture>
          <span className="text-xl font-medium">Awareness</span>
        </a>
      </header>
      <main>{children}</main>
    </div>
  )
}
