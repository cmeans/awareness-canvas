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

/** Fails the next times it's asked for this, as the test says. */
function mayFail(what) {
  if (!world.failures[what]) return
  world.failures[what] -= 1
  save()
  console.log('{"message":"Server Error"}')
  process.exit(1)
}

function reply(value) {
  const { stdout, stderr, status } = spawnSync('jq', ['-r', option('--jq')], {
    input: JSON.stringify(value),
    encoding: 'utf8',
  })
  if (stdout) console.log(stdout.trimEnd())
  if (stderr) console.error(stderr)
  process.exit(status)
}

const labels = world.labels.map((name) => ({ name }))
const [kind, what] = args

if (kind === 'api' && what.includes('/statuses/')) {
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
} else if (kind === 'pr' && what === 'view') {
  mayFail('read')
  reply({ headRefOid: world.head, labels })
} else if (kind === 'pr' && what === 'list') {
  mayFail('read')
  reply([
    {
      number: 1,
      headRefOid: world.head,
      headRepositoryOwner: { login: 'cmeans' },
      headRepository: { name: 'awareness-canvas' },
    },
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
  console.error(`The stand-in doesn't know: gh ${args.join(' ')}`)
  process.exit(99)
}
