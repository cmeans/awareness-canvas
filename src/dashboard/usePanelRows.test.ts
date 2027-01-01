// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import type { Part } from '../api.ts'
import { loadParts } from './usePanelRows.ts'

type Row = { id: string }
const load = (mayRepeat: boolean, ...parts: string[][]) => {
  const asked: (string | null)[] = []
  return {
    asked,
    from: async (from: string | null): Promise<Part<Row>> => {
      asked.push(from)
      const at = Number(from ?? 0)
      return {
        rows: parts[at]!.map((id) => ({ id })),
        next: at + 1 < parts.length ? String(at + 1) : null,
        total: null,
        mayRepeat,
      }
    },
  }
}
const ids = ({ rows }: { rows: Row[] }) => rows.map(({ id }) => id)

test('a row that moved on to the next part comes once', async () => {
  const { from } = load(true, ['a', 'b'], ['b', 'c'])
  expect(ids(await loadParts(from, 2))).toEqual(['a', 'b', 'c'])
})

test('activities that say the same are still separate, each with its own id', async () => {
  const { from } = load(false, ['a', 'a'], ['a', 'b'])
  const found = ids(await loadParts(from, 2))
  expect(found).toHaveLength(4)
  expect(new Set(found).size).toBe(4)
})

test('gets as many parts as asked for, and no more than there are', async () => {
  const some = load(true, ['a'], ['b'], ['c'])
  expect(await loadParts(some.from, 2)).toMatchObject({ next: '2' })
  expect(some.asked).toEqual([null, '1'])
  const all = load(true, ['a'], ['b'])
  expect(await loadParts(all.from, 5)).toMatchObject({ next: null })
  expect(all.asked).toEqual([null, '1'])
})
