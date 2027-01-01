// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { Fragment, type ReactNode, useEffect, useId, useRef } from 'react'
import { button } from './styles.ts'
import {
  choices,
  type Column,
  nextSort,
  shownRows,
  type View,
} from './table.ts'
import { visiblePieces } from './visible.ts'

type Props<Row> = {
  /** What the rows are, such as "Reminders" */
  name: string
  rows: readonly Row[]
  columns: readonly [Column<Row>, ...Column<Row>[]]
  id: (row: Row) => string
  /** Everything about one row, for when it's opened */
  details: (row: Row) => ReactNode
  /** How a cell looks, if not as its text */
  show?: (column: string, row: Row) => ReactNode
  view: View
  onView: (view: View) => void
  /** What to say when there are no rows at all */
  empty: string
  /** If the server has more rows than these */
  onMore?: () => void
  loadingMore?: boolean
  /** How many there are in all, if the server said and these aren't all */
  total?: number | null
  /** For long text: the first column over the full width, and the others small below it */
  list?: boolean
}

/** Rows to sort, filter, search and open. The same one in the chat and on the canvas. */
export function DataTable<Row>({
  name,
  rows,
  columns,
  id,
  details,
  show = () => undefined,
  view,
  onView,
  empty,
  onMore,
  loadingMore = false,
  total = null,
  list = false,
}: Props<Row>) {
  const here = useId()
  const all = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  // The rows there were before the person asked for more
  const before = useRef<ReadonlySet<string>>(null)
  const shown = shownRows(rows, columns, view)
  const narrowed =
    view.search.trim() !== '' || Object.keys(view.filters).length > 0
  const change = (to: Partial<View>) => onView({ ...view, ...to })
  const filter = (column: string, value: string) => {
    const { [column]: _, ...others } = view.filters
    change({ filters: value === '' ? others : { ...others, [column]: value } })
  }
  const toggle = (row: string) =>
    change({
      open: view.open.includes(row)
        ? view.open.filter((one) => one !== row)
        : [...view.open, row],
    })

  useEffect(() => {
    if (loadingMore || !before.current) return
    const old = before.current
    before.current = null
    const first = shown.findIndex((row) => !old.has(id(row)))
    if (first === -1) return
    // The button went away with the last ones, and the focus must not go with it.
    if (document.activeElement === document.body)
      all.current
        ?.querySelectorAll<HTMLElement>('button[data-row]')
        .item(first)
        .focus()
  })

  // Filters stay when a refresh leaves no rows, so they can still be taken off.
  if (rows.length === 0 && !narrowed && !onMore) return <p>{empty}</p>

  return (
    <div ref={all} className="@container">
      <search
        aria-label={name}
        className="flex flex-wrap items-end gap-x-4 gap-y-2"
      >
        <label className="grow">
          <span className="text-sm text-quiet">Search</span>
          <input
            ref={search}
            type="search"
            autoComplete="off"
            value={view.search}
            onChange={(event) => change({ search: event.target.value })}
            className={`${field} w-full`}
          />
        </label>
        {columns
          .filter((column) => column.filter)
          .map((column) => (
            <label key={column.name} className="min-w-0">
              <span className="text-sm text-quiet">{column.name}</span>
              <select
                value={view.filters[column.name] ?? ''}
                onChange={(event) => filter(column.name, event.target.value)}
                className={`${field} block max-w-48`}
              >
                <option value="">All</option>
                {choices(rows, column, view.filters[column.name]).map(
                  (text) => (
                    <option key={text} value={text}>
                      {plain(text)}
                    </option>
                  ),
                )}
              </select>
            </label>
          ))}
        {list && (
          <label className="min-w-0">
            <span className="text-sm text-quiet">Sort by</span>
            <select
              value={
                view.sort
                  ? `${view.sort.descending ? '-' : '+'}${view.sort.column}`
                  : ''
              }
              onChange={({ target: { value } }) =>
                change({
                  sort: value
                    ? { column: value.slice(1), descending: value[0] === '-' }
                    : null,
                })
              }
              className={`${field} block max-w-48`}
            >
              <option value="">As it came</option>
              {columns.map(({ name: column }) => (
                <Fragment key={column}>
                  <option value={`+${column}`}>{column} ↑</option>
                  <option value={`-${column}`}>{column} ↓</option>
                </Fragment>
              ))}
            </select>
          </label>
        )}
      </search>
      <p className="mt-2 text-sm text-quiet">
        <output>
          {narrowed
            ? `${shown.length} of ${rows.length} shown`
            : `${rows.length} shown`}
        </output>
        {onMore &&
          `${total === null ? '. There are more' : ` of ${total}`}. The rest isn’t searched or sorted yet.`}
      </p>
      {shown.length === 0 ? (
        <p className="mt-3">
          {narrowed ? 'Nothing here matches. ' : empty}
          {narrowed && (
            <button
              type="button"
              className="cursor-pointer text-accent underline underline-offset-2"
              onClick={() => {
                search.current?.focus()
                change({ search: '', filters: {} })
              }}
            >
              Show everything
            </button>
          )}
        </p>
      ) : list ? (
        <ul aria-label={name} className="mt-2">
          {shown.map((row, place) => {
            const key = id(row)
            const open = view.open.includes(key)
            const inside = `${here}-${place}`
            const [main, ...others] = columns
            const cell = (column: Column<Row>) =>
              show(column.name, row) ?? <Plain text={column.text(row)} />
            return (
              <li key={key} className="border-t border-line py-2">
                <button
                  type="button"
                  data-row
                  aria-expanded={open}
                  aria-controls={open ? inside : undefined}
                  className="flex w-full cursor-pointer text-left font-medium"
                  onClick={() => toggle(key)}
                >
                  <span aria-hidden="true" className="w-5 shrink-0 text-quiet">
                    {open ? '▾' : '▸'}
                  </span>
                  <span
                    className={`min-w-0 wrap-anywhere ${open ? 'whitespace-pre-wrap' : 'line-clamp-2'}`}
                  >
                    {cell(main)}
                  </span>
                </button>
                <dl className="flex flex-wrap gap-x-4 pl-5 text-sm text-quiet">
                  {others
                    .filter((column) => column.text(row) !== '')
                    .map((column) => (
                      <div key={column.name} className="min-w-0">
                        <dt className="inline">{column.name}: </dt>
                        <dd className="inline wrap-anywhere">{cell(column)}</dd>
                      </div>
                    ))}
                </dl>
                {open && (
                  <div id={inside} className="mt-2 pl-5 text-sm">
                    {details(row)}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <table
          aria-label={name}
          className="mt-2 w-full border-separate border-spacing-0 text-left"
        >
          <thead className="text-sm text-quiet">
            <tr>
              {columns.map((column) => {
                const sorted =
                  view.sort?.column === column.name ? view.sort : null
                return (
                  <th
                    key={column.name}
                    scope="col"
                    aria-sort={
                      sorted
                        ? sorted.descending
                          ? 'descending'
                          : 'ascending'
                        : undefined
                    }
                    className={`py-1 pr-3 font-normal ${column.minor ? minor : ''}`}
                  >
                    <button
                      type="button"
                      className="min-h-8 cursor-pointer text-left hover:text-text"
                      onClick={() =>
                        change({ sort: nextSort(view.sort, column.name) })
                      }
                    >
                      {column.name}
                      <span
                        aria-hidden="true"
                        className="inline-block w-4 pl-1"
                      >
                        {sorted ? (sorted.descending ? '↓' : '↑') : ''}
                      </span>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, place) => {
              const key = id(row)
              const open = view.open.includes(key)
              const inside = `${here}-${place}`
              return (
                <Fragment key={key}>
                  {/* A click anywhere in the row is a shortcut: its button does the same. */}
                  {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
                  <tr
                    className="cursor-pointer hover:bg-page"
                    onClick={(event) => {
                      const on = event.target as Element
                      if (on.closest('button, a, input, select')) return
                      // They're selecting text.
                      if (getSelection()?.isCollapsed === false) return
                      toggle(key)
                    }}
                  >
                    {columns.map((column, index) => {
                      const text = show(column.name, row) ?? (
                        <Plain text={column.text(row)} />
                      )
                      const look = `border-t border-line py-2 pr-3 align-top ${column.text(row).length <= SHORT ? 'whitespace-nowrap' : 'wrap-anywhere'} ${column.minor ? minor : ''}`
                      return index === 0 ? (
                        <th
                          key={column.name}
                          scope="row"
                          className={`${look} font-normal`}
                        >
                          <button
                            type="button"
                            data-row
                            aria-expanded={open}
                            aria-controls={open ? inside : undefined}
                            className="cursor-pointer text-left font-semibold"
                            onClick={() => toggle(key)}
                          >
                            <span
                              aria-hidden="true"
                              className="inline-block w-5 text-quiet"
                            >
                              {open ? '▾' : '▸'}
                            </span>
                            {text}
                          </button>
                        </th>
                      ) : (
                        <td key={column.name} className={look}>
                          {text}
                        </td>
                      )
                    })}
                  </tr>
                  {open && (
                    <tr id={inside}>
                      <td colSpan={columns.length} className="pr-3 pb-3 pl-5">
                        {columns.some((one) => one.minor && !one.inDetails) && (
                          <dl className="mb-2 @lg:hidden">
                            {columns
                              .filter((one) => one.minor && !one.inDetails)
                              .map((column) => (
                                <div key={column.name}>
                                  <dt className="inline text-quiet">
                                    {column.name}:{' '}
                                  </dt>
                                  <dd className="inline wrap-anywhere">
                                    {show(column.name, row) ?? (
                                      <Plain text={column.text(row)} />
                                    )}
                                  </dd>
                                </div>
                              ))}
                          </dl>
                        )}
                        {details(row)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      )}
      {onMore && (
        <button
          type="button"
          aria-disabled={loadingMore}
          className={`${button} mt-3`}
          onClick={() => {
            if (loadingMore) return
            before.current = new Set(rows.map(id))
            onMore()
          }}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </div>
  )
}

/** Up to this many letters, a cell stays on one line: “updated” must not become “update d”. */
const SHORT = 12

const field =
  'min-h-11 rounded-xl border border-quiet bg-surface px-3 text-text'
// By the room the table has, not the screen: it may be in a small window.
const minor = 'hidden @lg:table-cell'

const plain = (text: string) =>
  visiblePieces(text)
    .map((piece) => piece.text)
    .join('')

/** Text someone else wrote: as it is, with nothing hidden */
export function Plain({ text }: { text: string }) {
  return <bdi>{plain(text)}</bdi>
}
