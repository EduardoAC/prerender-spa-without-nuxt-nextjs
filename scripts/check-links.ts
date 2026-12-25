#!/usr/bin/env node
// Requests every URL in contract/links.json and fails on anything but a 200.
// Entries marked "pending" (pages not published yet) are skipped, but their
// fallback must exist and must not be pending itself. When a pending page
// starts answering 200, the script says so, so it can be switched on.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const links: unknown = JSON.parse(readFileSync(join(root, 'contract/links.json'), 'utf8'))

interface LinkEntry {
  url: string
  pending?: boolean
  fallback?: string
}

const entries: (LinkEntry & { key: string })[] = []
const walk = (node: unknown, path: string[]): void => {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return
  if (typeof (node as Partial<LinkEntry>).url === 'string') entries.push({ key: path.join('.'), ...(node as LinkEntry) })
  for (const [key, value] of Object.entries(node)) walk(value, [...path, key])
}
walk(links, [])

const get = (key: string): LinkEntry | undefined =>
  key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), links) as
    | LinkEntry
    | undefined

async function status(url: string): Promise<number | string> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15_000),
        headers: { 'user-agent': 'prerender-spa-link-check/1.0', accept: 'text/html,*/*' },
      })
      await response.body?.cancel()
      if (response.status === 200 || attempt === 3) return response.status
    } catch (error) {
      const { cause, message } = error as { cause?: { code?: string }; message?: string }
      if (attempt === 3) return `error: ${cause?.code ?? message}`
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
  }
  return 'error: no response'
}

const failures: string[] = []
const results = await Promise.all(
  entries.map(async (entry) => {
    if (entry.pending) {
      const fallback = entry.fallback ? get(entry.fallback) : undefined
      if (!fallback?.url) failures.push(`${entry.key}: pending without a valid fallback`)
      else if (fallback.pending) failures.push(`${entry.key}: fallback ${entry.fallback} is pending too`)
      const live = await status(entry.url)
      return `pending  ${entry.key} → ${entry.fallback}${live === 200 ? '  (now answers 200: set "pending": false)' : ''}`
    }
    const code = await status(entry.url)
    if (code !== 200) failures.push(`${entry.key}: ${entry.url} → ${code}`)
    return `${code === 200 ? 'ok      ' : 'FAIL    '} ${entry.key}  ${entry.url}${code === 200 ? '' : ` → ${code}`}`
  }),
)

console.log(results.join('\n'))
if (failures.length) {
  console.error(`\ncheck-links: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log(`\ncheck-links: ${entries.filter((e) => !e.pending).length} live URLs answer 200, ${entries.filter((e) => e.pending).length} pending use their fallback.`)
