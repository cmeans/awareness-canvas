// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import type { Party } from './api.ts'
import { Quote } from './Quote.tsx'

/** Who asked for something or answered it. Only the server's own mark means the person. */
export function Who({ party }: { party: Party | null }) {
  if (!party) return 'Not known'
  if (party.basis === 'site') return 'You, on this site'
  return <Quote text={party.id} />
}
