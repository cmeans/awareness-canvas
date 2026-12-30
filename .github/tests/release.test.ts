// SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means
// @vitest-environment node

// The two scripts release.yml runs, each in a small made-up repository.

import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

let folder = ''
const git = (...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...args],
    { cwd: folder, stdio: 'pipe' },
  )
const commit = () =>
  git('commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', 'x')
const run = (script: string, ...args: string[]) =>
  spawnSync(resolve('.github/scripts', script), args, {
    cwd: folder,
    encoding: 'utf8',
  })

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'release-'))
  writeFileSync(join(folder, 'package.json'), '{"version":"1.2.3"}')
  git('init', '-q')
  commit()
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  mkdirSync(join(folder, 'dist/assets'), { recursive: true })
  mkdirSync(join(folder, 'dist/licenses'))
  for (const name of ['index.html', 'assets/b.js', 'assets/a.css'])
    writeFileSync(join(folder, 'dist', name), name)
})
afterEach(() => rmSync(folder, { recursive: true }))

test('the tag has to be this version, on main', () => {
  expect(run('check-tag.sh', 'v1.2.3').status).toBe(0)
  for (const tag of ['v1.2.4', '1.2.3', 'v1.2.3-rc1', 'v1.2'])
    expect(run('check-tag.sh', tag).status, tag).toBe(1)
  commit()
  expect(run('check-tag.sh', 'v1.2.3').stdout).toContain("isn't on main")
})

const archive = () => join(folder, 'release/awareness-canvas-1.2.3.tar.gz')

test('packs every file, with index.html at the root', () => {
  expect(run('pack.sh').status).toBe(0)
  const list = execFileSync('tar', ['-tzf', archive()], { encoding: 'utf8' })
  expect(list.trim().split('\n')).toEqual([
    'assets/',
    'assets/a.css',
    'assets/b.js',
    'index.html',
    'licenses/',
  ])
  const check = ['--check', 'awareness-canvas-1.2.3.tar.gz.sha256']
  execFileSync('sha256sum', check, { cwd: join(folder, 'release') })
})

test('the same files give the same archive', () => {
  run('pack.sh')
  const first = readFileSync(archive())
  writeFileSync(join(folder, 'dist/index.html'), 'index.html')
  chmodSync(join(folder, 'dist/index.html'), 0o600)
  run('pack.sh')
  expect(readFileSync(archive()).equals(first)).toBe(true)
})

test('refuses a link, and a build that isn’t there', () => {
  symlinkSync('/etc/hostname', join(folder, 'dist/assets/link'))
  expect(run('pack.sh').stdout).toContain('dist/assets/link')
  rmSync(join(folder, 'dist'), { recursive: true })
  expect(run('pack.sh').status).toBe(1)
})
