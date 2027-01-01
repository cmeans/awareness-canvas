// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { visiblePieces } from './visible.ts'

/**
 * Text an agent or an outside service wrote: plain, in quotes, with nothing hidden. The font
 * is its own, so text that pretends the quote has ended still looks like part of it.
 */
export function Quote({
  text,
  lines = false,
}: {
  text: string
  /** For long text: keeps its line breaks, where the page does (whitespace-pre-wrap) */
  lines?: boolean
}) {
  return (
    <span className="wrap-anywhere">
      “
      <bdi className="font-mono text-[0.9em]">
        {visiblePieces(text, lines).map((piece, index) =>
          piece.hidden ? (
            // oxlint-disable-next-line react/no-array-index-key -- the pieces never move
            <span
              key={index}
              className="rounded-sm bg-critical px-1 font-mono text-sm text-surface"
            >
              {piece.text}
            </span>
          ) : (
            piece.text
          ),
        )}
      </bdi>
      ”
    </span>
  )
}
