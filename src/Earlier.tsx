// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useEffect, useRef, useState } from 'react'
import { type ApprovalRequest, getRequests, Refused } from './api.ts'
import { outcome } from './outcome.ts'
import { button } from './styles.ts'
import { when } from './when.ts'
import { Who } from './Who.tsx'

const pageSize = 10

/** Requests that were answered, canceled or expired, fetched when someone looks. */
export function Earlier({ onSignedOut }: { onSignedOut: () => void }) {
  const [requests, setRequests] = useState<ApprovalRequest[]>([])
  const [status, setStatus] = useState<
    'closed' | 'loading' | 'failed' | 'more' | 'all'
  >('closed')

  const newest = useRef(0)
  const list = useRef<HTMLUListElement>(null)
  // Where the last "Show more" started, for the focus
  const [from, setFrom] = useState(0)
  useEffect(() => {
    if (from > 0) list.current?.querySelectorAll('li')[from]?.focus()
  }, [from])

  async function load(before: ApprovalRequest[]) {
    if (status === 'loading' && before.length > 0) return
    const mine = ++newest.current
    setStatus('loading')
    try {
      const next = await getRequests('answered', pageSize, before.length)
      if (mine !== newest.current) return
      // One answered since the last page moves the rest along, so it could come twice.
      const known = new Set(before.map((request) => request.id))
      setRequests([
        ...before,
        ...next.requests.filter((request) => !known.has(request.id)),
      ])
      setStatus(next.hasMore ? 'more' : 'all')
      setFrom(before.length)
    } catch (error) {
      if (mine !== newest.current) return
      if (error instanceof Refused && error.code === 'signed_out') onSignedOut()
      else setStatus('failed')
    }
  }

  return (
    <details
      className="mt-8"
      onToggle={(event) => {
        // Fresh every time it's opened
        if (event.currentTarget.open) {
          setRequests([])
          void load([])
        }
      }}
    >
      <summary className="cursor-pointer py-2 font-medium">
        Earlier requests
      </summary>
      <ul ref={list} className="divide-y divide-line">
        {requests.map((request) => (
          <li key={request.id} tabIndex={-1} className="py-3">
            <p className="wrap-anywhere">
              {request.number}. {request.title}
            </p>
            <p className="text-sm text-quiet">
              {outcome[request.state] ?? 'Not waiting any more'}
              {request.decided && (
                <>
                  . <Who party={request.decidedBy} />, {when(request.decided)}
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
      <output className="block">
        {status === 'loading' && 'Loading…'}
        {status === 'all' && requests.length === 0 && 'None yet.'}
        {status === 'failed' && 'These couldn’t be loaded.'}
      </output>
      {(status === 'more' ||
        status === 'failed' ||
        (status === 'loading' && requests.length > 0)) && (
        <button
          type="button"
          className={`${button} mt-2`}
          aria-disabled={status === 'loading'}
          onClick={() => void load(requests)}
        >
          {status === 'failed' ? 'Try again' : 'Show more'}
        </button>
      )}
    </details>
  )
}
