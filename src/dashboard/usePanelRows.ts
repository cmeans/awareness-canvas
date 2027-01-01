// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Part, Refused } from '../api.ts'
import { useKeepTrying } from '../waiting.ts'

type Rows<Row> = {
  /** Null until the first ones are there */
  rows: Row[] | null
  next: string | null
  total: number | null
  /** When they were asked for */
  at: string | null
  failed: boolean
  loading: 'all' | 'more' | null
}

/** As many parts as the person has looked at, so that none disappear */
async function loadParts<Row>(
  load: (from: string | null) => Promise<Part<Row>>,
  key: (row: Row) => string,
  count: number,
) {
  const rows = new Map<string, Row>()
  let next: string | null = null
  let total: number | null = null
  for (let i = 0; i < count; i++) {
    // oxlint-disable-next-line no-await-in-loop -- each says where the next one starts
    const part: Part<Row> = await load(next)
    // One that's new since the last part moves the rest along, so it could come twice.
    for (const row of part.rows) rows.set(key(row), row)
    ;({ next, total } = part)
    if (next === null) break
  }
  return { rows: [...rows.values()], next, total }
}

/** Rows of a panel: refreshed every so many seconds, as long as someone can see the page. */
export function usePanelRows<Row>(
  load: (from: string | null) => Promise<Part<Row>>,
  key: (row: Row) => string,
  every: number,
  onSignedOut: () => void,
) {
  const [now, setNow] = useState<Rows<Row>>({
    rows: null,
    next: null,
    total: null,
    at: null,
    failed: false,
    loading: 'all',
  })
  const parts = useRef(1)
  const newest = useRef(0)

  const ask = useCallback(
    (more: boolean) => {
      const mine = ++newest.current
      const count = parts.current + (more ? 1 : 0)
      return loadParts(load, key, count).then(
        (found) => {
          if (mine !== newest.current) return
          parts.current = count
          const at = new Date().toISOString()
          setNow({ ...found, at, failed: false, loading: null })
        },
        (error: unknown) => {
          if (mine !== newest.current) return
          if (error instanceof Refused && error.code === 'signed_out')
            onSignedOut()
          else setNow((old) => ({ ...old, failed: true, loading: null }))
        },
      )
    },
    [load, key, onSignedOut],
  )
  const refresh = useCallback(
    (more = false) => {
      setNow((old) => ({ ...old, loading: more ? 'more' : 'all' }))
      return ask(more)
    },
    [ask],
  )

  useEffect(() => {
    void ask(false)
    // A reply that comes after this panel is gone is for nobody.
    return () => void (newest.current += 1)
  }, [ask])
  useKeepTrying(now.failed, refresh)
  useEffect(() => {
    if (every === 0) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, every * 1000)
    return () => clearInterval(timer)
  }, [every, refresh])

  return { ...now, refresh }
}
