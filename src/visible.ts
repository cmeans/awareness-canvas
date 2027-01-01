// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// Hidden, direction-changing and unassigned characters; spaces that aren't a plain one, or that
// would collapse; and marks piled on one letter, which could draw over the rest of the page.
const hidden =
  /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\u{1D159}]|(?! )\p{Zs}|(?<= ) |^ | $|(?<=\p{M}{4})\p{M}/gu

// In long text, which keeps its line breaks and spaces on the page, those can be seen. Many in a
// row can't be told from the end of the text.
const hiddenInLines =
  /(?!\n)[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\u{1D159}]|(?<=\n {0,8}\n {0,8})\n|(?! )\p{Zs}|(?<= {8}) |(?<=\p{M}{4})\p{M}/gu

export type Piece = { text: string; hidden: boolean }

/** Splits text someone else wrote, naming each character that can't be seen: [U+202E]. */
export function visiblePieces(whole: string, lines = false): Piece[] {
  const text = lines ? whole.replaceAll('\r\n', '\n') : whole
  const pieces: Piece[] = []
  let end = 0
  for (const match of text.matchAll(lines ? hiddenInLines : hidden)) {
    if (match.index > end)
      pieces.push({ text: text.slice(end, match.index), hidden: false })
    const code = match[0].codePointAt(0) ?? 0
    pieces.push({
      text: `[U+${code.toString(16).toUpperCase().padStart(4, '0')}]`,
      hidden: true,
    })
    end = match.index + match[0].length
  }
  if (end < text.length) pieces.push({ text: text.slice(end), hidden: false })
  return pieces
}
