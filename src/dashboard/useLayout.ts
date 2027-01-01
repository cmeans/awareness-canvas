// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { useCallback, useEffect, useRef, useState } from 'react'
import { getLayout, Refused, type SavedLayout, saveLayout } from '../api.ts'
import { useKeepTrying } from '../waiting.ts'
import type { Layout } from '../windows/desk.ts'
import { readLayout, sameLayout } from '../windows/layout.ts'

/** How long the person must leave the windows alone before their places are saved */
const rest = 3000

/**
 * Where the windows are, from the server and back to it.
 * - `unread`: what was saved can't be read, so nothing may be saved over it
 * - `unsaved`: saving failed, and is tried again
 * - `elsewhere`: another device saved meanwhile, and the person chooses
 */
export function useLayout(onSignedOut: () => void) {
  const [state, setState] = useState<
    'loading' | 'fine' | 'unread' | 'unsaved' | 'elsewhere'
  >('loading')
  const [saved, setSaved] = useState<Layout | null>(null)
  // Counts the times that the windows start anew
  const [fresh, setFresh] = useState(0)
  const version = useRef<string | null>(null)
  const other = useRef<SavedLayout | null>(null)
  const waiting = useRef<Layout | null>(null)
  const saving = useRef<Promise<void>>(null)
  // Saves without a reply, which may have gone through all the same
  const lost = useRef<Layout[]>([])
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const saveAll = useCallback(async () => {
    // One at a time: each needs the version the last one got.
    while (waiting.current) {
      const layout = waiting.current
      waiting.current = null
      try {
        // oxlint-disable-next-line no-await-in-loop -- see above
        version.current = (await saveLayout(version.current, layout)).version
        lost.current = []
        setState('fine')
      } catch (error) {
        // What came after this one is newer.
        waiting.current ??= layout
        if (error instanceof Refused && error.code === 'signed_out')
          onSignedOut()
        else if (error instanceof Refused && error.layout) {
          const theirs = error.layout
          if (lost.current.some((one) => sameLayout(one, theirs.layout))) {
            version.current = theirs.version
            lost.current = []
            continue
          }
          other.current = error.layout
          setState('elsewhere')
        } else {
          lost.current.push(layout)
          setState('unsaved')
        }
        return
      }
    }
  }, [onSignedOut])
  /** Done once the newest places are saved, or can't be */
  const save = useCallback(() => {
    clearTimeout(timer.current)
    saving.current ??= saveAll().finally(() => (saving.current = null))
    return saving.current
  }, [saveAll])

  const load = useCallback(
    () =>
      getLayout().then(
        (found) => {
          version.current = found.version
          const layout = readLayout(found.layout)
          setState('fine')
          // With none there, what the person did meanwhile stays.
          if (!layout) return void save()
          waiting.current = null
          setSaved(layout)
        },
        (error: unknown) => {
          if (error instanceof Refused && error.code === 'signed_out')
            onSignedOut()
          else setState('unread')
        },
      ),
    [save, onSignedOut],
  )

  const stopped = state === 'unread' || state === 'elsewhere'
  const change = useCallback(
    (layout: Layout) => {
      waiting.current = layout
      clearTimeout(timer.current)
      if (!stopped) timer.current = setTimeout(() => void save(), rest)
    },
    [stopped, save],
  )

  useEffect(() => void load(), [load])
  useKeepTrying(state === 'unread', load)
  useKeepTrying(state === 'unsaved', save)
  useEffect(() => {
    // They may be leaving, so save now.
    const away = () => {
      if (document.visibilityState === 'hidden' && !stopped) void save()
    }
    document.addEventListener('visibilitychange', away)
    return () => document.removeEventListener('visibilitychange', away)
  }, [stopped, save])
  useEffect(() => () => clearTimeout(timer.current), [])

  /** After `elsewhere`: the other device's, or the ones here */
  const choose = (theirs: boolean) => {
    const found = other.current
    other.current = null
    version.current = found?.version ?? null
    lost.current = []
    setState('fine')
    if (theirs) {
      waiting.current = null
      const layout = readLayout(found?.layout)
      setSaved(layout)
      if (!layout) setFresh((times) => times + 1)
    } else void save()
  }
  return { state, saved, fresh, change, choose, save: stopped ? null : save }
}
