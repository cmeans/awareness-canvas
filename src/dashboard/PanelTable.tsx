// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { type ReactNode, useEffect, useState } from 'react'
import type { Part } from '../api.ts'
import { DataTable } from '../DataTable.tsx'
import { link } from '../styles.ts'
import type { Column, View } from '../table.ts'
import { when } from '../when.ts'
import { usePanelRows } from './usePanelRows.ts'

type Props<Row extends { id: string }> = {
  name: string
  load: (from: string | null) => Promise<Part<Row>>
  columns: readonly [Column<Row>, ...Column<Row>[]]
  show?: (column: string, row: Row) => ReactNode
  details: (row: Row) => ReactNode
  list?: boolean
  empty: string
  every: number
  view: View
  onView: (view: View) => void
  onSignedOut: () => void
}

/** What's in a panel: rows from the server, and how fresh they are */
const rowId = ({ id }: { id: string }) => id

export function PanelTable<Row extends { id: string }>({
  load,
  every,
  onSignedOut,
  ...table
}: Props<Row>) {
  const { rows, next, total, at, failed, loading, refresh } = usePanelRows(
    load,
    every,
    onSignedOut,
  )
  // By the person, who wants to hear that it worked
  const [refreshed, setRefreshed] = useState(false)
  const [, setSeen] = useState(0)
  useEffect(() => {
    // "Today" may have become "yesterday", and a reminder due.
    const back = () => setSeen((times) => times + 1)
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])
  if (!rows)
    return failed ? (
      <p role="alert" data-retrying>
        {table.name} couldn’t be loaded. This page keeps trying.
      </p>
    ) : (
      <p aria-busy="true" className="text-quiet">
        Loading…
      </p>
    )
  return (
    <>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-3 text-sm text-quiet">
        <span>
          {/* Not the time, or four panels would speak up every few minutes. */}
          <output>
            {failed ? (
              <strong className="text-critical">
                <span className="sr-only">{table.name}: </span>
                Couldn’t be refreshed.{' '}
              </strong>
            ) : (
              refreshed && (
                <span className="sr-only">{table.name}: refreshed. </span>
              )
            )}
          </output>
          {at && `From ${when(at)}.`}
        </span>
        <button
          type="button"
          className={`${link} min-h-8`}
          aria-label={`Refresh ${table.name}`}
          aria-disabled={loading !== null}
          onClick={() => {
            if (loading) return
            setRefreshed(false)
            void refresh().then(() => setRefreshed(true))
          }}
        >
          Refresh
        </button>
      </p>
      <DataTable
        {...table}
        rows={rows}
        id={rowId}
        total={total}
        loadingMore={loading === 'more'}
        {...(next === null ? {} : { onMore: () => void refresh(true) })}
      />
    </>
  )
}
