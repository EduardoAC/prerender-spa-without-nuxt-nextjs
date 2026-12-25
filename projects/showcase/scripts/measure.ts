#!/usr/bin/env node
// Reproducible measurement: every variant × page, N times, in Playwright
// Chromium with CDP network and CPU throttling. Each checkout loads top-level
// (no host), so it uses its default settings at once, and its collector leaves
// the metrics in `window.__prerenderPayMessages`.
//
// Writes results/{date}.json (settings, environment, summaries, every run) and
// results/{date}.md (a table to share). Run `pnpm start` at the repo root first.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import type { BrowserContext, Page } from 'playwright'
import type { MetricsMessage } from '../src/contract/metrics.ts'
import { summarise } from '../src/lib/stats.ts'
import type { RunResult } from '../src/lib/stats.ts'
import { NETWORKS, pageList, parseOptions, toMarkdown, USAGE } from './measure-report.ts'
import type { MarketsFile, MeasureOptions, PageRef } from './measure-report.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const markets: MarketsFile = JSON.parse(readFileSync(join(here, '../src/contract/markets.json'), 'utf8'))
const LABELS: Record<string, string> = { 'vue-spa': 'Vue SPA', 'vue-ssg': 'Vue SSG wrapper', 'vue-ssr': 'Vue SSR (Nuxt)', 'react-spa': 'React SPA', 'react-ssg': 'React SSG wrapper', 'react-ssr': 'React SSR (Next.js)' }
const VERSION = '1.2.0'
const TIMEOUT_MS = 60_000

let options: MeasureOptions
try {
  options = parseOptions(process.argv.slice(2))
} catch (error) {
  console.error(`${(error as Error).message}\n\n${USAGE}`)
  process.exit(2)
}
if (options.help) {
  console.log(USAGE)
  process.exit(0)
}

const edge = new URL(options.edge)
const health = await fetch(new URL('/__edge/health', edge)).catch(() => null)
if (!health?.ok) {
  console.error(`The edge server isn't answering at ${edge.origin}. Start the demo first: pnpm start (at the repo root).`)
  process.exit(1)
}
const variants: string[] = []
for (const variant of options.variants) {
  const report = await fetch(new URL(`/${variant}/build-report.json`, edge)).catch(() => null)
  if (report?.ok) variants.push(variant)
  else console.warn(`! skipping ${variant}: it isn't built or running behind the edge`)
}
const pages = pageList(options.pages, markets)
await fetch(new URL('/__edge/session', edge), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: options.profile, cache: options.cache, ...(options.flagsWaitMs === null ? {} : { flagsWaitMs: options.flagsWaitMs }) }) })

const url = (variant: string, page: PageRef, run: string): string => {
  const target = new URL(`/${variant}/v${VERSION}/${page.journey}`, edge)
  target.hostname = `${page.market}.${edge.hostname}`
  target.search = new URLSearchParams({ locale: page.locale, run, ...(options.startup === 'default' ? {} : { startup: options.startup }) }).toString()
  return target.toString()
}

const browser = await chromium.launch()
const network = NETWORKS[options.network] ?? null

async function newThrottledPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  if (network) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...network })
  }
  if (options.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: options.cpu })
  return page
}

async function load(context: BrowserContext, target: string): Promise<MetricsMessage | null> {
  const page = await newThrottledPage(context)
  try {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS })
    const handle = await page.waitForFunction(
      () => ((window as unknown as { __prerenderPayMessages?: { type: string }[] }).__prerenderPayMessages ?? []).find((m) => m.type === 'prerender-pay:metrics'),
      null,
      { timeout: TIMEOUT_MS },
    )
    return (await handle.jsonValue()) as MetricsMessage
  } catch (error) {
    console.warn(`  ✗ ${target}: ${(error as Error).message.split('\n')[0]}`)
    return null
  } finally {
    await page.close()
  }
}

const newContext = () => browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 })
const results: (RunResult & { page: PageRef })[] = []
const started = Date.now()
for (const page of pages) {
  for (const variant of variants) {
    // Warm: one context per variant × page, primed by a load that isn't recorded.
    const warm = options.cache === 'warm' ? await newContext() : null
    if (warm) await load(warm, url(variant, page, `${variant}-warmup`))
    for (let run = 1; run <= options.runs; run += 1) {
      const runId = `${variant}-${page.market}-${page.locale}-${page.journey}-${run}`
      const context = warm ?? (await newContext())
      const message = await load(context, url(variant, page, runId))
      if (!warm) await context.close()
      results.push({ variant, run, runId, page, profile: options.profile, cache: options.cache, hostDelayMs: 0, entry: message?.entry, message })
      const m = message?.metrics
      console.log(`${variant.padEnd(10)} ${`${page.market}/${page.locale}/${page.journey}`.padEnd(22)} #${run}  ${m ? `LCP ${Math.round(m.lcp ?? 0)} ms, Ready ${Math.round(m.ready)} ms` : 'no metrics'}`)
    }
    await warm?.close()
  }
}
const chromiumVersion = browser.version()
await browser.close()
await fetch(new URL('/__edge/session', edge), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: 'none', cache: 'warm' }) })

const summaries = variants.map((variant) => summarise(variant, results))
const pageSummaries = pages.map((page) => {
  const own = results.filter((r) => r.page === page)
  return { page, byVariant: Object.fromEntries(variants.map((variant) => [variant, summarise(variant, own)])) }
})
const date = new Date().toISOString().slice(0, 16).replace(':', '')
const settings = { date, runs: options.runs, cpu: options.cpu, network: options.network, profile: options.profile, cache: options.cache, startup: options.startup, flagsWaitMs: options.flagsWaitMs, pages, variants, durationMs: Date.now() - started }
const environment = { chromium: chromiumVersion, node: process.versions.node, platform: `${process.platform}-${process.arch}` }
const out = options.out ?? join(here, '..', 'results')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, `${date}.json`), `${JSON.stringify({ settings, environment, summaries, pageSummaries, runs: results }, null, 2)}\n`)
const markdown = toMarkdown({ settings, environment, summaries, pageSummaries, labels: LABELS })
writeFileSync(join(out, `${date}.md`), markdown)
console.log(`\n${markdown}\nWrote ${join(out, `${date}.json`)} and .md`)
