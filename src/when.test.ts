// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import { when } from './when.ts'

// Written without a zone, so they are in whatever zone the test runs in.
const now = new Date('2026-12-30T23:30:00')

test.each([
  ['2026-12-30T14:14:00', 'today at 2:14 PM'],
  ['2026-12-31T00:05:00', 'tomorrow at 12:05 AM'],
  ['2026-12-29T09:00:00', 'yesterday at 9:00 AM'],
  ['2026-03-03T09:00:00', 'Mar 3, 2026 at 9:00 AM'],
])('%s is %s', (iso, expected) => {
  // Some versions put a narrow space before AM and PM.
  expect(when(iso, now, 'en-US').replace(/\s/g, ' ')).toBe(expected)
})
