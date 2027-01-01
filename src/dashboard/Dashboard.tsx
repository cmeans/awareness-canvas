// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useMemo, useRef, useState } from 'react'
import type { Me } from '../api.ts'
import { Quote } from '../Quote.tsx'
import { link } from '../styles.ts'
import type { View } from '../table.ts'
import { Canvas, type Panel } from '../windows/Canvas.tsx'
import { panels } from './panels.ts'
import { useLayout } from './useLayout.ts'

/** What's going on in Awareness, in windows the person arranges */
export function Dashboard({
  me,
  onSignedOut,
}: {
  me: Me
  /** Must stay the same function */
  onSignedOut: () => void
}) {
  const { state, saved, fresh, change, choose, save } = useLayout(onSignedOut)
  // Kept here, so that a search is still there after minimizing.
  const [views, setViews] = useState<Partial<Record<string, View>>>({})
  const all = useMemo(
    () =>
      panels.map(({ id, title, wide, every, Body, view }): Panel => ({
        id,
        title,
        wide,
        every,
        // oxlint-disable-next-line react/no-unstable-nested-components -- it returns what to show, and isn't a component
        body: (seconds) => (
          <Body
            every={seconds}
            view={views[id] ?? view}
            onView={(next) => setViews((now) => ({ ...now, [id]: next }))}
            onSignedOut={onSignedOut}
          />
        ),
      })),
    [views, onSignedOut],
  )
  const title = useRef<HTMLHeadingElement>(null)
  const answer = (theirs: boolean) => {
    // The question goes away, and the focus must not go with it.
    title.current?.focus()
    choose(theirs)
  }
  return (
    <div className="canvas-page flex flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line bg-surface px-4 py-2">
        <h1 ref={title} tabIndex={-1} className="mr-auto text-xl font-semibold">
          Dashboard
        </h1>
        <nav aria-label="Pages" className="flex gap-4 text-sm">
          <a href="/" className={link}>
            Approvals
          </a>
          {me.agents && (
            <a href="/?agents" className={link}>
              Agents
            </a>
          )}
        </nav>
        <p className="text-sm text-quiet">
          Signed in as <Quote text={me.name} />
        </p>
        <form
          method="post"
          action="/site/signout"
          onSubmit={(event) => {
            // The last places first: after signing out, nothing can be saved.
            event.preventDefault()
            const form = event.currentTarget
            const soon = new Promise((resolve) => setTimeout(resolve, 2000))
            void Promise.race([save?.(), soon]).then(() => form.submit())
          }}
        >
          <button
            type="submit"
            className={`${link} min-h-9 text-sm`}
            title="Signs you out of this site only"
          >
            Sign out
          </button>
        </form>
      </header>
      {state === 'unread' && (
        <Note>
          Your own arrangement couldn’t be loaded. This page keeps trying, and
          saves no changes until then.
        </Note>
      )}
      {state === 'unsaved' && (
        <Note>
          Where your windows are couldn’t be saved. This page keeps trying.
        </Note>
      )}
      {state === 'elsewhere' && (
        <Note>
          Your arrangement was also changed somewhere else, such as on another
          device. Which one do you want?{' '}
          <button type="button" className={link} onClick={() => answer(true)}>
            The one from there
          </button>{' '}
          <button type="button" className={link} onClick={() => answer(false)}>
            This one
          </button>
        </Note>
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {state === 'loading' ? (
          <output className="block p-4">Loading…</output>
        ) : (
          <Canvas key={fresh} panels={all} saved={saved} onLayout={change} />
        )}
      </main>
    </div>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="border-b border-line bg-page px-4 py-2 text-sm wrap-anywhere"
    >
      {children}
    </p>
  )
}
