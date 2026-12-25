#!/usr/bin/env node
// Verifies that every intentional copy in the repo is byte-identical to its
// canonical source (scripts/sync-manifest.json). This is what makes the
// "no rewrite" claim testable: projects/<fw>-ssg/src/spa must equal
// projects/<fw>-spa/src.
//
//   node scripts/check-sync.ts        check (exit 1 on any difference)
//   node scripts/check-sync.ts --fix  copy canonical sources over the copies
//
// Copies inside a project folder that does not exist yet are skipped, so the
// check stays green while the repo is being built one project at a time.
// It also checks that the README link blocks match contract/links.json.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderAll } from './readme-links.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest: { entries: { source: string; copies: string[] }[] } = JSON.parse(readFileSync(join(root, 'scripts/sync-manifest.json'), 'utf8'))
const fix = process.argv.includes('--fix')
const IGNORED = new Set(['.DS_Store'])

function listFiles(dir: string): string[] {
  const out: string[] = []
  const walk = (current: string): void => {
    for (const name of readdirSync(current).sort()) {
      if (IGNORED.has(name)) continue
      const path = join(current, name)
      if (statSync(path).isDirectory()) walk(path)
      else out.push(relative(dir, path))
    }
  }
  walk(dir)
  return out
}

function diff(source: string, copy: string): string[] {
  if (!existsSync(copy)) return ['missing']
  const sourceIsDir = statSync(source).isDirectory()
  if (sourceIsDir !== statSync(copy).isDirectory()) return ['file/folder mismatch']
  if (!sourceIsDir) return readFileSync(source).equals(readFileSync(copy)) ? [] : ['content differs']
  const a = listFiles(source)
  const b = listFiles(copy)
  const problems: string[] = []
  for (const file of a) {
    if (!b.includes(file)) problems.push(`missing ${file}`)
    else if (!readFileSync(join(source, file)).equals(readFileSync(join(copy, file)))) problems.push(`differs ${file}`)
  }
  for (const file of b) if (!a.includes(file)) problems.push(`extra ${file}`)
  return problems
}

const projectRoot = (path: string) => path.split('/').slice(0, 2).join('/')

let checked = 0
let skipped = 0
const failures: string[] = []

for (const { source, copies } of manifest.entries) {
  const sourcePath = join(root, source)
  const liveCopies = copies.filter((copy) => existsSync(join(root, projectRoot(copy))))
  skipped += copies.length - liveCopies.length
  if (!existsSync(sourcePath)) {
    if (liveCopies.length) failures.push(`${source}: canonical source is missing`)
    continue
  }
  for (const copy of liveCopies) {
    checked += 1
    const copyPath = join(root, copy)
    const problems = diff(sourcePath, copyPath)
    if (!problems.length) continue
    if (fix) {
      rmSync(copyPath, { recursive: true, force: true })
      cpSync(sourcePath, copyPath, { recursive: true, filter: (p) => !IGNORED.has(basename(p)) })
      console.log(`fixed  ${copy} ← ${source}`)
    } else {
      failures.push(`${copy} ≠ ${source}\n    ${problems.slice(0, 10).join('\n    ')}`)
    }
  }
}

const staleReadmes = renderAll({ check: true }).map((file) => relative(root, file))
for (const file of staleReadmes) failures.push(`${file}: link blocks are stale (run node scripts/readme-links.ts)`)

if (failures.length) {
  console.error(`check-sync: ${failures.length} problem(s)\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log(`check-sync: ${checked} copies identical to their source, ${skipped} skipped (project not created yet), README link blocks up to date.`)
