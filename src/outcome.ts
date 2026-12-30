// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

/** What became of a request that is no longer waiting. */
export const outcome: Record<string, string> = {
  approved: 'Approved',
  declined: 'Declined: nothing happened',
  canceled: 'Canceled: nothing happened',
  gone: 'This request doesn’t exist any more',
  expired: 'Expired: nothing happened',
}
