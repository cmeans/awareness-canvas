#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

// A stand-in for GitHub's `gh`, for workflows.test.ts. It knows one pull request, kept in
// the file $GH_WORLD, and only the calls the workflows make. The replies go through the
// real jq, as in `gh`.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.env.GH_WORLD
const world = JSON.parse(readFileSync(file, 'utf8'))
const args = process.argv.slice(2)
const option = (name) => args[args.indexOf(name) + 1]
const fields = Object.fromEntries(
  args.flatMap((arg, i) =>
    arg === '-f' ? [args[i + 1].split(/=(.*)/s).slice(0, 2)] : [],
  ),
)
const save = () => writeFileSync(file, JSON.stringify(world))

/** A call the stand-in can't answer. The test fails, even if the script carries on. */
function problem(text) {
  world.problem = text
  save()
  console.error(text)
  process.exit(99)
}

/** Fails the next times it's asked for this, as the test says. */
function mayFail(what) {
  if (!world.failures[what]) return
  world.failures[what] -= 1
  save()
  console.log('{"message":"Server Error"}')
  process.exit(1)
}

function reply(value) {
  const { error, stdout, stderr, status } = spawnSync(
    'jq',
    ['-r', option('--jq')],
    { input: JSON.stringify(value), encoding: 'utf8' },
  )
  if (error) problem(`jq didn't run: ${error.message}`)
  if (stdout) console.log(stdout.trimEnd())
  if (stderr) console.error(stderr)
  process.exit(status)
}

/** Only the fields asked for, as `gh pr` gives them */
function pick(all) {
  const names = option('--json').split(',')
  return Object.fromEntries(names.map((name) => [name, all[name]]))
}

const labels = world.labels.map((name) => ({ name }))
const [kind, what] = args

if (
  kind === 'api' &&
  what.includes('/statuses/') &&
  option('--method') === 'POST'
) {
  mayFail('post')
  const { state, context } = fields
  world.statuses.push({ sha: what.split('/').at(-1), context, state })
  // What happens on GitHub while the script is still running
  Object.assign(world, world.afterPost)
  delete world.afterPost
  save()
} else if (kind === 'api' && /\/pulls\/\d+$/.test(what)) {
  mayFail('read')
  reply({ head: { sha: world.head }, labels })
} else if (kind === 'api' && /\/commits\/\w+\/status\?/.test(what)) {
  mayFail('status')
  const sha = /commits\/(\w+)/.exec(what)[1]
  reply({
    statuses: world.statuses.filter((one) => one.sha === sha).toReversed(),
  })
} else if (kind === 'api' && what.includes('/workflows/ci.yml/runs')) {
  reply({ workflow_runs: world.runs })
} else if (
  kind === 'api' &&
  what.endsWith('/releases') &&
  args.includes('--paginate')
) {
  mayFail('read')
  reply(world.releases.map((tag_name) => ({ tag_name })))
} else if (kind === 'api' && what.includes('/commits/refs/tags/')) {
  reply({ sha: world.head })
} else if (kind === 'release' && what === 'create') {
  world.created = args.slice(2)
  save()
} else if (kind === 'pr' && what === 'view') {
  mayFail('read')
  reply(pick({ headRefOid: world.head, labels }))
} else if (kind === 'pr' && what === 'list' && option('--state') === 'open') {
  mayFail('read')
  reply([
    pick({
      number: 1,
      headRefOid: world.head,
      headRepositoryOwner: { login: 'example' },
      headRepository: { name: 'repo' },
    }),
  ])
} else if (kind === 'pr' && what === 'edit') {
  if (args.includes('--remove-label')) {
    const gone = option('--remove-label').split(',')
    world.labels = world.labels.filter((name) => !gone.includes(name))
  }
  if (args.includes('--add-label')) world.labels.push(option('--add-label'))
  save()
} else if (kind === 'pr' && what === 'comment') {
  world.comments.push(option('--body'))
  save()
} else {
  problem(`The stand-in doesn't know: gh ${args.join(' ')}`)
}
