#!/usr/bin/env node
// `next build`, timed, then .next/build-report.json (served at /react-ssr/build-report.json).
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg: { version: string } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const startedAt = Date.now()
const result = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve('next/dist/bin/next')), 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
})
if (result.status !== 0) process.exit(result.status ?? 1)

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? (entry.name === 'cache' ? [] : files(join(dir, entry.name))) : [join(dir, entry.name)]))
const bytes = (list: string[]): number => list.reduce((sum, file) => sum + statSync(file).size, 0)
const out = join(root, '.next')
const report = {
  variant: 'react-ssr',
  version: pkg.version,
  strategy: 'ssr',
  // Nothing is prerendered: every page is rendered per request.
  pages: 0,
  buildMs: Date.now() - startedAt,
  distBytes: bytes(files(out)),
  jsBytes: { client: bytes(files(join(out, 'static')).filter((file) => file.endsWith('.js'))) },
  builtAt: new Date().toISOString(),
}
writeFileSync(join(out, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`)
console.log(`[react-ssr] build ${report.buildMs} ms, client JS ${report.jsBytes.client} B`)
