#!/usr/bin/env node
// What changed between two measure runs.
//
//   pnpm run compare <before> <after> [--out file.md]
//
// Each run is a results file (results/2026-12-25T1406.json) or just its name
// (2026-12-25T1406). It prints, per variant, the medians before and after, the
// change, and whether it's inside the runs' own spread. It warns when the two
// runs used different settings, so you compare like with like.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { compareResults, type ResultsFile } from './compare-report.ts'

const project = fileURLToPath(new URL('..', import.meta.url))
// pnpm runs scripts in the project folder; INIT_CWD is where you typed the command.
const typedIn = process.env.INIT_CWD ?? process.cwd()

function locate(name: string): string {
  const candidates = isAbsolute(name)
    ? [name]
    : [resolve(typedIn, name), resolve(process.cwd(), name), join(project, 'results', name), join(project, 'results', `${name}.json`)]
  const found = candidates.find((path) => existsSync(path) && path.endsWith('.json'))
  if (!found) throw new Error(`No results file for "${name}". Pass a results/*.json path or a run name such as 2026-12-25T1406.`)
  return found
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, help: { type: 'boolean', default: false } } })
if (values.help || positionals.length !== 2) {
  console.log('pnpm run compare <before> <after> [--out file.md]\n\n  <before>, <after>   a results/*.json file, or a run name such as 2026-12-25T1406')
  process.exit(values.help ? 0 : 1)
}

const [before, after] = positionals.map((name) => JSON.parse(readFileSync(locate(name), 'utf8')) as ResultsFile) as [ResultsFile, ResultsFile]
const report = compareResults(before, after)
if (values.out) {
  writeFileSync(resolve(typedIn, values.out), report)
  console.log(`Wrote ${resolve(typedIn, values.out)}`)
} else console.log(report)
