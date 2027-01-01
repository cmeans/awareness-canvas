// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import {
  choices,
  type Column,
  nextSort,
  plainView,
  shownRows,
  type View,
} from './table.ts'

type Row = { name: string; level: string; due: number | null }
const rows: Row[] = [
  { name: 'Item 10', level: 'high', due: 3 },
  { name: 'item 2', level: 'low', due: null },
  { name: 'Other', level: 'high', due: 1 },
]
const columns: Column<Row>[] = [
  { name: 'Name', text: (row) => row.name },
  { name: 'Level', text: (row) => row.level, filter: true },
  { name: 'Due', text: (row) => `day ${row.due}`, sortBy: (row) => row.due },
]
const names = (view: Partial<View>) =>
  shownRows(rows, columns, { ...plainView, ...view }).map((row) => row.name)
const sort = (column: string, descending = false) => ({
  sort: { column, descending },
})

test('leaves the rows as they came until asked', () => {
  expect(names({})).toEqual(['Item 10', 'item 2', 'Other'])
  expect(names(sort('Gone'))).toEqual(['Item 10', 'item 2', 'Other'])
})

test('sorts numbers in names as numbers, whatever the capitals', () => {
  expect(names(sort('Name'))).toEqual(['item 2', 'Item 10', 'Other'])
  expect(names(sort('Name', true))).toEqual(['Other', 'Item 10', 'item 2'])
})

test('puts rows without a value last, both ways', () => {
  expect(names(sort('Due'))).toEqual(['Other', 'Item 10', 'item 2'])
  expect(names(sort('Due', true))).toEqual(['Item 10', 'Other', 'item 2'])
})

test('finds every word, in any column', () => {
  expect(names({ search: ' ITEM  high ' })).toEqual(['Item 10'])
  expect(names({ search: 'missing' })).toEqual([])
})

test('filters by a whole value, together with the search', () => {
  expect(names({ filters: { Level: 'high' } })).toEqual(['Item 10', 'Other'])
  expect(names({ filters: { Level: 'hi' } })).toEqual([])
  expect(names({ filters: { Level: 'high' }, search: 'other' })).toEqual([
    'Other',
  ])
})

test('offers the values that are there, and the chosen one even if it’s gone', () => {
  const level = columns[1] as Column<Row>
  expect(choices(rows, level, undefined)).toEqual(['high', 'low'])
  expect(choices(rows, level, 'middle')).toEqual(['high', 'low', 'middle'])
})

test('sorts up, then down, then not at all', () => {
  const up = nextSort(null, 'Name')
  expect(up).toEqual({ column: 'Name', descending: false })
  const down = nextSort(up, 'Name')
  expect(down).toEqual({ column: 'Name', descending: true })
  expect(nextSort(down, 'Name')).toBeNull()
  expect(nextSort(down, 'Due')).toEqual({ column: 'Due', descending: false })
})
