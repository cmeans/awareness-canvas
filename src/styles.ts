// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

export const card = (destructive = false) =>
  `rounded-2xl border bg-surface p-5 shadow-sm ${destructive ? 'border-critical' : 'border-line'}`

const anyButton =
  'min-h-11 cursor-pointer rounded-xl px-5 py-2 font-semibold aria-disabled:opacity-60'

export const button = `${anyButton} border border-quiet bg-surface text-text hover:bg-page`

export const mainButton = (destructive = false) =>
  `${anyButton} text-surface hover:opacity-90 ${destructive ? 'bg-critical' : 'bg-accent'}`

export const link = 'cursor-pointer text-accent underline underline-offset-2'
