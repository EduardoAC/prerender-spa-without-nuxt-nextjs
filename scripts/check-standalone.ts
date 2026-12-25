#!/usr/bin/env node
// Proves every project is self-contained (CLAUDE.md Rule 1): copy each one out
// of the repo into a temp directory, then run `pnpm install`, `pnpm run build`
// and `pnpm test` there, with no access to the root node_modules.
//
// The copy gets a pnpm-workspace.yaml made from the root one, with its
// `packages` list narrowed to the project itself, so the same supply-chain
// settings (the 30-day minimumReleaseAge, the build-script allow-list) apply
// outside the repo. pnpm 12 refuses a workspace file with no `packages` list.
//
//   node scripts/check-standalone.ts              every project
//   node scripts/check-standalone.ts edge vue-spa only these
//   KEEP_STANDALONE=1 node scripts/check-standalone.ts   keep the temp dirs
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const projectsDir = join(root, 'projects')
// Build output and installs at the top of a project. Only the top level: test/dist/ holds tests.
const SKIP = new Set(['node_modules', 'dist', 'styled-system', '.nuxt', '.output', '.next', 'cdk.out', 'test-results', 'playwright-report', 'results'])

/**
 * The root pnpm-workspace.yaml with its `packages` list narrowed to the copy
 * itself (`- .`): the settings every standalone copy keeps. pnpm 12 fails an
 * install whose workspace file has no `packages` list ("packages field missing
 * or empty"), so the list can't simply be dropped.
 */
function standaloneSettings(workspaceYaml: string): string {
  const lines = workspaceYaml.split('\n')
  const kept: string[] = []
  let replaced = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (/^packages:/.test(line)) {
      while (/^\s+\S/.test(lines[i + 1] ?? '')) i++
      kept.push('packages:', '  - .')
      replaced = true
      continue
    }
    kept.push(line)
  }
  if (!replaced) kept.unshift('packages:', '  - .', '')
  return kept.join('\n')
}
const settings = standaloneSettings(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'))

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

const run = (cwd: string, args: string[]) => {
  const started = Date.now()
  const result = spawnSync('pnpm', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, CI: '1' },
    maxBuffer: 64 * 1024 * 1024,
  })
  return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}`, ms: Date.now() - started }
}

const failures: string[] = []
for (const name of projects) {
  const scripts: Record<string, string> = JSON.parse(readFileSync(join(projectsDir, name, 'package.json'), 'utf8')).scripts ?? {}
  const temp = mkdtempSync(join(tmpdir(), `standalone-${name}-`))
  const target = join(temp, name)
  const source = join(projectsDir, name)
  cpSync(source, target, { recursive: true, filter: (path) => !SKIP.has(relative(source, path).split(sep)[0] ?? '') })
  writeFileSync(join(target, 'pnpm-workspace.yaml'), settings)
  // No lockfile travels with the copy, so the install resolves (CI would otherwise freeze it).
  const steps: string[][] = [['install', '--no-frozen-lockfile'], ...['build', 'test'].filter((s) => scripts[s]).map((s) => ['run', s])]
  process.stdout.write(`${name.padEnd(12)}`)
  let ok = true
  for (const step of steps) {
    const result = run(target, step)
    process.stdout.write(` ${step[0] === "install" ? "install" : step[1]} ${result.ok ? '✓' : '✗'} (${(result.ms / 1000).toFixed(1)}s)`)
    if (!result.ok) {
      ok = false
      failures.push(`${name}: pnpm ${step.join(' ')} failed\n${result.output.split('\n').slice(-40).join('\n')}`)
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
