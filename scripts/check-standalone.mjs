#!/usr/bin/env node
// Proves every project is self-contained (CLAUDE.md Rule 1): copy each one out
// of the repo into a temp directory, then run `npm install`, `npm run build`
// and `npm test` there, with no access to the root node_modules.
//
//   node scripts/check-standalone.mjs              every project
//   node scripts/check-standalone.mjs edge vue-spa only these
//   KEEP_STANDALONE=1 node scripts/check-standalone.mjs   keep the temp dirs
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const projectsDir = join(root, 'projects')
const SKIP = new Set(['node_modules', 'dist', 'styled-system', '.nuxt', '.output', '.next', 'cdk.out', 'test-results', 'playwright-report', 'results'])

const only = process.argv.slice(2)
const projects = existsSync(projectsDir)
  ? readdirSync(projectsDir)
      .filter((name) => existsSync(join(projectsDir, name, 'package.json')))
      .filter((name) => !only.length || only.includes(name))
      .sort()
  : []

if (!projects.length) {
  console.log('check-standalone: no projects yet.')
  process.exit(0)
}

const run = (cwd, args) => {
  const started = Date.now()
  const result = spawnSync('npm', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, npm_config_workspaces: '', CI: '1' },
    maxBuffer: 64 * 1024 * 1024,
  })
  return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}`, ms: Date.now() - started }
}

const failures = []
for (const name of projects) {
  const scripts = JSON.parse(readFileSync(join(projectsDir, name, 'package.json'), 'utf8')).scripts ?? {}
  const temp = mkdtempSync(join(tmpdir(), `standalone-${name}-`))
  const target = join(temp, name)
  cpSync(join(projectsDir, name), target, { recursive: true, filter: (path) => !SKIP.has(basename(path)) })
  const steps = [['install', '--no-audit', '--no-fund'], ...['build', 'test'].filter((s) => scripts[s]).map((s) => ['run', s])]
  process.stdout.write(`${name.padEnd(12)}`)
  let ok = true
  for (const step of steps) {
    const result = run(target, step)
    process.stdout.write(` ${step[0] === "install" ? "install" : step[1]} ${result.ok ? '✓' : '✗'} (${(result.ms / 1000).toFixed(1)}s)`)
    if (!result.ok) {
      ok = false
      failures.push(`${name}: npm ${step.join(' ')} failed\n${result.output.split('\n').slice(-40).join('\n')}`)
      break
    }
  }
  process.stdout.write('\n')
  if (ok && !process.env.KEEP_STANDALONE) rmSync(temp, { recursive: true, force: true })
  else if (!ok) console.log(`  kept ${target} for inspection`)
}

if (failures.length) {
  console.error(`\ncheck-standalone: ${failures.length} project(s) failed outside the repo\n\n${failures.join('\n\n')}`)
  process.exit(1)
}
console.log(`\ncheck-standalone: ${projects.length} project(s) install, build and test on their own.`)
