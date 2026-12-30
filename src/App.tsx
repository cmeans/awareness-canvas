// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import markDark from './assets/mark-dark.svg'
import markLight from './assets/mark-light.svg'

export function App() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <header className="mb-8 flex items-center gap-3">
        <picture>
          <source srcSet={markDark} media="(prefers-color-scheme: dark)" />
          <img src={markLight} alt="" className="w-16" />
        </picture>
        <span className="text-xl font-medium">Awareness</span>
      </header>
      <main className="rounded-lg border border-line bg-surface p-6">
        <h1 className="text-2xl font-semibold">Approvals</h1>
        <p className="mt-2 text-quiet">This page isn’t ready yet.</p>
      </main>
    </div>
  )
}
