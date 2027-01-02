// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import type { ReactNode } from 'react'
import {
  type Activity,
  type Alert,
  type ApprovalRequest,
  getActivity,
  getAlerts,
  getReminders,
  getRequests,
  type Part,
  type Party,
  type Reminder,
} from '../api.ts'
import { Plain } from '../DataTable.tsx'
import { plainName } from '../plainName.ts'
import { Quote } from '../Quote.tsx'
import { link } from '../styles.ts'
import type { View } from '../table.ts'
import { when } from '../when.ts'
import { Who } from '../Who.tsx'
import { PanelTable } from './PanelTable.tsx'

type Shared = {
  every: number
  view: View
  onView: (view: View) => void
  onSignedOut: () => void
}

const time = (iso: string | null) => (iso === null ? null : Date.parse(iso))
/** Text of others in a list of choices, where it must not look like the page's own */
const quoted = (text: string) => text && `“${text}”`
const whoText = (party: Party | null) =>
  party
    ? party.basis === 'site'
      ? 'You, on this site'
      : plainName.test(party.id)
        ? party.id
        : quoted(party.id)
    : 'Not known'

const Long = ({ text }: { text: string }) => (
  <span className="whitespace-pre-wrap">
    <Quote text={text} lines />
  </span>
)

/** More about a row, leaving out what there's nothing to say about */
function Facts({ facts }: { facts: [name: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-1">
      {facts
        .filter(([, value]) => value !== '' && value !== null)
        .map(([name, value]) => (
          <div key={name}>
            <dt className="inline text-quiet">{name}: </dt>
            <dd className="inline wrap-anywhere">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

async function waiting(from: string | null): Promise<Part<ApprovalRequest>> {
  const offset = Number(from ?? 0)
  const { requests, hasMore } = await getRequests('waiting', 50, offset)
  return {
    rows: requests,
    next: hasMore ? String(offset + requests.length) : null,
    total: null,
    mayRepeat: true,
  }
}

const approvalShow = (column: string, row: ApprovalRequest) =>
  column === 'Asked by' ? (
    <Who party={row.requestedBy} />
  ) : column === 'Can it be undone' && row.destructive ? (
    <strong className="text-critical">No</strong>
  ) : undefined

const approvalDetails = (row: ApprovalRequest) => (
  <>
    <p>{row.details}</p>
    <p className="mt-2">
      <a href={`/?request=${encodeURIComponent(row.id)}`} className={link}>
        Answer request {row.number}
      </a>
    </p>
  </>
)

export const Approvals = (props: Shared) => (
  <PanelTable<ApprovalRequest>
    {...props}
    name="Waiting approvals"
    load={waiting}
    list
    columns={[
      { name: 'Request', text: ({ number, title }) => `${number}. ${title}` },
      {
        name: 'Can it be undone',
        text: ({ destructive }) => (destructive ? 'No' : 'Yes'),
        filter: true,
      },
      { name: 'Asked by', text: (row) => whoText(row.requestedBy) },
      {
        name: 'Asked',
        text: ({ created }) => when(created),
        sortBy: ({ created }) => time(created),
      },
    ]}
    show={approvalShow}
    details={approvalDetails}
    empty="Nothing needs your approval."
  />
)

const grave = ({ level }: Alert) => level === 'critical'

const alertShow = (column: string, row: Alert) =>
  column === 'Alert' ? (
    <Quote text={row.message} lines />
  ) : column === 'From' ? (
    <Quote text={row.source} />
  ) : column === 'Level' && grave(row) ? (
    <strong className="text-critical">critical</strong>
  ) : undefined

const alertDetails = ({ suppressed }: Alert) =>
  suppressed
    ? 'Muted: it isn’t brought up in a briefing for now.'
    : 'It’s brought up in every briefing until it’s resolved.'

export const Alerts = (props: Shared) => (
  <PanelTable<Alert>
    {...props}
    name="Alerts"
    load={getAlerts}
    list
    columns={[
      { name: 'Alert', text: ({ message }) => message },
      { name: 'Level', text: ({ level }) => level, filter: true },
      { name: 'From', text: ({ source }) => quoted(source), filter: true },
      {
        name: 'Since',
        text: ({ created }) => when(created),
        sortBy: ({ created }) => time(created),
      },
      {
        name: 'Muted',
        text: ({ suppressed }) => (suppressed ? 'Yes' : ''),
      },
    ]}
    show={alertShow}
    details={alertDetails}
    empty="There are no alerts."
  />
)

// A server only notices that one is due when someone asks for a briefing, so go by the time.
const isDue = ({ due }: Reminder) =>
  due !== null && Date.parse(due) <= Date.now()

const reminderShow = (column: string, row: Reminder) =>
  column === 'Reminder' ? (
    <Quote text={row.goal} lines />
  ) : column === 'For' ? (
    <Quote text={row.source} />
  ) : column === 'Due' && row.due !== null && isDue(row) ? (
    <strong className="text-text">{when(row.due)}, due now</strong>
  ) : undefined

const reminderDetails = (row: Reminder) => (
  <Facts
    facts={[
      ['State', <Plain key="state" text={row.state} />],
      [
        'Tags',
        row.tags.length > 0 ? <Quote text={row.tags.join(', ')} /> : null,
      ],
      ['Made by', <Who key="who" party={row.createdBy} />],
      ['Made', when(row.created)],
    ]}
  />
)

export const Reminders = (props: Shared) => (
  <PanelTable<Reminder>
    {...props}
    name="Reminders"
    load={getReminders}
    list
    columns={[
      { name: 'Reminder', text: ({ goal }) => goal },
      {
        name: 'Due',
        text: ({ due }) => (due === null ? '' : when(due)),
        sortBy: ({ due }) => time(due),
      },
      { name: 'Urgency', text: ({ urgency }) => urgency, filter: true },
      { name: 'For', text: ({ source }) => quoted(source), filter: true },
    ]}
    show={reminderShow}
    details={reminderDetails}
    empty="You have no open reminders."
  />
)

const entryText = ({ entry }: Activity) =>
  entry === null
    ? 'Something deleted for good'
    : (entry.text ?? `A deleted ${entry.type || 'entry'}`)

const activityShow = (column: string, row: Activity) =>
  column === 'Who' ? (
    <Who party={row.by} />
  ) : column === 'What' && row.entry?.text ? (
    <span className="line-clamp-2">
      <Quote text={row.entry.text} lines />
    </span>
  ) : undefined

const activityDetails = (row: Activity) => (
  <Facts
    facts={[
      [
        'What',
        row.entry?.text ? (
          <Long text={row.entry.text} />
        ) : (
          <Plain text={entryText(row)} />
        ),
      ],
      [
        'Kind of entry',
        row.entry?.type ? <Plain text={row.entry.type} /> : null,
      ],
      ['In its own words', row.detail && <Long text={row.detail} />],
      ['With', row.tool && <Plain text={row.tool} />],
    ]}
  />
)

export const AgentActivity = (props: Shared) => (
  <PanelTable<Activity>
    {...props}
    name="Agent activity"
    load={getActivity}
    columns={[
      {
        name: 'When',
        text: ({ time: at }) => when(at),
        sortBy: ({ time: at }) => time(at),
      },
      { name: 'Who', text: ({ by }) => whoText(by), filter: true },
      { name: 'Did', text: ({ action }) => action, filter: true },
      { name: 'What', text: entryText, minor: true, inDetails: true },
    ]}
    show={activityShow}
    details={activityDetails}
    empty="Your agents haven’t done anything yet."
  />
)
