// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

/**
 * Whether the focus is in here, or nowhere. A change that was held can finish minutes
 * later, and mustn't take the focus from where the person is typing by then.
 */
export const mayTakeFocus = (here: Element | null) =>
  document.activeElement === document.body ||
  here?.contains(document.activeElement) === true

/** Goes to this field, unless the person is typing in one outside of here. */
export function focusField(
  field: HTMLElement | null,
  here: Element | null,
): void {
  const now = document.activeElement
  const typesElsewhere =
    now?.matches('input, select, textarea') && !here?.contains(now)
  if (!typesElsewhere) field?.focus()
}
