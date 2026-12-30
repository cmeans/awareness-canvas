// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

const day = 24 * 60 * 60 * 1000
const midnight = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())

/** A time in the person's own time zone: "today at 2:14 PM", "Mar 3, 2026 at 2:14 PM". */
export function when(
  iso: string,
  now = new Date(),
  locale = browserLocale(),
): string {
  const date = new Date(iso)
  const days = (midnight(date) - midnight(now)) / day
  const time = date.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
  })
  const on =
    Math.abs(days) <= 1
      ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
          days,
          'day',
        )
      : date.toLocaleDateString(locale, { dateStyle: 'medium' })
  return `${on} at ${time}`
}

// The page is in English, so its dates are too, in the person's own kind of English.
function browserLocale(): string {
  return navigator.language.startsWith('en') ? navigator.language : 'en'
}
