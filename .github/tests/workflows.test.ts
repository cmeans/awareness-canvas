// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
// @vitest-environment node

// The scripts in the label and gate workflows decide whether a pull request can merge.
// These run them as they are, against the stand-in for `gh` in gh.mjs.

import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

const workflow = (name: string) =>
  readFileSync(`.github/workflows/${name}`, 'utf8')

/** The script of the step with this name. */
function script(file: string, step: string): string {
  const [, after] = workflow(file).split(`- name: ${step}\n`)
  const lines = after?.split(' run: |\n')[1]?.split('\n') ?? []
  const end = lines.findIndex((line) => /^ {0,9}\S/.test(line))
  return lines
    .slice(0, end === -1 ? undefined : end)
    .map((line) => line.slice(10))
    .join('\n')
}

type World = {
  head: string
  labels: string[]
  statuses: { sha: string; context: string; state: string }[]
  comments: string[]
  runs: { head_sha: string; conclusion: string | null }[]
  /** How many times each kind of call fails first */
  failures: { post?: number; read?: number; status?: number }
  /** What changes on GitHub right after the first status is posted */
  afterPost?: Partial<World>
}

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'workflows-'))
  copyFileSync('.github/tests/gh.mjs', join(folder, 'gh'))
  // The scripts wait between tries.
  writeFileSync(join(folder, 'sleep'), '#!/bin/sh\n', { mode: 0o755 })
})
afterEach(() => rmSync(folder, { recursive: true }))

function run(code: string, start: Partial<World>, env: Record<string, string>) {
  const file = join(folder, 'world.json')
  const world: World = {
    head: 'new',
    labels: [],
    statuses: [],
    comments: [],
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
      encoding: 'utf8',
      env: {
        PATH: `${folder}:${process.env.PATH}`,
        GH_WORLD: file,
        REPO: 'cmeans/awareness-canvas',
        PR: '1',
        ...env,
      },
    },
  )
  expect(status, stderr).not.toBe(99)
  const after = JSON.parse(readFileSync(file, 'utf8')) as World
  return {
    ok: status === 0,
    labels: after.labels,
    comments: after.comments,
    gate: after.statuses
      .filter((one) => one.context === 'QA Gate')
      .map((one) => `${one.sha} ${one.state}`),
  }
}

const approved = ['QA Approved']

describe('qa-gate.yml', () => {
  const gate = (action: string, label: string, start: Partial<World> = {}) =>
    run(script('qa-gate.yml', 'Set QA status'), start, {
      ACTION: action,
      LABEL: label,
      EVENT_SHA: 'new',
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

  test.each<[string, Partial<World>]>([
    ['the label comes off', { labels: [] }],
    ['a commit lands', { head: 'newer' }],
    ['GitHub stops answering', { failures: { read: 1 } }],
  ])('%s meanwhile: green is taken back', (_, afterPost) => {
    const start = { labels: approved, afterPost }
    expect(gate('labeled', 'QA Approved', start).gate).toEqual([
      'new success',
      'new pending',
    ])
  })

  test('an unreadable pull request changes nothing, and fails', () => {
    const start = { labels: approved, failures: { read: 1 } }
    expect(gate('labeled', 'QA Approved', start)).toMatchObject({
      ok: false,
      gate: [],
    })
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
    run(script('pr-labels.yml', 'Reset labels on new push'), start, {})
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

  test.each([
    ['success', 'new', ['Ready for QA']],
    ['failure', 'new', ['Awaiting CI']],
    [null, 'new', ['Awaiting CI']],
    ['success', 'old', ['Awaiting CI']],
  ])(
    'Dev Active comes off, with CI %s on the %s commit',
    (conclusion, head_sha, labels) => {
      const start = {
        labels: ['Awaiting CI'],
        runs: [{ head_sha, conclusion }],
      }
      const code = script(
        'pr-labels.yml',
        'Transition after Dev Active removed',
      )
      const env = { PR_LABELS: '["Awaiting CI"]', HEAD_SHA: 'new' }
      expect(run(code, start, env).labels).toEqual(labels)
    },
  )

  test.each([
    ['Ready for QA', ['Awaiting CI', 'CI Failed'], []],
    ['QA Active', ['Ready for QA'], []],
    ['Dev Active', ['QA Failed', 'Ready for QA'], []],
    ['Ready for QA Signoff', ['QA Active'], []],
    ['QA Failed', ['QA Active', 'Ready for QA Signoff'], []],
    ['QA Approved', ['Ready for QA Signoff', 'bug'], ['bug']],
  ])('adding %s takes off %j', (added, others, left) => {
    const labels = [...others, added]
    const code = script('pr-labels.yml', 'Clean up stale labels')
    const env = { ADDED_LABEL: added, PR_LABELS: JSON.stringify(labels) }
    expect(run(code, { labels }, env).labels).toEqual([...left, added])
  })
})

describe('pr-labels-ci.yml', () => {
  const ci = (
    result: 'passed' | 'failed',
    start: Partial<World>,
    { sha = 'new', repo = 'cmeans/awareness-canvas' } = {},
  ) => {
    const step =
      result === 'passed' ? 'Promote to Ready for QA' : 'Set CI Failed'
    return run(script('pr-labels-ci.yml', step), start, {
      HEAD_SHA: sha,
      HEAD_REPO: repo,
    })
  }

  test.each([
    ['passed', ['Awaiting CI'], ['Ready for QA']],
    ['passed', ['CI Failed'], ['Ready for QA']],
    ['failed', ['Awaiting CI'], ['CI Failed']],
    ['failed', ['Ready for QA'], ['CI Failed']],
  ] as const)('CI %s: %j becomes %j', (result, before, labels) => {
    expect(ci(result, { labels: [...before] }).labels).toEqual(labels)
  })

  test.each(['passed', 'failed'] as const)(
    'CI %s: only the newest commit of this repository counts',
    (result) => {
      const labels = ['Awaiting CI']
      expect(ci(result, { labels }, { sha: 'old' }).labels).toEqual(labels)
      expect(ci(result, { labels }, { repo: 'x/fork' }).labels).toEqual(labels)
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
    const start = { labels: ['Awaiting CI'], failures: { read: 1 } }
    expect(ci('passed', start)).toMatchObject({
      ok: false,
      labels: ['Awaiting CI'],
    })
  })
})

test('a pull request can’t change these workflows for itself, or run its code in them', () => {
  for (const name of ['qa-gate.yml', 'pr-labels.yml', 'pr-labels-ci.yml']) {
    const text = workflow(name).replaceAll(/^\s*#.*$/gm, '')
    expect(text).toMatch(/^on:\n {2}(pull_request_target|workflow_run):$/m)
    expect(text).not.toMatch(/^ {2}(pull_request|push|issue_comment):/m)
    expect(text).not.toMatch(/^[ -]*uses:/m)
    // Names and labels others choose reach a script only through its environment.
    for (const block of text.split(' run: |\n').slice(1))
      expect(block.split(/\n {0,9}\S/)[0]).not.toContain('${{')
  }
})
