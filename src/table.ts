// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

export type Column<Row> = {
  name: string
  /** What the row says here, for searching and filtering, and to show */
  text: (row: Row) => string
  /** What to sort by, if not the text. Rows without it come last, either way. */
  sortBy?: (row: Row) => string | number | null
  /** Offers the values that are there as a filter */
  filter?: boolean
  /** Moves into the opened row where there's little room */
  minor?: boolean
  /** Its details say it already */
  inDetails?: boolean
}

/** What the person did with a table. It's kept apart, so it can move with the table. */
export type View = {
  search: string
  sort: { column: string; descending: boolean } | null
  /** By column: the one value to show */
  filters: Readonly<Record<string, string>>
  /** The ids of the opened rows */
  open: readonly string[]
}

export const plainView: View = { search: '', sort: null, filters: {}, open: [] }

const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  .compare

/** The rows to show, in order. The order they came in stays where nothing else decides. */
export function shownRows<Row>(
  rows: readonly Row[],
  columns: readonly Column<Row>[],
  view: View,
): Row[] {
  const words = view.search.toLowerCase().split(/\s+/).filter(Boolean)
  const filters = columns.flatMap((column) => {
    const value = Object.hasOwn(view.filters, column.name)
      ? view.filters[column.name]
      : undefined
    return value === undefined ? [] : [{ column, value }]
  })
  const shown = rows.filter((row) => {
    if (filters.some(({ column, value }) => column.text(row) !== value))
      return false
    const all = columns.map((column) => column.text(row).toLowerCase())
    return words.every((word) => all.some((text) => text.includes(word)))
  })
  const { sort } = view
  const by = columns.find((column) => column.name === sort?.column)
  if (!sort || !by) return shown
  const key = by.sortBy ?? ((row: Row) => by.text(row) || null)
  return shown.toSorted((one, other) => {
    const [a, b] = [key(one), key(other)]
    if (a === null || b === null) return Number(a === null) - Number(b === null)
    const order =
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : compare(String(a), String(b))
    return sort.descending ? -order : order
  })
}

/** The values to choose from. A chosen one stays, or there'd be no way to see what's chosen. */
export function choices<Row>(
  rows: readonly Row[],
  column: Column<Row>,
  chosen: string | undefined,
): string[] {
  const all = new Set(rows.map((row) => column.text(row)))
  if (chosen !== undefined) all.add(chosen)
  return [...all].filter((text) => text !== '').toSorted(compare)
}

/** First up, then down, then as it came. */
export function nextSort(sort: View['sort'], column: string): View['sort'] {
  if (sort?.column !== column) return { column, descending: false }
  return sort.descending ? null : { column, descending: true }
}
