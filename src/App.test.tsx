// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from './App.tsx'

test('says that the page is not ready', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
    'Approvals',
  )
  expect(screen.getByText('This page isn’t ready yet.')).toBeTruthy()
})
