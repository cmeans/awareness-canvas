// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { plainName } from './plainName.ts'
import { Quote } from './Quote.tsx'

/**
 * In a font of its own, and without quotes if nobody could take it for something else. The
 * page's own words in its place, such as "Not known", all have a capital letter.
 */
export function AgentName({ name }: { name: string }) {
  if (!plainName.test(name)) return <Quote text={name} />
  return (
    <span
      className={`font-mono text-[0.9em] ${name.length > 20 ? 'wrap-anywhere' : 'max-sm:wrap-anywhere sm:whitespace-nowrap'}`}
    >
      {name}
    </span>
  )
}
