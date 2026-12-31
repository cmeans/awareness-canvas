// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
// @vitest-environment node

// The scripts in the label and gate workflows decide whether a pull request can merge.
// The release workflow's last step is here too. These run them as they are, against the
// stand-in for `gh` in gh.mjs.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

const workflow = (name: string) =>
  readFileSync(`.github/workflows/${name}`, 'utf8')

/** The step with this name: its script, and what its variables are set to. */
function step(file: string, name: string) {
  const [, after = ''] = workflow(file).split(`- name: ${name}\n`)
  const [before = '', script = ''] = after.split(' run: |\n')
  const lines = script.split('\n')
  const end = lines.findIndex((line) => /^ {0,9}\S/.test(line))
  return {
    env: [...before.matchAll(/^ {10}(\w+): \$\{\{ (.+) \}\}$/gm)],
    code: lines
      .slice(0, end === -1 ? undefined : end)
      .map((line) => line.slice(10))
      .join('\n'),
  }
}

type World = {
  head: string
  labels: string[]
  statuses: { sha: string; context: string; state: string }[]
  comments: string[]
  /** The tags that have a release, drafts too */
  releases: string[]
  /** What `gh release create` was given */
  created?: string[]
  runs: { head_sha: string; conclusion: string | null }[]
  /** How many times each kind of call fails first */
  failures: { post?: number; read?: number; status?: number }
  /** What went wrong in the stand-in itself */
  problem?: string
  /** What changes on GitHub right after the first status is posted */
  afterPost?: Partial<World>
}

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'workflows-'))
  copyFileSync('.github/tests/gh.mjs', join(folder, 'gh'))
  // Or bash would skip it and find the real one.
  chmodSync(join(folder, 'gh'), 0o755)
  // The scripts wait between tries.
  writeFileSync(join(folder, 'sleep'), '#!/bin/sh\n', { mode: 0o755 })
})
afterEach(() => rmSync(folder, { recursive: true }))

const repo = 'example/repo'

/** Runs a step for this event. A variable set from anything else in it is an error. */
function run(
  { env, code }: ReturnType<typeof step>,
  start: Partial<World>,
  event: Record<string, string>,
  cwd = folder,
) {
  const known: Record<string, string> = {
    'secrets.GITHUB_TOKEN': 'made-up',
    'github.token': 'made-up',
    'github.repository': repo,
    'github.event.pull_request.number': '1',
    ...event,
  }
  const variables = env.map(([, name = '', from = '']) => {
    const value = known[from]
    if (value === undefined) throw new Error(`${name} is set from ${from}`)
    return [name, value]
  })
  const file = join(folder, 'world.json')
  const world: World = {
    head: 'new',
    labels: [],
    statuses: [],
    comments: [],
    releases: [],
    runs: [],
    failures: {},
    ...start,
  }
  writeFileSync(file, JSON.stringify(world))
  // As GitHub does. Without startup files, `gh` can only be the stand-in.
  const { status, stderr } = spawnSync(
    'bash',
    ['--noprofile', '--norc', '-e', '-c', code],
    {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: `${folder}:${process.env.PATH}`,
        GH_WORLD: file,
        ...Object.fromEntries(variables),
      },
    },
  )
  const after = JSON.parse(readFileSync(file, 'utf8')) as World
  expect(after.problem, stderr).toBeUndefined()
  return {
    ok: status === 0,
    labels: after.labels,
    comments: after.comments,
    created: after.created,
    gate: after.statuses
      .filter((one) => one.context === 'QA Gate')
      .map((one) => `${one.sha} ${one.state}`),
  }
}

const approved = ['QA Approved']
const labelsInEvent = 'toJSON(github.event.pull_request.labels.*.name)'

describe('qa-gate.yml', () => {
  const gate = (action: string, label: string, start: Partial<World> = {}) =>
    run(step('qa-gate.yml', 'Set QA status'), start, {
      'github.event.action': action,
      'github.event.label.name': label,
      'github.event.pull_request.head.sha': 'new',
    })

  test.each(['opened', 'synchronize', 'reopened'])(
    '%s: pending, even with the approval still on',
    (action) => {
      expect(gate(action, '', { labels: approved }).gate).toEqual([
        'new pending',
      ])
    },
  )

  test('the approval turns it green', () => {
    expect(gate('labeled', 'QA Approved', { labels: approved })).toMatchObject({
      ok: true,
      gate: ['new success'],
    })
  })

  test('taking the approval off turns it back', () => {
    expect(gate('unlabeled', 'QA Approved').gate).toEqual(['new pending'])
  })

  test('another label is no approval', () => {
    const { gate: posted } = gate('labeled', 'Awaiting CI', {
      labels: [...approved, 'Awaiting CI'],
    })
    expect(posted).toEqual([])
    expect(gate('labeled', 'Awaiting CI').gate).toEqual(['new pending'])
    expect(gate('labeled', 'qa approved').gate).toEqual(['new pending'])
  })

  test('an approval of an older commit doesn’t count', () => {
    const start = { head: 'newer', labels: approved }
    expect(gate('labeled', 'QA Approved', start).gate).toEqual([])
  })

  test.each<[string, Partial<World>, boolean]>([
    ['the label comes off', { labels: [] }, true],
    ['a commit lands', { head: 'newer' }, true],
    // This run fails too, so that someone sees it.
    ['GitHub stops answering', { failures: { read: 1 } }, false],
  ])('%s meanwhile: green is taken back', (_, afterPost, ok) => {
    const start = { labels: approved, afterPost }
    expect(gate('labeled', 'QA Approved', start)).toMatchObject({
      ok,
      gate: ['new success', 'new pending'],
    })
  })

  test('an unreadable pull request changes nothing, and fails', () => {
    const start = { labels: approved, failures: { read: 1 } }
    expect(gate('labeled', 'QA Approved', start)).toMatchObject({
      ok: false,
      gate: [],
    })
  })

  test('taking the approval off works even when nothing can be read', () => {
    const start = { failures: { read: 1 } }
    expect(gate('unlabeled', 'QA Approved', start).gate).toEqual([
      'new pending',
    ])
  })

  test('an approval that’s already gone again never turns it green', () => {
    expect(gate('labeled', 'QA Approved').gate).toEqual(['new pending'])
  })

  test('tries three times to post', () => {
    const push = (post: number) =>
      gate('synchronize', '', { failures: { post } })
    expect(push(2)).toMatchObject({ ok: true, gate: ['new pending'] })
    expect(push(3)).toMatchObject({ ok: false, gate: [] })
  })
})

describe('pr-labels.yml', () => {
  const push = (start: Partial<World>) =>
    run(step('pr-labels.yml', 'Reset labels on new push'), start, {})
  const green = [{ sha: 'new', context: 'QA Gate', state: 'success' }]

  test('a push takes the approval off, and turns the gate back', () => {
    expect(push({ labels: approved })).toMatchObject({
      ok: true,
      labels: ['Awaiting CI'],
      gate: ['new pending'],
    })
  })

  test('a push finds the gate green without an approval', () => {
    const start = { labels: ['Awaiting CI'], statuses: green }
    expect(push(start).gate).toEqual(['new success', 'new pending'])
    expect(push({ failures: { status: 1 } }).gate).toEqual(['new pending'])
    expect(push({}).gate).toEqual([])
  })

  test('a push takes off every label of the last round, and no other', () => {
    const labels = [
      'CI Failed',
      'Ready for QA',
      'Ready for QA Signoff',
      'QA Failed',
      'bug',
    ]
    expect(push({ labels })).toMatchObject({
      labels: ['bug', 'Awaiting CI'],
      comments: [],
    })
  })

  test('tries three times to turn the gate back', () => {
    const start = { labels: approved, failures: { post: 2 } }
    expect(push(start)).toMatchObject({ ok: true, gate: ['new pending'] })
  })

  test('a push during QA says so', () => {
    const { labels, comments } = push({ labels: ['QA Active', 'Dev Active'] })
    expect(labels).toEqual(['Dev Active', 'Awaiting CI'])
    expect(comments).toHaveLength(1)
  })

  test('an unreadable pull request changes nothing, and fails', () => {
    const start = { labels: approved, failures: { read: 1 } }
    expect(push(start)).toMatchObject({ ok: false, labels: approved, gate: [] })
  })

  test('a gate that can’t be turned back fails the job, after the labels', () => {
    const start = { labels: approved, failures: { post: 3 } }
    expect(push(start)).toMatchObject({ ok: false, labels: ['Awaiting CI'] })
  })

  const devDoneRun = (start: Partial<World>) =>
    run(step('pr-labels.yml', 'Transition after Dev Active removed'), start, {
      'github.event.pull_request.head.sha': 'new',
    })
  const devDone = (labels: string[], runs: World['runs']) =>
    devDoneRun({ labels, runs }).labels

  test.each([
    ['success', 'new', ['Ready for QA']],
    ['failure', 'new', ['Awaiting CI']],
    [null, 'new', ['Awaiting CI']],
    ['success', 'old', ['Awaiting CI']],
  ])(
    'Dev Active comes off, with CI %s on the %s commit',
    (conclusion, head_sha, labels) => {
      const runs = [{ head_sha, conclusion }]
      expect(devDone(['Awaiting CI'], runs)).toEqual(labels)
    },
  )

  test('Dev Active comes off: the newest run counts, and old labels go', () => {
    const runs = [
      { head_sha: 'new', conclusion: 'success' },
      { head_sha: 'new', conclusion: 'failure' },
    ]
    const labels = ['Awaiting CI', 'CI Failed']
    expect(devDone(labels, runs)).toEqual(['Ready for QA'])
    expect(devDone([], [])).toEqual(['Awaiting CI'])
  })

  test('Dev Active comes off while CI runs again: an older success doesn’t count', () => {
    const runs = [
      { head_sha: 'new', conclusion: null },
      { head_sha: 'new', conclusion: 'success' },
    ]
    expect(devDone(['Awaiting CI'], runs)).toEqual(['Awaiting CI'])
  })

  test.each(['QA Active', 'Ready for QA Signoff', 'QA Approved', 'QA Failed'])(
    'Dev Active comes off next to %s: nothing changes',
    (label) => {
      for (const conclusion of ['success', null]) {
        const runs = [{ head_sha: 'new', conclusion }]
        expect(devDone([label], runs)).toEqual([label])
      }
    },
  )

  test('Dev Active comes off, and a newer commit arrives: nothing changes', () => {
    const labels = ['Awaiting CI']
    const runs = [{ head_sha: 'new', conclusion: 'success' }]
    expect(devDoneRun({ head: 'newer', labels, runs })).toMatchObject({
      ok: true,
      labels,
    })
  })

  test('Dev Active comes off, and the PR can’t be read: changes nothing, and fails', () => {
    const labels = ['Awaiting CI']
    const runs = [{ head_sha: 'new', conclusion: 'success' }]
    expect(devDoneRun({ labels, runs, failures: { read: 1 } })).toMatchObject({
      ok: false,
      labels,
    })
  })

  test.each([
    ['Ready for QA', ['Awaiting CI', 'CI Failed'], []],
    ['QA Active', ['Ready for QA'], []],
    [
      'Dev Active',
      ['QA Failed', 'Ready for QA', 'Awaiting CI', 'CI Failed'],
      [],
    ],
    ['Ready for QA Signoff', ['QA Active'], []],
    ['QA Failed', ['QA Active', 'Ready for QA Signoff'], []],
    ['QA Approved', ['Ready for QA Signoff', 'bug'], ['bug']],
  ])('adding %s takes off %j', (added, others, left) => {
    const labels = [...others, added]
    const cleanUp = step('pr-labels.yml', 'Clean up stale labels')
    const event = {
      'github.event.label.name': added,
      [labelsInEvent]: JSON.stringify(labels),
    }
    expect(run(cleanUp, { labels }, event).labels).toEqual([...left, added])
  })
})

describe('pr-labels-ci.yml', () => {
  const ci = (
    result: 'passed' | 'failed',
    start: Partial<World>,
    { sha = 'new', from = repo } = {},
  ) => {
    const name =
      result === 'passed' ? 'Promote to Ready for QA' : 'Set CI Failed'
    return run(step('pr-labels-ci.yml', name), start, {
      'github.event.workflow_run.head_sha': sha,
      'github.event.workflow_run.head_repository.full_name': from,
    })
  }

  test.each([
    ['passed', ['Awaiting CI'], ['Ready for QA']],
    ['passed', ['CI Failed'], ['Ready for QA']],
    ['passed', ['Awaiting CI', 'CI Failed'], ['Ready for QA']],
    ['passed', ['bug'], ['bug']],
    ['failed', ['Awaiting CI'], ['CI Failed']],
    ['failed', ['Awaiting CI', 'Ready for QA'], ['CI Failed']],
    ['failed', ['bug'], ['bug']],
    ['failed', ['Ready for QA'], ['CI Failed']],
  ] as const)('CI %s: %j becomes %j', (result, before, labels) => {
    expect(ci(result, { labels: [...before] }).labels).toEqual(labels)
  })

  test.each(['passed', 'failed'] as const)(
    'CI %s: only the newest commit of this repository counts',
    (result) => {
      const labels = ['Awaiting CI']
      expect(ci(result, { labels }, { sha: 'old' }).labels).toEqual(labels)
      expect(ci(result, { labels }, { from: 'x/fork' }).labels).toEqual(labels)
    },
  )

  test.each(['QA Active', 'Ready for QA Signoff', 'QA Approved', 'Dev Active'])(
    'leaves %s alone',
    (label) => {
      const labels = [label, 'Awaiting CI']
      expect(ci('passed', { labels }).labels).toEqual(labels)
      expect(ci('failed', { labels }).labels).toEqual(labels)
    },
  )

  test('an unreadable pull request changes nothing, and fails', () => {
    const labels = ['Awaiting CI']
    for (const result of ['passed', 'failed'] as const) {
      const start = { labels, failures: { read: 1 } }
      expect(ci(result, start)).toMatchObject({ ok: false, labels })
    }
  })
})

describe('release.yml', () => {
  const file = 'awareness-canvas-1.2.3.tar.gz'
  const draft = (start: Partial<World> = {}, sum?: string) => {
    const cwd = join(folder, 'release')
    mkdirSync(cwd, { recursive: true })
    writeFileSync(join(cwd, file), 'x')
    const real = createHash('sha256').update('x').digest('hex')
    writeFileSync(join(cwd, `${file}.sha256`), `${sum ?? real}  ${file}\n`)
    const event = { 'github.ref_name': 'v1.2.3', 'github.sha': 'new' }
    const name = 'Prepare the draft release'
    return run(step('release.yml', name), start, event, cwd)
  }

  test('prepares a draft with both files', () => {
    const { ok, created } = draft({ releases: ['v1.2.2', 'v1.2.30'] })
    expect(ok).toBe(true)
    expect(created).toEqual(
      expect.arrayContaining(['v1.2.3', '--draft', '--verify-tag']),
    )
    expect(created?.slice(-2)).toEqual([`./${file}`, `./${file}.sha256`])
  })

  test.each<[string, Partial<World>, string?]>([
    ['the version has a release', { releases: ['v1.2.3'] }],
    ['GitHub can’t say', { failures: { read: 1 } }],
    ['the tag moved', { head: 'other' }],
    ['the file isn’t the one that was built', {}, '0'.repeat(64)],
  ])('makes nothing when %s', (_, start, sum) => {
    expect(draft(start, sum)).toMatchObject({ ok: false, created: undefined })
  })

  test('the job that can write uses only download-artifact', () => {
    const [, draftJob = ''] = workflow('release.yml').split('\n  draft:\n')
    const uses = [...draftJob.matchAll(/\buses: *(.+)/g)].map(
      ([, name]) => name,
    )
    expect(uses).toEqual([
      expect.stringMatching(/^actions\/download-artifact@/),
    ])
  })

  test('checks the tag, and tests the build, before it packs it', () => {
    const runs = [...workflow('release.yml').matchAll(/^ .* run: (.*)$/gm)]
    expect(runs.map(([, command]) => command)).toEqual([
      '.github/scripts/check-tag.sh "$TAG"',
      'npm ci',
      'npm test',
      'npx playwright install --with-deps --only-shell chromium webkit',
      'npm run test:browser',
      '.github/scripts/pack.sh',
      '|',
    ])
  })
})

test('a pull request can’t change these workflows for itself, or run its code in them', () => {
  for (const name of ['qa-gate.yml', 'pr-labels.yml', 'pr-labels-ci.yml']) {
    const text = workflow(name).replaceAll(/^\s*#.*$/gm, '')
    expect(text).toMatch(/^on:\n {2}(pull_request_target|workflow_run):$/m)
    expect(text).not.toMatch(/^ {2}(pull_request|push|issue_comment):/m)
    expect(text).not.toMatch(/^[ -]*uses:/m)
    expect(text).not.toMatch(/\bcheckout\b|git (clone|fetch|pull)/)
    // The check below reads only this form.
    expect(text).not.toMatch(/\brun:(?! \|\n)/)
    // Names and labels others choose reach a script only through its environment.
    for (const block of text.split(' run: |\n').slice(1))
      expect(block.split(/\n {0,9}\S/)[0]).not.toContain('${{')
  }
})

// Without these, something in a pull request could be left out of its scan, and the check stay green.
describe('the scans', () => {
  /** What the secret scan runs, with this as gitleaks' output and exit code. */
  const secrets = (base: string, says = 'no leaks found', exit = 0) => {
    const { code } = step('gitleaks.yml', 'Scan for secrets')
    const { status } = spawnSync(
      'bash',
      [
        '-e',
        '-c',
        `docker() { printf '%s\\n' "$@" > args; echo "$SAYS"; return $EXIT; }\n${code}`,
      ],
      {
        cwd: folder,
        env: {
          PATH: process.env.PATH,
          PWD: folder,
          RUNNER_TEMP: folder,
          BASE: base,
          HEAD: 'new',
          IMAGE: 'image',
          SAYS: says,
          EXIT: String(exit),
        },
      },
    )
    const args = readFileSync(join(folder, 'args'), 'utf8').trim().split('\n')
    return { status, args }
  }

  test('gitleaks reads every commit, and only its own rules count', () => {
    const text = workflow('gitleaks.yml')
    expect(text).toContain('fetch-depth: 0')
    expect(text).toMatch(
      /GITLEAKS_CONFIG_TOML: \|\n +\[extend\]\n +useDefault = true\n/,
    )
    // Git's empty tree
    expect(text).toContain(
      'GIT_ATTR_SOURCE: 4b825dc642cb6eb9a060e54bf8d69288fbee4904\n',
    )
    const { status, args } = secrets('old')
    expect(status).toBe(0)
    expect(args.slice(args.indexOf('-e'))).toEqual([
      '-e',
      'GITLEAKS_CONFIG_TOML',
      '-e',
      'GIT_ATTR_SOURCE',
      'image',
      'git',
      '/repo',
      '--redact',
      '--verbose',
      '--no-color',
      '--ignore-gitleaks-allow',
      '--log-opts=-m --text old..new',
    ])
    // On main, all of them
    expect(secrets('').args.at(-1)).toBe('--log-opts=-m --text new')
  })

  test('a leak or an error fails the secret scan', () => {
    expect(secrets('old', 'leaks found: 1', 1).status).toBe(1)
    expect(secrets('old', '5:37AM ERR stderr is not empty').status).toBe(1)
  })

  test('the secret scan compares the right commits', () => {
    const { env } = step('gitleaks.yml', 'Scan for secrets')
    expect(env.map(([, name, value]) => [name, value])).toEqual([
      ['BASE', 'github.event.pull_request.base.sha'],
      ['HEAD', 'github.event.pull_request.head.sha || github.sha'],
    ])
  })

  /** Runs this step of the code scan in the folder. */
  const code = (name: string) =>
    spawnSync('bash', ['-e', '-c', step('semgrep.yml', name).code], {
      cwd: folder,
    }).status

  test('no file opts out of semgrep', () => {
    mkdirSync(join(folder, 'src'))
    for (const place of ['', 'src'])
      writeFileSync(join(folder, place, '.semgrepignore'), '*')
    expect(code('Let no file opt out')).toBe(0)
    // Empty, not gone: without one, folders such as tests are skipped.
    expect(readFileSync(join(folder, '.semgrepignore'), 'utf8')).toBe('')
    expect(existsSync(join(folder, 'src', '.semgrepignore'))).toBe(false)
  })

  test('scripts that semgrep has no rules for are refused', () => {
    const refuse = () => code("Refuse scripts the rules don't know")
    mkdirSync(join(folder, 'src'))
    for (const name of ['a.ts', 'a.tsx', 'a.css', 'a.svg'])
      writeFileSync(join(folder, 'src', name), '')
    expect(refuse()).toBe(0)
    for (const name of [
      'src/x.foo',
      'src/x.TS',
      'src/x.js',
      'src/x',
      'x.mts',
      'x.cts',
      'x.vue',
    ]) {
      writeFileSync(join(folder, name), '')
      expect(refuse(), name).toBe(1)
      rmSync(join(folder, name))
    }
    expect(refuse()).toBe(0)
    symlinkSync('../x', join(folder, 'src', 'link.ts'))
    expect(refuse()).toBe(1)
  })

  test('semgrep fails on a finding, and nothing makes it skip one', () => {
    const flags = step('semgrep.yml', 'Run Semgrep').code
    for (const flag of [
      '--error',
      '--disable-nosem',
      '--max-target-bytes 0',
      '--timeout 0',
    ])
      expect(flags).toContain(` ${flag} \\\n`)
  })
})

// The stand-in answers whatever a job may do. GitHub refuses a write its job has no
// permission for, and a job's own list replaces the workflow's.
test('each job has the permissions we chose, and no others', () => {
  const permissions = (name: string) => {
    const found: Record<string, string[]> = {}
    let job = 'all'
    let list: string[] | undefined
    let indent = 0
    for (const line of workflow(name).split('\n')) {
      const text = line
        .replace(/(^| +)#.*$/, '')
        .replaceAll(/['"]/g, '')
        .trimEnd()
      if (!text) continue
      job = /^ {2}([\w-]+):$/.exec(text)?.[1] ?? job
      if (/^ *permissions:/.test(text)) {
        indent = text.search(/\S/)
        list = found[indent ? job : 'all'] = []
        // Something on the same line, such as write-all
        const rest = text.split('permissions:')[1]?.trim()
        if (rest) list.push(rest)
      } else if (list && text.search(/\S/) > indent) list.push(text.trim())
      else list = undefined
    }
    return found
  }
  expect(permissions('qa-gate.yml')).toEqual({
    all: ['statuses: write', 'pull-requests: read'],
  })
  expect(permissions('pr-labels.yml')).toEqual({
    all: ['pull-requests: write'],
    'on-push': ['pull-requests: write', 'contents: read', 'statuses: write'],
    'on-unlabel': ['pull-requests: write', 'contents: read', 'actions: read'],
  })
  expect(permissions('pr-labels-ci.yml')).toEqual({
    all: ['pull-requests: write'],
  })
  expect(permissions('release.yml')).toEqual({
    all: ['contents: read'],
    draft: ['contents: write'],
  })
})
