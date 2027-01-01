// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { DataTable } from './DataTable.tsx'
import { plainView } from './table.ts'

type Row = { id: string; goal: string; urgency: string }
const some: Row[] = [
  { id: 'a', goal: 'Call the plumber', urgency: 'normal' },
  { id: 'b', goal: 'Book the\u202E car', urgency: 'high' },
]

function Table({
  rows = some,
  onMore,
  ...more
}: {
  rows?: Row[]
  onMore?: () => void
  list?: boolean
  total?: number
  loadingMore?: boolean
}) {
  const [view, setView] = useState(plainView)
  return (
    <DataTable
      name="Reminders"
      rows={rows}
      columns={[
        { name: 'Reminder', text: (row) => row.goal },
        {
          name: 'Urgency',
          text: (row) => row.urgency,
          filter: true,
          minor: true,
        },
      ]}
      id={(row) => row.id}
      // oxlint-disable-next-line react/no-unstable-nested-components -- it returns what to show, and isn't a component
      details={(row) => <p>All about {row.id}</p>}
      view={view}
      onView={setView}
      empty="You have no reminders."
      {...(onMore ? { onMore } : {})}
      {...more}
    />
  )
}
const firstCells = () =>
  screen.getAllByRole('rowheader').map((cell) => cell.textContent)

test('sorts by a click on a column, and says which way', () => {
  render(<Table />)
  const sort = screen.getByRole('button', { name: 'Reminder' })
  fireEvent.click(sort)
  expect(firstCells()[0]).toContain('Book')
  const header = screen.getByRole('columnheader', { name: 'Reminder' })
  expect(header.getAttribute('aria-sort')).toBe('ascending')
  fireEvent.click(sort)
  expect(firstCells()[0]).toContain('Call')
  expect(header.getAttribute('aria-sort')).toBe('descending')
})

test('filters, says how many are left, and shows everything again', () => {
  render(<Table />)
  fireEvent.change(screen.getByLabelText('Urgency'), {
    target: { value: 'high' },
  })
  expect(firstCells()).toHaveLength(1)
  expect(screen.getByRole('status').textContent).toBe('1 of 2 shown')
  fireEvent.change(screen.getByLabelText('Search'), {
    target: { value: 'plumber' },
  })
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show everything' }))
  expect(firstCells()).toHaveLength(2)
})

test('opens a row by its button or anywhere in it', () => {
  render(<Table />)
  const open = screen.getByRole('button', { name: 'Call the plumber' })
  expect(open.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(open)
  expect(open.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('All about a')).toBeTruthy()
  const row = screen.getByRole('row', { name: /plumber/ })
  fireEvent.click(within(row).getByText('normal'))
  expect(screen.queryByText('All about a')).toBeNull()
})

test('makes hidden characters visible', () => {
  render(<Table />)
  expect(firstCells()[1]).toContain('Book the[U+202E] car')
})

test('keeps the filters when a refresh leaves no rows', () => {
  const { rerender } = render(<Table />)
  fireEvent.change(screen.getByLabelText('Urgency'), {
    target: { value: 'high' },
  })
  rerender(<Table rows={[]} />)
  expect(screen.getByLabelText<HTMLSelectElement>('Urgency').value).toBe('high')
  fireEvent.click(screen.getByRole('button', { name: 'Show everything' }))
  expect(screen.getByText('You have no reminders.')).toBeTruthy()
})

test('says that rows still on the server aren’t searched, and gets them', () => {
  const more = vi.fn()
  render(<Table onMore={more} />)
  expect(screen.getByText(/isn’t searched or sorted yet/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
  expect(more).toHaveBeenCalledOnce()
})

test('says how many there are in all, if it’s known', () => {
  render(<Table onMore={() => undefined} total={230} />)
  expect(screen.getByText(/2 shown/).parentElement?.textContent).toContain(
    'of 230',
  )
})

test('as a list: sorts, opens a row, and shows what’s hidden', () => {
  render(<Table list />)
  const items = () =>
    screen.getAllByRole('listitem').map((item) => item.textContent)
  expect(items()[0]).toContain('Call the plumber')
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: '-Urgency' },
  })
  expect(items()[0]).toContain('Call the plumber')
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: '+Urgency' },
  })
  expect(items()[0]).toContain('Book the')
  expect(items()[0]).not.toContain('\u202E')
  const [first] = screen.getAllByRole('button')
  fireEvent.click(first as HTMLElement)
  expect(first?.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('All about b')).toBeTruthy()
})

test('the focus goes to new rows only right after they were asked for', () => {
  const more = { id: 'z', goal: 'One more', due: null, urgency: 'low' }
  const ask = (loadingMore: boolean, rows = some) => (
    <Table onMore={() => undefined} loadingMore={loadingMore} rows={rows} />
  )
  const { rerender } = render(ask(false))
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
  rerender(ask(true))
  // It failed, and much later a refresh brings a new one.
  rerender(ask(false))
  rerender(ask(false, [...some, more]))
  expect(document.activeElement).toBe(document.body)
})
