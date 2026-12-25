// The build report (written by the `compiled` hook in nuxt.config.ts) lives at
// the root of the Nitro output, next to nitro.json. Find it from this bundle.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

function findOutputDir(): string | null {
  let dir = dirname(fileURLToPath(import.meta.url))
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'nitro.json'))) return dir
    dir = dirname(dir)
  }
  return null
}

export default defineEventHandler((event) => {
  const dir = findOutputDir()
  const file = dir && join(dir, 'build-report.json')
  if (!file || !existsSync(file)) throw createError({ statusCode: 404, statusMessage: 'No build report: run `pnpm run build`.' })
  setResponseHeader(event, 'cache-control', 'no-cache')
  return JSON.parse(readFileSync(file, 'utf8'))
})
