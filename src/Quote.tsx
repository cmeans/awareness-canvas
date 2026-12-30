// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { visiblePieces } from './visible.ts'

/** Text an agent or an outside service wrote: plain, in quotes, with nothing hidden. */
export function Quote({ text }: { text: string }) {
  return (
    <span className="wrap-anywhere">
      “
      <bdi>
        {visiblePieces(text).map((piece, index) =>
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
