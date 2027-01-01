// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { Canvas, type Panel } from './Canvas.tsx'

const panels: Panel[] = ['Alerts', 'Reminders'].map((title) => ({
  id: title.toLowerCase(),
  title,
  wide: 300,
  every: 60,
  body: (every) => `${title} every ${every}`,
}))

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const focused = (on: () => HTMLElement) =>
  waitFor(() => expect(document.activeElement).toBe(on()))

let roomy = true
const heard = new Set<() => void>()
const makeRoom = (is: boolean) =>
  act(() => {
    roomy = is
    for (const then of heard) then()
  })
beforeEach(() => {
  roomy = true
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
  vi.stubGlobal('matchMedia', () => ({
    matches: roomy,
    addEventListener: (_: string, then: () => void) => heard.add(then),
    removeEventListener: (_: string, then: () => void) => heard.delete(then),
  }))
  return () => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

test('shows each panel in a window, with its refresh time', () => {
  render(<Canvas panels={panels} />)
  expect(screen.getByRole('region', { name: 'Alerts' }).textContent).toContain(
    'Alerts every 60',
  )
  fireEvent.click(
    screen.getAllByRole('radio', { name: 'Off', hidden: true })[0]!,
  )
  expect(screen.getByText('Alerts every 0')).toBeTruthy()
  expect(screen.getByText('Reminders every 60')).toBeTruthy()
})

for (const how of ['Close', 'Minimize'])
  test(`${how}: a button brings it back, and the focus goes along`, async () => {
    render(<Canvas panels={panels} />)
    click(`${how} Alerts`)
    expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull()
    const again = how === 'Close' ? 'Open Alerts' : 'Alerts'
    await focused(() => screen.getByRole('button', { name: again }))
    click(again)
    await focused(() => screen.getByRole('region', { name: 'Alerts' }))
    expect(screen.queryByRole('button', { name: again })).toBeNull()
  })

test('shows the panels below each other where there’s little room', () => {
  roomy = false
  render(<Canvas panels={panels} />)
  expect(screen.getByText('Alerts every 60')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

test('keeps what was closed after a while with little room', () => {
  render(<Canvas panels={panels} />)
  click('Close Alerts')
  makeRoom(false)
  expect(screen.getByText('Alerts every 60')).toBeTruthy()
  makeRoom(true)
  expect(screen.queryByText('Alerts every 60')).toBeNull()
  expect(screen.getByText('Reminders every 60')).toBeTruthy()
})
