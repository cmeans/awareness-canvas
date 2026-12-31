// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useEffect, useState } from 'react'

/** The usual copy icon. `name` is what a screen reader calls it. */
export function CopyButton({ name, text }: { name: string; text: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)

  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult(null), 3000)
    return () => clearTimeout(timer)
  }, [result])

  return (
    <span className="inline-flex items-center gap-1 font-sans text-sm print:hidden">
      <button
        type="button"
        aria-label={name}
        title={name}
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-accent hover:bg-page"
        onClick={async () => {
          setResult(null)
          try {
            await navigator.clipboard.writeText(text)
            setResult('copied')
          } catch {
            // The browser refused, or has no clipboard for pages.
            setResult('failed')
          }
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current stroke-2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      </button>
      <output>
        {result === 'copied' && 'Copied'}
        {result === 'failed' && 'Couldn’t copy. Select the text instead.'}
      </output>
    </span>
  )
}
