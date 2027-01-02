// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import { plainName } from './plainName.ts'

test.each(['a', '7', 'dev-website', 'qa.home_assistant.1', 'a'.repeat(64)])(
  'plain: %s',
  (name) => expect(plainName.test(name)).toBe(true),
)

test.each([
  '',
  '_x',
  '-x',
  '.x',
  'a'.repeat(65),
  'Dev',
  'a b',
  'a\n',
  'a\u202Eb',
  '<b>',
  'é',
])('not plain: %j', (name) => expect(plainName.test(name)).toBe(false))
