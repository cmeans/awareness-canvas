// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { expect, test } from 'vitest'
import { visiblePieces } from './visible.ts'

const shown = (text: string) =>
  visiblePieces(text)
    .map((piece) => piece.text)
    .join('')

test.each([
  ['dev-laptop', 'dev-laptop'],
  ['Zoë’s Mac 日本 שלום 🎉', 'Zoë’s Mac 日本 שלום 🎉'],
  ['a\u202Eb', 'a[U+202E]b'],
  ['a\u200Bb', 'a[U+200B]b'],
  ['a\nb\tc', 'a[U+000A]b[U+0009]c'],
  ['a\u00A0b\u3000c', 'a[U+00A0]b[U+3000]c'],
  ['a\u3164\u2800', 'a[U+3164][U+2800]'],
  ['\u{E0041}\u2028', '[U+E0041][U+2028]'],
  ['\uD800', '[U+D800]'],
  ['a  b ', 'a [U+0020]b[U+0020]'],
  [' a', '[U+0020]a'],
  ['\u{1D159}', '[U+1D159]'],
  ['e' + '\u0301'.repeat(6), 'e' + '\u0301'.repeat(4) + '[U+0301][U+0301]'],
  ['', ''],
])('%j is shown as %j', (text, expected) => {
  expect(shown(text)).toBe(expected)
})

test('marks what it added, so text that only looks like a mark can be told apart', () => {
  expect(visiblePieces('[U+202E]\u202E')).toEqual([
    { text: '[U+202E]', hidden: false },
    { text: '[U+202E]', hidden: true },
  ])
})

test.each([
  ['a\r\nb\n\nc', 'a\nb\n\nc'],
  ['- a\n    - b', '- a\n    - b'],
  ['a\n\n\n\nb', 'a\n\n[U+000A][U+000A]b'],
  ['a\n \n  \nb', 'a\n \n  [U+000A]b'],
  ['a' + ' '.repeat(10) + 'b', 'a' + ' '.repeat(8) + '[U+0020][U+0020]b'],
  ['a\tb\u202Ec\u200B', 'a[U+0009]b[U+202E]c[U+200B]'],
])('in long text, %j is shown as %j', (text, expected) => {
  expect(
    visiblePieces(text, true)
      .map((piece) => piece.text)
      .join(''),
  ).toBe(expected)
})
