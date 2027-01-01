// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// The page's side of docs/site-api.md.

export type Party = { id: string; basis: string }

export type ApprovalRequest = {
  id: string
  number: number
  state: string
  title: string
  details: string
  destructive: boolean
  created: string
  expires: string
  requestedBy: Party | null
  decided: string | null
  decidedBy: Party | null
}

export type Me = {
  name: string
  codesSetUp: boolean
  lockedUntil: string | null
  /** Whether the server has agents and keys to show */
  agents: boolean
  /** Whether the server has the dashboard's calls */
  dashboard: boolean
}

/** The server said no, and said why. */
export class Refused extends Error {
  readonly code: string
  readonly triesLeft: number | null
  readonly until: string | null
  readonly request: ApprovalRequest | null
  /** The one another device saved meanwhile */
  readonly layout: SavedLayout | null

  constructor(error: Record<string, unknown>) {
    super(
      typeof error.message === 'string' && error.message.trim()
        ? error.message
        : 'That didn’t work. Try again later.',
    )
    this.code = String(error.code)
    this.triesLeft =
      typeof error.tries_left === 'number' ? error.tries_left : null
    this.until = isTime(error.until) ? error.until : null
    this.request = isObject(error.request) ? readRequest(error.request) : null
    this.layout = this.code === 'layout_changed' ? readSaved(error) : null
  }
}

/** No answer, or none that makes sense: whatever was asked for may or may not have happened. */
export class NoAnswer extends Error {}

/** The server doesn't have this call at all, so nothing happened and trying again won't help. */
export class NotOffered extends NoAnswer {}

export async function getMe(): Promise<Me> {
  const me = await call('/site/me')
  if (typeof me.name !== 'string') throw new NoAnswer()
  return {
    name: me.name,
    codesSetUp: me.codes_set_up === true,
    lockedUntil: isTime(me.approvals_locked_until)
      ? me.approvals_locked_until
      : null,
    agents: me.agents === true,
    dashboard: me.dashboard === true,
  }
}

/**
 * Whether the server answers, and its database too. What a proxy in front says instead,
 * such as a 502, doesn't count. Any other reply in the server's own format does.
 */
export async function isThere(): Promise<boolean> {
  try {
    // Shorter than for other calls, as there's always a next try.
    await call('/site/me', undefined, 10_000)
    return true
  } catch (error) {
    return error instanceof Refused && error.code !== 'unavailable'
  }
}

export async function getRequests(
  state: 'waiting' | 'answered',
  limit: number,
  offset = 0,
) {
  const list = await call(
    `/site/requests?state=${state}&limit=${limit}&offset=${offset}`,
  )
  if (!Array.isArray(list.entries)) throw new NoAnswer()
  return {
    requests: list.entries.map(readRequest),
    hasMore: list.has_more === true,
  }
}

export async function getRequest(id: string): Promise<ApprovalRequest> {
  return readRequest(await call(path(id)))
}

export async function approve(
  id: string,
  code: string,
): Promise<ApprovalRequest> {
  return readRequest(await call(`${path(id)}/approve`, { code }))
}

export async function decline(id: string): Promise<ApprovalRequest> {
  return readRequest(await call(`${path(id)}/decline`, {}))
}

export type Setup = { secret: string; uri: string }

/** Starts setting up an authenticator app. With codes already set up, it takes one. */
export async function setUpCodes(code?: string): Promise<Setup> {
  const { secret, uri } = await call(
    '/site/codes/setup',
    code === undefined ? {} : { code },
  )
  if (
    typeof secret !== 'string' ||
    typeof uri !== 'string' ||
    !uri.startsWith('otpauth://totp/')
  )
    throw new NoAnswer()
  return { secret, uri }
}

export const confirmCodes = (code: string) => backupCodes('confirm', code)
export const newBackupCodes = (code: string) => backupCodes('backup', code)

async function backupCodes(step: string, code: string): Promise<string[]> {
  const { backup_codes: codes } = await call(`/site/codes/${step}`, { code })
  if (
    !Array.isArray(codes) ||
    codes.length === 0 ||
    !codes.every((one) => typeof one === 'string')
  )
    throw new NoAnswer()
  return codes
}

export type Key = {
  id: string
  state: string
  created: string
  expires: string
  canceled: string | null
  lastUsed: string | null
}

export type Agent = {
  id: string
  name: string
  kind: string
  disabled: string | null
  /** In the last 30 days. An older server doesn't say. */
  changes: { added: number; changed: number; deleted: number } | null
  keys: Key[]
}

export async function getAgents() {
  const list = await call('/site/agents')
  if (!Array.isArray(list.entries)) throw new NoAnswer()
  return {
    agents: list.entries.map(readAgent),
    /** What an agent connects to, if the server knows */
    address: typeof list.mcp_url === 'string' ? list.mcp_url : null,
  }
}

export const addAgent = async (name: string, kind: string) =>
  readAgent(await call('/site/agents', { name, kind }))

const agentPath = (id: string) => `/site/agents/${encodeURIComponent(id)}`

export const turnOff = async (id: string) =>
  readAgent(await call(`${agentPath(id)}/disable`, {}))

export const turnOn = async (id: string, code: string) =>
  readAgent(await call(`${agentPath(id)}/enable`, { code }))

/** Makes a key. Only this reply ever has it. */
export async function makeKey(id: string, days: number, code: string) {
  const { key, entry } = await call(`${agentPath(id)}/keys`, { days, code })
  if (typeof key !== 'string' || key === '') throw new NoAnswer()
  return { key, entry: readKey(entry) }
}

export const cancelKey = async (id: string) =>
  readKey(await call(`/site/keys/${encodeURIComponent(id)}/cancel`, {}))

export type Alert = {
  id: string
  source: string
  level: string
  message: string
  created: string
  suppressed: boolean
}

export type Reminder = {
  id: string
  goal: string
  state: string
  urgency: string
  due: string | null
  source: string
  tags: string[]
  created: string
  createdBy: Party | null
}

export type Activity = {
  /** The server gives none: it's what it says, so several can have the same. */
  id: string
  time: string
  by: Party | null
  action: string
  /** The agent's own words for what it did */
  detail: string | null
  tool: string | null
  /** Null if it's gone for good. Without text if it's in the trash. */
  entry: { id: string; type: string; text: string | null } | null
}

/** Part of a list, and where the next part starts, if there is one */
export type Part<Row> = {
  rows: Row[]
  next: string | null
  /** How many there are in all, if the server says */
  total: number | null
  /** Whether a row of the last part can come again, because new ones moved it along */
  mayRepeat: boolean
}

const atOnce = 100

export const getAlerts = (from: string | null) =>
  getPart('/site/alerts', from, readAlert)
/** The open ones */
export const getReminders = (from: string | null) =>
  getPart('/site/reminders', from, readReminder)

async function getPart<Row>(
  address: string,
  from: string | null,
  read: (value: unknown) => Row,
): Promise<Part<Row>> {
  const offset = Number(from ?? 0)
  const list = await call(`${address}?limit=${atOnce}&offset=${offset}`)
  if (!Array.isArray(list.entries)) throw new NoAnswer()
  return {
    rows: list.entries.map(read),
    next: list.has_more === true ? String(offset + list.entries.length) : null,
    total: typeof list.total === 'number' ? list.total : null,
    mayRepeat: true,
  }
}

export async function getActivity(
  from: string | null,
): Promise<Part<Activity>> {
  const before = from === null ? '' : `&before=${encodeURIComponent(from)}`
  const list = await call(`/site/activity?limit=${atOnce}${before}`)
  if (!Array.isArray(list.entries)) throw new NoAnswer()
  return {
    rows: list.entries.map(readActivity),
    next:
      list.has_more === true && typeof list.next === 'string'
        ? list.next
        : null,
    total: null,
    mayRepeat: false,
  }
}

/** Where the windows are, as the server keeps it. What's in it is for the page to check. */
export type SavedLayout = { version: string | null; layout: unknown }

export const getLayout = async () => readSaved(await call('/site/layout'))
export const saveLayout = async (version: string | null, layout: object) =>
  readSaved(await call('/site/layout', { version, layout }, undefined, 'PUT'))

/** Whether the address asks for the dashboard. */
export const asksForDashboard = (search: string) =>
  new URLSearchParams(search).has('dashboard')

/** Whether the address asks for the page for agents and their keys. */
export const asksForAgents = (search: string) =>
  new URLSearchParams(search).has('agents')

/** Whether the address asks for the codes page. */
export const asksForCodes = (search: string) =>
  new URLSearchParams(search).has('codes')

/** The request a link asks for. Anyone can write a link, so only a UUID counts. */
export function linkedId(search: string): string | null {
  const id = new URLSearchParams(search).get('request')
  if (id === null) return null
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : ''
}

const path = (id: string) => `/site/requests/${encodeURIComponent(id)}`

async function call(
  address: string,
  body?: object,
  // The server gives up on its own database after 20 seconds, and says so.
  patience = 30_000,
  method: 'POST' | 'PUT' = 'POST',
): Promise<Record<string, unknown>> {
  let response: Response
  let reply: unknown
  try {
    response = await fetch(address, {
      signal: AbortSignal.timeout(patience),
      ...(body && {
        method,
        // The last places are saved when the person leaves the page.
        keepalive: method === 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    // Every 404 that's about something else says so in JSON.
    if (response.status === 404 && !isJson(response)) throw new NotOffered()
    reply = await response.json()
  } catch (error) {
    throw error instanceof NotOffered ? error : new NoAnswer()
  }
  if (!isObject(reply)) throw new NoAnswer()
  if (response.ok) return reply
  if (isObject(reply.error)) throw new Refused(reply.error)
  throw new NoAnswer()
}

const isJson = (response: Response) =>
  response.headers.get('Content-Type')?.includes('json') === true

function readRequest(value: unknown): ApprovalRequest {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.number !== 'number' ||
    typeof value.state !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.details !== 'string' ||
    !isTime(value.created) ||
    !isTime(value.expires)
  ) {
    throw new NoAnswer()
  }
  return {
    id: value.id,
    number: value.number,
    state: value.state,
    title: value.title,
    details: value.details,
    // Only a clear "no" counts: anything else is shown as destructive.
    destructive: value.destructive !== false,
    created: value.created,
    expires: value.expires,
    requestedBy: readParty(value.requested_by),
    decided: isTime(value.decided) ? value.decided : null,
    decidedBy: readParty(value.decided_by),
  }
}

function readAgent(value: unknown): Agent {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !Array.isArray(value.keys)
  )
    throw new NoAnswer()
  const { changes } = value
  return {
    id: value.id,
    name: value.name,
    kind: String(value.kind),
    disabled: isTime(value.disabled) ? value.disabled : null,
    changes:
      isObject(changes) &&
      typeof changes.added === 'number' &&
      typeof changes.changed === 'number' &&
      typeof changes.deleted === 'number'
        ? {
            added: changes.added,
            changed: changes.changed,
            deleted: changes.deleted,
          }
        : null,
    keys: value.keys.map(readKey),
  }
}

function readKey(value: unknown): Key {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.state !== 'string' ||
    !isTime(value.created) ||
    !isTime(value.expires)
  )
    throw new NoAnswer()
  return {
    id: value.id,
    state: value.state,
    created: value.created,
    expires: value.expires,
    canceled: isTime(value.canceled) ? value.canceled : null,
    lastUsed: isTime(value.last_used) ? value.last_used : null,
  }
}

function readAlert(value: unknown): Alert {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.message !== 'string' ||
    !isTime(value.created)
  )
    throw new NoAnswer()
  return {
    id: value.id,
    source: text(value.source),
    level: text(value.level),
    message: value.message,
    created: value.created,
    suppressed: value.suppressed === true,
  }
}

function readReminder(value: unknown): Reminder {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.goal !== 'string' ||
    !isTime(value.created)
  )
    throw new NoAnswer()
  return {
    id: value.id,
    goal: value.goal,
    state: text(value.state),
    urgency: text(value.urgency),
    due: isTime(value.due) ? value.due : null,
    source: text(value.source),
    tags: Array.isArray(value.tags) ? value.tags.map(text) : [],
    created: value.created,
    createdBy: readParty(value.created_by),
  }
}

function readActivity(value: unknown): Activity {
  if (!isObject(value) || !isTime(value.time)) throw new NoAnswer()
  const { entry } = value
  const found = {
    time: value.time,
    by: readParty(value.by),
    action: text(value.action),
    detail: text(value.detail) || null,
    tool: text(value.tool) || null,
    entry:
      isObject(entry) && typeof entry.id === 'string'
        ? {
            id: entry.id,
            type: text(entry.type),
            text: text(entry.text) || null,
          }
        : null,
  }
  return { id: JSON.stringify(found), ...found }
}

const readSaved = (value: Record<string, unknown>): SavedLayout => ({
  version: typeof value.version === 'string' ? value.version : null,
  layout: value.layout ?? null,
})

const text = (value: unknown) => (typeof value === 'string' ? value : '')

function readParty(value: unknown): Party | null {
  if (!isObject(value) || typeof value.id !== 'string') return null
  return { id: value.id, basis: String(value.basis) }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}
