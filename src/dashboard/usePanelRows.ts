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
export async function loadParts<Row extends { id: string }>(
  load: (from: string | null) => Promise<Part<Row>>,
  count: number,
) {
  const rows = new Map<string, Row>()
  const times = new Map<string, number>()
  let next: string | null = null
  let total: number | null = null
  for (let i = 0; i < count; i++) {
    // oxlint-disable-next-line no-await-in-loop -- each says where the next one starts
    const part: Part<Row> = await load(next)
    for (const row of part.rows) {
      const time = times.get(row.id) ?? 0
      times.set(row.id, time + 1)
      const id = part.mayRepeat || time === 0 ? row.id : `${row.id} ${time}`
      rows.set(id, { ...row, id })
    }
    ;({ next, total } = part)
    if (next === null) break
  }
  return { rows: [...rows.values()], next, total }
}

/** Rows of a panel: refreshed every so many seconds, as long as someone can see the page. */
export function usePanelRows<Row extends { id: string }>(
  load: (from: string | null) => Promise<Part<Row>>,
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
  const busy = useRef(false)
  const asked = useRef(0)

  const ask = useCallback(
    (more: boolean) => {
      const mine = ++newest.current
      busy.current = true
      asked.current = Date.now()
      const count = parts.current + (more ? 1 : 0)
      return loadParts(load, count).then(
        (found) => {
          if (mine !== newest.current) return
          busy.current = false
          parts.current = count
          const at = new Date().toISOString()
          setNow({ ...found, at, failed: false, loading: null })
        },
        (error: unknown) => {
          if (mine !== newest.current) return
          busy.current = false
          if (error instanceof Refused && error.code === 'signed_out')
            onSignedOut()
          else setNow((old) => ({ ...old, failed: true, loading: null }))
        },
      )
    },
    [load, onSignedOut],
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
  const { failed } = now
  useKeepTrying(failed, refresh)
  useEffect(() => {
    if (every === 0) return
    const turn = () => {
      // Not while it's loading: the newest wins, and “Load more” would come to nothing.
      if (document.visibilityState === 'visible' && !busy.current)
        void refresh()
    }
    const timer = setInterval(turn, every * 1000)
    // After a while away, at once. What failed is asked for again anyway.
    const back = () => {
      if (!failed && Date.now() - asked.current >= every * 1000) turn()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [every, failed, refresh])

  return { ...now, refresh }
}
