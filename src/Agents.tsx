// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import {
  addAgent,
  type Agent,
  cancelKey,
  getAgents,
  type Key,
  makeKey,
  type Me,
  NoAnswer,
  NotOffered,
  Refused,
  turnOff,
  turnOn,
} from './api.ts'
import { AgentName } from './AgentName.tsx'
import { CodeForm } from './CodeForm.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Folded } from './Folded.ts'
import { mayTakeFocus } from './focus.ts'
import { plainName } from './plainName.ts'
import { button, card, link, mainButton } from './styles.ts'
import { type Hold, notYourTurn, useHold } from './useHold.tsx'
import { useKeepTrying } from './waiting.ts'
import { when } from './when.ts'
import { maybeNotYou } from './wrongCode.ts'

const kinds: Record<string, string> = {
  'ai-agent': 'AI agent',
  script: 'Script',
  service: 'Service',
  human: 'Person',
}

type Props = {
  me: Me
  onMe: (changes: Partial<Me>) => void
  /** Whether a change was refused because of it */
  onSignedOut: (changing: boolean) => void
}

/** What every form here needs. One answer at a time for the whole page. */
type Shared = {
  sendingRef: RefObject<boolean>
  busy: boolean
  onBusy: (busy: boolean) => void
  onSignedOut: () => void
}

type News = { text: string; takeFocus: boolean }

type List = { agents: Agent[]; address: string | null }

/** Agents that connect with a key: adding them, turning them off and on, and their keys. */
export function Agents({ me, onMe, onSignedOut }: Props) {
  const [list, setList] = useState<List | 'loading' | 'failed'>('loading')
  // The only place a new key is ever kept
  const [made, setMade] = useState<{
    agent: string
    key: string
    entry: Key
  } | null>(null)
  /** What just happened to an agent, shown with it */
  const [news, setNews] = useState<(News & { id: string }) | null>(null)
  /** The agents whose keys and settings show */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const sendingRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const failedBefore = useRef(false)

  // Goes up whenever the list changes here or is asked for again
  const changes = useRef(0)
  /** Whether it worked. If not, what's already on the page stays. */
  const load = useCallback(async () => {
    changes.current += 1
    try {
      for (;;) {
        const before = changes.current
        const next = await getAgents()
        // Something changed meanwhile, and this reply may be from before that.
        if (before !== changes.current) continue
        setList(next)
        return true
      }
    } catch (error) {
      if (error instanceof Refused && error.code === 'signed_out')
        onSignedOut(false)
      else setList((now) => (typeof now === 'string' ? 'failed' : now))
      return false
    }
  }, [onSignedOut])
  const loadRef = useRef(load)
  useEffect(() => {
    if (me.agents) void loadRef.current()
  }, [me.agents])
  useKeepTrying(list === 'failed', load)
  const listed = typeof list !== 'string'
  useEffect(() => {
    // "Try again" is gone, and the focus with it.
    if (
      listed &&
      failedBefore.current &&
      document.activeElement === document.body
    )
      title.current?.focus()
    if (list !== 'loading') failedBefore.current = list === 'failed'
  }, [list, listed])

  const showsKey = made !== null
  const before = useRef(showsKey)
  useEffect(() => {
    if (before.current !== showsKey) title.current?.focus()
    before.current = showsKey
  }, [showsKey])

  useEffect(() => {
    // The browser may keep the page as it is for its Back button, with the key on it.
    const leave = () => flushSync(() => setMade(null))
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])

  const heading = (text: ReactNode, hidden = false) => (
    <h1
      ref={title}
      tabIndex={-1}
      className={hidden ? 'sr-only' : 'text-2xl font-semibold'}
    >
      {text}
    </h1>
  )

  if (!me.agents) {
    return (
      <>
        {/* The top of the page shows it already. */}
        {heading('Agent registration and keys', true)}
        <p className="mt-2">
          This server can’t show your agents here yet. Ask whoever runs it to
          update it.
        </p>
        <Back />
      </>
    )
  }

  if (made) {
    const address = typeof list === 'string' ? null : list.address
    return (
      <div className="max-w-2xl">
        {heading(
          <>
            The new key for <AgentName name={made.agent} />
          </>,
        )}
        <p className="mt-2 font-semibold">
          Copy it now. It’s shown only this once.
        </p>
        <div className={`${card()} mt-4`}>
          <h2 className="font-semibold">Key</h2>
          <p className="mt-1 font-mono wrap-anywhere">
            {made.key} <CopyButton name="Copy key" text={made.key} />
          </p>
          {address !== null && (
            <>
              <h2 className="mt-3 font-semibold">Address to connect to</h2>
              <Address address={address} />
            </>
          )}
        </div>
        <p className="mt-4">
          Put it in the settings of the agent, where it asks for a key or token.
          It works until {when(made.entry.expires)}.
        </p>
        {address !== null &&
          plainAddress.test(address) &&
          plainName.test(made.agent) && (
            <ForClaudeCode agent={made.agent} address={address} />
          )}
        <p className="mt-2">
          Anyone who has the key can use your Awareness as this agent, so don’t
          paste it into a chat. If someone else may have seen it, cancel it here
          and make a new one.
        </p>
        <button
          type="button"
          className={`${mainButton()} mt-4`}
          onClick={() => {
            setMade(null)
            void load()
          }}
        >
          Done
        </button>
      </div>
    )
  }

  // An older server doesn't count them.
  const counted =
    typeof list !== 'string' &&
    list.agents.some((agent) => agent.changes !== null)
  const shared = {
    sendingRef,
    busy,
    onBusy: setBusy,
    onSignedOut: () => onSignedOut(true),
  }
  const unfold = (id: string, show = true) =>
    setOpen((now) => {
      const next = new Set(now)
      if (show) next.add(id)
      else next.delete(id)
      return next
    })
  const tell = (id: string, now: News) => {
    setNews({ id, ...now })
    // It's said in there.
    unfold(id)
  }
  const changeAgents = (to: (agents: Agent[]) => Agent[]) => {
    changes.current += 1
    setList((now) =>
      typeof now === 'string' ? now : { ...now, agents: to(now.agents) },
    )
  }
  const changeAgent = (id: string, to: (agent: Agent) => Agent) =>
    changeAgents((agents) =>
      agents.map((one) => (one.id === id ? to(one) : one)),
    )

  return (
    <>
      {/* The top of the page shows it already. */}
      {heading('Agent registration and keys', true)}
      <About
        address={typeof list === 'string' ? null : list.address}
        // Someone new here needs it.
        isNew={typeof list !== 'string' && list.agents.length === 0}
      />
      {me.lockedUntil !== null && (
        <p role="alert" className={`${card(true)} mt-4`}>
          There were five wrong codes in a row, so codes don’t work until{' '}
          {when(me.lockedUntil)}. {maybeNotYou} You can still turn agents off
          and cancel keys.
        </p>
      )}
      {list === 'loading' && <output className="mt-5 block">Loading…</output>}
      {list === 'failed' && (
        <>
          <p role="alert" className="mt-5">
            Your agents couldn’t be loaded. This page keeps trying.
          </p>
          <button
            type="button"
            className={`${button} mt-2`}
            onClick={() => {
              setList('loading')
              void load()
            }}
          >
            Try again
          </button>
        </>
      )}
      {typeof list !== 'string' && (
        <>
          <AddAgent
            shared={shared}
            onAdded={(agent, takeFocus) => {
              changeAgents((agents) =>
                [...agents, agent].toSorted((a, b) =>
                  a.name < b.name ? -1 : 1,
                ),
              )
              tell(agent.id, {
                text: 'Added. Now make a key for it.',
                takeFocus,
              })
            }}
            onReload={load}
          />
          {list.agents.length === 0 ? (
            <p className="mt-5">You have no agents here yet.</p>
          ) : (
            <table className="mt-5 w-full border-separate border-spacing-0 rounded-2xl border border-line bg-surface text-left shadow-sm">
              <caption className="mb-2 text-left">
                <h2 className="text-xl font-semibold">Your agents</h2>
              </caption>
              <thead className="text-sm text-quiet">
                <tr>
                  <th scope="col" className={cell}>
                    Agent
                  </th>
                  <th scope="col" className={midCell}>
                    Type
                  </th>
                  <th scope="col" className={cell}>
                    On
                  </th>
                  <th scope="col" className={midCell}>
                    Last active
                  </th>
                  {counted && (
                    <th scope="col" className={midCell}>
                      Entries, last 30 days:
                      <br />
                      new / changed / deleted
                    </th>
                  )}
                  <th scope="col" className={midCell}>
                    Working keys
                  </th>
                  <th scope="col" className={cell}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              {list.agents.map((agent) => (
                <AgentRow
                  key={agent.id}
                  agent={agent}
                  counted={counted}
                  open={open.has(agent.id)}
                  onOpen={(show) => unfold(agent.id, show)}
                  me={me}
                  onMe={onMe}
                  shared={shared}
                  news={news?.id === agent.id ? news : null}
                  onNews={(now) => tell(agent.id, now)}
                  onChange={(to) => changeAgent(agent.id, to)}
                  onReload={load}
                  onMade={(key, entry) => {
                    // In the list right away, so it can be canceled whatever happens next
                    changeAgent(agent.id, (now) => ({
                      ...now,
                      keys: [entry, ...now.keys],
                    }))
                    setNews(null)
                    setMade({ agent: agent.name, key, entry })
                  }}
                />
              ))}
            </table>
          )}
        </>
      )}
      <Back />
    </>
  )
}

/** What doesn't change, folded away for those who know it */
function About({ address, isNew }: { address: string | null; isNew: boolean }) {
  return (
    // React sets it only when it changes, so what the person does stays.
    <details className="mt-2 max-w-2xl" open={isNew}>
      <summary className={`${link} py-1`}>
        How keys work{address !== null && ', and where to connect'}
      </summary>
      <p className="mt-2">
        <b>Give each agent its own key.</b> Awareness then knows which one did
        what, and you can stop one without stopping the others. If you run
        several Claude Code agents, add each one here, for example dev-website
        and qa-website.
      </p>
      <p className="mt-2">
        An app can also connect without a key, by signing in as you. Awareness
        then sees only the app: agents that share it look like one.
      </p>
      {address !== null && (
        <>
          <p className="mt-2">They all connect to this address:</p>
          <Address address={address} />
        </>
      )}
    </details>
  )
}

// These go into commands as they are, so nothing a shell could read as more than that
const plainAddress = /^https?:\/\/[\w.:/-]+$/
const guide =
  'https://github.com/cmeans/mcp-awareness/blob/main/docs/auth-setup.md#mcp-awareness-key'

/** The commands never contain the key, or it would stay in the terminal's history. */
function ForClaudeCode({ agent, address }: { agent: string; address: string }) {
  const save = `mcp-awareness-key save --agent ${agent} --server ${address}`
  const settings = JSON.stringify({
    type: 'http',
    url: address,
    headersHelper: `mcp-awareness-key headers --agent ${agent}`,
  })
  const connect = `claude mcp add-json awareness '${settings}'`
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-accent underline">
        If the agent runs in Claude Code
      </summary>
      <p className="mt-2">
        Two commands keep the key in your computer’s password store, where
        Claude Code gets it each time it connects. They need a small program,
        mcp-awareness-key:{' '}
        <a
          href={guide}
          target="_blank"
          rel="noreferrer"
          className="text-accent underline"
        >
          how to install it (opens a new tab)
        </a>
        . On Windows, or if several agents start in the same folder or repo (its
        worktrees too), follow that guide in place of step 2.
      </p>
      <ol className="mt-2 grid list-decimal gap-3 pl-5">
        <li>
          Run this. When it asks for the key, copy the key above and paste it;
          it won’t show.
          <Command name="Copy the command that saves the key" text={save} />
        </li>
        <li>
          The first time only: connect Claude Code, in the folder where you
          start this agent.
          <Command
            name="Copy the command that connects Claude Code"
            text={connect}
          />
          If it says that awareness already exists, that folder still connects
          the old way, or as another agent. If it shouldn’t, remove that first,
          then run the command above again:
          <Command
            name="Copy the command that removes the old connection"
            text="claude mcp remove awareness -s local"
          />
        </li>
      </ol>
    </details>
  )
}

function Command({ name, text }: { name: string; text: string }) {
  return (
    <p className="mt-1 font-mono text-sm wrap-anywhere">
      <code>{text}</code> <CopyButton name={name} text={text} />
    </p>
  )
}

function Address({ address }: { address: string }) {
  return (
    <p className="mt-1 font-mono wrap-anywhere">
      {address} <CopyButton name="Copy address" text={address} />
    </p>
  )
}

function Back() {
  return (
    <p className="mt-5">
      <a href="/" className={link}>
        Back to your approvals
      </a>
    </p>
  )
}

const cell = 'px-3 py-3 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5'
/** Left out where it's too narrow, as on a phone held upright: it's below the name there, or with the keys and settings, except the number of working keys. */
const midCell = `${cell} max-[45rem]:hidden`
/** Left out where it's too narrow: it's below the key there. */
const keyCell = 'pr-4 font-medium max-[45rem]:hidden [td]:font-normal'
const iconButton =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-accent hover:bg-page aria-expanded:bg-page'

type RowProps = {
  agent: Agent
  /** Whether the server counts what agents change */
  counted: boolean
  open: boolean
  onOpen: (open: boolean) => void
  me: Me
  onMe: (changes: Partial<Me>) => void
  shared: Shared
  news: News | null
  onNews: (news: News) => void
  onChange: (to: (agent: Agent) => Agent) => void
  /** See how things are now, and say whether that worked */
  onReload: () => Promise<boolean>
  onMade: (key: string, entry: Key) => void
}

/** An agent in the table, and below it its keys and settings */
function AgentRow({
  agent,
  counted,
  open,
  onOpen,
  me,
  onMe,
  shared,
  news,
  onNews: tell,
  onChange,
  onReload,
  onMade,
}: RowProps) {
  const id = useId()
  const [days, setDays] = useState(90)
  const title = useRef<HTMLHeadingElement>(null)
  const section = useRef<HTMLElement>(null)
  const onNews = (text: string) =>
    tell({ text, takeFocus: mayTakeFocus(section.current) })
  useEffect(() => {
    // The button that was pressed is gone, or the agent is new.
    if (!news?.takeFocus) return
    title.current?.focus()
    // What it says, and what to do next, is below the name.
    section.current?.scrollIntoView({ block: 'nearest' })
  }, [news, section])

  const codeForm = {
    ...shared,
    backupWorks: true,
    inline: true,
    onMe: (changes: Partial<Me>) => {
      onMe(changes)
      // The form goes away, so this takes the focus.
      if (changes.lockedUntil) onNews('There were too many wrong codes.')
    },
  }

  const formId = (name: string) => `${id}-${name}`
  /** What went wrong is mostly said in the form, and it may have been folded away meanwhile. */
  const shown = async (name: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      onOpen(true)
      const details = document.getElementById(formId(name))
      // Whether there's a new key is said above, and what to do before making another.
      const saidAbove =
        name === 'make' && isUnsure(error) && !(error instanceof NotOffered)
      if (details instanceof HTMLDetailsElement && !saidAbove) {
        const unfold = () => (details.open = true)
        // Once it's open, the field for the code takes the focus. It mustn't from elsewhere.
        if (mayTakeFocus(details)) unfold()
        else requestAnimationFrame(unfold)
      }
      throw error
    }
  }

  /** Shows one of the forms below, ready to use. */
  const start = (name: string) => {
    // Right away: a phone shows its keyboard only during the tap itself.
    flushSync(() => onOpen(true))
    const details = document.getElementById(formId(name))
    if (!(details instanceof HTMLDetailsElement)) return
    details.open = true
    // Never the button that does it, or a key held down would press that too.
    const field = details.querySelector('input')
    const on = field ?? details.querySelector('summary')
    on?.focus()
    details.scrollIntoView({ block: 'nearest' })
  }

  const off = agent.disabled !== null
  const kind = kinds[agent.kind] ?? 'Agent'
  const last = lastActive(agent)
  const works = (key: Key) => key.state === 'working'
  const working = agent.keys.filter(works)
  const earlier = agent.keys.filter((key) => !works(key))

  const withCode = (form: ReactNode) =>
    me.lockedUntil !== null ? (
      <p className="mt-2">Codes don’t work until {when(me.lockedUntil)}.</p>
    ) : me.codesSetUp ? (
      form
    ) : (
      <p className="mt-2">
        This takes a code from an authenticator app.{' '}
        <a href="/?codes" className={link}>
          Set up codes
        </a>
      </p>
    )

  const toggle = off ? 'Turn on' : 'Turn off'

  return (
    <tbody>
      <tr className="align-middle *:border-t *:border-line">
        <th scope="row" className={`${cell} font-normal max-sm:w-full`}>
          <h3
            id={`${id}-name`}
            ref={title}
            tabIndex={-1}
            className="font-semibold"
          >
            <AgentName name={agent.name} />
          </h3>
          <div className="text-sm text-quiet min-[45rem]:hidden">
            <p>{kind}</p>
            <p>
              {last === undefined
                ? 'Never active'
                : `Last active ${when(last)}`}
            </p>
          </div>
        </th>
        <td className={`${midCell} whitespace-nowrap`}>{kind}</td>
        <td className={`${cell} py-1`}>
          {/* It shows how things are: they change only once the form below is sent. */}
          <label
            title={toggle}
            className="-ml-3 grid size-11 cursor-pointer place-items-center"
          >
            <span className="sr-only">
              <AgentName name={agent.name} /> is on
            </span>
            <input
              id={`${formId(off ? 'on' : 'off')}-opener`}
              type="checkbox"
              checked={!off}
              onChange={() => start(off ? 'on' : 'off')}
              className="size-5 cursor-pointer accent-accent"
            />
          </label>
        </td>
        <td className={midCell}>{last === undefined ? 'Never' : when(last)}</td>
        {counted && (
          <td className={midCell}>
            {agent.changes
              ? `${agent.changes.added} / ${agent.changes.changed} / ${agent.changes.deleted}`
              : 'Not known'}
          </td>
        )}
        <td className={midCell}>{off ? 0 : working.length}</td>
        <td className={`${cell} py-1`}>
          <div className="flex justify-end">
            {!off && (
              <button
                id={`${formId('make')}-opener`}
                type="button"
                title="New key"
                className={iconButton}
                onClick={() => start('make')}
              >
                <Icon>
                  <circle cx="7.5" cy="15.5" r="4.5" />
                  <path d="m10.7 12.3 8.8-8.8M15 8l3.5 3.5" />
                </Icon>
                <span className="sr-only">
                  New key for <AgentName name={agent.name} />
                </span>
              </button>
            )}
            <button
              type="button"
              title="Manage"
              aria-expanded={open}
              aria-controls={`${id}-more`}
              className={iconButton}
              onClick={() => onOpen(!open)}
            >
              <Icon>
                <path d="M3 7h9M18 7h3M3 17h3M12 17h9" />
                <circle cx="15" cy="7" r="3" />
                <circle cx="9" cy="17" r="3" />
              </Icon>
              <span className="sr-only">
                Manage <AgentName name={agent.name} />
              </span>
            </button>
          </div>
        </td>
      </tr>
      <tr id={`${id}-more`} hidden={!open}>
        <td colSpan={counted ? 7 : 6} className="px-4 pb-5 sm:px-5">
          <Folded value={!open}>
            <section
              ref={section}
              className="scroll-mt-20 border-l-4 border-accent pl-4"
              aria-labelledby={`${id}-name`}
            >
              <output className="block font-medium not-empty:mb-2">
                {news?.text}
              </output>
              <p>
                {agent.disabled !== null && (
                  <>
                    <b>
                      Turned off {when(agent.disabled)}: none of its keys work
                      until you turn it on
                    </b>
                    .{' '}
                  </>
                )}
                {/* The table has it where there's room. */}
                {agent.changes && (
                  <span className="min-[45rem]:hidden">
                    Entries in the last 30 days: {inWords(agent.changes)}.
                  </span>
                )}
              </p>

              <div>
                {off ? (
                  <Form key="on" id={formId('on')} title="Turn on">
                    {withCode(
                      <>
                        <p className="mt-1 mb-3">
                          Its keys work again, except those that were canceled
                          or have ended.
                        </p>
                        <CodeForm
                          {...codeForm}
                          action="Turn it on"
                          onSubmit={(code) =>
                            shown('on', async () => {
                              const after = await turnOn(agent.id, code)
                              onChange(() => after)
                              onNews('It’s on.')
                            })
                          }
                          unsure="No clear answer came back. Try again with a new code."
                        />
                      </>,
                    )}
                  </Form>
                ) : (
                  <>
                    <Form key="make" id={formId('make')} title="Make a new key">
                      {withCode(
                        <CodeForm
                          {...codeForm}
                          action="Make the key"
                          onSubmit={(code) =>
                            shown('make', async () => {
                              try {
                                const { key, entry } = await makeKey(
                                  agent.id,
                                  days,
                                  code,
                                )
                                onMade(key, entry)
                              } catch (error) {
                                if (!(error instanceof Refused)) throw error
                                if (error.code !== 'agent_off') throw error
                                await onReload()
                                onNews(
                                  'It was turned off meanwhile, so no key was made. Turn it on first.',
                                )
                              }
                            })
                          }
                          onUnsure={async () =>
                            onNews(
                              (await onReload())
                                ? 'No clear answer came back. If there’s a new key below, nobody has seen it: cancel it, then make another.'
                                : 'No clear answer came back, and there may be a new key that nobody has seen. Load this page again and look for it before you make another.',
                            )
                          }
                        >
                          <label
                            htmlFor={`${id}-days`}
                            className="block font-medium"
                          >
                            How long it works
                          </label>
                          <select
                            id={`${id}-days`}
                            value={days}
                            onChange={(event) =>
                              setDays(Number(event.target.value))
                            }
                            className={`${field} max-sm:mb-4`}
                          >
                            <option value={30}>30 days</option>
                            <option value={90}>90 days</option>
                            <option value={365}>A year</option>
                          </select>
                        </CodeForm>,
                      )}
                    </Form>
                    <Form key="off" id={formId('off')} title="Turn off">
                      <div className="sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
                        <p className="mt-1">
                          All its keys stop working at once. You can turn it on
                          again with a code.
                        </p>
                        <Action
                          shared={shared}
                          action="Turn it off"
                          onRun={() =>
                            shown('off', async () => {
                              const after = await turnOff(agent.id)
                              onChange(() => after)
                              onNews('It’s off.')
                            })
                          }
                        />
                      </div>
                    </Form>
                  </>
                )}
              </div>
              {working.length === 0 && (
                <p>
                  No working keys.{' '}
                  {!off && (
                    <button
                      type="button"
                      className={link}
                      onClick={() => start('make')}
                    >
                      Make a key
                    </button>
                  )}
                </p>
              )}
              {working.length > 0 && (
                <table className="w-full text-left">
                  <caption className="sr-only">Keys</caption>
                  <thead className="text-sm text-quiet">
                    <tr>
                      <th scope="col" className="font-medium">
                        Key
                      </th>
                      <th scope="col" className={keyCell}>
                        Last used
                      </th>
                      <th scope="col" className={keyCell}>
                        Made
                      </th>
                      <th scope="col" className={keyCell}>
                        Ends
                      </th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  {working.map((key) => (
                    <tbody key={key.id}>
                      <tr className="*:border-t *:border-line">
                        <td className="pr-4">
                          <span className="font-mono text-[0.9em]">
                            {key.id}
                          </span>
                          <div className="text-sm text-quiet min-[45rem]:hidden">
                            <p>
                              {key.lastUsed === null
                                ? 'Never used'
                                : `Last used ${when(key.lastUsed)}`}
                            </p>
                            <p>Made {when(key.created)}</p>
                            <p>Ends {when(key.expires)}</p>
                          </div>
                        </td>
                        <td className={keyCell}>
                          {key.lastUsed === null ? 'Never' : when(key.lastUsed)}
                        </td>
                        <td className={keyCell}>{when(key.created)}</td>
                        <td className={keyCell}>{when(key.expires)}</td>
                        <td>
                          <button
                            id={`${formId(key.id)}-opener`}
                            type="button"
                            title="Cancel key"
                            aria-label={`Cancel key ${key.id}`}
                            className={`${iconButton} ml-auto`}
                            onClick={() => start(key.id)}
                          >
                            <Icon>
                              <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                            </Icon>
                          </button>
                        </td>
                      </tr>
                      <tr>
                        {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- a cell with a form in it, not a control */}
                        <td colSpan={5}>
                          <Form id={formId(key.id)} title="Cancel key">
                            <div className="sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
                              <p>
                                Whatever uses it stops working at once. This
                                can’t be undone.
                              </p>
                              <Action
                                shared={shared}
                                action="Cancel this key"
                                destructive
                                onRun={() =>
                                  shown(key.id, async () => {
                                    const after = await cancelKey(key.id)
                                    onChange((now) => ({
                                      ...now,
                                      keys: now.keys.map((one) =>
                                        one.id === after.id ? after : one,
                                      ),
                                    }))
                                    onNews('The key is canceled.')
                                  })
                                }
                              />
                            </div>
                          </Form>
                        </td>
                      </tr>
                    </tbody>
                  ))}
                </table>
              )}
              {earlier.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer py-1 font-medium">
                    Earlier keys ({earlier.length})
                  </summary>
                  <ul className="space-y-1 text-sm text-quiet">
                    {earlier.map((key) => (
                      <li key={key.id}>
                        <span className="font-mono">{key.id}</span>:{' '}
                        {key.state === 'canceled'
                          ? `canceled${key.canceled ? ` ${when(key.canceled)}` : ''}`
                          : `ended ${when(key.expires)}`}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          </Folded>
        </td>
      </tr>
    </tbody>
  )
}

const field =
  'mt-1 block w-full max-w-60 rounded-xl border border-quiet bg-page px-3 py-2'

/** What a button in a table opens. Its title closes it. */
function Form({
  id,
  title,
  children,
}: {
  /** The button's is this with "-opener" */
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <details id={id} className="pb-4 not-open:hidden">
      <summary
        className={`${link} py-1`}
        onClick={(event) => {
          event.preventDefault()
          const details = event.currentTarget.parentElement
          if (details instanceof HTMLDetailsElement) details.open = false
          // It's out of sight now, and the focus must not go with it.
          document.getElementById(`${id}-opener`)?.focus()
        }}
      >
        {title}
      </summary>
      {children}
    </details>
  )
}

const lastActive = (agent: Agent) =>
  agent.keys
    .flatMap(({ lastUsed }) => (lastUsed === null ? [] : [lastUsed]))
    .toSorted((a, b) => Date.parse(b) - Date.parse(a))[0]

const inWords = ({ added, changed, deleted }: NonNullable<Agent['changes']>) =>
  added + changed + deleted === 0
    ? 'none'
    : `${added} new, ${changed} changed, ${deleted} deleted`

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 fill-none stroke-current stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

/** Something that takes no code */
function Action({
  shared,
  action,
  destructive = false,
  onRun,
}: {
  shared: Shared
  action: string
  destructive?: boolean
  onRun: () => Promise<void>
}) {
  const [problem, setProblem] = useState('')
  // It's over.
  if (problem === notYourTurn && !shared.busy) setProblem('')
  const hold = useHold()
  return (
    <>
      <p
        role="alert"
        tabIndex={-1}
        className="font-medium text-critical not-empty:mt-2"
      >
        {problem}
      </p>
      {hold.notice}
      <button
        type="button"
        className={`${mainButton(destructive)} my-2`}
        aria-disabled={shared.busy}
        onClick={() =>
          send(
            shared,
            hold,
            (text) => setProblem(text),
            onRun,
            async () =>
              'No clear answer came back. Try again: doing it twice does no harm.',
          )
        }
      >
        {action}
      </button>
    </>
  )
}

function AddAgent({
  shared,
  onAdded,
  onReload,
}: {
  shared: Shared
  onAdded: (agent: Agent, takeFocus: boolean) => void
  onReload: () => Promise<boolean>
}) {
  const id = useId()
  const [name, setName] = useState('')
  const [kind, setKind] = useState('ai-agent')
  const [problem, setProblem] = useState('')
  // It's over.
  if (problem === notYourTurn && !shared.busy) setProblem('')
  // Whether the problem is the name
  const [badName, setBadName] = useState(false)
  const hold = useHold()
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  return (
    <section className={`${card()} mt-5`}>
      <h2 className="text-xl font-semibold">Add an agent</h2>
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const typed = name.trim()
          if (typed === '') {
            setProblem('Type a name first.')
            setBadName(true)
            input.current?.focus()
            return
          }
          void send(
            shared,
            hold,
            (text, notSent = false) => {
              setProblem(text)
              setBadName(text !== '' && !notSent)
              if (text && !notSent && mayTakeFocus(form.current))
                input.current?.focus()
            },
            async () => {
              const agent = await addAgent(typed, kind)
              // Unless the next one was typed already
              setName((now) => (now.trim() === typed ? '' : now))
              onAdded(agent, mayTakeFocus(form.current))
            },
            async () =>
              (await onReload())
                ? 'No clear answer came back. See if it’s in the list before you try again.'
                : 'No clear answer came back. Load this page again, and see if it’s in the list.',
          )
        }}
      >
        <p id={`${id}-hint`} className="text-sm text-quiet">
          Like dev-website. You can’t rename or delete it later.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="w-full max-w-60">
            <label htmlFor={`${id}-name`} className="block font-medium">
              Name
            </label>
            <input
              id={`${id}-name`}
              ref={input}
              value={name}
              onChange={(event) => {
                // What's held has the old one.
                hold.stop()
                setName(event.target.value)
              }}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={badName}
              aria-describedby={`${id}-hint ${id}-problem`}
              className={`${field} font-mono`}
            />
          </div>
          <div>
            <label htmlFor={`${id}-kind`} className="block font-medium">
              Type
            </label>
            <select
              id={`${id}-kind`}
              value={kind}
              onChange={(event) => {
                hold.stop()
                setKind(event.target.value)
              }}
              className={`${field} min-h-[2.625rem]`}
            >
              <option value="ai-agent">AI agent</option>
              <option value="script">Script</option>
              <option value="service">Service</option>
            </select>
          </div>
          <button
            type="submit"
            className={`${mainButton()}`}
            aria-disabled={shared.busy}
          >
            Add
          </button>
        </div>
        <p
          id={`${id}-problem`}
          role="alert"
          tabIndex={-1}
          className="font-medium text-critical not-empty:mt-2"
        >
          {problem}
        </p>
        {hold.notice}
      </form>
    </section>
  )
}

const isUnsure = (error: unknown) =>
  !(error instanceof Refused) || error.code === 'unavailable'

const words: Record<string, string> = {
  bad_name:
    'That name can’t be used. It needs lowercase letters, digits, dots, hyphens or underscores, at most 64 of them, and starts with a letter or digit.',
  name_taken: 'There’s already an agent with that name.',
  too_many_agents:
    'You have 100 agents, and that’s the most there can be. Use one you no longer need.',
  not_found: 'It isn’t there any more. Load this page again.',
}

/** Does one thing at a time, and says what went wrong. */
async function send(
  { sendingRef, onBusy, onSignedOut }: Shared,
  hold: Hold,
  onProblem: (text: string, notSent?: boolean) => void,
  run: () => Promise<void>,
  /** What to say when it may or may not have happened */
  unsure: () => Promise<string>,
) {
  if (sendingRef.current) {
    if (!hold.isMine()) onProblem(notYourTurn, true)
    return
  }
  sendingRef.current = true
  hold.setMine(true)
  onBusy(true)
  onProblem('')
  try {
    const notSent = await hold.ready()
    if (notSent) onProblem(notSent.text, true)
    else await run()
  } catch (error) {
    if (error instanceof Refused && error.code === 'signed_out') onSignedOut()
    else if (isUnsure(error)) {
      if (!(error instanceof Refused || error instanceof NoAnswer))
        console.error(error)
      onProblem(await unsure())
    } else if (error instanceof Refused)
      onProblem(words[error.code] ?? error.message)
  }
  sendingRef.current = false
  hold.setMine(false)
  onBusy(false)
}
