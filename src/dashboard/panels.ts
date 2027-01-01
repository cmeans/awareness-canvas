// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import { plainView } from '../table.ts'
import { AgentActivity, Alerts, Approvals, Reminders } from './PanelBodies.tsx'

/** The dashboard's panels, and how wide and fresh they are at first */
export const panels = [
  {
    id: 'approvals',
    title: 'Waiting approvals',
    wide: 480,
    every: 60,
    Body: Approvals,
    view: plainView,
  },
  {
    id: 'alerts',
    title: 'Alerts',
    wide: 480,
    every: 60,
    Body: Alerts,
    view: plainView,
  },
  {
    id: 'reminders',
    title: 'Reminders',
    wide: 560,
    every: 300,
    Body: Reminders,
    // As the server sorts them, said so that it can be changed
    view: { ...plainView, sort: { column: 'Due', descending: false } },
  },
  {
    id: 'activity',
    title: 'Agent activity',
    wide: 700,
    every: 300,
    Body: AgentActivity,
    view: plainView,
  },
] as const
