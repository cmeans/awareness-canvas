// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

export function wrongCode(backup: boolean, triesLeft: number | null): string {
  const text = backup
    ? 'That backup code didn’t work. Each one works only once.'
    : 'That code didn’t work. Each one works once and changes every 30 seconds, so use the newest.'
  if (triesLeft === null) return text
  return `${text} ${triesLeft === 1 ? '1 try' : `${triesLeft} tries`} left.`
}

/** After five wrong codes, wherever they were typed */
export const maybeNotYou =
  'If that wasn’t you, someone may be able to use your account: tell whoever runs this server.'

/** Still on the phone after it was used, for a request approved a moment ago, say */
export const usedCode =
  'You’ve already used that code, and each one works once. Your app shows a new one within 30 seconds.'

/** The server ignores spaces and hyphens, so a code needs something else. */
export const isEmptyCode = (typed: string) => !/[^\s-]/.test(typed)
